const fs=require("node:fs");
module.exports=async function setup(db,id){
  const schema = fs.readFileSync("supabase/schema.sql", "utf8");
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, deleted_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create function auth.role() returns text language sql as 'select current_user::text';
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(bucket_id text);
    create publication supabase_realtime;`);
  await db.exec(schema);
  await db.exec(`insert into auth.users(id) values('${id(1)}'),('${id(2)}');
update student_profiles set full_name='An Minh';
update zalo_config set enabled=true,budget=50;`);
}
