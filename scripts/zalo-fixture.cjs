const fs=require("node:fs");
module.exports=async function setup(db,id){
  const schema = fs.readFileSync("supabase/schema.sql", "utf8");
  await db.exec(
    "create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,deleted_at timestamptz,banned_until timestamptz);",
  );
  for (const table of [
    "assignments",
    "questions",
    "submissions",
    "student_profiles",
    "assignment_assignments",
    "shifts",
    "available_schedules",
    "schedule_registrations",
  ]) {
    const sql = schema.match(
      new RegExp("create table (?:if not exists )?" + table + " +\\([\\s\\S]*?\\n\\);", "i"),
    )[0];
    await db.exec(sql);
  }
  await db.exec(fs.readFileSync("supabase/migrations/20261221000100_zalo_bot.sql", "utf8"));
  await db.exec(`insert into auth.users(id) values('${id(1)}'),('${id(2)}');
insert into student_profiles(id,full_name) values('${id(1)}','An Minh'),('${id(2)}','An Minh');
update zalo_config set enabled=true,budget=50;`);
}
