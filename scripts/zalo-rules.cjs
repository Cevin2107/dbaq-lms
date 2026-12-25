const assert = require("node:assert/strict");
const ts = require("typescript"),
  fs = require("fs");
function load(name, imports = {}) {
  const out = {};
  const code = ts.transpileModule(fs.readFileSync(name, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("exports", "require", code)(
    out,
    (id) => id === "./styles" ? rich : imports[id] || require(id),
  );
  return out;
}
const rich = load("src/lib/zalo/styles.ts");
const logic = load("src/lib/zalo/logic.ts");
const { plan, defaults, changes, limitText } = logic;
process.env.NEXT_PUBLIC_APP_URL = "https://example.test";
const now = Date.parse("2026-12-20T19:00:00+07:00");
const slot = { day: 8, start: "20:00", end: "21:00", name: "Ca tối" };
const work = {
  title: "Toán",
  subject: "Toán",
  id: "a",
  due: new Date(now + 86400000).toISOString(),
  done: false,
  score: null,
};
const data = { name: "An", slots: [slot], work: [work] };
const kinds = (t, cfg = {}, s = data) =>
  plan(s, { ...defaults, ...cfg }, t).jobs.map((j) => j.kind);
assert.deepEqual(kinds(now), ["daily", "new", "deadline", "lessonToday"]);
assert.ok(kinds(now, { daily: false }).includes("deadline"));
assert.ok(!kinds(now, { lesson: true, minutes: 60 }).includes("lesson"));
assert.ok(kinds(now + 3600000).includes("weekly"));
assert.match(
  plan(data, defaults, now + 3600000).jobs.find((j) => j.kind === "weekly")
    .text,
  /21\/12\/2026 – 27\/12\/2026/,
);
assert.deepEqual(
  kinds(now, {}, { ...data, slots: [], work: [{ ...work, done: true }] }),
  [],
);
assert.deepEqual(
  kinds(now, { empty: true }, { ...data, slots: [], work: [] }),
  ["daily"],
);
assert.ok(
  kinds(
    now,
    { results: true },
    { ...data, work: [{ ...work, score: 0, done: true }] },
  ).includes("results"),
);
assert.equal(changes([slot], [slot]), null);
assert.match(changes([slot], []), /CA ĐÃ BỎ/);
assert.match(changes([slot], [{ ...slot, day: 3 }]), /CA ĐÃ BỎ[\s\S]*CA ĐÃ THÊM[\s\S]*❗ Nếu em muốn đổi giờ học, ngày học thì nhắn trực tiếp cho anh Quân[\s\S]*08:30 thành 09:00/);
assert.ok(limitText("🙂".repeat(1500)).length <= 2000);
assert.match(plan(data, defaults, now).reply("lịch học"), /Ca tối/);
assert.match(plan(data, defaults, now).reply("bài tập"), /example.test/);
assert.match(plan(data, defaults, now).reminders.week, /Ca tối/);
assert.equal(plan(data, defaults, now + 3600000).reminders.week, null);
assert.equal(plan({ ...data, work: [{ ...work, done: true }] }, defaults, now).reminders.homework, null);
assert.match(plan(data, defaults, now).reminders.deadline, /Toán/);
assert.equal(logic.studentSettings(defaults, { daily: false }).daily, false);
assert.equal(logic.studentSettings(defaults, { results: true }).results, false);
assert.doesNotMatch(plan(data, defaults, now).reply("/help"), /\/stop|\/resume/);
const mixed = {
  ...data,
  slots: [],
  work: [
    work,
    { ...work, id: "no-due", title: "Không hạn", due: null },
    { ...work, id: "expired", title: "Bài cũ", due: new Date(now - 1).toISOString() },
    { ...work, id: "done", title: "Bài đã nộp", done: true },
  ],
};
const mixedPlan = plan(mixed, defaults, now);
assert.equal(mixedPlan.reply("/help"), mixedPlan.reply("/deadline"));
assert.match(mixedPlan.reply("/baitap"), /Không hạn/);
assert.doesNotMatch(mixedPlan.reply("/baitap"), /Bài cũ|Bài đã nộp/);
assert.doesNotMatch(mixedPlan.reply("/help"), /\/deadline/);
assert.match(mixedPlan.reply("/lichhoc"), /dbaq-lms\.vercel\.app\/register-schedule/);
assert.match(mixedPlan.reply("/thongke"), /1\/4/);
assert.deepEqual(mixedPlan.jobs.filter((job) => job.kind === "new").map((job) => job.key), ["new:a", "new:no-due"]);
assert.doesNotMatch(mixedPlan.jobs.find((job) => job.kind === "daily").text, /Bài cũ|Bài đã nộp/);
const longList = plan({
  ...data,
  work: [
    ...Array.from({ length: 11 }, (_, i) => ({ ...work, id: "d" + i, title: "D" + i })),
    ...Array.from({ length: 11 }, (_, i) => ({ ...work, id: "u" + i, title: "U" + i, due: null })),
  ],
}, defaults, now).reply("/baitap");
assert.match(longList, /0️⃣1️⃣ D0/);
assert.match(longList, /1️⃣1️⃣ U0/);
assert.doesNotMatch(longList, /D10|U10/);
assert.match(longList, /Em xem thêm tại https:\/\/dbaq-lms\.vercel\.app\/$/);
assert.ok(longList.length <= 2000);
assert.match(plan(data, defaults, now).reminders.nextWeek, /21\/12\/2026 – 27\/12\/2026/);
assert.match(plan(data, defaults, now).reminders.nextWeek, /27\/12\/2026 · Chủ nhật/);
assert.match(logic.weekSchedule([slot], now + 2 * 3600000, false), /20\/12\/2026 · Chủ nhật/);
const weeklyContact = /\n\n❗ Nếu em muốn đổi giờ học, ngày học[\s\S]*anh Quân để anh biết nhé!$/;
for (const template of ["week", "currentWeek", "nextWeek"]) {
  assert.match(plan(data, defaults, now).reminders[template], weeklyContact);
}
assert.match(plan(data, defaults, now + 3600000).jobs.find((job) => job.kind === "weekly").text, weeklyContact);
assert.doesNotMatch(logic.weekSchedule([], now, false), weeklyContact);
assert.ok(!kinds(now + 3600000).includes("progress"));
const withSubmissions = { ...mixed, work: [
  { ...work, recentSubmissions: [
    { at: "2026-12-19T03:00:00Z", score: 10 },
    { at: "2026-12-20T03:00:00Z", score: 9 },
  ] },
  { ...work, id: "scored", recentSubmissions: [{ at: "2026-12-18T03:00:00Z", score: 8 }] },
  { ...work, id: "unscored", recentSubmissions: [{ at: "2026-12-19T03:00:00Z", score: null }] },
  { ...work, id: "last-week", recentSubmissions: [{ at: "2026-12-13T03:00:00Z", score: 1 }] },
] };
const progress = plan(withSubmissions, { ...defaults, progress: true }, now + 3600000).jobs.find((job) => job.kind === "progress");
assert.match(progress.text, /đã làm 3 bài/);
assert.match(progress.text, /8,5\/10 \(2 bài có điểm\)/);
assert.match(progress.text, /phát huy/);
assert.match(logic.weeklyProgress({ ...data, work: [{ ...work, recentSubmissions: [{ at: new Date(now).toISOString(), score: 4 }] }] }, now), /cố gắng/);
assert.ok(!plan(withSubmissions, logic.studentSettings({ ...defaults, progress: true }, { progress: false }), now + 3600000)
  .jobs.some((job) => job.kind === "progress"));
assert.ok(!kinds(now + 3600000, { progress: true }, { ...data, work: [] }).includes("progress"));
assert.match(longList, /🔷 CÓ HẠN NỘP[\s\S]*🔷 KHÔNG CÓ HẠN NỘP/);
const newWorkText = mixedPlan.jobs.find((job) => job.key === "new:a").text;
assert.match(newWorkText, /BÀI TẬP MỚI[\s\S]*🔷 Toán\n📘 Môn: Toán/);
assert.match(newWorkText, /👉 Mở bài tập\nhttps:\/\/example\.test/);
const deadlineText = plan(data, { ...defaults, daily: false }, now).jobs.find((job) => job.kind === "deadline").text;
assert.match(deadlineText, /NHẮC HẠN NỘP[\s\S]*còn 24 giờ[\s\S]*🔷 Toán/);
const allDeadlines = plan({
  ...mixed,
  work: [{ ...work, title: "Hạn xa", due: new Date(now + 15 * 86400000).toISOString() }, ...mixed.work],
}, defaults, now).reminders.deadline;
assert.match(allDeadlines, /NHẮC HẠN NỘP[\s\S]*🔷 CÓ HẠN NỘP[\s\S]*0️⃣1️⃣ Toán[\s\S]*0️⃣2️⃣ Hạn xa/);
assert.doesNotMatch(allDeadlines, /Không hạn|Bài cũ|Bài đã nộp/);
const overdueWork = { ...work, due: new Date(now - 60_000).toISOString() };
const overdue = plan({ ...data, work: [overdueWork] }, defaults, now).jobs.find((job) => job.kind === "overdue");
assert.match(overdue.text, /hình phạt theo quy định của anh Quân[\s\S]*xin gia hạn/);
assert.ok(!kinds(now + 6 * 3600000, {}, { ...data, work: [overdueWork] }).includes("overdue"));
assert.ok(!kinds(now, {}, { ...data, work: [{ ...overdueWork, done: true }] }).includes("overdue"));
assert.match(logic.extensionMessage(work, now), /Hạn mới:[\s\S]*24 giờ/);
assert.equal(logic.extensionMessage({...work,done:true},now), undefined);
assert.equal(logic.extensionMessage(overdueWork, now), undefined);
const reminderSettings = { ...defaults, hours: "24,6,1" };
const nearDue = { ...data, work: [{ ...work, due: new Date(now + 3600000).toISOString() }] };
const deadlines = (time, student = nearDue) => plan(student, reminderSettings, time).jobs.filter((job) => job.kind === "deadline");
for (const hours of [24, 6, 1]) {
  const threshold = now + (1 - hours) * 3600000;
  assert.equal(deadlines(threshold - 1).length, 0);
  assert.equal(deadlines(threshold)[0].key.split(":").at(-1), String(hours));
}
assert.match(deadlines(now + 4 * 60000)[0].text, /56 phút/);
assert.equal(deadlines(now + 3600000).length, 0);
assert.equal(deadlines(now, { ...nearDue, work: [{ ...nearDue.work[0], done: true }] }).length, 0);
const tomorrowStudent = { ...data, slots: [
  { day: 2, start: "08:00", end: "09:00", name: "Ca 1" },
  { day: 2, start: "14:00", end: "15:00", name: "Ca 2" },
  { day: 2, start: "20:00", end: "21:00", name: "Ca 3" },
] };
const reminderTime = Date.parse("2026-12-20T21:30:00+07:00");
const todayJobs = (at, student = tomorrowStudent, cfg = defaults) =>
  plan(student, cfg, at).jobs.filter(job => job.kind === "lessonToday");
for (const [time, period] of [["07:30", "sáng"], ["11:30", "chiều"], ["18:30", "tối"]]) {
  const at = Date.parse("2026-12-21T" + time + ":00+07:00");
  assert.equal(todayJobs(at - 1).length, 0);
  const jobs = todayJobs(at);
  assert.equal(jobs.length, 1);
  assert.ok(jobs[0].text.includes("buổi " + period));
  assert.doesNotMatch(jobs[0].text, /\d{1,2}[:/]\d{2}/);
  assert.equal(todayJobs(at + 300000)[0].key, jobs[0].key);
  assert.equal(todayJobs(at + 3600000).length, 0);
  assert.equal(todayJobs(at + 86400000).length, 0);
  assert.equal(todayJobs(at, tomorrowStudent, logic.studentSettings(defaults, {lessonToday:false})).length, 0);
  assert.equal(todayJobs(at, {...tomorrowStudent, slots: tomorrowStudent.slots.flatMap(s=>[s,s])}).length, 1);
}
assert.equal(todayJobs(Date.parse("2026-12-21T08:00:00+07:00")).length, 0);
const tomorrowReminders = (time, cfg = defaults, student = tomorrowStudent) =>
  plan(student, cfg, time).jobs.filter((job) => job.kind === "lessonTomorrow");
assert.equal(tomorrowReminders(reminderTime - 1).length, 0);
assert.equal(tomorrowReminders(reminderTime).length, 1);
assert.equal(tomorrowReminders(reminderTime)[0].key, "lessonTomorrow:2026-12-21");
assert.equal(tomorrowReminders(reminderTime + 1000)[0].key, tomorrowReminders(reminderTime)[0].key);
assert.match(tomorrowReminders(reminderTime)[0].text, /anh Quân vào ca sáng, ca chiều, ca tối/);
assert.match(tomorrowReminders(reminderTime)[0].text, /trước buổi học nhé!\n\n❗ Nếu em muốn đổi giờ học, ngày học[\s\S]*08:30 thành 09:00/);
assert.match(tomorrowReminders(reminderTime)[0].text, /21\/12\/2026 · Thứ 2/);
assert.equal(tomorrowReminders(reminderTime + 4 * 3600000).length, 0);
assert.equal(tomorrowReminders(reminderTime, { ...defaults, lessonTomorrow: false }).length, 0);
assert.equal(tomorrowReminders(reminderTime, defaults, data).length, 0);
assert.doesNotMatch(logic.weekSchedule(tomorrowStudent.slots, reminderTime, true), /Ca [123]/);
assert.match(changes([], tomorrowStudent.slots), /Ca sáng[\s\S]*Ca chiều[\s\S]*Ca tối/);
const styledPlan = plan(tomorrowStudent, defaults, reminderTime);
for (const text of [...styledPlan.jobs.map(job=>job.text), ...Object.values(styledPlan.reminders), styledPlan.reply("/help")]) {
  if (!text) continue;
  const runs = rich.automaticStyles(text);
  assert.ok(runs.length && rich.validStyles(text, runs));
  assert.deepEqual(rich.compress(rich.marks(text, runs)), runs);
}
for (const [line, color] of [["Hạn hôm nay · 19:00","c_db342e"],["🕒 Hạn mới: 21:00","c_f27806"],["⭐ Điểm trung bình: 8,5/10","c_15a85f"]]) {
  assert.ok(rich.automaticStyles(line).some(r=>r.st.includes(color)));
}
assert.deepEqual(rich.automaticStyles("https://example.test/assignments/a/start"), []);
const server = load("src/lib/zalo/server.ts", {
  "@/lib/supabaseAdmin": {},
  "./logic": logic,
});
assert.ok(!server.secret("wrong", "long-password"));
assert.ok(server.secret("long-password", "long-password"));
assert.ok(!server.secret(null, undefined));
process.env.VERCEL_ENV = "preview";
process.env.ZALO_LIVE = "true";
process.env.ZALO_BOT_TOKEN = "dummy";
assert.equal(server.live(), false);
(async () => {
  await assert.rejects(server.bot("sendMessage", {}));
  global.fetch = async () =>
    new Response(JSON.stringify({ ok: false, error_code: 429 }));
  assert.equal((await server.bot("getMe")).code, 429);
  global.fetch = async () => {
    throw Error("timeout");
  };
  assert.equal((await server.bot("getMe")).code, -1);
  // No external network: inject a fake Supabase client and stub the Bot API.
  process.env.VERCEL_ENV = "production";
  process.env.ZALO_WEBHOOK_SECRET = "local-secret";
  const link = { id: "l", state: "approved", student_id: "s", chat_id: "c" };
  const job = {
    id: "j",
    link_id: "l",
    kind: "reply",
    payload: { cmd: "/baitap" },
    attempts: 1,
  };
  const settings = { enabled: true, settings: defaults };
  let writes = 0,
    last,
    requests = 0;
  const attempt = { assignment_id: "a", submitted_at: "2026-12-20", status: "scored", score: 0 };
  const owner = { submission_id: "latest", submitted_at: attempt.submitted_at, submissions: attempt };
  let broadcasts=0;
  const fake = {
    channel(){return {httpSend:async(event,data)=>{
      assert.equal(event,"changed");assert.deepEqual(data,{});broadcasts++;return {success:true};
    }}},
    rpc(method) {
      if (method === "zalo_receive") writes++;
      return Promise.resolve({ data: method === "zalo_claim" ? [job] : data });
    },
    from(table) {
      return {
        select() {
          return this;
        },
        order() { return this; },
        limit() { return this; },
        eq() {
          return this;
        },
        single() {
          return { data: settings };
        },
        maybeSingle() {
          return { data: table === "zalo_owners" ? owner : table === "zalo_jobs" ? job : link };
        },
        update(patch) {
          if (table === "zalo_jobs") last = patch;
          else Object.assign(settings, patch);
          return this;
        },
      };
    },
  };
  const srv = load("src/lib/zalo/server.ts", {
    "@/lib/supabaseAdmin": { createSupabaseAdmin: () => fake },
    "./logic": logic,
  });
  const hook = load("src/app/api/zalo/webhook/route.ts", {
    "@/lib/zalo/server": srv,
    "@/lib/calendarActions": {runApprovedCalendarAction:async()=>{}},
    "next/server": { after: () => {} },
  });
  const request = (chat_type) =>
    new Request("https://example.test/api/zalo/webhook", {
      method: "POST",
      headers: { "X-Bot-Api-Secret-Token": "local-secret" },
      body: JSON.stringify({
        event_name: "message.text.received",
        message: {
          message_id: "xyz",
          text: "/start",
          chat: { id: "c", chat_type },
          from: { is_bot: false, display_name: "An" },
        },
      }),
    });
  await hook.POST(request("GROUP"));
  assert.equal(writes, 0);
  await hook.POST(request("PRIVATE"));
  assert.equal(writes, 1);
  for (const [code, state] of [
    [0, "sent"],
    [503, "retry"],
    [422, "failed"],
    [-1, "unknown"],
    [429, "failed"],
  ]) {
    global.fetch = async (url, options) => {
      requests++;
      assert.equal(JSON.parse(options.body).chat_id, "c");
      if (code === -1) throw Error("timeout");
      return Response.json({ ok: !code, error_code: code });
    };
    await srv.drain(1);
    assert.equal(last.state, state);
  }
  assert.ok(settings.blocked_until);
  job.kind = "manual";
  job.payload = { text: "hello" };
  link.opted_out = true;
  await srv.drain(1);
  assert.equal(last.state, "skipped");
  link.state = "revoked";
  job.kind = "reply";
  await srv.drain(1);
  assert.equal(last.state, "skipped");
  assert.equal(requests, 5);
  link.state = "approved";
  link.opted_out = false;
  settings.settings = { ...defaults, results: true };
  job.kind = "results";
  job.payload = { id: "a", score: 0 };
  work.score = 0;
  work.done = true;
  job.kind="extension";
  job.payload={id:work.id,due:work.due};
  await srv.drain(1);
  assert.equal(last.state,"skipped");
  assert.equal(requests,5);
  job.kind="results";
  job.payload={id:"a",score:0};
  let delivered, styles;
  global.fetch = async (_, options) => {
    delivered = JSON.parse(options.body).text;
    styles = JSON.parse(options.body).text_styles;
    return Response.json({ ok: true });
  };
  await srv.drain(1);
  assert.equal(last.state, "sent");
  assert.ok(delivered.endsWith("https://example.test/assignments/a/result?sid=latest"));
  assert.ok(rich.validStyles(delivered, styles));
  assert.ok(styles.some(r => r.st.includes("c_db342e") && delivered.slice(r.start, r.start + r.len) === "0/10"));
  assert.deepEqual(styles, last.payload.sentStyles);
  owner.submission_id = "retake";
  assert.ok((await srv.resendContent(job.id, settings.settings)).text.endsWith("?sid=retake"));
  attempt.submitted_at = "2026-12-21";
  await srv.drain(1);
  assert.equal(last.state, "skipped");
  work.score = null;
  assert.equal((await srv.resendContent(job.id, settings.settings)).text, null);
  job.kind = "manual";
  job.payload = {text: "📚 Toán", styles: [{start:3, len:4, st:["b","i"]}]};
  assert.ok(rich.validStyles(job.payload.text, job.payload.styles));
  assert.ok(!rich.validStyles(job.payload.text, [{start:1,len:1,st:["b"]}]));
  assert.ok(!rich.validStyles("abc", [{start:0,len:4,st:["b"]}]));
  assert.ok(!rich.validStyles("abc", [{start:0,len:2,st:["invalid"]}]));
  await srv.drain(1);
  assert.deepEqual(styles, job.payload.styles);
  assert.deepEqual((await srv.resendContent(job.id, settings.settings)).styles, styles);
  assert.ok(broadcasts>0);
  // Exercise direct chat authorization and recipient binding without contacting Zalo.
  let authorized=false;
  const inserted=new Map();
  const thread={chat_id:"c",link_id:"l",is_admin:false};
  const route=load("src/app/api/admin/zalo/chat/route.ts",{
    "@/lib/adminAuth":{checkAdminAuth:async()=>authorized},
    "@/lib/zalo/server":{...srv, db:()=>({from(table){
      return {select(){return this},eq(){return this},gte(){return this},
        limit(){return {data:[{event_id:"1"}]}},
        maybeSingle(){return {data:table==="zalo_threads"?thread:link}},
        upsert(row,options){
          assert.equal(options.ignoreDuplicates,true);
          if(!inserted.has(row.dedup))inserted.set(row.dedup,row);
          return {data:null};
        }};
    }})},
    "next/server":{after:()=>{}},
  });
  const body={chat:"c",linkId:"l",admin:false,text:" Chào em! ",batch:crypto.randomUUID()};
  const post=(patch={})=>route.POST(new Request("https://example.test/api/admin/zalo/chat",
    {method:"POST",body:JSON.stringify({...body,...patch})}));
  assert.equal((await post()).status,401);
  authorized=true;
  assert.equal((await post({text:"  "})).status,400);
  assert.equal((await post({text:"x".repeat(2001)})).status,400);
  assert.equal((await post({linkId:"wrong"})).status,409);
  link.opted_out=true;
  assert.equal((await post()).status,409);
  link.opted_out=false;
  assert.equal((await post()).status,202);
  assert.equal((await post()).status,202);
  assert.equal(inserted.size,1);
  const saved=Array.from(inserted.values())[0];
  assert.deepEqual([saved.chat_id,saved.link_id,saved.payload.text],["c","l","Chào em!"]);
  thread.link_id=null;
  assert.equal((await post({linkId:null,batch:crypto.randomUUID()})).status,202);
  assert.equal(Array.from(inserted.values())[1].kind,"public");
  console.log("PASS Zalo rules, webhook, delivery and retries");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
