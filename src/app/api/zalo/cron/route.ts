import { runApprovedCalendarAction } from "@/lib/calendarActions";
import { db, drain, live, secret, tick } from "@/lib/zalo/server";
export const maxDuration = 60;
export async function POST(req: Request) {
  const key = process.env.CRON_SECRET;
  if (!key || key.length < 16 || !secret(req.headers.get("authorization"), "Bearer " + key))
    return new Response(null, { status: 403 });
  if (!live()) return Response.json({ disabled: true });
  try {
    await tick(new URL(req.url).searchParams.has("event"));
    await runApprovedCalendarAction();
    await drain(15);
    return Response.json({ ok: true });
  } catch {
    await db().from("zalo_config").update({ last_error: "Không hoàn tất tác vụ" }).eq("singleton", true);
    return new Response(null, { status: 503 });
  }
}
