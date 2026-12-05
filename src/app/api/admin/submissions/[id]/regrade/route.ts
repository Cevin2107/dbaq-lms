import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";

type RegradeAnswer = {
  questionId: string;
  isCorrect: boolean;
  pointsAwarded: number;
  subAnswers?: Record<string, boolean>;
};

function isRegradeAnswer(value: unknown): value is RegradeAnswer {
  if (!value || typeof value !== "object") return false;
  const { questionId, isCorrect, pointsAwarded, subAnswers } = value as Partial<RegradeAnswer>;
  return typeof questionId === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(questionId)
    && typeof isCorrect === "boolean" && typeof pointsAwarded === "number" && Number.isFinite(pointsAwarded) && pointsAwarded >= 0
    && (subAnswers === undefined || (subAnswers !== null && typeof subAnswers === "object" && !Array.isArray(subAnswers)
      && Object.entries(subAnswers).every(([index, correct]) => /^\d+$/.test(index) && typeof correct === "boolean")));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await checkAdminAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const answers: unknown = body?.answers;
    if (!Array.isArray(answers) || !answers.length || !answers.every(isRegradeAnswer)
        || new Set(answers.map(({ questionId }) => questionId)).size !== answers.length) {
      return NextResponse.json({ error: "Dữ liệu chấm điểm không hợp lệ." }, { status: 400 });
    }

    const { data, error } = await createSupabaseAdmin().rpc("save_submission_regrade", {
      p_submission_id: id,
      p_answers: answers,
    } as never);
    if (error?.code === "P0002") return NextResponse.json({ error: "Không tìm thấy bài nộp." }, { status: 404 });
    if (error?.code === "P0003") return NextResponse.json({ error: "Câu hỏi hoặc điểm tối đa đã thay đổi. Hãy tải lại bài nộp." }, { status: 409 });
    const result = data as { newScore: number; totalPoints: number; totalAssignmentPoints: number } | null;
    if (error || typeof result?.newScore !== "number") throw error ?? new Error("Missing regrade result");
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Error regrading submission:", error);
    return NextResponse.json({ error: "Không thể cập nhật điểm. Vui lòng thử lại." }, { status: 500 });
  }
}
