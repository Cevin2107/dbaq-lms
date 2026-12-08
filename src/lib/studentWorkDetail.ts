import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getSessionDurationSeconds, getSessionPresenceRemainingMs, getSessionPresenceStatus } from "@/lib/sessionTime";
import { countDraftAnswers, splitWorkDraft } from "@/lib/workDraft";

type WorkScope = { assignmentId: string; studentName?: string };

export async function fetchSessionWorkDetail(id: string) {
  const supabase = createSupabaseAdmin();
  // Lấy thông tin session
  const { data: session, error: sessionError } = await supabase
    .from("student_sessions")
    .select(`
      id,
      student_name,
      status,
      exit_count,
      started_at,
      last_activity_at,
      deadline_at,
      draft_answers,
      assignment_id,
      submission_id,
      assignments!inner (
        id,
        title,
        subject,
        grade
      )
    `)
    .eq("id", id)
    .maybeSingle();

  if (sessionError) throw sessionError;
  if (!session) return null;

  // Lấy tất cả câu hỏi của assignment
  const { data: questions, error: questionsError } = await supabase
    .from("questions")
    .select("*")
    .eq("assignment_id", session.assignment_id)
    .order("order", { ascending: true });

  if (questionsError) throw questionsError;

  const draftAnswers = session.draft_answers || {};
  const { answers, essayImages } = splitWorkDraft(draftAnswers);
  const now = Date.now();
  const durationSeconds = getSessionDurationSeconds(session, now);
  const status = getSessionPresenceStatus(session, now);

  // Map câu hỏi với draft answers
  const questionDetails = (questions || []).map((q: { id: string; order: number; type: string; content: string; choices?: string[]; answer_key?: string; points: number; image_url?: string; sub_questions?: unknown }) => {
    const studentAnswer = answers[q.id] || null;
    let isCorrect: boolean | null = null;
    if (studentAnswer && q.answer_key) {
      if (q.type === "mcq") {
        isCorrect = studentAnswer === q.answer_key;
      } else if (q.type === "short_answer") {
        isCorrect = String(studentAnswer).trim().toLowerCase() === String(q.answer_key).trim().toLowerCase();
      }
    }

    return {
      questionId: q.id,
      order: q.order,
      type: q.type,
      content: q.content,
      choices: q.choices,
      correctAnswer: q.answer_key,
      points: q.points,
      imageUrl: q.image_url,
      subQuestions: q.sub_questions || null,
      studentAnswer: studentAnswer,
      studentImageUrl: q.type === "essay" ? essayImages[q.id] || undefined : undefined,
      isCorrect: isCorrect,
      pointsAwarded: 0,
    };
  });

  const assignmentData = session.assignments as { title?: string; subject?: string; grade?: string } | undefined;

  return {
    assignmentId: session.assignment_id as string,
    student_name: session.student_name,
    started_at: session.started_at,
    status,
    durationSeconds,
    assignment_title: assignmentData?.title || "N/A",
    subject: assignmentData?.subject || "N/A",
    grade: assignmentData?.grade || "N/A",
    draft_answers: draftAnswers,
    session: {
      submissionId: session.submission_id,
      studentName: session.student_name,
      assignmentTitle: assignmentData?.title || "N/A",
      startedAt: session.started_at,
      lastActivityAt: session.last_activity_at,
      status,
      presenceRemainingMs: getSessionPresenceRemainingMs(session, now),
      exitCount: session.exit_count || 0,
      durationSeconds,
      questionsAnswered: countDraftAnswers(draftAnswers),
    },
    questions: questionDetails,
  };
}

export async function fetchSubmissionWorkDetail(id: string, scope?: WorkScope) {
  const supabase = createSupabaseAdmin();
  // Lấy thông tin submission
  let query = supabase
    .from("submissions")
    .select(`
      id,
      student_name,
      score,
      submitted_at,
      duration_seconds,
      assignment_id,
      assignments (
        id,
        title,
        subject,
        grade
      )
    `)
    .eq("id", id);
  if (scope) {
    query = query.eq("assignment_id", scope.assignmentId);
    if (scope.studentName !== undefined) query = query.eq("student_name", scope.studentName);
  }
  const { data: submission, error: submissionError } = await query.maybeSingle();

  if (submissionError) throw submissionError;
  if (!submission) return null;

  // Lấy tất cả câu hỏi của assignment
  const { data: questions, error: questionsError } = await supabase
    .from("questions")
    .select("*")
    .eq("assignment_id", submission.assignment_id)
    .order("order", { ascending: true });

  if (questionsError) throw questionsError;

  // Lấy tất cả câu trả lời của submission này
  const { data: answers, error: answersError } = await supabase
    .from("answers")
    .select("*")
    .eq("submission_id", id);

  if (answersError) throw answersError;

  // Map câu trả lời với câu hỏi
  const questionDetails = (questions || []).map((q: { id: string; order: number; type: string; content: string; choices?: string[]; answer_key?: string; points: number; image_url?: string; sub_questions?: unknown }) => {
    const answer = (answers || []).find((a) => a.question_id === q.id);
    return {
      questionId: q.id,
      order: q.order,
      type: q.type,
      content: q.content,
      choices: q.choices,
      correctAnswer: q.answer_key,
      points: q.points,
      imageUrl: q.image_url,
      subQuestions: q.sub_questions || null,
      studentAnswer: answer?.answer || null,
      studentImageUrl: answer?.answer_image_url || undefined,
      isCorrect: answer?.is_correct,
      pointsAwarded: answer?.points_awarded || 0,
      regradeSubAnswers: answer?.regrade_sub_answers ?? undefined,
    };
  });

  const assignmentData = submission.assignments as { title?: string; subject?: string; grade?: string } | undefined;

  return {
    submission: {
      studentName: submission.student_name,
      assignmentTitle: assignmentData?.title || "N/A",
      score: submission.score || 0,
      durationSeconds: submission.duration_seconds || 0,
      submittedAt: submission.submitted_at,
    },
    questions: questionDetails,
  };
}
