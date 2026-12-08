import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { createTrackingLink, isTrackingTarget } from "@/lib/trackingLink";

export async function POST(request: Request) {
  if (!(await checkAdminAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const target: unknown = await request.json().catch(() => null);
  if (!isTrackingTarget(target)) {
    return NextResponse.json({ error: "Đối tượng theo dõi không hợp lệ." }, { status: 400 });
  }

  try {
    const table = { assignment: "assignments", session: "student_sessions", submission: "submissions" }[target.type];
    const { data, error } = await createSupabaseAdmin().from(table).select("id").eq("id", target.id).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Bài làm hoặc bài tập không còn tồn tại." }, { status: 404 });

    return NextResponse.json({ success: true, token: createTrackingLink(target) }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Error creating tracking link:", error);
    return NextResponse.json({ error: "Chưa tạo được liên kết theo dõi." }, { status: 500 });
  }
}
