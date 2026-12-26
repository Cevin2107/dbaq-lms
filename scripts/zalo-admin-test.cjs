// Run in isolation with @electric-sql/pglite 0.6.4 available on NODE_PATH. No network or LMS credentials.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("fs"),
  assert = require("node:assert/strict");
(async () => {
  const pg = new PGlite(),
    sql = (x) => pg.exec(x),
    q = async (x) => (await pg.query(x)).rows;
  const schema = fs.readFileSync("supabase/schema.sql", "utf8");
  const m = schema.slice(schema.indexOf("-- BEGIN ZALO_REPORTS_AND_LINKING"), schema.indexOf("-- END ZALO_REPORTS_AND_LINKING"));
  await sql(
    "create role anon;create role authenticated;create role service_role;create table student_profiles(id uuid primary key,full_name text);create view zalo_active as select * from student_profiles; create table submissions(id uuid primary key,assignment_id uuid,score numeric,status text,student_name text,submitted_at timestamptz,duration_seconds integer);",
  );
  await sql(schema.slice(schema.indexOf("create table public.zalo_config"), schema.indexOf("create index zalo_by_link")));
  await sql(
    "create table students(id uuid primary key,name text,salary_per_session integer);create table teaching_sessions(student_id uuid,teaching_date date,subject text);create table assignments(id uuid,title text,due_at timestamptz,is_hidden boolean);create table assignment_assignments(student_id uuid,assignment_id uuid);create table questions(assignment_id uuid,type text);create table schedule_registrations(student_id uuid,available_schedule_id uuid);create table available_schedules(id uuid,day_of_week int,shift_id uuid);create table shifts(id uuid,name text);",
  );
  await sql(schema.slice(schema.indexOf("create table public.zalo_admins"),schema.indexOf("-- BEGIN ZALO_REPORTS_AND_LINKING")));
  await sql("create table zalo_events(id bigint primary key);alter table teaching_sessions add column id uuid default gen_random_uuid();");
  await sql(schema.slice(schema.indexOf("-- BEGIN LMS_SYNC_STATE"), schema.indexOf("-- END LMS_SYNC_STATE")));
  await sql(m);
  await sql(
    "update zalo_config set enabled=true;insert into student_profiles values(gen_random_uuid(),'Minh'),(gen_random_uuid(),'An');insert into students select gen_random_uuid(),full_name,200000 from student_profiles;",
  );
  let n = 0;
  const send = (msg) =>
    sql("select zalo_receive('" + ++n + "','abc','Anh','" + msg + "')");
  await send("/start");
  await send("admin");
  await send("XÁC NHẬN");
  assert.equal((await q("select state from zalo_admins"))[0].state, "pending");
  await sql(
    "update zalo_admins set state='approved',approved_at=now()-interval '2 days';insert into assignments values(gen_random_uuid(),'Đề A',now()+interval '2 days',false),(gen_random_uuid(),'Đề B',now()-interval '1 hour',false); insert into questions select id,'mcq' from assignments;insert into assignment_assignments select p.id,a.id from student_profiles p cross join assignments a; insert into submissions select gen_random_uuid(),id,8,'scored','Minh',now()-interval '2 hours',125 from assignments;insert into shifts values(gen_random_uuid(),'Ca 1'),(gen_random_uuid(),'Ca 2'),(gen_random_uuid(),'Ca 3');insert into available_schedules select gen_random_uuid(),extract(isodow from now() at time zone 'Asia/Ho_Chi_Minh')+1,id from shifts;insert into schedule_registrations select p.id,v.id from student_profiles p cross join available_schedules v where p.full_name='Minh'",
  );
  for (const h of [10, 16, 21, 23]) {
    const code = m
      .slice(
        m.indexOf("create or replace function public.zalo_admin_scan"),
        m.indexOf("create or replace function public.zalo_receive"),
      )

      .replace("hr int:=extract(hour from local_now)", "hr int:=" + h)
      .replace("extract(day from today+1)=1", "true").replace("extract(day from today)=1","true");
    await sql(code);
    await sql(
      "select zalo_admin_scan('https://test',false);select zalo_admin_scan('https://test',false);",
    );
    if (h === 10) await send("TOÁN");
  }
  const prompts = await q(
    "select payload->>'text' t from zalo_jobs where payload->>'category'='attendance' order by created_at",
  );
  assert.match(prompts[0].t, /Anh Quân.*Minh.*\n\nTOÁN · LÝ · NGHỈ/);
  assert.match(prompts[2].t, /#2 .*Chiều[\s\S]*#3 .*Tối[\s\S]*2T 3L/);
  await send("LÝ");
  await send("2L 99T");
  assert.equal((await q("select * from teaching_sessions")).length, 1);
  await send("2L 3T");
  const reports = await q(
    "select payload->>'category' k,payload->>'text' t from zalo_jobs where payload?'category'",
  );
  assert.equal(reports.filter(r=>r.k==="webAttendance").length,0);
  assert.equal(reports.filter(r=>r.k==="sync").length,1);
  assert.equal(reports.filter((r) => r.k === "submission").length, 2);
  assert.match(
    reports.find((r) => r.k === "submission").t,
    /2 phút 5 giây[\s\S]*tab=students&sid=[\da-f-]{36}/,
  );
  assert.match(
    reports.find((r) => r.k === "daily").t,
    /1 bài · Còn thiếu 1 lượt nộp[\s\S]*1\/2 lượt \(50.0%\)/,
  );
  assert.match(
    reports.find((r) => r.k === "monthly").t,
    /Minh: 1 buổi · 200.000 đ[\s\S]*Học phí dự kiến: 200.000 đ/,
  );
  assert.ok(reports.some((r) => r.k === "reply" && r.t.includes(": 3 buổi")));
  await sql(
    "insert into assignments values(gen_random_uuid(),'Đề C',now()-interval '30 minutes',false);insert into questions select id,'mcq' from assignments where title='Đề C';insert into assignment_assignments select p.id,a.id from student_profiles p cross join assignments a where a.title='Đề C' and p.full_name='Minh';insert into submissions select gen_random_uuid(),id,10,'scored','Minh',now()-interval '45 minutes',30 from assignments where title='Đề C';select zalo_admin_scan('https://test',false)",
  );
  const complete = (
    await q(
      "select payload->>'text' t from zalo_jobs where payload->>'category'='expired' and payload->>'text' like '%Đề C%'",
    )
  )[0];
  assert.doesNotMatch(complete.t, /gia hạn|tab=overview/);
  await sql(
    "insert into student_profiles values(gen_random_uuid(),'Hà My'),(gen_random_uuid(),'An')",
  );
  const student = async (msg) => {
    await pg.query("select zalo_receive($1,'stu','My',$2)", [String(++n), msg]);
    return (
      await q(
        "select payload->>'text' t from zalo_jobs where dedup='reply:" +
          n +
          "'",
      )
    )[0].t;
  };
  await student("/start");
  assert.match(await student("An"), /trùng họ tên/);
  await student("XÁC NHẬN");
  assert.equal((await q("select * from zalo_links")).length, 0);
  assert.match(await student(" HÀ   my "), /Em là Hà My đúng không/);
  await student("XÁC NHẬN");
  assert.equal(
    (await q("select * from zalo_links where state='pending'")).length,
    1,
  );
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
  await send("NGHỈ");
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
