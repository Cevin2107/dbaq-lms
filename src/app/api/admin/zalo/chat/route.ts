import { checkAdminAuth } from "@/lib/adminAuth";
import { db } from "@/lib/zalo/server";

export async function GET(request: Request) {
  if (!(await checkAdminAuth()))
    return Response.json({ error: "Cần đăng nhập" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const chat = params.get("chat");
  const offset = Number(params.get("offset") ?? 0);
  const limit = chat ? 50 : 100;
  if (!Number.isSafeInteger(offset) || offset < 0)
    return Response.json({ error: "Giới hạn không hợp lệ" }, { status: 400 });
  const query = chat
    ? db()
        .from("zalo_messages")
        .select("id,at_time,incoming,body,styles")
        .eq("chat_id", chat)
        .order("at_time", { ascending: false })
        .order("id", { ascending: false })
    : db()
        .from("zalo_threads")
        .select("*")
        .order("at_time", { ascending: false })
        .order("chat_id");
  const { data, error } = await query.range(offset, offset + limit);
  if (error)
    return Response.json(
      {
        error: ["PGRST205", "42P01"].includes(error.code)
          ? "Cần cập nhật phần ZALO_CHAT trong schema.sql trên Supabase để xem hội thoại."
          : "Không tải được hội thoại. Vui lòng thử lại.",
      },
      { status: 503 },
    );
  return Response.json(
    { items: data.slice(0, limit), more: data.length > limit },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
