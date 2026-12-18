import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { quizSessionProofCookie, verifyQuizSessionProof } from "@/lib/quizSessionProof";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const questionId = body?.questionId;
  const choice = body?.choice;
  if (!uuid.test(id) || !body || typeof body !== "object" || Array.isArray(body)
      || (questionId !== undefined && (typeof questionId !== "string" || !uuid.test(questionId)
      || typeof choice !== "string" || !/^[A-D]$/.test(choice)))
      || (questionId === undefined && choice !== undefined)) {
    return NextResponse.json({ error: "Đáp án Quiz không hợp lệ." }, { status: 400 });
  }
  try {
    if (!verifyQuizSessionProof(id, req.cookies.get(quizSessionProofCookie)?.value)) {
      return NextResponse.json({ error: "Trình duyệt này chưa có quyền xem phản hồi của phiên Quiz." }, { status: 403 });
    }
    const db = createSupabaseAdmin();
    const readExplanations = async (ids: string[]) => {
      if (!ids.length) return [];
      const { data, error } = await db.from("question_import_metadata")
        .select("question_id, explanation").in("question_id", ids);
      if (error) console.warn("Quiz explanations unavailable", error.message);
      return data ?? [];
    };
    // Only release explanations authorized by the locked session.
    const lookup = questionId ? readExplanations([questionId]) : null;
    const { data, error } = await db.rpc("record_quiz_feedback", {
      p_session: id, p_question: questionId ?? null, p_choice: choice ?? null,
    });
    if (error) throw error;
    if (data === null) return NextResponse.json({ error: "Phiên Quiz đã đóng." }, { status: 409 });
    const ids = Object.keys(data.feedback);
    const rows = await (lookup ?? readExplanations(ids));
    const explanations = Object.fromEntries(rows
      .filter(row => ids.includes(row.question_id) && row.explanation?.trim())
      .map(row => [row.question_id, row.explanation.trim()]));
    return NextResponse.json({ ...data, explanations });
  } catch (error) {
    console.error("Quiz feedback failed:", error);
    return NextResponse.json({ error: "Chưa tải được phản hồi của Quiz." }, { status: 500 });
  }
}
