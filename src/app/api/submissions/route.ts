import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function normalizeShortAnswer(value: string) {
  const answer = value.trim().toLowerCase();
  return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(answer) ? answer.replace(",", ".") : answer;
}

function getSessionMeta(draftAnswers: unknown) {
  if (!draftAnswers || typeof draftAnswers !== "object") {
    return { activeSince: null as string | null, activeDurationSeconds: 0 };
  }

  const sessionMeta = (draftAnswers as Record<string, unknown>).__sessionMeta;
  if (!sessionMeta || typeof sessionMeta !== "object") {
    return { activeSince: null as string | null, activeDurationSeconds: 0 };
  }

  const meta = sessionMeta as { activeSince?: string | null; activeDurationSeconds?: number | null };
  return {
    activeSince: meta.activeSince ?? null,
    activeDurationSeconds: Math.max(0, Math.floor(Number(meta.activeDurationSeconds ?? 0))),
  };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { assignmentId, studentName, sessionId, answers: suppliedAnswers, essayImages, durationSeconds } = body;

    if (typeof studentName !== "string" || !studentName.trim()) {
      return NextResponse.json({ error: "Student name is required" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    const submittedAt = new Date().toISOString();
    const { data: session, error: sessionError } = sessionId
      ? await supabase
        .from("student_sessions")
        .select("status, draft_answers, assignment_id, submission_id")
        .eq("id", sessionId)
        .single()
      : { data: null, error: null };

    if (sessionError && sessionError.code !== "PGRST116") throw sessionError;
    if (sessionId && (!session || session.assignment_id !== assignmentId)) {
      return NextResponse.json({ error: "Phiên làm bài không còn tồn tại." }, { status: 404 });
    }
    if (session?.status === "submitted") {
      if (!session.submission_id) return NextResponse.json({ error: "Phiên làm bài đã đóng." }, { status: 409 });
      const { data: existing, error } = await supabase.from("submissions").select("id, score").eq("id", session.submission_id).maybeSingle();
      if (error) throw error;
      if (!existing) return NextResponse.json({ error: "Phiên làm bài đã đóng." }, { status: 409 });
      return NextResponse.json({ submissionId: existing.id, score: existing.score });
    }
    const answers = { ...session?.draft_answers, ...suppliedAnswers };

    const sessionAccumulated = (() => {
      if (!session) return null;
      const { activeSince, activeDurationSeconds } = getSessionMeta(session.draft_answers);
      const base = Math.max(0, Math.floor(Number(activeDurationSeconds ?? 0)));
      if (session.status === "active" && activeSince) {
        const activeSinceMs = new Date(activeSince).getTime();
        if (Number.isFinite(activeSinceMs)) {
          return base + Math.max(0, Math.floor((new Date(submittedAt).getTime() - activeSinceMs) / 1000));
        }
      }
      return base;
    })();
    const finalDurationSeconds = sessionAccumulated ?? Math.max(0, Math.floor(Number(durationSeconds ?? 0)));

    // Lấy câu hỏi để chấm điểm
    const { data: questions, error: questionsError } = await supabase
      .from("questions")
      .select("*")
      .eq("assignment_id", assignmentId);

    if (questionsError) throw questionsError;
    if (!questions) {
      return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    }

    // Check if studentName matches an existing registered student (case-insensitive & trimmed)
    const normalizedInput = studentName.trim().toLowerCase();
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
      console.warn("Error verifying student identity for submission:", checkErr);
    }

    const finalStudentName = matchedOfficialName || studentName.trim();

    // Chấm điểm và lưu answers, chuẩn hóa thang 10
    const totalPossiblePoints = questions.reduce((sum, q) => {
      if (q.type === "section") return sum;
      return sum + Number(q.points !== undefined && q.points !== null ? q.points : 1);
    }, 0) || 1;
    let totalScoreRaw = 0;

    const answersToInsert: Array<{
      question_id: string;
      answer: string;
      answer_image_url: string | null;
      is_correct: boolean | null;
      points_awarded: number;
    }> = [];

    for (const q of questions) {
      const studentAnswer = typeof answers[q.id] === "string" ? answers[q.id] : "";
      let isCorrect = false;
      let pointsAwarded = 0;

      // Chấm điểm trắc nghiệm
      if (q.type === "mcq" && q.answer_key) {
        isCorrect = studentAnswer === q.answer_key;
        pointsAwarded = isCorrect ? Number(q.points || 1) : 0;
      }

      // Chấm điểm trả lời ngắn (không phân biệt hoa/thường, trim khoảng trắng)
      if (q.type === "short_answer" && q.answer_key) {
        isCorrect = normalizeShortAnswer(studentAnswer) === normalizeShortAnswer(q.answer_key);
        pointsAwarded = isCorrect ? Number(q.points || 1) : 0;
      }

      // Chấm điểm đúng/sai (mỗi ý đúng được điểm tỉ lệ theo chuẩn mới hoặc chia đều)
      if (q.type === "true_false" && q.sub_questions) {
        const subQs = q.sub_questions as Array<{ id: string; answerKey: string; content: string; order: number }>;
        const studentTf = (() => { try { return JSON.parse(studentAnswer || "{}"); } catch { return {}; } })();
        const correctCount = subQs.filter((sq) => studentTf[sq.id] === sq.answerKey).length;
        const totalSubs = subQs.length;
        
        let multiplier = 0;
        if (totalSubs === 4) {
          if (correctCount === 4) multiplier = 1.0;
          else if (correctCount === 3) multiplier = 0.5;
          else if (correctCount === 2) multiplier = 0.25;
          else if (correctCount === 1) multiplier = 0.1;
          else multiplier = 0;
        } else {
          multiplier = totalSubs > 0 ? correctCount / totalSubs : 0;
        }

        pointsAwarded = Math.round((multiplier * Number(q.points || 1)) * 1000) / 1000;
        isCorrect = correctCount === totalSubs && totalSubs > 0;
      }

      const isSkipped = !studentAnswer || studentAnswer.trim() === "" || (q.type === "true_false" && (() => {
        try {
          const parsed = JSON.parse(studentAnswer);
          return Object.keys(parsed).length === 0;
        } catch {
          return true;
        }
      })());

      totalScoreRaw += pointsAwarded;

      answersToInsert.push({
        question_id: q.id,
        answer: studentAnswer || "",
        answer_image_url: (essayImages as Record<string, string> | undefined)?.[q.id] || null,
        is_correct: (q.type === "mcq" || q.type === "short_answer" || q.type === "true_false") ? (isSkipped ? null : isCorrect) : null,
        points_awarded: pointsAwarded,
      });
    }

    const normalizedScore = Math.round(((totalScoreRaw / totalPossiblePoints) * 10 + Number.EPSILON) * 100) / 100;
    const { data: saved, error } = await supabase.rpc("save_scored_submission", {
      p_assignment_id: assignmentId,
      p_student_name: finalStudentName,
      p_session_id: sessionId ?? null,
      p_submitted_at: submittedAt,
      p_duration: finalDurationSeconds,
      p_score: normalizedScore,
      p_answers: answersToInsert,
    });
    if (error?.code === "P0002") return NextResponse.json({ error: "Phiên làm bài không còn tồn tại." }, { status: 404 });
    if (error?.code === "P0003") return NextResponse.json({ error: "Phiên làm bài đã đóng." }, { status: 409 });
    if (error || !saved) throw error ?? new Error("Missing submission result");
    return NextResponse.json(saved);
  } catch (err) {
    console.error("Error submitting:", err);
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
