import { timingSafeEqual } from "node:crypto";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { changes, defaults, extensionMessage, labels, limitText, plan, studentSettings, weekSchedule, type Payload, type Settings, type Snapshot } from "./logic";

export const db = createSupabaseAdmin;
export function secret(actual: string | null, expected?: string) {
  if (!expected || expected.length < 8 || !actual) return false;
  const a = Buffer.from(actual),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function live() {
  return (
    process.env.VERCEL_ENV === "production" &&
    process.env.ZALO_LIVE === "true" &&
    !!process.env.ZALO_BOT_TOKEN &&
    /^https:\/\/[\w.-]+\/?$/.test(process.env.NEXT_PUBLIC_APP_URL || "")
  );
}
export function webhookUrl() {
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") + "/api/zalo/webhook";
}
export async function bot(
  method: "sendMessage" | "getMe" | "getWebhookInfo" | "setWebhook",
  body: Record<string, string> = {},
) {
  if (!process.env.ZALO_BOT_TOKEN || (!live() && (method === "sendMessage" || method === "setWebhook")))
    throw Error("disabled");
  try {
    const r = await fetch("https://bot-api.zaloplatforms.com/bot" + process.env.ZALO_BOT_TOKEN + "/" + method, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
      redirect: "error",
    });
    const data = await r.json();
    if (r.ok && data?.ok === true) return { ok: true, result: data.result, code: 0 };
    return { ok: false, code: Number(data?.error_code || (!r.ok && r.status)) || -1 };
  } catch {
    return { ok: false, code: -1 };
  }
}
export async function run<T>(query: PromiseLike<{ data: T; error: unknown }>) {
  const { data, error } = await query;
  if (error) throw Error("database");
  return data;
}
export async function config() {
  const row = await run(db().from("zalo_config").select("*").single());
  return { ...row, settings: { ...defaults, ...row.settings } as Settings };
}
export async function snapshot(id: string): Promise<Snapshot | null> {
  return run(db().rpc("zalo_snapshot", { sid: id }));
}
type Job = {
  id: string;
  kind: string;
  dedup: string;
  payload: Payload;
  link_id: string;
  chat_id: string;
  attempts: number;
};
async function render(job: Job, cfg: Settings) {
  const { kind, payload: p } = job;
  if (kind === "public") return { chat: job.chat_id, text: p.text };
  const link = await run(db().from("zalo_links").select("*").eq("id", job.link_id).maybeSingle());
  if (!link) return;
  const chat = link.chat_id;
  if (kind === "decision" && link.state === p.state) {
    if (link.state === "approved" && !(await snapshot(link.student_id))) return;
    return {
      chat,
      text:
        p.state === "approved"
          ? "Mình đã liên kết tài khoản cho em rồi! Em nhắn /baitap để xem bài, /lichhoc để xem lịch hoặc /help để xem các lệnh nhé."
          : "Yêu cầu liên kết của em chưa được duyệt. Em hỏi gia sư rồi nhắn /start để mình giúp em đăng ký lại nhé.",
    };
  }
  if (link.state !== "approved" || (kind !== "reply" && (link.paused || link.opted_out))) return;
  const s = await snapshot(link.student_id);
  if (!s) return;
  cfg = studentSettings(cfg, link.notifications);
  const current = plan(s, cfg, Date.now());
  if (kind === "reply") return { chat, text: current.reply(p.cmd || "") };
  if (kind === "manual") return { chat, text: p.text };
  if (kind === "reminder" && p.template) return { chat, text: current.reminders[p.template] };
  if (!Object.hasOwn(labels, kind) || !cfg[kind as keyof typeof labels]) return;
  if (kind === "changes_week") {
    if (!cfg.changes || JSON.stringify(p.after) !== JSON.stringify(s.slots)) return;
    return { chat, text: weekSchedule(s.slots, Date.now(), false) };
  }
  if (kind === "changes") {
    if (JSON.stringify(p.after) !== JSON.stringify(s.slots)) return;
    return { chat, text: changes(p.before || [], s.slots) };
  }
  if (kind === "extension") {
    const work = s.work.find((item) => item.id === p.id && item.due && p.due &&
      Date.parse(item.due) === Date.parse(p.due));
    return work ? { chat, text: extensionMessage(work, Date.now()) } : undefined;
  }
  if (kind === "results" && !s.work.some((w) => w.id === p.id && w.score === p.score)) return;
  const wanted = kind === "new" || kind === "results" ? kind + ":" + p.id : job.dedup.slice(link.id.length + 1);
  return { chat, text: current.jobs.find((x) => x.key === wanted)?.text };
}
const iso = (ms: number) => new Date(ms).toISOString();
export async function drain(limit = 8) {
  if (!live()) return;
  const until = Date.now() + 19000;
  for (let i = 0; i < limit && Date.now() < until; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 1010));
    const [job] = (await run(db().rpc("zalo_claim"))) as Job[];
    if (!job) {
      // A simultaneous worker may have reserved the current second.
      if (i === 0 && limit === 2) continue;
      break;
    }
    let state = "skipped",
      reason: string | null = "Không còn phù hợp";
    let available = Date.now();
    let attempted = false;
    let sentText: string | undefined;
    try {
      const c = await config();
      const message = c.enabled ? await render(job, c.settings) : undefined;
      if (message?.text && message.chat) {
        attempted = true;
        sentText = limitText(message.text);
        const res = await bot("sendMessage", { chat_id: message.chat, text: sentText });
        state = res.ok ? "sent" : "failed";
        reason = res.ok ? null : "Zalo " + res.code;
        if (!res.ok && (res.code === -1 || res.code === 408 || (res.code >= 500 && res.code !== 503))) {
          state = "unknown";
          reason = "Chưa xác định kết quả. Không tự gửi lại.";
        }
        if ([403, 503].includes(res.code) && job.attempts < 3) {
          state = "retry";
          available += 600000 * 2 ** (job.attempts - 1);
        }
        if (res.code === 429) {
          const now = new Date(Date.now() + 7 * 3600000);
          await run(
            db()
              .from("zalo_config")
              .update({ blocked_until: iso(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, -7)) })
              .eq("singleton", true),
          );
        }
      }
    } catch {
      state = attempted ? "unknown" : job.attempts < 3 ? "retry" : "failed";
      reason = attempted ? "Không xác định kết quả xử lý" : "Lỗi đọc dữ liệu trước khi gửi";
      available += 600000 * 2 ** (job.attempts - 1);
    }
    await run(
      db()
        .from("zalo_jobs")
        .update({
          state, reason, available: iso(available), updated_at: iso(Date.now()),
          ...(sentText && { payload: { ...job.payload, sentText } }),
        })
        .eq("id", job.id)
        .eq("state", "sending"),
    );
  }
}
export async function tick(event = false) {
  const now = Date.now(),
    c = await config();
  if (!live() || !c.enabled) return;
  await run(db().rpc("zalo_scan"));
  if (event) return;
  await run(
    db()
      .from("zalo_jobs")
      .update({ state: "unknown", reason: "Gián đoạn khi gửi" })
      .eq("state", "sending")
      .lt("updated_at", iso(now - 120000)),
  );
  await run(
    db()
      .from("zalo_jobs")
      .update({ state: "skipped", reason: "Đã hết hạn" })
      .in("state", ["queued", "retry"])
      .lt("expires", iso(now)),
  );
  await run(
    db()
      .from("zalo_events")
      .delete()
      .lt("created_at", iso(now - 86400000)),
  );
  await run(
    db()
      .from("zalo_inbox")
      .delete()
      .lt("created_at", iso(now - 30 * 86400000)),
  );
  const links = await run(
    db()
      .from("zalo_links")
      .select("*")
      .eq("state", "approved")
      .eq("paused", false)
      .eq("opted_out", false),
  );
  const queue = (links || []).flatMap((link) => {
    const s = link.baseline as Snapshot | null;
    if (!s) return [];
    return plan(s, studentSettings(c.settings, link.notifications), now)
      .jobs.filter((j) => !["new", "results"].includes(j.kind))
      .map((j) => ({ dedup: link.id + ":" + j.key, kind: j.kind, link_id: link.id, expires: j.expires }));
  });
  for (let i = 0; i < queue.length; i += 200) {
    await run(
      db()
        .from("zalo_jobs")
        .upsert(queue.slice(i, i + 200), { onConflict: "dedup", ignoreDuplicates: true }),
    );
  }
  await run(
    db()
      .from("zalo_config")
      .update({ last_run: iso(now), last_error: null })
      .eq("singleton", true),
  );
}
