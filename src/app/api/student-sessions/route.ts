import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createQuizSessionProof, quizSessionProofCookie } from "@/lib/quizSessionProof";
import { parseAssignmentType } from "@/lib/supabaseHelpers";
import { getSessionDurationSeconds, getSessionPresenceStatus } from "@/lib/sessionTime";
import { checkAdminAuth } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";
export const revalidate = 0;


function setSessionMeta(draftAnswers: unknown, activeSince: string | null, activeDurationSeconds: number, isGuest?: boolean) {
  const answers = draftAnswers && typeof draftAnswers === "object" ? { ...(draftAnswers as Record<string, unknown>) } : {};
  const existingMeta = (answers.__sessionMeta as Record<string, unknown>) || {};
  answers.__sessionMeta = {
    ...existingMeta,
    activeSince,
    activeDurationSeconds: Math.max(0, Math.floor(activeDurationSeconds)),
    isGuest: isGuest !== undefined ? Boolean(isGuest) : Boolean(existingMeta.isGuest),
  };
  return answers;
}

// POST: Tạo session mới khi học sinh bắt đầu làm bài
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { assignmentId, studentName, status = "active", isGuest = false } = body;

    if (!assignmentId || !studentName) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    // Check if studentName matches an existing registered student (case-insensitive & whitespace trimmed)
    const normalizedInput = studentName.trim().toLowerCase();
    
    // Fetch registered students to verify system student identity
    let matchedOfficialName: string | null = null;
    try {
      const [usersRes, profilesRes] = await Promise.all([
        supabase.auth.admin.listUsers(),
        supabase.from("student_profiles").select("id, full_name"),
      ]);

      const usersData = usersRes.data;
      const profiles = profilesRes.data;

      (usersData?.users || []).forEach((u: any) => {
        const fn = (u.user_metadata?.full_name as string | undefined)?.trim();
        const em = u.email?.trim();
        if (fn && fn.toLowerCase() === normalizedInput) {
          matchedOfficialName = fn;
        } else if (em && em.toLowerCase() === normalizedInput) {
          matchedOfficialName = fn || em;
        }
      });

      if (!matchedOfficialName && profiles) {
        (profiles as any[]).forEach((p) => {
          if (p.full_name && p.full_name.trim().toLowerCase() === normalizedInput) {
            matchedOfficialName = p.full_name.trim();
          }
        });
      }
    } catch (checkErr) {
      console.warn("Error verifying student identity:", checkErr);
    }

    const finalStudentName = matchedOfficialName || studentName.trim();
    const finalIsGuest = matchedOfficialName ? false : Boolean(isGuest);

    // Lấy thông tin assignment để tính deadline
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("*")
      .eq("id", assignmentId)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment || assignment.is_hidden) {
      return NextResponse.json({ error: "Bài tập hiện không khả dụng." }, { status: 404 });
    }

    // Tính deadline_at dựa trên thời gian bắt đầu + duration
    const startedAt = new Date();
    if (assignment.due_at && Date.parse(assignment.due_at) <= startedAt.getTime()) {
      return NextResponse.json({ error: "Bài tập đã hết hạn làm." }, { status: 409 });
    }
    let deadlineAt = null;
    
    if (assignment?.duration_minutes) {
      deadlineAt = new Date(startedAt.getTime() + assignment.duration_minutes * 60 * 1000);
    }
    
    // Nếu có due_at và nó nhỏ hơn deadline tính theo duration, dùng due_at
    if (assignment?.due_at) {
      const dueAtDate = new Date(assignment.due_at);
      if (!deadlineAt || dueAtDate < deadlineAt) {
        deadlineAt = dueAtDate;
      }
    }

    // Tạo session mới
    const { data: session, error } = await supabase
      .from("student_sessions")
      .insert({
        assignment_id: assignmentId,
        student_name: finalStudentName,
        status,
        started_at: startedAt.toISOString(),
        deadline_at: deadlineAt?.toISOString() || null,
        last_activity_at: startedAt.toISOString(),
        draft_answers: setSessionMeta({}, startedAt.toISOString(), 0, finalIsGuest),
      })
      .select()
      .single();

    if (error || !session) {
      console.error("Session creation error:", error);
      return NextResponse.json({ error: "Failed to create session" }, { status: 500 });
    }

    const response = NextResponse.json({ sessionId: session.id });
    if (parseAssignmentType(assignment) === "QUIZ") {
      response.cookies.set(quizSessionProofCookie, createQuizSessionProof(session.id), {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
        maxAge: 7 * 24 * 60 * 60, path: `/api/student-sessions/${session.id}/quiz-feedback`,
      });
    }
    return response;
  } catch (err) {
    console.error("Error creating session:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// PUT: Cập nhật trạng thái session (active, exited, submitted)
export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const { sessionId, status } = body;

    if (!sessionId || !["active", "exited", "submitted"].includes(status)) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    // Lấy trạng thái hiện tại để kiểm tra
    const { data: currentSession, error: sessionError } = await supabase
      .from("student_sessions")
      .select("status, exit_count, draft_answers, assignment_id, deadline_at, started_at, last_activity_at")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) throw sessionError;
    if (!currentSession) return NextResponse.json({ error: "Phiên làm bài không còn tồn tại." }, { status: 404 });

    // Không cho phép chuyển trạng thái từ "submitted" sang bất kỳ trạng thái nào khác
    if (currentSession?.status === "submitted") {
      return NextResponse.json({ success: true, skipped: true });
    }
    if (currentSession.status === "exited" && status === "exited") {
      return NextResponse.json({ success: true });
    }

    const updateData: {
      status: string;
      last_activity_at: string;
      exit_count?: number;
      draft_answers?: Record<string, unknown>;
      deadline_at?: string | null;
    } = {
      status,
      last_activity_at: new Date().toISOString(),
    };

    const now = new Date();
    const currentAccumulated = getSessionDurationSeconds(currentSession, now.getTime());
    if (currentSession.status === "active" && status !== "active") {
      updateData.draft_answers = setSessionMeta(currentSession.draft_answers, null, currentAccumulated);
    }

    // Nếu chuyển từ active → exited, tăng exit_count
    if (currentSession && currentSession.status === "active" && status === "exited") {
      updateData.exit_count = (currentSession.exit_count || 0) + 1;
    }

    if (status === "active") {
      updateData.draft_answers = setSessionMeta(
        updateData.draft_answers || currentSession?.draft_answers,
        now.toISOString(),
        currentAccumulated
      );

      // Recalculate deadline_at based on remaining active work duration + hard due_at
      if (currentSession?.assignment_id) {
        const { data: assignment } = await supabase
          .from("assignments")
          .select("duration_minutes, due_at")
          .eq("id", currentSession.assignment_id)
          .single();

        if (assignment?.duration_minutes) {
          const remainingWorkSec = Math.max(0, Math.floor(assignment.duration_minutes * 60 - currentAccumulated));
          let calculatedDeadline = new Date(now.getTime() + remainingWorkSec * 1000);
          if (assignment.due_at) {
            const dueAtDate = new Date(assignment.due_at);
            if (dueAtDate < calculatedDeadline) {
              calculatedDeadline = dueAtDate;
            }
          }
          updateData.deadline_at = calculatedDeadline.toISOString();
        }
      }
    }

    if (status === "submitted") {
      updateData.draft_answers = setSessionMeta(
        updateData.draft_answers || currentSession?.draft_answers,
        null,
        currentAccumulated
      );
    }

    // Cập nhật session
    const update = supabase
      .from("student_sessions")
      .update(updateData)
      .eq("id", sessionId)
      .eq("status", currentSession.status);
    const { data: updated, error } = await (currentSession.last_activity_at
      ? update.eq("last_activity_at", currentSession.last_activity_at)
      : update.is("last_activity_at", null))
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Session update error:", error);
      return NextResponse.json({ error: "Failed to update session" }, { status: 500 });
    }

    if (!updated) return NextResponse.json({ error: "Phiên làm bài đã thay đổi." }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error updating session:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// GET: Lấy danh sách sessions của một assignment hoặc tìm sessions đang làm dở
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const assignmentId = searchParams.get("assignmentId");
    const studentName = searchParams.get("studentName");
    const findIncomplete = searchParams.get("findIncomplete") === "true";

    if (!assignmentId) {
      return NextResponse.json({ error: "Assignment ID is required" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    // Nếu tìm bài làm dở
    if (findIncomplete && studentName) {
      const { data: incompleteSessions, error } = await supabase
        .from("student_sessions")
        .select("id, started_at")
        .eq("assignment_id", assignmentId)
        .ilike("student_name", studentName.trim().replace(/[\\%_]/g, "\\$&"))
        .in("status", ["active", "exited"])  // Tìm cả active và exited
        .is("submission_id", null)
        .order("started_at", { ascending: false })
        .limit(1);

      if (error) {
        console.error("Session fetch error:", error);
        return NextResponse.json({ error: "Failed to fetch sessions" }, { status: 500 });
      }

      return NextResponse.json({ 
        hasIncomplete: incompleteSessions && incompleteSessions.length > 0,
        session: incompleteSessions?.[0] || null
      });
    }

    if (!(await checkAdminAuth())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Lấy tất cả sessions và submissions
    const { data: sessions, error } = await supabase
      .from("student_sessions")
      .select(`
        *,
        submissions:submission_id (
          id,
          score,
          duration_seconds,
          submitted_at,
          status
        )
      `)
      .eq("assignment_id", assignmentId)
      .order("started_at", { ascending: false });

    if (error) {
      console.error("Session fetch error:", error);
      return NextResponse.json({ error: "Failed to fetch sessions" }, { status: 500 });
    }

    const now = Date.now();
    return NextResponse.json({
      sessions: (sessions ?? []).map((session) => ({
        ...session,
        durationSeconds: getSessionDurationSeconds(session, now),
        status: getSessionPresenceStatus(session, now),
      })),
    });
  } catch (err) {
    console.error("Error fetching sessions:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
