import { automaticStyles, type Run } from "./styles";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { changes, defaults, extensionMessage, labels, limitText, plan, studentSettings, weeklyProgress, weekSchedule, type Payload, type Settings, type Snapshot } from "./logic";

export const db = createSupabaseAdmin;
// This topic carries invalidations only. Message data always requires admin auth.
export function chatTopic() {
  const key = process.env.ZALO_WEBHOOK_SECRET;
  return key ? "zalo-" + createHmac("sha256",key).update("dbaq:chat:v1").digest("hex") : null;
}
let publisher: ReturnType<ReturnType<typeof db>["channel"]> | undefined;
export async function notifyChat() {
  const topic = chatTopic();
  if (!topic) return;
  try {
    publisher ??= db().channel(topic);
    const result = await publisher.httpSend("changed", {}, {timeout:2000});
    if (!result.success) console.warn("Zalo chat refresh deferred",result.status);
  } catch {
    console.warn("Zalo realtime unavailable, using periodic refresh");
  }
}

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
  body: Record<string, string | Run[]> = {},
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
async function withResultLink(studentId: string, work: Snapshot["work"][number], text: string) {
  if (work.score == null) return;
  // Match the latest verified attempt before checking its score, even on a retake.
  const owner = await run(db().from("zalo_owners")
    .select("submission_id,submitted_at,submissions!inner(assignment_id,submitted_at,status,score)")
    .eq("student_id", studentId).eq("submissions.assignment_id", work.id)
    .order("submitted_at", { ascending: false }).order("submission_id", { ascending: false })
    .limit(1).maybeSingle());
  const attempt: unknown = owner?.submissions;
  if (!owner || !attempt || typeof attempt !== "object" ||
      !("assignment_id" in attempt) || attempt.assignment_id !== work.id ||
      !("submitted_at" in attempt) || attempt.submitted_at !== owner.submitted_at ||
      !("status" in attempt) || attempt.status !== "scored" ||
      !("score" in attempt) || attempt.score !== work.score) return;
  const root = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://dbaq-lms.vercel.app";
  const url = root + "/assignments/" + encodeURIComponent(work.id) + "/result?sid=" + encodeURIComponent(owner.submission_id);
  return text + "\n\n👉 Xem kết quả và lịch sử làm bài\n" + url;
}

export async function resendContent(id: string, cfg: Settings) {
  const columns = "id,link_id,chat_id,kind,payload";
  const find = (key: string) => run(db().from("zalo_jobs").select(columns)
    .eq("id", key).eq("state", "sent").maybeSingle());
  const previous = await find(id);
  const original = previous?.kind === "resend" && previous.payload?.sourceJob
    ? await find(previous.payload.sourceJob) : previous;
  if (!original || (!original.link_id && !original.chat_id)) return;
  if (original.payload?.adminId || original.payload?.verifyAdmin) return;
  const activeLinks = db().from("zalo_links").select("id,student_id,chat_id")
    .eq("state", "approved").eq("paused", false).eq("opted_out", false);
  const link = await run((original.link_id
    ? activeLinks.eq("id", original.link_id)
    : activeLinks.eq("chat_id", original.chat_id)).maybeSingle());
  if (!link) return;
  const student = await snapshot(link.student_id);
  if (!student) return;
  const now = Date.now();
  const current = plan(student, cfg, now);
  const payload: Payload = original.payload ?? {};
  const work = student.work.find((item) => item.id === payload.id);
  let text: string | null | undefined;
  switch (original.kind) {
    case "manual":
    case "test":
      text = payload.text;
      break;
    case "public":
      text = current.reply("/help");
      break;
    case "reply":
      text = current.reply(payload.cmd ?? "");
      break;
    case "reminder":
      text = payload.template && current.reminders[payload.template];
      break;
    case "daily":
      text = current.reminders.homework;
      break;
    case "deadline":
      text = current.reminders.deadline;
      break;
    case "weekly":
      text = current.reminders.nextWeek;
      break;
    case "changes":
    case "changes_week":
    case "lesson":
    case "lessonToday":
    case "lessonTomorrow":
      text = weekSchedule(student.slots, now, false);
      break;
    case "progress":
      text = student.work.some((item) => item.recentSubmissions) ? weeklyProgress(student, now) : null;
      break;
    case "new":
    case "results":
      if (work) {
        const originalKind = original.kind;
        text = plan({ ...student, work: [work] }, { ...cfg, new: true, results: true }, now)
          .jobs.find((job) => job.kind === originalKind)?.text;
        if (originalKind === "results" && text) text = await withResultLink(link.student_id, work, text);
      }
      break;
    case "overdue":
      if (work) {
        text = plan({ ...student, work: [work] }, { ...cfg, overdue: true }, now)
          .jobs.find((job) => job.kind === "overdue")?.text;
      }
      break;
    case "extension":
      if (work && !work.done) text = extensionMessage(work, now);
      break;
    case "decision":
      text = "Tài khoản Zalo của em đã liên kết với ĐBAQ LMS. Em nhắn /help để mình hướng dẫn nhé!";
      break;
  }
  return { styles: original.kind === "manual" ? payload.styles ?? [] : undefined, sourceJob: original.id, linkId: link.id, chat: link.chat_id, text: text ? limitText(text) : null };
}

async function render(job: Job, cfg: Settings) {
  const { kind, payload: p } = job;
  if (kind === "resend" && p.sourceJob) {
    const message = await resendContent(p.sourceJob, cfg);
    if (message?.linkId === job.link_id) return message;
    return;
  }
  if (kind === "public" && (p.adminId || p.verifyAdmin)) {
    const admin = await run(db().from("zalo_admins").select("state,code,preferences,requested_at")
      .eq("id", p.adminId ?? p.verifyAdmin).eq("chat_id", job.chat_id).maybeSingle());
    if (p.verifyAdmin) {
      if (admin?.state !== "pending" || !admin.code || Date.parse(admin.requested_at) < Date.now()-600000) return;
      return { chat: job.chat_id, text: "Anh Quân ơi, mã duyệt Zalo của mình là " + admin.code +
        "\nMã có hiệu lực 10 phút. Vào Admin → Zalo Bot → Cài đặt để nhập mã nhé. Đừng chia sẻ mã này." };
    }
    if (admin?.state !== "approved" || (p.category && admin.preferences?.[p.category] === false)) return;
    return { chat: job.chat_id, text: p.text };
  }
  if (kind === "public" && job.dedup?.startsWith("chat:")) {
    const links = await run(db().from("zalo_links").select("state,paused,opted_out").eq("chat_id",job.chat_id)
      .order("created_at",{ascending:false}).limit(1));
    if (links?.length && (links[0].state !== "pending" || links[0].paused || links[0].opted_out)) return;
  }
  if (kind === "public") return { chat: job.chat_id, text: p.text };
  const link = await run(db().from("zalo_links").select("*").eq("id", job.link_id).maybeSingle());
  if (!link) return;
  const chat = link.chat_id;
  if (job.chat_id && chat !== job.chat_id) return;
  if (kind === "decision" && link.state === p.state) {
    if (link.state === "approved" && !(await snapshot(link.student_id))) return;
    return {
      chat,
      text:
        p.state === "approved"
          ? "Mình đã liên kết tài khoản cho em rồi! Em nhắn /baitap để xem bài, /lichhoc để xem lịch hoặc /help để xem các lệnh nhé."
          : "Yêu cầu liên kết của em chưa được duyệt. Em hỏi anh Quân rồi nhắn /start để mình giúp em đăng ký lại nhé.",
    };
  }
  if (link.state !== "approved" || (kind !== "reply" && (link.paused || link.opted_out))) return;
  const s = await snapshot(link.student_id);
  if (!s) return;
  cfg = studentSettings(cfg, link.notifications);
  const current = plan(s, cfg, Date.now());
  if (kind === "reply") return { chat, text: current.reply(p.cmd || "") };
  if (kind === "manual") return { chat, text: p.text, styles: p.styles ?? [] };
  if (kind === "reminder" && p.template) return { chat, text: current.reminders[p.template] };
  if (kind === "changes_week") {
    if (!cfg.changes || JSON.stringify(p.after) !== JSON.stringify(s.slots)) return;
    return { chat, text: weekSchedule(s.slots, Date.now(), false) };
  }
  if (!Object.hasOwn(labels, kind) || !cfg[kind as keyof typeof labels]) return;
  if (kind === "changes") {
    if (JSON.stringify(p.after) !== JSON.stringify(s.slots)) return;
    return { chat, text: changes(p.before || [], s.slots) };
  }
  if (kind === "extension") {
    const work = s.work.find((item) => item.id === p.id && item.due && p.due &&
      Date.parse(item.due) === Date.parse(p.due));
    return work && !work.done ? { chat, text: extensionMessage(work, Date.now()) } : undefined;
  }
  const wanted = kind === "new" || kind === "results" ? kind + ":" + p.id : job.dedup.slice(link.id.length + 1);
  const text = current.jobs.find((x) => x.key === wanted)?.text;
  if (kind === "results") {
    const work = s.work.find((w) => w.id === p.id && w.score === p.score);
    if (!work || !text) return;
    return { chat, text: await withResultLink(link.student_id, work, text) };
  }
  return { chat, text };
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
    let sentStyles: Run[] = [];
    try {
      const c = await config();
      const message = c.enabled ? await render(job, c.settings) : undefined;
      if (message?.text && message.chat) {
        attempted = true;
        sentText = limitText(message.text);
        sentStyles = ("styles" in message ? message.styles : undefined) ?? automaticStyles(sentText);
        const res = await bot("sendMessage", {
          chat_id: message.chat, text: sentText,
          ...(sentStyles.length ? { text_styles: sentStyles } : {}),
        });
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
          ...(sentText && !job.payload.verifyAdmin && { payload: { ...job.payload, sentText, sentStyles } }),
        })
        .eq("id", job.id)
        .eq("state", "sending"),
    );
    if (state === "sent" || job.dedup?.startsWith("chat:")) await notifyChat();
  }
}
export async function tick(event = false) {
  const now = Date.now(),
    c = await config();
  if (!live() || !c.enabled) return;
  await run(db().rpc("zalo_scan"));
  const reports = await db().rpc("zalo_admin_scan", {
    origin: process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, ""), event_only: event,
  });
  // The web release can precede the optional admin migration.
  if (reports.error && reports.error.code !== "PGRST202") {
    console.error("Zalo admin scan failed", reports.error.code);
  }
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
      .update({ last_run: iso(now), last_error: reports.error && reports.error.code !== "PGRST202" ? "Không tạo được báo cáo quản trị" : null })
      .eq("singleton", true),
  );
}
