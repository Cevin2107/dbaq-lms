import { NextResponse } from "next/server";
import { getSessionDurationSeconds, getSessionPresenceStatus } from "@/lib/sessionTime";
import { fetchSessionWorkDetail, fetchSubmissionWorkDetail } from "@/lib/studentWorkDetail";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { createTrackingLink, readTrackingLink, trackingRowKey, type TrackingTarget } from "@/lib/trackingLink";
import { countDraftAnswers } from "@/lib/workDraft";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

function missing() {
  return NextResponse.json({ error: "Liên kết không hợp lệ, đã hết hạn hoặc bài làm đã bị xóa." }, { headers, status: 404 });
}

async function assignmentOverview(id: string, expiresAt: number) {
  const supabase = createSupabaseAdmin();
  const [assignment, sessions, submissions] = await Promise.all([
    supabase.from("assignments").select("title").eq("id", id).maybeSingle(),
    supabase.from("student_sessions")
      .select("id, student_name, status, started_at, last_activity_at, deadline_at, draft_answers, submission_id")
      .eq("assignment_id", id)
      .order("started_at", { ascending: false }),
    supabase.from("submissions")
      .select("id, student_name, score, status, submitted_at, duration_seconds")
      .eq("assignment_id", id)
      .order("submitted_at", { ascending: false }),
  ]);
  if (assignment.error || sessions.error || submissions.error) {
    throw assignment.error || sessions.error || submissions.error;
  }
  if (!assignment.data) return missing();

  const rowAccess = (target: TrackingTarget) => ({
    key: trackingRowKey(target),
    token: createTrackingLink(target, expiresAt),
  });
  const submissionsById = new Map(submissions.data.map((row) => [row.id, row]));
  const linkedSubmissionIds = new Set<string>();
  const now = Date.now();
  const sessionRows = sessions.data.map((row) => {
    const result = submissionsById.get(row.submission_id);
    const submitted = result?.student_name === row.student_name ? result : undefined;
    if (submitted) linkedSubmissionIds.add(submitted.id);
    return {
      ...rowAccess({ type: "session", id: row.id }),
      name: row.student_name as string,
      status: getSessionPresenceStatus({ ...row, submission_id: submitted?.id }, now),
      startedAt: row.started_at as string,
      duration: submitted?.duration_seconds ?? getSessionDurationSeconds(row, now),
      score: submitted?.score ?? null,
      answered: submitted ? null : countDraftAnswers(row.draft_answers),
    };
  });
  const submissionRows = submissions.data.filter((row) => !linkedSubmissionIds.has(row.id)).map((row) => ({
    ...rowAccess({ type: "submission", id: row.id }),
    name: row.student_name as string,
    status: "submitted" as const,
    startedAt: row.submitted_at as string,
    duration: row.duration_seconds ?? 0,
    score: row.score ?? null,
    answered: null,
  }));

  return NextResponse.json({
    success: true,
    title: assignment.data.title,
    rows: [...sessionRows, ...submissionRows],
  }, { headers });
}

export async function GET(request: Request) {
  try {
    const authorization = request.headers.get("authorization");
    const link = readTrackingLink(authorization?.startsWith("Bearer ") ? authorization.slice(7) : null);
    if (!link) return missing();
    if (link.type === "assignment") return await assignmentOverview(link.id, link.expiresAt);

    if (link.type === "submission") {
      const detail = await fetchSubmissionWorkDetail(link.id);
      return detail ? NextResponse.json({ success: true, ...detail }, { headers }) : missing();
    }

    const detail = await fetchSessionWorkDetail(link.id);
    if (!detail) return missing();
    const { submissionId, ...session } = detail.session;
    const submitted = submissionId
      ? await fetchSubmissionWorkDetail(submissionId, { assignmentId: detail.assignmentId, studentName: session.studentName })
      : null;

    return NextResponse.json({
      success: true,
      session,
      questions: submitted?.questions ?? detail.questions,
      submission: submitted?.submission,
    }, { headers });
  } catch (error) {
    console.error("Error reading tracking link:", error);
    return NextResponse.json({ error: "Chưa tải được dữ liệu theo dõi. Hãy thử lại." }, { headers, status: 500 });
  }
}
