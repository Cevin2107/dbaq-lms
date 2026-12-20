import { after } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { bot, config, db, drain, live, run, webhookUrl } from "@/lib/zalo/server";
import { defaults, labels } from "@/lib/zalo/logic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
export async function GET() {
  if (!(await checkAdminAuth())) return fail("Cần đăng nhập", 401);
  try {
    const [c, links, jobs, counts] = await Promise.all([
      config(),
      run(
        db()
          .from("zalo_links")
          .select(
            "id,display_name,student_id,state,created_at,approved_at,paused,opted_out,student_profiles(full_name)",
          )
          .order("created_at", { ascending: false }),
      ),
      run(
        db()
          .from("zalo_jobs")
          .select("id,link_id,state,kind,created_at,updated_at,reason,attempts,expires")
          .order("created_at", { ascending: false })
          .limit(500),
      ),
      Promise.all(
        ["sent", "failed", "unknown"].map(async (state) => {
          const r = await db().from("zalo_jobs").select("id", { head: true, count: "exact" }).eq("state", state);
          if (r.error) throw Error();
          return r.count;
        }),
      ),
    ]);
    return Response.json(
      { c, links, jobs, counts, live: live(), configured: !!process.env.ZALO_BOT_TOKEN },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return fail("Không đọc được dữ liệu. Kiểm tra migration Zalo và quyền truy cập.", 503);
  }
}

export async function POST(req: Request) {
  if (!(await checkAdminAuth())) return fail("Cần đăng nhập", 401);
  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (typeof action !== "string") return fail("Thiếu thao tác");
  try {
    if (action === "check" || action === "register") {
      if (!process.env.ZALO_BOT_TOKEN) return fail("Chưa cấu hình Bot Token");
      if (action === "register") {
        const key = process.env.ZALO_WEBHOOK_SECRET;
        if (!live() || !key || key.length < 8 || key.length > 256 || body.confirm !== true)
          return fail("Cần production, khóa hợp lệ và xác nhận.");
        const r = await bot("setWebhook", { url: webhookUrl(), secret_token: key });
        if (!r.ok || !r.result?.verification?.ok) return fail("Chưa xác minh được webhook. Kiểm tra lại kết nối.");
      }
      const [me, hook] = await Promise.all([bot("getMe"), bot("getWebhookInfo")]);
      return Response.json({
        message:
          (me.ok ? "Đã kết nối " + me.result?.account_name : "Không xác minh được bot") +
          " · " +
          (hook.ok && hook.result?.url === webhookUrl() ? "URL webhook khớp" : "Chưa xác nhận đúng URL webhook"),
      });
    }
    if (action === "settings") {
      const s = body.settings;
      const time = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (
        !s ||
        typeof body.enabled !== "boolean" ||
        !Number.isInteger(body.budget) ||
        body.budget < 0 ||
        (body.enabled && (!live() || !body.budget)) ||
        !time.test(s.dailyAt) ||
        !time.test(s.weeklyAt) ||
        !Number.isInteger(s.weeklyDay) ||
        s.weeklyDay < 1 ||
        s.weeklyDay > 7 ||
        !Number.isInteger(s.minutes) ||
        s.minutes < 1 ||
        s.minutes > 1440 ||
        typeof s.hours !== "string" ||
        !/^[1-9]\d{0,2}(,[1-9]\d{0,2}){0,5}$/.test(s.hours) ||
        Object.keys({ ...labels, empty: true }).some((k) => typeof s[k] !== "boolean")
      )
        return fail("Kiểm tra giờ, mốc nhắc, ngân sách và chế độ production.");
      const settings = Object.fromEntries(Object.keys(defaults).map((k) => [k, s[k]]));
      await run(
        db()
          .from("zalo_config")
          .update({ settings, enabled: body.enabled, budget: body.budget })
          .eq("singleton", true),
      );
    } else if (["approve", "reject", "revoke", "pause", "resume"].includes(action)) {
      const pending = ["approve", "reject"].includes(action);
      const now = new Date().toISOString();
      const patch =
        action === "approve"
          ? { state: "approved", approved_at: now }
          : action === "reject"
            ? { state: "rejected" }
            : action === "revoke"
              ? { state: "revoked" }
              : { paused: action === "pause" };
      const r = await db()
        .from("zalo_links")
        .update({ ...patch, changed_at: now })
        .eq("id", body.id)
        .eq("state", pending ? "pending" : "approved")
        .select("id")
        .maybeSingle();
      if (r.error || !r.data)
        return fail("Liên kết xung đột hoặc đã thay đổi. Kiểm tra lại trước khi duyệt.", 409);
    } else if (action === "manual" || action === "test") {
      if (!live() || !(await config()).enabled || body.confirm !== true)
        return fail("Đang tắt gửi hoặc thiếu xác nhận.");
      const text = action === "test" ? "Đây là tin nhắn thử từ trợ lý ĐBAQ LMS." : body.text?.trim();
      if (
        !Array.isArray(body.ids) ||
        !body.ids.length ||
        body.ids.length > 100 ||
        typeof text !== "string" ||
        !text ||
        text.length > 2000 ||
        !/^[a-f0-9-]{36}$/.test(body.batch)
      )
        return fail("Kiểm tra nội dung và người nhận.");
      const links = await run(
        db()
          .from("zalo_links")
          .select("id")
          .eq("state", "approved")
          .eq("paused", false)
          .eq("opted_out", false)
          .in("id", body.ids),
      );
      if (!links || links.length !== body.ids.length) return fail("Danh sách nhận đã thay đổi.", 409);
      await run(
        db()
          .from("zalo_jobs")
          .upsert(
            links.map((l) => ({
              link_id: l.id,
              kind: action,
              payload: { text },
              dedup: action + ":" + body.batch + ":" + l.id,
            })),
            { onConflict: "dedup", ignoreDuplicates: true },
          ),
      );
    } else if (action === "retry") {
      const row = await run(
        db()
          .from("zalo_jobs")
          .update({ state: "queued", available: new Date().toISOString() })
          .eq("id", body.id)
          .eq("state", "retry")
          .gt("expires", new Date().toISOString())
          .lt("attempts", 3)
          .select("id")
          .maybeSingle(),
      );
      if (!row) return fail("Tin không còn đủ điều kiện gửi lại.");
    } else return fail("Thao tác không hợp lệ");
    after(() => drain());
    return Response.json({
      message: ["manual", "test"].includes(action) ? "Đã xếp hàng. Xem kết quả trong Lịch sử." : "Đã cập nhật.",
    });
  } catch {
    return fail("Thao tác chưa hoàn tất. Hãy tải lại để kiểm tra.", 500);
  }
}
