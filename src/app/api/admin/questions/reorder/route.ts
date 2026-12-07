import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0
  && value.every((id) => typeof id === "string" && uuid.test(id));

export async function POST(req: NextRequest) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const { assignmentId, orderedIds, expectedIds } = body ?? {};

    if (typeof assignmentId !== "string" || !uuid.test(assignmentId) || !isIdList(orderedIds)
        || new Set(orderedIds).size !== orderedIds.length || (expectedIds != null && !isIdList(expectedIds))) {
      return NextResponse.json({ error: "Thứ tự câu hỏi không hợp lệ." }, { status: 400 });
    }

    const { data, error } = await createSupabaseAdmin().rpc("reorder_questions", {
      p_assignment: assignmentId, p_ordered_ids: orderedIds, p_expected_ids: expectedIds ?? null,
    });
    if (error) throw error;
    if (data === "missing") return NextResponse.json({ error: "Bài tập không còn tồn tại." }, { status: 404 });
    if (data === "conflict") return NextResponse.json({ error: "Bộ câu hỏi vừa thay đổi. Danh sách đã được tải lại để bạn kiểm tra." }, { status: 409 });
    if (data !== "saved") throw new Error("Missing question reorder result");

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error reordering questions:", error);
    return NextResponse.json({ error: "Chưa lưu được thứ tự câu hỏi. Hãy thử lại." }, { status: 500 });
  }
}
