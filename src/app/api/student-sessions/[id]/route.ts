import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkAdminAuth } from "@/lib/adminAuth";

// DELETE: Xóa session và submission liên quan
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const isAuth = await checkAdminAuth();

  try {
    const { id } = await params;
    
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    // Lấy thông tin session để biết submission_id
    const { data: session, error: fetchError } = await supabase
      .from("student_sessions")
      .select("submission_id, status")
      .eq("id", id)
      .maybeSingle();

    if (fetchError) {
      console.error("Session fetch error:", fetchError);
      return NextResponse.json({ error: "Failed to fetch session" }, { status: 500 });
    }
    if (!session) return NextResponse.json({ error: "Phiên làm bài không còn tồn tại." }, { status: 404 });

    // Nếu không phải Admin và session đã nộp bài rồi -> không cho phép xóa
    if (!isAuth && (session.submission_id || session.status === "submitted")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Nếu có submission, xóa submission trước (cascade sẽ xóa answers)
    if (session?.submission_id) {
      const { error: submissionError } = await supabase
        .from("submissions")
        .delete()
        .eq("id", session.submission_id);
      
      if (submissionError) {
        console.error("Submission deletion error:", submissionError);
        return NextResponse.json({ error: "Không thể xóa bài đã nộp." }, { status: 500 });
      }
    }

    // Xóa session
    let deletion = supabase
      .from("student_sessions")
      .delete()
      .eq("id", id);
    if (!isAuth) deletion = deletion.is("submission_id", null).neq("status", "submitted");
    const { data: removed, error } = await deletion.select("id").maybeSingle();

    if (error) {
      console.error("Session deletion error:", error);
      return NextResponse.json({ error: "Failed to delete session" }, { status: 500 });
    }
    if (!removed) return NextResponse.json({ error: "Phiên làm bài đã thay đổi." }, { status: 409 });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error deleting session:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
