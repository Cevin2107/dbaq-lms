import { runApprovedCalendarAction } from "@/lib/calendarActions";
import { after } from "next/server";
import { db, drain, live, notifyChat, run, secret } from "@/lib/zalo/server";

export const maxDuration = 60;
export async function POST(req: Request) {
  if (!live() || !secret(req.headers.get("x-bot-api-secret-token"), process.env.ZALO_WEBHOOK_SECRET))
    return new Response(null, { status: 403 });
  const body = await req.json().catch(() => null);
  const m = body?.message;
  if (
    body?.event_name !== "message.text.received" ||
    m?.chat?.chat_type !== "PRIVATE" ||
    m.from?.is_bot !== false ||
    !m.chat.id ||
    typeof m.chat.id !== "string" ||
    typeof m.message_id !== "string" ||
    !m.message_id ||
    typeof m.text !== "string"
  )
    return Response.json({ ok: true });
  try {
    await run(
      db().rpc("zalo_receive", {
        eid: m.message_id,
        cid: m.chat.id,
        sender: String(m.from.display_name || "Zalo"),
        msg: m.text.slice(0, 4000),
      }),
    );
    after(async () => {
      await Promise.all([notifyChat(),drain(2)]);
      if (await runApprovedCalendarAction()) await drain(2);
    });
    return Response.json({ ok: true });
  } catch {
    return new Response(null, { status: 503 });
  }
}
