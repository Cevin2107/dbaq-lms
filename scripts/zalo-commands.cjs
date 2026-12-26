const { PGlite } = require("@electric-sql/pglite");
const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");
const assert = require("node:assert/strict");
const db = new PGlite({ extensions: { pgcrypto } });
const id = (n) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const one = async (sql) => (await db.query(sql)).rows[0];
let seq = 0;
async function say(msg) {
  await db.exec("update zalo_dialogs set hits=0");
  await db.query("select zalo_receive($1,'admin','Test',$2)", [
    String(++seq),
    msg,
  ]);
  return (
    await one(
      "select payload->>'text' t from zalo_jobs where dedup like 'admin:%:reply:" +
        seq +
        ":0'",
    )
  ).t;
}
async function apply(msg) {
  const prompt = await say(msg);
  assert.match(prompt, /XÁC NHẬN/, msg + " " + prompt);
  const result = await say(prompt.match(/XÁC NHẬN(?: [a-f0-9]{6})?/)[0]);
  assert.match(result, /✅|Đang xử lý/, msg + " " + result);
}
(async () => {
  await require("./zalo-fixture.cjs")(db, id);
  const schema = require("node:fs").readFileSync("supabase/schema.sql", "utf8");
  await db.exec(
    "begin;" +
      schema.slice(
        schema.indexOf("-- BEGIN ZALO_REPORTS_AND_LINKING"),
        schema.indexOf("-- END ZALO_REPORTS_AND_LINKING"),
      ) +
      "commit;",
  );
  await db.exec(
    "update student_profiles set full_name='Hà' where id='" +
      id(2) +
      "';insert into zalo_admins(chat_id,display_name,state,approved_at) values('admin','Admin','approved',now());insert into students(name) values('An Minh');insert into assignments(title,grade,subject,total_score) values('Đề A','10','Toán',10);insert into shifts(name,start_time,end_time) values('Ca 1','07:00','09:00');insert into zalo_links(chat_id,display_name,student_id) values('other','An','" +
      id(1) +
      "')",
  );
  await db.exec(
    "insert into teaching_sessions(student_id,subject,teaching_date) select id,'Toan',current_date from students where name='An Minh'",
  );
  assert.match(
    (
      await one(
        "select payload->>'text' t from zalo_jobs where payload->>'category'='webAttendance'",
      )
    ).t,
    /An Minh/,
  );
  await assert.rejects(db.exec("set role anon; select zalo_claim_calendar()"));
  await db.exec("reset role");
  for (const cmd of [
    "01",
    "02",
    "03",
    "04",
    "05",
    "06",
    "07",
    "08",
    "09",
    "10",
    "11",
    "12",
    "13",
    "14",
    "15",
    "/lenh",
    "/hoso An Minh",
    "/lichsuday",
    "/nhatky",
    "/chuadong",
    "/hangdoi",
    "/thongkebai Đề A",
  ])
    assert.ok(await say(cmd));
  const menu = await say("/menu");
  assert.equal(menu.match(/^\d{2} · /gm).length, 15);
  for (let i=1;i<=9;i++) assert.equal(await say(String(i)),await say("0"+i));
  for (let i=1;i<=5;i++) assert.match(await say("/lenh "+i),/^📋|^📚|^📅/);
  assert.match(await say("5"), /\/giaobai Đề A \| Lớp 11/);
  assert.match(await say("13"), /\/guitin An Minh/);
  assert.match(await say("14"), /Chờ duyệt/);
  assert.match(await say("15"), /Còn 50 lượt/);
  assert.match(await say("/doica"),/2 Ca 1 \| 3 Ca 2/);
  assert.match(await say("/hoso Sai tên"),/\/hocsinh/);
  await apply("/duyet An Minh");
  assert.doesNotMatch(await say("/nhatky"),/\bdone\b|\/duyet/);
  assert.doesNotMatch(await say("/lienket"),/\bapproved\b/);
  await apply("/xeplop An Minh | 11");
  await apply("Giao bài Đề A cho lớp 11");
  await apply("/giaobai de a | An Minh, Hà");
  assert.equal(
    (await one("select count(*) n from assignment_assignments")).n,
    2,
  );
  await apply("Gia hạn bài Đề A đến 22h ngày mai");
  await apply("/guitin tất cả | Chào em!");
  await say("/hoso An Minh");
  await apply("Nhắc em ấy đi");
  await apply("/nhacbai An Minh");
  await apply("/anbai Đề A");
  await apply("/hoantac");
  assert.equal(
    (await one("select is_hidden from assignments")).is_hidden,
    false,
  );
  await apply("/hienbai Đề A");
  await apply("/thubai Đề A | Hà");
  await apply("/dadong An Minh | 100000");
  await apply("/hoantac");
  await apply("/suagia An Minh | 250000");
  assert.equal((await one("select session_fee from teaching_sessions")).session_fee, 200000);
  await db.exec("insert into teaching_sessions(student_id,subject,teaching_date) select id,'Ly',current_date from students where name='An Minh'");
  assert.match(await say("/hocphi An Minh"), /450\.000/);
  await apply("/moca 2 | Ca 1");
  await apply("/themca An Minh | 2 Ca 1");
  await apply("/dongbo");
  assert.equal(
    (await one("select count(*) n from zalo_claim_calendar()")).n,
    1,
  );
  assert.equal(
    (await one("select count(*) n from zalo_claim_calendar()")).n,
    1,
  );
  assert.equal(
    (await one("select count(*) n from zalo_claim_calendar()")).n,
    0,
  );
  await apply("/dongca 2 | Ca 1");
  await db.exec(
    "insert into submissions(assignment_id,student_name) select id,'An Minh' from assignments",
  );
  await apply("/suadiem Đề A | An Minh | 8.5");
  await db.exec(
    "insert into zalo_owners select id,'" +
      id(1) +
      "',submitted_at from submissions",
  );
  await db.exec(`update zalo_config set settings='{"results":true}'; insert into questions(assignment_id,type,content,"order",points) select id,'mcq','test',1,1 from assignments;`);
  await db.exec("insert into answers(submission_id,question_id) select s.id,q.id from submissions s join questions q using(assignment_id)");
  const regrade = async () => (await one("select save_submission_regrade(submission_id,jsonb_build_array(jsonb_build_object('questionId',question_id,'pointsAwarded',0.7,'isCorrect',false))) r from answers")).r;
  const result = await regrade();
  assert.equal(result.newScore, 8.5);
  assert.equal(result.calculatedScore, 7);
  assert.equal(result.overridden, true);
  await apply("/guiketqua An Minh | Đề A");
  assert.equal((await one("select payload->>'score' s from zalo_jobs where kind='results'")).s,"8.5");
  await apply("/suadiem Đề A | An Minh | tự động");
  assert.equal(Number((await one("select score from submissions")).score),7);
  assert.equal((await regrade()).overridden,false);
  await apply("/chamdiem Đề A | An Minh | 0");
  assert.equal((await regrade()).newScore,0);
  await db.exec("update submissions set submitted_at=now()");
  assert.equal((await regrade()).newScore,7);
  await say("/anbai Đề A");
  await db.exec(
    "update zalo_actions set created_at=now()-interval '6 minutes' where status='preview'",
  );
  assert.match(await say("XÁC NHẬN"), /Đã hủy/);
  await say("/anbai Đề A");
  assert.match(await say("HỦY"), /Đã hủy/);
  await db.exec(
    "insert into assignments(title,subject,grade) values('Đề B','Toán','10')",
  );
  await apply("/giaobai Đề A; Đề B | Hà");
  await apply("/giahan Đề A; Đề B | 25/12/2099 22:00");
  await apply("/suabai Đề A | phút | 45");
  assert.equal(
    (await one("select count(*) n from assignments where due_at>'2099-01-01'"))
      .n,
    2,
  );
  await say("/anbai Đề A");
  await db.exec("update assignments set title='B'");
  assert.match(await say("XÁC NHẬN"), /thay đổi/);
  assert.match(await say("XÁC NHẬN"), /Không có/);
  await db.exec(
    "insert into zalo_jobs(chat_id,dedup,kind,state) select chat_id,'admin:'||id||':sync:'||to_char(now() at time zone 'Asia/Ho_Chi_Minh','YYYY-MM')||':0','public','sent' from zalo_admins",
  );
  const month = (
    await one(
      "select to_char(now() at time zone 'Asia/Ho_Chi_Minh','MM/YYYY') m",
    )
  ).m;
  await db.exec(
    "update zalo_actions set status='failed' where action='dongbo'",
  );
  await db.exec("insert into zalo_jobs(chat_id,dedup,kind,state) select chat_id,'admin:'||id||':sync:'||to_char(now() at time zone 'Asia/Ho_Chi_Minh','YYYY-MM')||':1','public','retry' from zalo_admins");
  await db.exec("insert into calendar_sync_months(period) select to_char(now() at time zone 'Asia/Ho_Chi_Minh','YYYY-MM')");
  assert.equal((await one("select state from zalo_jobs where dedup like 'admin:%:sync:%:1'")).state, "skipped");
  assert.match(await say("ĐỒNG BỘ " + month), /đã đồng bộ/);
  await db.exec("delete from calendar_sync_months");
  assert.match(await say("ĐỒNG BỘ " + month), /Đang đồng bộ/);
  assert.match(await say("ĐỒNG BỘ " + month), /đã có/);
  await db.exec("update zalo_admins set preferences='{\"commands\":false}'");
  assert.match(await say("/dongbo"), /tắt/);
  await db.close();
  console.log("PASS Zalo commands");
})().catch((e) => {
  console.error(e.message, e.where, e.detail, e.position);
  process.exit(1);
});
