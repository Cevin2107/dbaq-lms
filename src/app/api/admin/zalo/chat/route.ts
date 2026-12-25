import { checkAdminAuth } from "@/lib/adminAuth";
import { after } from "next/server";
import {
  chatTopic,
  config,
  db,
  drain,
  live,
  notifyChat,
  run,
} from "@/lib/zalo/server";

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
  const pending =
    chat && offset === 0
      ? await run(
          db()
            .from("zalo_jobs")
            .select("id,state,payload,created_at")
            .eq("chat_id", chat)
            .like("dedup", "chat:%")
            .neq("state", "sent")
            .gte("created_at", new Date(Date.now() - 86400000).toISOString())
            .order("created_at", { ascending: false })
            .limit(25),
        )
      : [];
  return Response.json(
    {
      items: data.slice(0, limit),
      more: data.length > limit,
      topic: chatTopic(),
      pending: pending?.map((row) => ({
        id: "out:" + row.id,
        at_time: row.created_at,
        body: row.payload.text,
        incoming: false,
        state: row.state,
        styles: [],
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
export async function POST(request: Request) {
  if (!(await checkAdminAuth())) return fail("Cần đăng nhập", 401);
  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (
    !text ||
    text.length > 2000 ||
    typeof body.chat !== "string" ||
    !body.chat ||
    typeof body.batch !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(body.batch)
  )
    return fail("Kiểm tra người nhận và nội dung tin nhắn.");
  try {
    if (!live() || !(await config()).enabled)
      return fail("Hệ thống đang tắt gửi tin.", 409);
    const thread = await run(
      db()
        .from("zalo_threads")
        .select("chat_id,link_id,is_admin")
        .eq("chat_id", body.chat)
        .maybeSingle(),
    );
    if (
      !thread ||
      thread.link_id !== body.linkId ||
      thread.is_admin !== body.admin
    )
      return fail("Hội thoại đã thay đổi. Anh Quân mở lại hội thoại nhé.", 409);
    const chat = thread.chat_id;
    let linkId = null;
    let adminId;
    if (thread.is_admin) {
      const admin = await run(
        db()
          .from("zalo_admins")
          .select("id")
          .eq("chat_id", chat)
          .eq("state", "approved")
          .maybeSingle(),
      );
      if (!admin) return fail("Liên kết quản trị không còn hiệu lực.", 409);
      adminId = admin.id;
    } else if (thread.link_id) {
      const link = await run(
        db()
          .from("zalo_links")
          .select("state,paused,opted_out")
          .eq("id", thread.link_id)
          .eq("chat_id", chat)
          .maybeSingle(),
      );
      if (
        !link ||
        !["pending", "approved"].includes(link.state) ||
        link.paused ||
        link.opted_out
      )
        return fail(
          "Tài khoản đã ngừng nhận tin hoặc liên kết không còn hiệu lực.",
          409,
        );
      if (link.state === "approved") linkId = thread.link_id;
    }
    if (!linkId && !adminId) {
      const recent = await run(
        db()
          .from("zalo_inbox")
          .select("event_id")
          .eq("chat_id", chat)
          .gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString())
          .limit(1),
      );
      if (!recent?.length)
        return fail("Không có tin nhắn đến gần đây từ tài khoản này.", 409);
    }
    await run(
      db()
        .from("zalo_jobs")
        .upsert(
          {
            dedup: "chat:" + chat + ":" + body.batch,
            chat_id: chat,
            link_id: linkId,
            kind: linkId ? "manual" : "public",
            payload: {
              text,
              styles: [],
              ...(adminId ? { adminId, category: "reply" } : {}),
            },
          },
          { onConflict: "dedup", ignoreDuplicates: true },
        ),
    );
    after(async () => {
      await Promise.all([notifyChat(), drain(4)]);
    });
    return Response.json({ success: true }, { status: 202 });
  } catch {
    return fail(
      "Chưa xác định được trạng thái gửi. Kiểm tra hội thoại trước khi thử lại.",
      503,
    );
  }
}
