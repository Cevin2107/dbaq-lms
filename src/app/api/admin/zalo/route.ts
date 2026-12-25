import { validStyles } from "@/lib/zalo/styles";
import { after } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { bot, config, db, drain, live, resendContent, run, snapshot, webhookUrl } from "@/lib/zalo/server";
import { adminAlerts, defaults, labels, limitText, plan, reminderLabels, type Reminder } from "@/lib/zalo/logic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
async function listLinks() {
  const fields = "id,display_name,student_id,state,created_at,approved_at,paused,opted_out,student_profiles(full_name)";
  const query = (select: string) => db().from("zalo_links").select(select).order("created_at", { ascending: false });
  const result = await query(fields + ",notifications");
  // Git deployment can finish before the database migration is applied.
  if (result.error?.code === "42703") return run(query(fields));
  return run(Promise.resolve(result));
}

export async function GET() {
  if (!(await checkAdminAuth())) return fail("Cần đăng nhập", 401);
  try {
    const [history, admins, c, links, jobs, counts] = await Promise.all([
      db().from("zalo_actions").select("id,summary,status,created_at,result").order("created_at",{ascending:false}).limit(30),
      db().from("zalo_admins").select("id,display_name,state,requested_at,preferences")
        .or("state.eq.approved,and(state.eq.pending,requested_at.gt." + new Date(Date.now()-600000).toISOString() + ")"),
      config(),
      listLinks(),
      run(
        db()
          .from("zalo_jobs")
          .select("id,link_id,state,kind,created_at,updated_at,reason,attempts,expires,payload")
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
      {
        actions: history.data, admins: admins.data, c, links, counts, live: live(), configured: !!process.env.ZALO_BOT_TOKEN,
        jobs: jobs?.map(({ payload, ...job }) => ({
          ...job,
          admin: payload?.adminId ? payload.category : payload?.verifyAdmin ? "verify" : undefined,
          sentStyles: job.state === "sent" ? payload?.sentStyles ?? [] : [],
          sentText: job.state === "sent" ? payload?.sentText ?? payload?.text ?? null : null,
        })),
      },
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
    if (action === "admin-link") {
      const table = db().from("zalo_admins");
      const id = body.id;
      if (typeof id !== "string") return fail("Thiếu yêu cầu.");
      if (body.decision === "approve") {
        if (typeof body.code !== "string" || !/^[0-9a-f]{8}$/i.test(body.code.trim())) return fail("Nhập mã 8 ký tự từ bot.");
        const approved = await table.update({ state: "approved", code: null, approved_at: new Date().toISOString() })
          .eq("id", id).eq("state", "pending").eq("code", String(body.code).trim().toUpperCase())
          .gt("requested_at", new Date(Date.now()-600000).toISOString()).select("id").maybeSingle();
        if (approved.error || !approved.data) return fail("Mã sai, yêu cầu hết hạn hoặc đã có quản trị viên.");
      } else if (body.decision === "preferences") {
        const prefs = body.preferences;
        if (!prefs || Object.keys(adminAlerts).some(k => typeof prefs[k] !== "boolean")) return fail("Kiểm tra các lựa chọn.");
        await run(table.update({ preferences: Object.fromEntries(Object.keys(adminAlerts).map(k => [k,prefs[k]])) })
          .eq("id", id).eq("state","approved").select("id").single());
      } else if (body.decision === "reject" || body.decision === "revoke") {
        await run(table.delete().eq("id", id).eq("state", body.decision === "reject" ? "pending" : "approved").select("id").single());
      } else return fail("Thao tác không hợp lệ.");
    } else if (action === "settings") {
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
    } else if (action === "student-settings") {
      const preferences = body.notifications;
      const keys = { ...labels, empty: true };
      if (!preferences || Array.isArray(preferences) || typeof preferences !== "object" ||
          Object.entries(preferences).some(([key, value]) => !Object.hasOwn(keys, key) || typeof value !== "boolean"))
        return fail("Cài đặt thông báo không hợp lệ.");
      const row = await run(db().from("zalo_links").update({ notifications: preferences })
        .eq("id", body.id).eq("state", "approved").select("id").maybeSingle());
      if (!row) return fail("Liên kết không còn hiệu lực.", 409);
    } else if (action === "manual" || action === "reminder" || action === "preview-reminder") {
      const c = await config();
      const preview = action === "preview-reminder";
      if (!preview && (!live() || !c.enabled || body.confirm !== true))
        return fail("Đang tắt gửi hoặc thiếu xác nhận.");
      const text = typeof body.text === "string" ? body.text : "";
      const styles = body.styles ?? [];
      if (action === "manual" && !validStyles(text, styles)) return fail("Định dạng tin nhắn không hợp lệ.");
      const template: Reminder = body.template;
      if (
        !Array.isArray(body.ids) || !body.ids.length || body.ids.length > 100 ||
        (!preview && (typeof body.batch !== "string" || !/^[a-f0-9-]{36}$/.test(body.batch))) ||
        (action === "manual" ? !text.trim() || text.length > 2000 : !Object.hasOwn(reminderLabels, template))
      ) return fail("Kiểm tra nội dung và người nhận.");
      const links = await run(
        db().from("zalo_links").select("id,student_id")
          .eq("state", "approved").eq("paused", false).eq("opted_out", false).in("id", body.ids),
      );
      if (!links || links.length !== body.ids.length) return fail("Danh sách nhận đã thay đổi.", 409);
      const now = Date.now();
      const messages = [];
      for (const link of links) {
        const student = action === "manual" ? null : await snapshot(link.student_id);
        const content = action === "manual" ? text : student && plan(student, c.settings, now).reminders[template];
        messages.push({ id: link.id, text: content ? limitText(content) : null });
      }
      if (preview) return Response.json({ messages });
      const jobs = messages.filter((m) => m.text).map((m) => ({
        link_id: m.id,
        kind: action,
        payload: action === "manual" ? { text, styles } : { template },
        dedup: action + ":" + body.batch + ":" + m.id,
      }));
      if (!jobs.length) return fail("Không có nội dung phù hợp để gửi.");
      await run(db().from("zalo_jobs").upsert(jobs, { onConflict: "dedup", ignoreDuplicates: true }));
    } else if (action === "preview-resend" || action === "resend") {
      const c = await config();
      if (typeof body.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id))
        return fail("Tin nhắn không hợp lệ.");
      const preview = action === "preview-resend";
      if (!preview && (!live() || !c.enabled || typeof body.batch !== "string" || !/^[a-f0-9-]{36}$/.test(body.batch)))
        return fail("Đang tắt gửi hoặc phiên soạn tin không hợp lệ.");
      const message = await resendContent(body.id, c.settings);
      if (!message?.text) return fail("Không có nội dung phù hợp để gửi lại hoặc liên kết đã tạm dừng.");
      if (preview) return Response.json({ text: message.text, styles: message.styles });
      await run(db().from("zalo_jobs").upsert({
        link_id: message.linkId,
        kind: "resend",
        payload: { sourceJob: message.sourceJob },
        dedup: "resend:" + body.batch + ":" + message.sourceJob,
      }, { onConflict: "dedup", ignoreDuplicates: true }));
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
      message: ["manual", "reminder", "resend"].includes(action) ? "Đã xếp hàng. Xem kết quả trong Lịch sử." : "Đã cập nhật.",
    });
  } catch {
    return fail("Thao tác chưa hoàn tất. Hãy tải lại để kiểm tra.", 500);
  }
}
