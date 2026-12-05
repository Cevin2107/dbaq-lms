-- ============================================
-- Supabase Schema - Hệ thống bài tập online
-- ============================================
-- Chạy toàn bộ file này một lần duy nhất trong Supabase SQL Editor
-- Tự động xóa các bảng cũ, tạo schema hoàn chỉnh + migration integration

-- ============================================
-- 1. DROP OLD TABLES - Xóa sạch dữ liệu cũ
-- ============================================
drop table if exists answers cascade;
drop table if exists submissions cascade;
drop table if exists questions cascade;
drop table if exists student_sessions cascade;
drop table if exists teaching_sessions cascade;
drop table if exists students cascade;
drop table if exists assignment_assignments cascade;
drop table if exists student_profiles cascade;
drop table if exists assignments cascade;
drop table if exists admin_settings cascade;
drop table if exists admin_passkeys cascade;
drop table if exists schedule_registrations cascade;
drop table if exists available_schedules cascade;
drop table if exists shifts cascade;
drop table if exists documents cascade;

-- Drop old triggers and functions
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user() cascade;

-- ============================================
-- 2. CREATE EXTENSIONS
-- ============================================
create extension if not exists "pgcrypto";

-- ============================================
-- 3. TABLE: assignments - Bài tập
-- ============================================
create table assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null,
  grade text not null,
  due_at timestamptz,
  duration_minutes integer,
  total_score numeric not null default 0,
  is_hidden boolean not null default false,
  hide_score boolean not null default false,
  point_ranges jsonb,
  type text not null default 'ASSIGNMENT',
  quiz_config jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================
-- 4. TABLE: questions - Câu hỏi
-- ============================================
create table questions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  "order" integer not null,
  type text not null check (type in ('mcq','essay','section','short_answer','true_false')),
  content text not null,
  choices jsonb,
  answer_key text,
  points numeric not null default 1,
  image_url text,
  sub_questions jsonb,
  created_at timestamptz not null default now()
);

-- ============================================
-- 5. TABLE: submissions - Bài nộp
-- ============================================
create table submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_name text not null,
  student_code text,
  submitted_at timestamptz not null default now(),
  score numeric,
  status text not null default 'pending' check (status in ('pending','scored')),
  duration_seconds integer,
  created_at timestamptz not null default now(),
  constraint unique_student_assignment unique (assignment_id, student_name)
);

-- ============================================
-- 6. TABLE: student_sessions - Phiên làm bài
-- ============================================
create table student_sessions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_name text not null,
  status text not null default 'active' check (status in ('active','exited','submitted')),
  started_at timestamptz not null default now(),
  active_since timestamptz,
  active_duration_seconds integer not null default 0,
  deadline_at timestamptz,
  last_activity_at timestamptz not null default now(),
  exit_count integer not null default 0,
  submission_id uuid references submissions(id) on delete set null,
  draft_answers jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================
-- 7. TABLE: answers - Câu trả lời
-- ============================================
create table answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  answer text,
  answer_image_url text,
  is_correct boolean,
  points_awarded numeric not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================
-- 8. TABLE: admin_settings - Cài đặt admin
-- ============================================
create table admin_settings (
  id integer primary key default 1,
  admin_password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint single_admin_row check (id = 1)
);

-- ============================================
-- 8.1 TABLE: admin_passkeys - Passkey admin
-- ============================================
create table admin_passkeys (
  id uuid primary key default gen_random_uuid(),
  name text,
  credential_id text not null unique,
  public_key text not null,
  counter integer not null default 0,
  transports text[],
  created_at timestamptz not null default now()
);

-- ============================================
-- 9. TABLE: student_profiles - Hồ sơ học sinh (từ migration)
-- ============================================
create table student_profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  full_name text not null,
  max_shifts integer not null default 3,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ============================================
-- 10. TABLE: assignment_assignments - Gán bài tập cho học sinh (từ migration)
-- ============================================
create table assignment_assignments (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references assignments(id) on delete cascade,
  student_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  unique(assignment_id, student_id)
);

-- ============================================
-- 10.1 TABLE: students - Học sinh (lịch dạy)
-- ============================================
create table students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  salary_per_session integer not null default 200000,
  color text default '#3B82F6',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Default student for teaching sessions
insert into students (name, salary_per_session, color)
values ('Học sinh mặc định', 200000, '#3B82F6')
on conflict do nothing;

-- ============================================
-- 10.2 TABLE: teaching_sessions - Lịch dạy học
-- ============================================
create table teaching_sessions (
  id uuid primary key default gen_random_uuid(),
  teaching_date date not null,
  subject varchar(20) not null check (subject in ('Toan', 'Ly', 'Hoa')),
  student_id uuid not null references students(id) on delete cascade,
  created_at timestamptz default now()
);

-- ============================================
-- 11. INDEXES - Tăng tốc truy vấn
-- ============================================
create index idx_questions_assignment on questions(assignment_id);
create index idx_questions_order on questions("order");
create index idx_submissions_assignment on submissions(assignment_id);
create index idx_submissions_student_name on submissions(student_name);
create index idx_submissions_submitted_at on submissions(submitted_at desc);
create index idx_answers_submission on answers(submission_id);
create index idx_answers_question on answers(question_id);
create index idx_student_sessions_assignment on student_sessions(assignment_id);
create index idx_student_sessions_student on student_sessions(student_name);
create index idx_student_sessions_status on student_sessions(status);
create index idx_student_sessions_started_at on student_sessions(started_at desc);
create index idx_student_sessions_last_activity on student_sessions(last_activity_at desc);
create index idx_assignment_assignments_student_id on assignment_assignments(student_id);
create index idx_assignment_assignments_assignment_id on assignment_assignments(assignment_id);
create index idx_teaching_sessions_student_id on teaching_sessions(student_id);
create index idx_teaching_sessions_date on teaching_sessions(teaching_date);
create index idx_assignments_created_at on assignments(created_at desc);

-- ============================================
-- 12. ROW LEVEL SECURITY (RLS)
-- ============================================
alter table assignments enable row level security;
alter table questions enable row level security;
alter table submissions enable row level security;
alter table answers enable row level security;
alter table admin_settings enable row level security;
alter table admin_passkeys enable row level security;
alter table student_sessions enable row level security;
alter table student_profiles enable row level security;
alter table assignment_assignments enable row level security;
alter table students enable row level security;
alter table teaching_sessions enable row level security;

-- ============================================
-- 13. RLS POLICIES
-- ============================================

-- Assignments policies
create policy "Public read visible assignments" on assignments
  for select using (is_hidden = false);

create policy "Service role manage assignments" on assignments
  for all using (auth.role() = 'service_role') with check (true);

-- Questions policies
create policy "Public read questions" on questions
  for select using (
    exists (
      select 1 from assignments a
      where a.id = assignment_id and a.is_hidden = false
    )
  );

create policy "Service role manage questions" on questions
  for all using (auth.role() = 'service_role') with check (true);

-- Submissions policies
create policy "Public insert submissions" on submissions
  for insert with check (auth.role() = 'anon' or auth.role() = 'authenticated');

create policy "Service role manage submissions" on submissions
  for all using (auth.role() = 'service_role') with check (true);

-- Answers policies
create policy "Public insert answers" on answers
  for insert with check (auth.role() in ('anon','authenticated'));

create policy "Service role manage answers" on answers
  for all using (auth.role() = 'service_role') with check (true);

-- Admin settings policies
create policy "Service role read admin settings" on admin_settings
  for select using (auth.role() = 'service_role');

create policy "Service role update admin settings" on admin_settings
  for update using (auth.role() = 'service_role') with check (true);

-- Admin passkeys policies
create policy "Service role read admin passkeys" on admin_passkeys
  for select using (auth.role() = 'service_role');

create policy "Service role manage admin passkeys" on admin_passkeys
  for all using (auth.role() = 'service_role') with check (true);

-- Student sessions policies
create policy "Public insert student sessions" on student_sessions
  for insert with check (auth.role() in ('anon','authenticated'));

create policy "Public update student sessions" on student_sessions
  for update using (auth.role() in ('anon','authenticated')) with check (true);

create policy "Public read student sessions" on student_sessions
  for select using (true);

create policy "Service role manage student sessions" on student_sessions
  for all using (auth.role() = 'service_role') with check (true);

-- Student profiles policies
create policy "Users can view their own profile" on student_profiles
  for select using (auth.uid() = id);

create policy "Service role manage student profiles" on student_profiles
  for all using (auth.role() = 'service_role') with check (true);

-- Assignment assignments policies
create policy "Students can view their own assignments" on assignment_assignments
  for select using (auth.uid() = student_id);

create policy "Service role manage assignment_assignments" on assignment_assignments
  for all using (auth.role() = 'service_role') with check (true);

-- Students policies
create policy "Anyone can view students" on students
  for select to public using (true);

create policy "Anyone can insert students" on students
  for insert to public with check (true);

create policy "Anyone can update students" on students
  for update to public using (true);

create policy "Anyone can delete students" on students
  for delete to public using (true);

-- Teaching sessions policies
create policy "Anyone can view teaching sessions" on teaching_sessions
  for select to public using (true);

create policy "Anyone can insert teaching sessions" on teaching_sessions
  for insert to public with check (true);

create policy "Anyone can delete teaching sessions" on teaching_sessions
  for delete to public using (true);

-- ============================================
-- 14. TRIGGERS & FUNCTIONS
-- ============================================

-- Function: Auto-create student profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.student_profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', 'Student'));
  return new;
end;
$$ language plpgsql security definer;

-- Trigger: Call function on new auth.users insert
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================
-- 15. STORAGE BUCKETS
-- ============================================

-- Bucket for question images (admin uploads)
insert into storage.buckets (id, name, public) values ('question-images', 'question-images', true)
  on conflict (id) do nothing;

-- Bucket for essay answer images (student uploads)
insert into storage.buckets (id, name, public) values ('answer-images', 'answer-images', true)
  on conflict (id) do nothing;

-- ============================================
-- 16. STORAGE POLICIES
-- ============================================

-- Drop existing storage policies if any
drop policy if exists "Public read question images" on storage.objects;
drop policy if exists "Service role write question images" on storage.objects;
drop policy if exists "Service role manage question images" on storage.objects;
drop policy if exists "Public read answer images" on storage.objects;
drop policy if exists "Service role write answer images" on storage.objects;
drop policy if exists "Service role manage answer images" on storage.objects;

-- Question images policies
create policy "Public read question images" on storage.objects
  for select using (bucket_id = 'question-images');

create policy "Service role write question images" on storage.objects
  for insert with check (bucket_id = 'question-images' and auth.role() = 'service_role');

create policy "Service role manage question images" on storage.objects
  for all using (bucket_id = 'question-images' and auth.role() = 'service_role');

-- Answer images policies
create policy "Public read answer images" on storage.objects
  for select using (bucket_id = 'answer-images');

create policy "Service role write answer images" on storage.objects
  for insert with check (bucket_id = 'answer-images' and auth.role() = 'service_role');

create policy "Service role manage answer images" on storage.objects
  for all using (bucket_id = 'answer-images' and auth.role() = 'service_role');

-- ============================================
-- 17. DONE! Tất cả bảng đã được tạo
-- ============================================
-- ============================================
-- Migration: Tính năng Đăng ký lịch học & Lịch rảnh Admin
-- ============================================

-- 1. Thêm cột max_shifts_per_student vào bảng admin_settings
ALTER TABLE admin_settings 
ADD COLUMN IF NOT EXISTS max_shifts_per_student integer not null default 3;

-- 2. Bảng Ca học (shifts)
CREATE TABLE IF NOT EXISTS shifts (
  id uuid primary key default gen_random_uuid(),
  name text not null,          -- e.g., "Ca 1", "Ca 2"
  start_time time not null,    -- e.g., '07:00:00'
  end_time time not null,      -- e.g., '09:00:00'
  created_at timestamptz default now()
);

-- 3. Bảng Lịch rảnh Admin đánh dấu (available_schedules)
CREATE TABLE IF NOT EXISTS available_schedules (
  id uuid primary key default gen_random_uuid(),
  day_of_week integer not null check (day_of_week between 2 and 8), -- 2: Thứ 2, 8: Chủ nhật
  shift_id uuid not null references shifts(id) on delete cascade,
  created_at timestamptz default now(),
  unique(day_of_week, shift_id) -- Mỗi ca trong 1 ngày chỉ có 1 ô rảnh
);

-- 4. Bảng Đăng ký của học sinh (schedule_registrations)
CREATE TABLE IF NOT EXISTS schedule_registrations (
  id uuid primary key default gen_random_uuid(),
  available_schedule_id uuid not null references available_schedules(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  created_at timestamptz default now(),
  unique(available_schedule_id) -- Giới hạn 1 học sinh/1 ô (ngày + ca)
);

-- ============================================
-- INDEXES
-- ============================================
CREATE INDEX IF NOT EXISTS idx_available_schedules_shift_id on available_schedules(shift_id);
CREATE INDEX IF NOT EXISTS idx_available_schedules_day on available_schedules(day_of_week);
CREATE INDEX IF NOT EXISTS idx_schedule_registrations_schedule on schedule_registrations(available_schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedule_registrations_student on schedule_registrations(student_id);

-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================
ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE available_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_registrations ENABLE ROW LEVEL SECURITY;

-- Bỏ các policies cũ nếu chạy lại
DROP POLICY IF EXISTS "Public read shifts" on shifts;
DROP POLICY IF EXISTS "Service role manage shifts" on shifts;
DROP POLICY IF EXISTS "Public read available_schedules" on available_schedules;
DROP POLICY IF EXISTS "Service role manage available_schedules" on available_schedules;
DROP POLICY IF EXISTS "Students can view their own schedule_registrations" on schedule_registrations;
DROP POLICY IF EXISTS "Students can insert their own schedule_registrations" on schedule_registrations;
DROP POLICY IF EXISTS "Students can delete their own schedule_registrations" on schedule_registrations;
DROP POLICY IF EXISTS "Public read all schedule_registrations for availability" on schedule_registrations;
DROP POLICY IF EXISTS "Service role manage schedule_registrations" on schedule_registrations;

-- Policies cho shifts
CREATE POLICY "Public read shifts" on shifts
  FOR SELECT USING (true);

CREATE POLICY "Service role manage shifts" on shifts
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (true);

-- Policies cho available_schedules
CREATE POLICY "Public read available_schedules" on available_schedules
  FOR SELECT USING (true);

CREATE POLICY "Service role manage available_schedules" on available_schedules
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (true);

-- Policies cho schedule_registrations
-- Ai cũng có thể xem để biết lịch nào đã bị khóa
CREATE POLICY "Public read all schedule_registrations for availability" on schedule_registrations
  FOR SELECT USING (true);

-- Học sinh chỉ có thể thao tác với đăng ký của chính mình (nhưng chúng ta sẽ dùng service_role ở Backend API cho an toàn hơn)
CREATE POLICY "Service role manage schedule_registrations" on schedule_registrations
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (true);

-- ============================================
-- 14. REALTIME CONFIGURATION
-- ============================================
ALTER PUBLICATION supabase_realtime ADD TABLE student_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE questions;
ALTER PUBLICATION supabase_realtime ADD TABLE assignments;

-- ==============================================================
-- 15. TABLE: documents - Tài liệu & Tài liệu đính kèm
-- ==============================================================
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  file_url text not null check (file_url ~* '^https?://'),
  thumbnail_url text check (thumbnail_url is null or thumbnail_url ~* '^https?://'),
  file_type text not null check (file_type in ('pdf', 'image', 'office')),
  file_extension text not null check (
    lower(regexp_replace(file_extension, '^\.', '')) in (
      'pdf',
      'png', 'jpg', 'jpeg', 'webp', 'gif',
      'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'
    )
  ),
  mime_type text,
  file_size_bytes bigint not null check (
    file_size_bytes > 0
    and file_size_bytes < 200 * 1024 * 1024
  ),
  grade text not null check (length(trim(grade)) > 0),
  subject text not null check (length(trim(subject)) > 0),
  uploader_id uuid references auth.users(id) on delete set null,
  uploader_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_file_type_extension_match check (
    (
      file_type = 'pdf'
      and lower(regexp_replace(file_extension, '^\.', '')) = 'pdf'
    )
    or (
      file_type = 'image'
      and lower(regexp_replace(file_extension, '^\.', '')) in ('png', 'jpg', 'jpeg', 'webp', 'gif')
    )
    or (
      file_type = 'office'
      and lower(regexp_replace(file_extension, '^\.', '')) in ('doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx')
    )
  )
);

drop trigger if exists set_documents_updated_at on public.documents;
create trigger set_documents_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

-- Indexes
create index if not exists idx_documents_created_at
  on public.documents(created_at desc);

create index if not exists idx_documents_grade_subject_created_at
  on public.documents(grade, subject, created_at desc);

create index if not exists idx_documents_file_type
  on public.documents(file_type);

create index if not exists idx_documents_uploader_id
  on public.documents(uploader_id);

-- Row Level Security (RLS)
alter table public.documents enable row level security;

drop policy if exists "Public read documents" on public.documents;
drop policy if exists "Authenticated users can insert documents" on public.documents;
drop policy if exists "Users can update their own documents" on public.documents;
drop policy if exists "Users can delete their own documents" on public.documents;
drop policy if exists "Service role manage documents" on public.documents;

create policy "Public read documents" on public.documents
  for select using (true);

create policy "Authenticated users can insert documents" on public.documents
  for insert to authenticated
  with check (uploader_id = auth.uid());

create policy "Users can update their own documents" on public.documents
  for update to authenticated
  using (uploader_id = auth.uid())
  with check (uploader_id = auth.uid());

create policy "Users can delete their own documents" on public.documents
  for delete to authenticated
  using (uploader_id = auth.uid());

create policy "Service role manage documents" on public.documents
  for all using (auth.role() = 'service_role') with check (true);

-- API grants
grant select on public.documents to anon, authenticated;
grant insert, update, delete on public.documents to authenticated;

-- Realtime Configuration
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'documents'
    ) then
      alter publication supabase_realtime add table public.documents;
    end if;
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.enforce_schedule_registration_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  allowed_shifts integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.student_id = OLD.student_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(max_shifts, 3) INTO allowed_shifts
  FROM public.student_profiles
  WHERE id = NEW.student_id
  FOR UPDATE;

  IF (SELECT count(*) FROM public.schedule_registrations WHERE student_id = NEW.student_id) >= allowed_shifts THEN
    RAISE EXCEPTION 'Student shift limit reached' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_schedule_registration_limit ON public.schedule_registrations;
CREATE TRIGGER enforce_schedule_registration_limit
BEFORE INSERT OR UPDATE OF student_id ON public.schedule_registrations
FOR EACH ROW EXECUTE FUNCTION public.enforce_schedule_registration_limit();

CREATE OR REPLACE FUNCTION public.close_empty_schedule_slot(slot_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Block foreign-key checks on this slot until the occupancy check and deletion finish.
  PERFORM 1 FROM public.available_schedules WHERE id = slot_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.schedule_registrations WHERE available_schedule_id = slot_id) THEN
    RETURN false;
  END IF;
  DELETE FROM public.available_schedules WHERE id = slot_id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.close_empty_schedule_slot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_empty_schedule_slot(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.save_assignment_recipients(
  target_assignment uuid,
  recipient_ids uuid[],
  expected_recipient_ids uuid[] DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  current_ids uuid[];
  target_ids uuid[];
  expected_ids uuid[];
BEGIN
  PERFORM 1 FROM public.assignments WHERE id = target_assignment FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;

  SELECT ARRAY(SELECT DISTINCT id FROM unnest(recipient_ids) AS ids(id) ORDER BY id) INTO target_ids;
  SELECT ARRAY(
    SELECT student_id FROM public.assignment_assignments
    WHERE assignment_id = target_assignment AND student_id IS NOT NULL
    ORDER BY student_id
  ) INTO current_ids;

  IF current_ids = target_ids THEN
    RETURN 'saved';
  END IF;

  IF expected_recipient_ids IS NOT NULL THEN
    SELECT ARRAY(SELECT DISTINCT id FROM unnest(expected_recipient_ids) AS ids(id) ORDER BY id) INTO expected_ids;
    IF current_ids <> expected_ids THEN
      RETURN 'conflict';
    END IF;
  END IF;

  DELETE FROM public.assignment_assignments
    WHERE assignment_id = target_assignment
    AND (student_id IS NULL OR NOT (student_id = ANY(target_ids)));

  INSERT INTO public.assignment_assignments (assignment_id, student_id)
    SELECT target_assignment, id FROM unnest(target_ids) AS ids(id)
    ON CONFLICT (assignment_id, student_id) DO NOTHING;

  RETURN 'saved';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_assignment_recipients(uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_assignment_recipients(uuid, uuid[], uuid[]) TO service_role;

ALTER TABLE public.schedule_registrations ADD COLUMN IF NOT EXISTS google_calendar_event_id text;

CREATE OR REPLACE FUNCTION public.save_student_weekly_schedule(
  target_student uuid,
  target_slots uuid[],
  expected_slots uuid[],
  new_events jsonb
)
RETURNS text[]
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  allowed integer;
  current_slots uuid[];
  removed_events text[];
BEGIN
  SELECT COALESCE(max_shifts, 3) INTO allowed FROM public.student_profiles WHERE id = target_student FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student profile does not exist' USING ERRCODE = '23503';
  END IF;

  SELECT ARRAY(
    SELECT available_schedule_id FROM public.schedule_registrations
    WHERE student_id = target_student ORDER BY available_schedule_id FOR UPDATE
  ) INTO current_slots;

  IF current_slots <> expected_slots THEN
    RAISE EXCEPTION 'Schedule changed' USING ERRCODE = '40001';
  END IF;

  IF cardinality(target_slots) > allowed THEN
    RAISE EXCEPTION 'Student shift limit reached' USING ERRCODE = '23514';
  END IF;

  WITH removed AS (
    DELETE FROM public.schedule_registrations
    WHERE student_id = target_student AND NOT (available_schedule_id = ANY(target_slots))
    RETURNING google_calendar_event_id
  )
  SELECT ARRAY(SELECT google_calendar_event_id FROM removed WHERE google_calendar_event_id IS NOT NULL) INTO removed_events;

  INSERT INTO public.schedule_registrations (student_id, available_schedule_id, google_calendar_event_id)
  SELECT target_student, slot, new_events ->> slot::text
  FROM unnest(target_slots) AS slots(slot)
  WHERE NOT (slot = ANY(current_slots))
  ORDER BY slot;

  RETURN removed_events;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_student_weekly_schedule(uuid, uuid[], uuid[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_student_weekly_schedule(uuid, uuid[], uuid[], jsonb) TO service_role;

alter table public.answers add column if not exists regrade_sub_answers jsonb;

create or replace function public.save_submission_regrade(p_submission_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  assignment uuid;
  entry record;
  total_points numeric;
  max_points numeric;
  final_score numeric;
begin
  select assignment_id into assignment
  from public.submissions where id = p_submission_id for update;

  if not found then
    raise sqlstate 'P0002' using message = 'Submission not found';
  end if;

  for entry in
    select * from jsonb_to_recordset(p_answers)
      as x("questionId" uuid, "isCorrect" boolean, "pointsAwarded" numeric, "subAnswers" jsonb)
  loop
    update public.answers a
    set is_correct = entry."isCorrect",
        points_awarded = entry."pointsAwarded",
        regrade_sub_answers = entry."subAnswers"
    from public.questions q
    where a.submission_id = p_submission_id
      and a.question_id = entry."questionId"
      and q.id = a.question_id and q.assignment_id = assignment
      and q.type <> 'section'
      and entry."pointsAwarded" between 0 and coalesce(nullif(greatest(q.points, 0), 0), 1);

    if not found then
      raise sqlstate 'P0003' using message = 'Answer or point limit changed';
    end if;
  end loop;

  select coalesce(sum(points_awarded), 0) into total_points
  from public.answers where submission_id = p_submission_id;
  select coalesce(nullif(sum(coalesce(nullif(greatest(points, 0), 0), 1)), 0), 1) into max_points
  from public.questions where assignment_id = assignment and type <> 'section';

  final_score := round(total_points * 10 / max_points, 2);
  update public.submissions set score = final_score where id = p_submission_id;
  return jsonb_build_object('newScore', final_score, 'totalPoints', total_points, 'totalAssignmentPoints', max_points);
end;
$$;

revoke all on function public.save_submission_regrade(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_submission_regrade(uuid, jsonb) to service_role;

create or replace function public.merge_student_draft(p_session_id uuid, p_answers jsonb, p_reset boolean default false)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.student_sessions
  set draft_answers = case when p_reset
        then jsonb_build_object('__sessionMeta', coalesce(draft_answers -> '__sessionMeta', '{}'::jsonb))
        else coalesce(draft_answers, '{}'::jsonb)
      end || (p_answers - '__sessionMeta'),
      last_activity_at = now()
  where id = p_session_id and status <> 'submitted';
  return found;
end;
$$;

revoke all on function public.merge_student_draft(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.merge_student_draft(uuid, jsonb, boolean) to service_role;

create or replace function public.save_scored_submission(
  p_assignment_id uuid, p_student_name text, p_session_id uuid, p_submitted_at timestamptz,
  p_duration integer, p_score numeric, p_answers jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  session_row public.student_sessions%rowtype;
  saved_id uuid;
  saved_score numeric;
begin
  if p_session_id is not null then
    select * into session_row from public.student_sessions
    where id = p_session_id and assignment_id = p_assignment_id for update;
    if not found then
      raise sqlstate 'P0002' using message = 'Session not found';
    end if;
    if session_row.status = 'submitted' then
      select id, score into saved_id, saved_score from public.submissions where id = session_row.submission_id;
      if not found then
        raise sqlstate 'P0003' using message = 'Session is closed';
      end if;
      return jsonb_build_object('submissionId', saved_id, 'score', saved_score);
    end if;
  end if;

  select id into saved_id from public.submissions
  where assignment_id = p_assignment_id and lower(student_name) = lower(p_student_name)
  order by (student_name = p_student_name) desc, created_at desc limit 1 for update;

  if found then
    update public.submissions set submitted_at = p_submitted_at, duration_seconds = p_duration,
      score = p_score, status = 'scored' where id = saved_id;
  else
    insert into public.submissions (assignment_id, student_name, submitted_at, duration_seconds, score, status)
    values (p_assignment_id, p_student_name, p_submitted_at, p_duration, p_score, 'scored')
    on conflict (assignment_id, student_name) do update
    set submitted_at = excluded.submitted_at, duration_seconds = excluded.duration_seconds,
      score = excluded.score, status = 'scored'
    returning id into saved_id;
  end if;

  delete from public.answers where submission_id = saved_id;
  insert into public.answers (submission_id, question_id, answer, answer_image_url, is_correct, points_awarded)
  select saved_id, a.question_id, a.answer, a.answer_image_url, a.is_correct, a.points_awarded
  from jsonb_to_recordset(p_answers) as a(question_id uuid, answer text, answer_image_url text,
    is_correct boolean, points_awarded numeric);

  if p_session_id is not null then
    update public.student_sessions
    set status = 'submitted', submission_id = saved_id, last_activity_at = p_submitted_at,
      draft_answers = jsonb_set(coalesce(draft_answers, '{}'::jsonb), '{__sessionMeta}',
        coalesce(draft_answers -> '__sessionMeta', '{}'::jsonb) ||
          jsonb_build_object('activeSince', null, 'activeDurationSeconds', p_duration))
    where id = p_session_id;
  end if;
  return jsonb_build_object('submissionId', saved_id, 'score', p_score);
end;
$$;

revoke all on function public.save_scored_submission(uuid, text, uuid, timestamptz, integer, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.save_scored_submission(uuid, text, uuid, timestamptz, integer, numeric, jsonb) to service_role;
