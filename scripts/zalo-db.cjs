// Run against an isolated in-memory PostgreSQL. No project credentials.
const { PGlite } = require(process.cwd() + "/node_modules/.ztest/node_modules/@electric-sql/pglite");
const assert = require("node:assert/strict"),
  fs = require("fs");
const db = new PGlite();
const one = async (sql) => (await db.query(sql)).rows[0];
const id = (i) => "11111111-1111-4111-8111-" + String(i).padStart(12, "0");
(async () => {
  await require("./zalo-fixture.cjs")(db,id);
  await db.exec(fs.readFileSync("supabase/migrations/20261221000200_zalo_claim_scope.sql", "utf8"));
  const receive = (i, msg, c = "chat") => db.query("select zalo_receive($1,$2,'An',$3)", [String(i), c, msg]);
  for (const [i, msg] of ["hello", "An Minh", "1", "xác nhận", "/diem"].entries()) await receive(i, msg);
  await receive(4, "/diem");
  assert.equal((await one("select count(*) n from zalo_links")).n, 1);
  assert.equal((await one("select count(*) n from zalo_jobs where kind='public'")).n, 5);
  await db.exec(fs.readFileSync("supabase/migrations/20261221000300_zalo_approval_permissions.sql", "utf8"));
  await db.exec(fs.readFileSync("supabase/migrations/20261221000400_zalo_student_notifications.sql", "utf8"));
  await db.exec(fs.readFileSync("supabase/migrations/20261221000500_zalo_friendly_dialog.sql", "utf8"));
  await db.exec(fs.readFileSync("supabase/migrations/20261221000900_zalo_tutor_wording.sql", "utf8"));
  await receive(5, "/help");
  assert.match((await one("select payload->>'text' as text from zalo_jobs where dedup='reply:5'")).text, /anh Quân duyệt/);
  await db.exec("alter role service_role bypassrls");
  await db.exec("set role service_role;update zalo_links set state='approved' where state='pending';reset role");
  assert.equal((await one("select state from zalo_links")).state, "approved");
  await assert.rejects(
    db.exec(
      `insert into zalo_links(chat_id,display_name,student_id,state) values('other','Other','${id(1)}','approved')`,
    ),
  );
  await db.exec(`insert into assignments(id,title,subject,grade) values('${id(3)}','Test','Toán','10');
insert into assignment_assignments(assignment_id,student_id) values('${id(3)}','${id(1)}');
select zalo_scan();`);
  const count = async (k) => (await one("select count(*) n from zalo_jobs where kind='" + k + "'")).n;
  assert.equal(await count("new"), 0);
  await db.exec(`insert into questions(assignment_id,type,content,"order",points) values('${id(3)}','mcq','test',1,1);
select zalo_scan();select zalo_scan();
insert into submissions(id,assignment_id,student_name,score,status) values('${id(4)}','${id(3)}','An Minh',8,'scored');`);
  assert.equal(await count("new"), 1);
  const snapshot = async () => (await one(`select zalo_snapshot('${id(1)}') s`)).s;
  assert.equal((await snapshot()).work[0].score, null);
  await db.exec(`insert into zalo_owners select id,'${id(1)}',submitted_at from submissions;select zalo_scan();
insert into shifts(id,name,start_time,end_time) values('${id(5)}','Ca 1','07:00','09:00');
insert into available_schedules(id,day_of_week,shift_id) values('${id(6)}',2,'${id(5)}');
insert into schedule_registrations(available_schedule_id,student_id) values('${id(6)}','${id(1)}');
select zalo_scan(); select zalo_scan();`);
  assert.equal(await count("results"), 1);
  assert.equal(await count("changes"), 1);
  assert.equal((await snapshot()).work[0].score, 8);
  await db.exec(fs.readFileSync("supabase/migrations/20261221000800_zalo_weekly_submissions.sql", "utf8"));
  assert.equal((await snapshot()).work[0].recentSubmissions[0].score, 8);
  await db.exec("update assignments set hide_score=true;delete from schedule_registrations;select zalo_scan()");
  assert.equal((await snapshot()).work[0].score, null);
  assert.equal((await snapshot()).work[0].recentSubmissions[0].score, null);
  assert.equal(await count("changes"), 2);
  await receive(8, "/stop");
  assert.equal((await one("select opted_out from zalo_links")).opted_out, false);
  await db.exec("update zalo_links set paused=true where state='approved'");
  await receive(9, "/resume");
  assert.equal((await one("select paused from zalo_links")).paused, true);
  await db.exec(`update zalo_links set paused=false,notifications='{"changes":false}' where state='approved';
insert into schedule_registrations(available_schedule_id,student_id) values('${id(6)}','${id(1)}');
select zalo_scan();`);
  assert.equal(await count("changes"), 2);
  assert.ok(await one("select * from zalo_claim()"));
  assert.equal(await one("select * from zalo_claim()"), undefined);
  await db.exec(fs.readFileSync("supabase/migrations/20261221000600_zalo_schedule_followup.sql", "utf8"));
  await db.exec("set role service_role;update zalo_jobs set state='sent' where id=(select id from zalo_jobs where kind='changes' limit 1);reset role");
  assert.equal(await count("changes_week"), 1);
  await db.exec(fs.readFileSync("supabase/migrations/20261221000700_zalo_deadline_extensions.sql", "utf8"));
  await db.exec(`update assignments set due_at=now()+interval '1 day' where id='${id(3)}';
select zalo_scan();
update assignments set due_at=now()+interval '2 days' where id='${id(3)}';
select zalo_scan();`);
  assert.equal(await count("extension"), 0);
  await db.exec("delete from submissions; select zalo_scan();");
  await db.exec(`update assignments set due_at=now()+interval '3 days' where id='${id(3)}';
select zalo_scan(); select zalo_scan();
update assignments set due_at=now()+interval '2 days' where id='${id(3)}';
select zalo_scan();`);
  assert.equal(await count("extension"), 1);
  await db.exec(`update zalo_links set notifications=notifications||'{"extension":false}' where state='approved';
update assignments set due_at=now()+interval '4 days' where id='${id(3)}'; select zalo_scan();`);
  assert.equal(await count("extension"), 1);
  await db.exec("set role anon");
  await assert.rejects(db.exec("select * from zalo_links"));
  await assert.rejects(db.exec("select * from zalo_claim()"));
  await db.exec("reset role;update zalo_config set enabled=false");
  assert.equal((await one("select count(*) n from zalo_jobs where state='queued'")).n, 0);
  await db.exec(`create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema cron;create function cron.schedule(text,text,text) returns int language sql as 'select 1';
create schema net;create table net.posts(target text);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns void language sql as 'insert into net.posts values(url)';
insert into vault.decrypted_secrets values('dbaq_origin','https://example.test'),('dbaq_cron_secret','mock-secret-only-123');`);
  await db.exec(fs.readFileSync("scripts/zalo-cron.sql", "utf8"));
  await db.exec("update zalo_config set enabled=true;update assignments set title='Test';select zalo_wake(false)");
  assert.equal((await one("select count(*) n from net.posts")).n, 2);
  console.log("PASS SQL + mock cron");
})()
  .catch((e) => {
    console.error(e.message, e.position, e.where);
    process.exitCode = 1;
  })
  .finally(() => db.close());
