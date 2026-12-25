// Run in isolation with @electric-sql/pglite 0.6.4 available on NODE_PATH. No network or LMS credentials.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("fs"),
  assert = require("node:assert/strict");
(async () => {
  const pg = new PGlite(),
    sql = (x) => pg.exec(x),
    q = async (x) => (await pg.query(x)).rows;
  await sql(
    "create role anon;create role authenticated;create role service_role;create table student_profiles(id uuid primary key,full_name text);create view zalo_active as select * from student_profiles; create table submissions(id uuid primary key,assignment_id uuid,score numeric,status text,student_name text,submitted_at timestamptz);",
  );
  await sql(
    fs
      .readFileSync("supabase/migrations/20261221000100_zalo_bot.sql", "utf8")
      .split("create index zalo_by_link")[0] + "commit;",
  );
  await sql(
    "create table students(id uuid primary key,name text);create table teaching_sessions(student_id uuid,teaching_date date,subject text);create table assignments(id uuid,title text,due_at timestamptz,is_hidden boolean);create table assignment_assignments(student_id uuid,assignment_id uuid);create table questions(assignment_id uuid,type text);create table schedule_registrations(student_id uuid,available_schedule_id uuid);create table available_schedules(id uuid,day_of_week int,shift_id uuid);create table shifts(id uuid,name text);",
  );
  const m = fs.readFileSync(
    "supabase/migrations/20261221001000_zalo_admin.sql",
    "utf8",
  );
  await sql(m);
  await sql(
    "update zalo_config set enabled=true;insert into student_profiles values(gen_random_uuid(),'Minh'),(gen_random_uuid(),'An');insert into students select gen_random_uuid(),full_name from student_profiles;",
  );
  let n = 0;
  const send = (msg) =>
    sql("select zalo_receive('" + ++n + "','abc','Anh','" + msg + "')");
  await send("/start");
  await send("admin");
  await send("XÁC NHẬN");
  assert.equal((await q("select state from zalo_admins"))[0].state, "pending");
  await sql(
    "update zalo_admins set state='approved',approved_at=now()-interval '2 days';insert into assignments values(gen_random_uuid(),'Đề A',now()+interval '2 days',false),(gen_random_uuid(),'Đề B',now()-interval '1 hour',false); insert into questions select id,'mcq' from assignments;insert into assignment_assignments select p.id,a.id from student_profiles p cross join assignments a; insert into submissions select gen_random_uuid(),id,8,'scored','Minh',now()-interval '2 hours' from assignments;insert into shifts values(gen_random_uuid(),'Ca 1'),(gen_random_uuid(),'Ca 2'),(gen_random_uuid(),'Ca 3');insert into available_schedules select gen_random_uuid(),extract(isodow from now() at time zone 'Asia/Ho_Chi_Minh')+1,id from shifts;insert into schedule_registrations select p.id,v.id from student_profiles p cross join available_schedules v where p.full_name='Minh'",
  );
  for (const h of [10, 16, 21, 23]) {
    const code = m
      .slice(
        m.indexOf("create function public.zalo_admin_scan"),
        m.indexOf("create or replace function public.zalo_receive"),
      )
      .replace("create function", "create or replace function")
      .replace("hr int:=extract(hour from local_now)", "hr int:=" + h)
      .replace("extract(day from today+1)=1", "true");
    await sql(code);
    await sql(
      "select zalo_admin_scan('https://test',false);select zalo_admin_scan('https://test',false);",
    );
    if (h === 10) await send("TOÁN");
  }
  await send("LÝ");
  await send("2L 99T");
  assert.equal((await q("select * from teaching_sessions")).length, 1);
  await send("2L 3T");
  const reports = await q(
    "select payload->>'category' k,payload->>'text' t from zalo_jobs where payload?'category'",
  );
  assert.equal(reports.filter((r) => r.k === "submission").length, 2);
  assert.equal(reports.filter((r) => r.k === "attendance").length, 3);
  assert.match(
    reports.find((r) => r.k === "expired").t,
    /Điểm TB: 8.00[\s\S]*Chưa nộp \(1\): An[\s\S]*tab=overview/,
  );
  assert.match(
    reports.find((r) => r.k === "daily").t,
    /Chưa nộp: An[\s\S]*Đã nộp: Minh/,
  );
  assert.match(
    reports.find((r) => r.k === "monthly").t,
    /Minh: 1[\s\S]*admin\/schedule/,
  );
  assert.equal((await q("select * from teaching_sessions")).length, 3);
  await send("2L 3T");
  assert.equal((await q("select * from teaching_sessions")).length, 3);
  assert.equal((await q("select * from zalo_attendance where done")).length, 3);
  assert.equal(
    (await q("select * from zalo_jobs where payload->>'category'='daily'"))
      .length,
    1,
  );
  await sql("update zalo_attendance set done=false where code=3");
  await send("3N");
  assert.equal((await q("select * from teaching_sessions")).length, 3);
  assert.equal(
    (await q("select * from zalo_attendance where not done")).length,
    0,
  );
  await pg.close();
  console.log("PASS admin linking, reports, deduplication and attendance");
})().catch((e) => {
  console.error(e.message, e.where, e.detail, e.position);
  process.exit(1);
});
