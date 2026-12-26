-- DBAQ LMS | Chỉ chạy toàn bộ trên dự án Supabase trống. Cron và Vault xem docs/zalo.md.
-- Nếu đã cài 20261221001000, chỉ chọn khối ZALO_REPORTS_AND_LINKING ở cuối file.
begin;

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
create index idx_assignments_type on assignments(type);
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
-- Đăng ký lịch học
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

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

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

-- BEGIN LMS_SYNC_STATE
create table if not exists public.calendar_sync_months (
  period text primary key check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  synced_at timestamptz not null default now()
);
create table if not exists public.submission_score_overrides (
  submission_id uuid primary key references public.submissions(id) on delete cascade,
  submitted_at timestamptz not null,
  calculated_score numeric
);
alter table public.calendar_sync_months enable row level security;
alter table public.submission_score_overrides enable row level security;
revoke all on public.calendar_sync_months, public.submission_score_overrides from public, anon, authenticated;
grant all on public.calendar_sync_months, public.submission_score_overrides to service_role;

alter table public.teaching_sessions add column if not exists session_fee integer;
update public.teaching_sessions t set session_fee=s.salary_per_session
from public.students s where t.student_id=s.id and t.session_fee is null;
alter table public.teaching_sessions alter column session_fee set not null;

create or replace function public.snapshot_session_fee() returns trigger
language plpgsql set search_path='' as $$
begin
  select salary_per_session into strict new.session_fee from public.students where id=new.student_id;
  return new;
end;
$$;
drop trigger if exists snapshot_session_fee on public.teaching_sessions;
create trigger snapshot_session_fee before insert on public.teaching_sessions
for each row execute function public.snapshot_session_fee();
-- END LMS_SYNC_STATE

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
  effective_score numeric;
  overridden boolean;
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
  update public.submission_score_overrides o set calculated_score=final_score
  from public.submissions s where s.id=p_submission_id and o.submission_id=s.id and o.submitted_at=s.submitted_at
  returning s.score into effective_score;
  overridden := found;
  if not overridden then
    effective_score := final_score;
    update public.submissions set score=final_score where id=p_submission_id;
  end if;
  return jsonb_build_object('newScore', effective_score, 'calculatedScore', final_score, 'overridden', overridden, 'totalPoints', total_points, 'totalAssignmentPoints', max_points);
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

-- Question imports and staged Quiz feedback.
create table if not exists public.question_import_metadata (
  question_id uuid primary key references public.questions(id) on delete cascade,
  external_id text not null,
  explanation text,
  source text,
  requires_image boolean not null,
  needs_review boolean not null,
  reviewed boolean not null
);
alter table public.question_import_metadata enable row level security;
revoke all on public.question_import_metadata from public, anon, authenticated;
grant select, insert, update, delete on public.question_import_metadata to service_role;

create table if not exists public.question_import_batches (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  batch_id uuid not null,
  payload_hash text not null,
  saved_count integer not null,
  primary key (assignment_id, batch_id)
);
alter table public.question_import_batches enable row level security;
revoke all on public.question_import_batches from public, anon, authenticated;
grant select, insert, update, delete on public.question_import_batches to service_role;

create or replace function public.import_question_set(p_assignment uuid, p_batch uuid, p_questions jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_assignment public.assignments%rowtype;
  v_receipt public.question_import_batches%rowtype;
  v_hash text := md5(p_questions::text);
  v_start integer;
  v_question_id uuid;
  v_input jsonb;
  v_position bigint;
begin
  select * into v_assignment from public.assignments where id = p_assignment for update;
  if not found then return jsonb_build_object('status', 'missing'); end if;

  select * into v_receipt from public.question_import_batches
  where assignment_id = p_assignment and batch_id = p_batch;
  if found then
    if v_receipt.payload_hash <> v_hash then return jsonb_build_object('status', 'conflict'); end if;
    return jsonb_build_object('status', 'saved', 'count', v_receipt.saved_count, 'replayed', true);
  end if;

  if jsonb_typeof(p_questions) is distinct from 'array' then
    raise exception 'Questions must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_questions) not between 1 and 100 then
    raise exception 'Invalid question count' using errcode = '22023';
  end if;

  if (to_jsonb(v_assignment)->>'type' = 'QUIZ'
      or v_assignment.point_ranges->'quizMeta'->>'type' = 'QUIZ'
      or left(v_assignment.title, 6) = '[QUIZ]')
     and exists (select from jsonb_array_elements(p_questions) item where item->>'type' <> 'mcq') then
    return jsonb_build_object('status', 'quiz_type');
  end if;

  -- Serialize appends with each other and place the import after the current last question.
  select coalesce(max("order"), 0) into v_start from public.questions where assignment_id = p_assignment;
  for v_input, v_position in select value, ordinality from jsonb_array_elements(p_questions) with ordinality
  loop
    insert into public.questions (assignment_id, "order", type, content, choices, answer_key, sub_questions, image_url, points)
    values (p_assignment, v_start + v_position::integer, v_input->>'type', v_input->>'content',
      nullif(v_input->'choices', 'null'::jsonb), v_input->>'answer_key',
      nullif(v_input->'sub_questions', 'null'::jsonb), v_input->>'image_url', 0)
    returning id into v_question_id;

    insert into public.question_import_metadata (question_id, external_id, explanation, source, requires_image, needs_review, reviewed)
    values (v_question_id, v_input->>'external_id', v_input->>'explanation', v_input->>'source',
      (v_input->>'requires_image')::boolean, (v_input->>'needs_review')::boolean, (v_input->>'reviewed')::boolean);
  end loop;

  -- Apply the same numbering and scoring rules as individual question creation.
  with numbered as (
    select id, row_number() over (order by "order", id) as question_number, count(*) over () as total
    from public.questions where assignment_id = p_assignment and type <> 'section'
  )
  update public.questions as q set points =
    case when jsonb_array_length(
       case when jsonb_typeof(v_assignment.point_ranges) = 'array' then v_assignment.point_ranges else '[]'::jsonb end
    ) = 0 then coalesce(v_assignment.total_score, 0) / numbered.total
    else coalesce((
      select (r->>'totalPoints')::numeric / nullif((r->>'toQuestion')::integer - (r->>'fromQuestion')::integer + 1, 0)
      from jsonb_array_elements(v_assignment.point_ranges) with ordinality as ranges(r, position)
      where numbered.question_number between (r->>'fromQuestion')::integer and (r->>'toQuestion')::integer
      order by position limit 1
    ), 0) end
  from numbered where q.id = numbered.id;

  insert into public.question_import_batches values (p_assignment, p_batch, v_hash, jsonb_array_length(p_questions));
  return jsonb_build_object('status', 'saved', 'count', jsonb_array_length(p_questions));
end;
$$;

revoke execute on function public.import_question_set(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_question_set(uuid, uuid, jsonb) to service_role;

-- Students receive a server projection of questions without answer keys.
revoke all on public.questions from public, anon, authenticated;

create or replace function public.record_quiz_feedback(p_session uuid, p_question uuid, p_choice text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_session public.student_sessions%rowtype;
  v_assignment public.assignments%rowtype;
  v_config jsonb;
  v_answers jsonb;
  v_selected text;
  v_feedback jsonb := '{}'::jsonb;
begin
  select * into v_session from public.student_sessions where id = p_session for update;
  if not found or v_session.status <> 'active' or v_session.deadline_at <= now() then return null; end if;
  select * into v_assignment from public.assignments where id = v_session.assignment_id;
  if not found or v_assignment.is_hidden or v_assignment.due_at <= now() then return null; end if;
  if coalesce(to_jsonb(v_assignment)->>'type', '') <> 'QUIZ'
      and coalesce(v_assignment.point_ranges->'quizMeta'->>'type', '') <> 'QUIZ'
      and left(v_assignment.title, 6) <> '[QUIZ]' then return null; end if;

  v_answers := coalesce(v_session.draft_answers, '{}'::jsonb);
  if p_question is not null then
    if p_choice is null or p_choice !~ '^[A-D]$' or not exists (
      select from public.questions where id = p_question and assignment_id = v_assignment.id and type = 'mcq'
    ) then return null; end if;
    v_selected := v_answers->>p_question::text;
    if v_selected is null or v_selected !~ '^[A-D]$' then
      v_selected := p_choice;
      v_answers := jsonb_set(v_answers, array[p_question::text], to_jsonb(p_choice));
      update public.student_sessions set draft_answers = v_answers, last_activity_at = now() where id = p_session;
    end if;
  end if;

  v_config := coalesce(nullif(to_jsonb(v_assignment)->'quiz_config', 'null'::jsonb),
                     v_assignment.point_ranges->'quizMeta'->'quizConfig', '{}'::jsonb);
  if not coalesce(v_assignment.hide_score, false) and v_config->'instantFeedback' is distinct from 'false'::jsonb then
    select coalesce(jsonb_object_agg(q.id, upper(trim(q.answer_key))), '{}'::jsonb) into v_feedback
    from public.questions q where q.assignment_id = v_assignment.id and q.type = 'mcq'
      and (p_question is null or q.id = p_question)
      and v_answers->>q.id::text ~ '^[A-D]$' and upper(trim(q.answer_key)) ~ '^[A-D]$';
  end if;
  return jsonb_build_object('selected', v_selected, 'feedback', v_feedback);
end;
$$;

revoke execute on function public.record_quiz_feedback(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_quiz_feedback(uuid, uuid, text) to service_role;

-- Transactional reordering of assignment questions.
create or replace function public.reorder_questions(p_assignment uuid, p_ordered_ids uuid[], p_expected_ids uuid[] default null)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_assignment public.assignments%rowtype;
  v_current uuid[];
  v_ranges jsonb;
begin
  select * into v_assignment from public.assignments where id = p_assignment for update;
  if not found then return 'missing'; end if;

  select array(select id from public.questions where assignment_id = p_assignment order by "order", id)
    into v_current;
  if v_current = p_ordered_ids then return 'saved'; end if;
  if p_expected_ids is not null and v_current <> p_expected_ids then return 'conflict'; end if;
  if cardinality(v_current) <> cardinality(p_ordered_ids)
    or not (v_current @> p_ordered_ids and p_ordered_ids @> v_current) then return 'conflict'; end if;

  v_ranges := case when jsonb_typeof(v_assignment.point_ranges) = 'array' then v_assignment.point_ranges else '[]'::jsonb end;
  with numbered as (
    select q.id, q.type, desired.position,
      count(*) filter (where q.type <> 'section') over (order by desired.position) as question_number,
      count(*) filter (where q.type <> 'section') over () as total
    from unnest(p_ordered_ids) with ordinality as desired(id, position)
    join public.questions q on q.id = desired.id and q.assignment_id = p_assignment
  )
  update public.questions as q set "order" = numbered.position::integer,
    points = case
      when numbered.type = 'section' then q.points
      when jsonb_array_length(v_ranges) = 0 then coalesce(v_assignment.total_score, 0) / numbered.total
      else coalesce((
        select (r->>'totalPoints')::numeric / nullif((r->>'toQuestion')::integer - (r->>'fromQuestion')::integer + 1, 0)
        from jsonb_array_elements(v_ranges) with ordinality as ranges(r, position)
        where numbered.question_number between (r->>'fromQuestion')::integer and (r->>'toQuestion')::integer
        order by position limit 1
      ), 0)
    end
  from numbered where q.id = numbered.id;
  return 'saved';
end;
$$;

revoke execute on function public.reorder_questions(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_questions(uuid, uuid[], uuid[]) to service_role;


-- Zalo Bot: liên kết học sinh và hàng đợi
create table public.zalo_config(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false, settings jsonb not null default '{}',
 last_run timestamptz, last_error text, blocked_until timestamptz,
 budget integer not null default 0 check(budget>=0), period date, used integer not null default 0,
 next_call timestamptz
);
insert into public.zalo_config default values;
create table public.zalo_links(
 notifications jsonb not null default '{}'::jsonb check (jsonb_typeof(notifications) = 'object'),
 id uuid primary key default gen_random_uuid(), chat_id text not null, display_name text not null,
 student_id uuid not null references public.student_profiles(id) on delete cascade,
 state text not null default 'pending' check(state in ('pending','approved','rejected','revoked')),
 paused boolean not null default false, opted_out boolean not null default false,
 created_at timestamptz not null default now(), approved_at timestamptz, changed_at timestamptz default now()
);
create unique index zalo_one_chat on public.zalo_links(chat_id) where state in ('pending','approved');
create unique index zalo_one_student on public.zalo_links(student_id) where state='approved';
create table public.zalo_history(
 id bigint generated always as identity primary key, link_id uuid references public.zalo_links on delete cascade,
 state text, paused boolean, opted_out boolean, created_at timestamptz default now()
);
create table public.zalo_dialogs(
 chat_id text primary key, candidates uuid[], picked uuid, expires timestamptz,
 window_at timestamptz default now(), hits int default 0
);
create table public.zalo_inbox(
 event_id text primary key, created_at timestamptz default now()
);
create table public.zalo_owners(
 submission_id uuid primary key references public.submissions on delete cascade,
 student_id uuid not null references public.student_profiles on delete cascade,
 submitted_at timestamptz not null
);
create table public.zalo_jobs(
 id uuid primary key default gen_random_uuid(), dedup text unique not null,
 link_id uuid references public.zalo_links on delete cascade, chat_id text,
 kind text not null, payload jsonb not null default '{}',
 state text not null default 'queued' check(state in ('queued','sending','sent','failed','unknown','skipped','retry')),
 attempts int not null default 0, reason text, available timestamptz not null default now(),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 expires timestamptz not null default now()+interval '24 hours',
 check(link_id is not null or (kind='public' and chat_id is not null))
);
create index zalo_due on public.zalo_jobs(available,created_at) where state in ('queued','retry');
create index zalo_by_link on public.zalo_jobs(link_id,created_at desc);
create table public.zalo_attempts(
 id bigint generated always as identity primary key, job_id uuid references public.zalo_jobs on delete cascade,
 state text, reason text, created_at timestamptz default now()
);
do $$ declare t text; begin
 foreach t in array array['zalo_config','zalo_links','zalo_dialogs','zalo_jobs','zalo_inbox','zalo_history','zalo_attempts','zalo_owners'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;

create view public.zalo_active with(security_invoker=true) as
 select p.id,p.full_name from public.student_profiles p join auth.users u on u.id=p.id
 where u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
revoke all on public.zalo_active from public,anon,authenticated;
grant select on public.zalo_active to service_role;

create or replace function public.zalo_snapshot(sid uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('name',p.full_name,'work',coalesce((
 select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'subject',a.subject,'due',a.due_at,
 'done',sub.id is not null or exists(select from submissions x where x.assignment_id=a.id
 and lower(trim(x.student_name))=lower(trim(p.full_name))
 and not exists(select from student_profiles y where y.id<>p.id and lower(trim(y.full_name))=lower(trim(p.full_name)))),
  'recentSubmissions',coalesce((
 select jsonb_agg(jsonb_build_object('at', recent.submitted_at, 'score', recent.score))
 from (
   select distinct on (date_trunc('week', x.submitted_at at time zone 'Asia/Ho_Chi_Minh'))
     x.submitted_at,
     case when not a.hide_score and x.status = 'scored' then x.score end as score
   from submissions x
   join zalo_owners o on o.submission_id=x.id and o.submitted_at=x.submitted_at
   where o.student_id=p.id and x.assignment_id=a.id and x.submitted_at >= now() - interval '14 days'
   order by date_trunc('week', x.submitted_at at time zone 'Asia/Ho_Chi_Minh'), x.submitted_at desc, x.id desc
 ) recent
 ),'[]'::jsonb),
 'score',case when not a.hide_score and sub.status='scored' then sub.score end)
 order by a.due_at nulls last,a.id)
 from assignment_assignments aa join assignments a on a.id=aa.assignment_id
 left join lateral (select x.* from submissions x join zalo_owners o on o.submission_id=x.id and o.submitted_at=x.submitted_at
 where o.student_id=p.id and x.assignment_id=a.id order by x.submitted_at desc limit 1) sub on true
 where aa.student_id=p.id and not a.is_hidden and exists(select from questions q where q.assignment_id=a.id and q.type<>'section')
 ),'[]'::jsonb),'slots',coalesce((
 select jsonb_agg(jsonb_build_object('day',a.day_of_week,'start',left(h.start_time::text,5),'end',left(h.end_time::text,5),'name',h.name) order by a.day_of_week,h.start_time)
 from schedule_registrations r join available_schedules a on a.id=r.available_schedule_id join shifts h on h.id=a.shift_id
 where r.student_id=p.id),'[]'::jsonb)) from zalo_active p where p.id=sid
$$;

create function public.zalo_link_change() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.state='approved' and not exists(select from zalo_active where id=new.student_id) then raise exception 'inactive'; end if;
 insert into zalo_history(link_id,state,paused,opted_out) values(new.id,new.state,new.paused,new.opted_out);
 if tg_op='UPDATE' and old.state='pending' and new.state in ('approved','rejected') then
  insert into zalo_jobs(dedup,link_id,kind,payload) values('decision:'||new.id,new.id,'decision',jsonb_build_object('state',new.state));
 end if;
 return new;
end $$;
create trigger zalo_link_log after insert or update of state,paused,opted_out on public.zalo_links for each row execute function public.zalo_link_change();


-- Snapshot comparison also covers bulk imports and schedule replacements.
alter table public.zalo_links add column baseline jsonb, add column revision bigint not null default 0;
create function public.zalo_baseline() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.state='approved' then new.baseline:=zalo_snapshot(new.student_id); end if;
 return new;
end $$;
create trigger zalo_initial before update of state,paused,opted_out on public.zalo_links for each row execute function public.zalo_baseline();

create or replace function public.zalo_scan() returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare l zalo_links; s jsonb; item jsonb; prev jsonb; k text; cfg zalo_config;
begin
 select * into cfg from zalo_config;
 for l in select * from zalo_links where state='approved' order by id for update loop
  s:=zalo_snapshot(l.student_id);
  if s is not distinct from l.baseline then continue; end if;
  update zalo_links set baseline=s,revision=revision+1 where id=l.id;
  if not cfg.enabled or l.paused or l.opted_out or s is null or l.baseline is null then continue; end if;
  if s->'slots'<>l.baseline->'slots' and cfg.settings->'changes' is distinct from 'false'::jsonb
   and l.notifications->'changes' is distinct from 'false'::jsonb then
   insert into zalo_jobs(dedup,kind,link_id,payload) values(l.id||':slots:'||l.revision,'changes',l.id,jsonb_build_object('before',l.baseline->'slots','after',s->'slots'));
  end if;
  for item in select value from jsonb_array_elements(s->'work') loop
   select value into prev from jsonb_array_elements(l.baseline->'work') where value->>'id'=item->>'id';
   if item->>'done' = 'false' and prev->>'due' is not null and item->>'due' is not null
     and (item->>'due')::timestamptz > greatest((prev->>'due')::timestamptz, now())
     and cfg.settings->'extension' is distinct from 'false'::jsonb
     and l.notifications->'extension' is distinct from 'false'::jsonb then
    insert into zalo_jobs(dedup,kind,link_id,payload,expires)
    values(l.id||':'||l.revision||':extension:'||(item->>'id'), 'extension', l.id, item,
      least((item->>'due')::timestamptz, now() + interval '24 hours'));
   end if;
   k:=case when item->>'score' is not null and item->>'score' is distinct from prev->>'score' then 'results'
           when prev is null and item->>'done'='false' then 'new' end;
   if k is not null and cfg.settings->k is distinct from 'false'::jsonb
    and l.notifications->k is distinct from 'false'::jsonb then
    insert into zalo_jobs(dedup,kind,link_id,payload) values(l.id||':'||l.revision||':'||k||':'||(item->>'id'),k,l.id,item);
   end if;
  end loop;
 end loop;
end $$;

-- Transactional outbox marker. Optional pg_net hook only runs after commit.
create table public.zalo_events(id bigint primary key, created_at timestamptz default now());
alter table public.zalo_events enable row level security;
revoke all on public.zalo_events from public,anon,authenticated;
grant all on public.zalo_events to service_role;
create function public.zalo_mark() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if exists(select from zalo_config where enabled) then
  insert into zalo_events(id) values(txid_current()) on conflict do nothing;
 end if;
 return null;
exception when others then raise warning 'Zalo event deferred to scheduled scan'; return null;
end $$;
do $$ declare t text; begin
 foreach t in array array['assignments','assignment_assignments','questions','submissions','zalo_owners','schedule_registrations','available_schedules','shifts'] loop
  execute format('create trigger zalo_change after insert or update or delete on public.%I for each statement execute function public.zalo_mark()',t);
 end loop;
end $$;

-- Do not flood students with old events when the global switch is restored.
create function public.zalo_switch() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if old.enabled and not new.enabled then
  update zalo_jobs set state='skipped',reason='Đã tắt gửi',updated_at=now() where state in ('queued','retry');
 elsif new.enabled and not old.enabled then
  update zalo_links set baseline=zalo_snapshot(student_id) where state='approved';
 end if;
 return new;
end $$;
revoke all on function public.zalo_switch() from public,anon,authenticated;
create trigger zalo_toggle after update of enabled on public.zalo_config for each row execute function public.zalo_switch();

create or replace function public.zalo_claim() returns setof public.zalo_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare c zalo_config; j zalo_jobs; m date:=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 select * into c from zalo_config for update;
 if not c.enabled or c.next_call>now() or c.blocked_until>now() then return; end if;
 if c.period is distinct from m then c.used:=0; end if;
 if c.used>=c.budget then return; end if;
 select * into j from zalo_jobs where state in ('queued','retry') and available<=now() and expires>now()
 order by (kind in ('public','reply','decision')) desc,created_at limit 1 for update skip locked;
 if not found then return; end if;
 update zalo_config set used=c.used+1,period=m,next_call=now()+interval '1 second' where singleton = true;
 return query update zalo_jobs set state='sending',updated_at=now(),attempts=attempts+1 where id=j.id returning *;
end $$;

create function public.zalo_audit() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if old.state='sending' then insert into zalo_attempts(job_id,state,reason) values(new.id,new.state,new.reason); end if;
 return new;
end $$;
create trigger zalo_audit after update of state on public.zalo_jobs for each row execute function public.zalo_audit();

do $$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('zalo_snapshot','zalo_scan','zalo_claim','zalo_audit','zalo_mark','zalo_baseline','zalo_link_change') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;

create function public.zalo_schedule_followup() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  insert into public.zalo_jobs (dedup, link_id, kind, payload, expires)
  values (new.dedup || ':week', new.link_id, 'changes_week',
    jsonb_build_object('after', new.payload->'after'), new.expires)
  on conflict (dedup) do nothing;
  return null;
end;
$$;

create trigger zalo_schedule_followup
after update of state on public.zalo_jobs
for each row when (old.state is distinct from new.state and new.state = 'sent' and new.kind = 'changes')
execute function public.zalo_schedule_followup();

revoke execute on function public.zalo_schedule_followup() from public, anon, authenticated;

-- Zalo Bot: quản trị và điểm danh
create table public.zalo_admins (
 id uuid primary key default gen_random_uuid(), chat_id text unique not null, display_name text not null,
 state text not null check(state in ('confirm','pending','approved')),
 requested_at timestamptz not null default now(), approved_at timestamptz,
 code text, preferences jsonb not null default '{}'
);
create unique index zalo_single_admin on public.zalo_admins(state) where state='approved';
create table public.zalo_attendance (
 code bigint generated always as identity primary key, admin_id uuid references public.zalo_admins on delete cascade not null,
 lesson_date date not null, slot_id uuid not null, profile_id uuid not null, student_name text not null,
 period text not null, recorded_subject text, done boolean not null default false,
 unique(admin_id,lesson_date,slot_id,profile_id)
);
alter table public.zalo_admins enable row level security;
alter table public.zalo_attendance enable row level security;
revoke all on public.zalo_admins, public.zalo_attendance from public,anon,authenticated;
grant select,update,delete on public.zalo_admins to service_role;

-- Use the existing throttled queue. Only approved recipients can receive reports.
create function public.zalo_admin_send(a public.zalo_admins, category text, token text, body text, expiry timestamptz)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare part int:=0; chunk text; boundary int;
begin
 if a.state<>'approved' or a.preferences->category='false'::jsonb or nullif(body,'') is null then return; end if;
 while length(body)>0 loop
   -- UTF-8 byte bound also keeps emoji-heavy messages within the UTF-16 limit.
   chunk:=left(body,1850);
   while octet_length(chunk)+length(chunk)>3940 loop chunk:=left(chunk,length(chunk)-50); end loop;
   if length(chunk)<length(body) then
     boundary:=strpos(reverse(chunk),E'\n');
     if boundary>0 and boundary<length(chunk) then chunk:=left(chunk,length(chunk)-boundary+1); end if;
   end if;
   body:=substr(body,length(chunk)+1);
   insert into zalo_jobs(dedup,chat_id,kind,payload,expires)
   values('admin:'||a.id||':'||category||':'||token||':'||part,a.chat_id,'public',
     jsonb_build_object('adminId',a.id,'category',category,'text',chunk),expiry)
   on conflict(dedup) do nothing;
   part:=part+1;
 end loop;
end $$;

-- BEGIN ZALO_REPORTS_AND_LINKING (20261221001100)
-- One shared prompt for scheduled messages and /diemdanh.
create or replace function public.zalo_pending_lessons(recipient uuid) returns text
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
 codes bigint[]; rows_text text; one_name text; one_period text; one_date date;
begin
 select array_agg(code order by code), min(student_name), min(period), min(lesson_date),
   string_agg('#'||code||' · '||to_char(lesson_date,'DD/MM')||' · '||period||' · '||student_name,E'\n' order by code)
 into codes,one_name,one_period,one_date,rows_text
 from zalo_attendance where admin_id=recipient and not done and lesson_date between today-6 and today;
 if codes is null then return 'Không còn ca nào chờ điểm danh trong 7 ngày qua, anh Quân nhé.'; end if;
 if cardinality(codes)=1 then
   return '📋 ĐIỂM DANH CA '||upper(one_period)||' · '||to_char(one_date,'DD/MM')||
     E'\n\nAnh Quân dạy '||one_name||E' môn gì?\n\nTOÁN · LÝ · NGHỈ';
 end if;
 return '📋 CÒN '||cardinality(codes)||E' CA CHƯA ĐIỂM DANH\n\n'||rows_text||
   E'\n\nAnh Quân nhắn gộp theo mã ca nhé. Ví dụ: '||codes[1]||'T '||codes[2]||E'L\nT = Toán · L = Lý · N = Nghỉ';
end $$;
revoke all on function public.zalo_pending_lessons(uuid) from public,anon,authenticated;


-- BEGIN ZALO_COMMANDS
create table if not exists public.zalo_classes(
 student_id uuid primary key references student_profiles on delete cascade,
 grade smallint not null check(grade between 1 and 12)
);
alter table public.zalo_classes enable row level security;
revoke all on public.zalo_classes from public,anon,authenticated;
create table if not exists public.zalo_actions(
 id uuid primary key default gen_random_uuid(), admin_id uuid not null, event_id text unique not null,
 action text not null, summary text not null, args jsonb not null default '{}',
 status text not null default 'preview', created_at timestamptz not null default now(), result text
);
-- BEGIN SYNC_RECEIPTS
create or replace function public.skip_completed_calendar_prompt() returns trigger
language plpgsql set search_path='' as $$
begin
  update public.zalo_jobs set state='skipped', reason='Tháng này đã đồng bộ', updated_at=now()
  where state in ('queued','retry') and dedup like 'admin:%:sync:'||new.period||':%';
  return new;
end $$;
drop trigger if exists skip_completed_calendar_prompt on public.calendar_sync_months;
create trigger skip_completed_calendar_prompt after insert or update on public.calendar_sync_months
for each row execute function public.skip_completed_calendar_prompt();

insert into public.calendar_sync_months(period,synced_at)
select args->>'period',max(created_at) from public.zalo_actions
where action='dongbo' and status='done' and result like 'Tháng % ca đồng bộ%'
  and args->>'period' ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
group by args->>'period' on conflict do nothing;

-- Only preserve logged adjustments still matching the exact submission and current grade.
with changes as (
  select s.id,s.submitted_at,s.score,a.args,
    first_value(a.args->'before'->>'score') over (partition by s.id order by a.created_at,a.id) original,
    row_number() over (partition by s.id order by a.created_at desc,a.id desc) pos
  from public.zalo_actions a join public.submissions s on s.id::text=a.args->>'target'
    and s.submitted_at=(a.args->'before'->>'submitted_at')::timestamptz
  where a.action in ('suadiem','chamdiem') and a.status='done'
)
insert into public.submission_score_overrides(submission_id,submitted_at,calculated_score)
select id,submitted_at,original::numeric from changes
where pos=1 and not (args?'reset') and score=(args->>'score')::numeric
on conflict do nothing;
-- END SYNC_RECEIPTS

create index if not exists zalo_action_recent on public.zalo_actions(admin_id,created_at desc);
create table if not exists public.zalo_payments(
 id uuid primary key, student_id uuid references students not null, period date not null, amount bigint not null check(amount>0),
 created_at timestamptz default now()
);
alter table public.zalo_actions enable row level security;
alter table public.zalo_payments enable row level security;
revoke all on public.zalo_actions,public.zalo_payments from public,anon,authenticated;
grant select,update on public.zalo_actions to service_role;

-- Claim a confirmed calendar action only for a currently approved, enabled administrator.
create or replace function public.zalo_claim_calendar() returns setof public.zalo_actions
language sql security definer set search_path=public,pg_temp as $$
 update zalo_actions set status='running' where id=(
 select t.id from zalo_actions t join zalo_admins a on a.id=t.admin_id
 where t.status='queued' and t.action in ('dongbo','themca','doica','xoaca')
 and t.created_at>now()-interval '10 minutes' and a.state='approved'
 and a.preferences->'commands' is distinct from 'false'::jsonb and exists(select from zalo_config where enabled)
 order by t.created_at limit 1 for update of t skip locked
 ) returning *
$$;
revoke all on function public.zalo_claim_calendar() from public,anon,authenticated;
grant execute on function public.zalo_claim_calendar() to service_role;
create or replace function public.zalo_web_attendance() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare a zalo_admins; pupil text;
begin
 if current_setting('dbaq.bot_mark',true)='yes' or not exists(select from zalo_config where enabled) then return new; end if;
 select * into a from zalo_admins where state='approved';
 if not found then return new; end if;
 select name into pupil from students where id=new.student_id;
 perform zalo_admin_send(a,'webAttendance',new.id::text,E'✅ ĐÃ ĐIỂM DANH TRÊN WEB\n'||pupil||' · '||
 case new.subject when 'Toan' then 'Toán' when 'Ly' then 'Vật lý' else 'Hóa' end||' · '||to_char(new.teaching_date,'DD/MM/YYYY'),now()+interval '1 day');
 insert into zalo_events(id) values(txid_current()) on conflict do nothing;
 return new;
end $$;
drop trigger if exists zalo_web_mark on teaching_sessions;
create trigger zalo_web_mark after insert on teaching_sessions for each row execute function zalo_web_attendance();

create or replace function public.zalo_key(t text) returns text language sql immutable as $$
 select trim(regexp_replace(translate(lower(t),'áàảãạăắằẳẵặâấầẩẫậéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵđ',
 repeat('a',17)||repeat('e',11)||repeat('i',5)||repeat('o',17)||repeat('u',11)||repeat('y',5)||'d'),'[[:space:]]+',' ','g'))
$$;

create or replace function public.zalo_execute(a zalo_admins, task zalo_actions) returns text
language plpgsql set search_path=public,pg_temp as $$
declare j jsonb:=task.args; op text:=task.action; target uuid:=(j->>'target')::uuid; n int; affected int;
begin
 if j?'batch' then
   if op='giaobai' then
     insert into assignment_assignments(assignment_id,student_id)
     select b.id,p.id from assignments b join jsonb_array_elements(j->'batch') x on to_jsonb(b)=x->'before'
     cross join lateral jsonb_array_elements_text(x->'students') student
     join zalo_active p on p.id=student::uuid on conflict do nothing;
   elsif op in ('giahan','congbo','andiem','anbai','hienbai') then
     update assignments b set
       due_at=case when op='giahan' then (j->>'due')::timestamptz else due_at end,
       is_hidden=case when op in ('anbai','hienbai') then op='anbai' else is_hidden end,
       hide_score=case when op in ('andiem','congbo') then op='andiem' else hide_score end,updated_at=now()
     from jsonb_array_elements(j->'batch') x where to_jsonb(b)=x->'before' and (op<>'giahan' or (j->>'due')::timestamptz>now());
   else raise no_data_found; end if;
   get diagnostics affected=row_count;
   if affected<>(j->>'count')::int then raise no_data_found; end if;
   return '✅ Đã cập nhật '||affected||' mục.'||E'\n'||task.summary;
 elsif op='xeplop' then
   insert into zalo_classes(student_id,grade) values(target,(j->>'grade')::int)
   on conflict(student_id) do update set grade=excluded.grade;
 elsif op='restore' then
   update assignments b set title=j->'old'->>'title',due_at=(j->'old'->>'due_at')::timestamptz,
    duration_minutes=(j->'old'->>'duration_minutes')::int,total_score=(j->'old'->>'total_score')::numeric,
    is_hidden=(j->'old'->>'is_hidden')::boolean,hide_score=(j->'old'->>'hide_score')::boolean,updated_at=now()
    where b.id=target and to_jsonb(b)=j->'before';
 elsif op in ('dongbo','themca','doica','xoaca') then
   update zalo_actions set status='queued' where id=task.id;
   return 'Đang xử lý. Mình sẽ báo kết quả cho Anh Quân ngay khi xong.';
 elsif op in ('giahan','anbai','hienbai','congbo','andiem','suabai') then
   update assignments b set
     due_at=case when op='giahan' then (j->>'due')::timestamptz else due_at end,
     is_hidden=case when op in ('anbai','hienbai') then op='anbai' else is_hidden end,
     hide_score=case when op in ('andiem','congbo') then op='andiem' else hide_score end,
     title=coalesce(j->>'title',title),
     duration_minutes=case when j?'duration' then (j->>'duration')::int else duration_minutes end,
     total_score=coalesce((j->>'total')::numeric,total_score),updated_at=now()
   where b.id=target and to_jsonb(b)=j->'before' and (op<>'giahan' or (j->>'due')::timestamptz>now());
 elsif op='giaobai' then
   insert into assignment_assignments(assignment_id,student_id)
   select b.id,p.id from assignments b cross join zalo_active p where b.id=target and to_jsonb(b)=j->'before'
    and p.id in (select value::uuid from jsonb_array_elements_text(j->'ids')) on conflict do nothing;
 elsif op='thubai' then
   delete from assignment_assignments where assignment_id=target and id in (select value::uuid from jsonb_array_elements_text(j->'ids'));
 elsif op in ('duyet','tuchoi','huylienket','batnhac','tatnhac') then
   update zalo_links l set state=case op when 'duyet' then 'approved' when 'tuchoi' then 'rejected' when 'huylienket' then 'revoked' else state end,
    paused=case when op in ('batnhac','tatnhac') then op='tatnhac' else paused end,
    approved_at=case when op='duyet' then now() else approved_at end,changed_at=now()
    where id=target and state=j->>'state' and changed_at is not distinct from (j->>'changed')::timestamptz;
 elsif op in ('nhacbai','nhachan','guilich','guitin','guilai','guiketqua') then
   insert into zalo_jobs(link_id,dedup,kind,payload)
   select l.id,'command:'||task.id||':'||l.id,j->>'kind',j->'payload' from zalo_links l
   where l.id in (select value::uuid from jsonb_array_elements_text(j->'ids')) and l.state='approved' and not l.paused and not l.opted_out;
 elsif op='moca' then
   insert into available_schedules(day_of_week,shift_id) values((j->>'day')::int,target);
 elsif op='dongca' then
   lock table schedule_registrations in share row exclusive mode;
   delete from available_schedules where id=target and not exists(select from schedule_registrations where available_schedule_id=target);
 elsif op='suagia' then
   update students set salary_per_session=(j->>'amount')::int where id=target and salary_per_session=(j->>'old')::int;
 elsif op in ('dadong','dongmotphan') then
   insert into zalo_payments(id,student_id,period,amount) values(task.id,target,(j->>'period')::date,(j->>'amount')::bigint);
 elsif op='hoantac' then
   delete from zalo_payments where id=target;
 elsif op='suadiemdanh' then
   update teaching_sessions set subject=j->>'subject' where id=target and subject=j->>'old';
 elsif op in ('suadiem','chamdiem') then
   perform 1 from submissions s where id=target and to_jsonb(s)=j->'before' for update;
   if not found then raise sqlstate 'P0002'; end if;
   if j?'reset' then
     delete from submission_score_overrides o using submissions s
     where o.submission_id=target and s.id=target and s.submitted_at=o.submitted_at
       and o.calculated_score=(j->>'score')::numeric;
     if not found then raise sqlstate 'P0002'; end if;
   else
     insert into submission_score_overrides as o(submission_id,submitted_at,calculated_score)
     select id,submitted_at,score from submissions where id=target
     on conflict(submission_id) do update set submitted_at=excluded.submitted_at,calculated_score=excluded.calculated_score
     where o.submitted_at<>excluded.submitted_at;
   end if;
   update submissions set score=(j->>'score')::numeric,status='scored' where id=target;
 else return 'Lệnh chưa được hỗ trợ.'; end if;
 get diagnostics n=row_count;
 if n<>coalesce(jsonb_array_length(j->'ids'),1) then raise exception 'stale' using errcode='P0002'; end if;
 if op in ('giahan','anbai','hienbai','congbo','andiem','suabai') then
   update zalo_actions set args=args||jsonb_build_object('after',(select to_jsonb(b) from assignments b where b.id=target)) where id=task.id;
 end if;
 return '✅ '||case when j?'kind' then 'Đã xếp hàng gửi' else 'Đã cập nhật' end||E'\n'||task.summary;
end $$;

create or replace function public.zalo_command(a zalo_admins,eid text,raw text) returns text
language plpgsql set search_path=public,pg_temp set timezone='Asia/Ho_Chi_Minh' as $$
declare
 msg text:=trim(raw); k text:=zalo_key(msg); op text; arg text; action_label text; parts text[]; q text; v text; w text;
 today date:=current_date; firstday date:=date_trunc('month',today)::date; monday date:=date_trunc('week',today)::date;
 base text:='https://dbaq-lms.vercel.app'; task zalo_actions; j jsonb:='{}'; body text; note text; pass text;
 b assignments; st students; person student_profiles; ids uuid[]; names text; rec record; due timestamptz;
 sid uuid; dest uuid; original uuid; group_titles text[]; member_ids uuid[]; batch jsonb:='[]'; affected int:=0; atime text; sub submissions; l zalo_links; keyid uuid:=gen_random_uuid();
begin
 if a.preferences->'commands'='false'::jsonb then return 'Quản trị qua Zalo đang tắt. Anh Quân có thể bật lại trong Cài đặt trên web.'; end if;
 if k='dong bo '||to_char(today,'MM/YYYY') and exists(select from zalo_jobs where
 dedup='admin:'||a.id||':sync:'||to_char(today,'YYYY-MM')||':0' and state='sent' and expires>now()) then
   if exists(select from calendar_sync_months where period=to_char(today,'YYYY-MM')) then return 'Tháng này đã đồng bộ Google Calendar rồi nhé.'; end if;
   if exists(select from zalo_actions where admin_id=a.id and action='dongbo' and args->>'period'=to_char(today,'YYYY-MM')
      and status in ('queued','running')) then return 'Tháng này đã có yêu cầu đồng bộ. Nhắn /nhatky để kiểm tra nhé.'; end if;
   insert into zalo_actions(admin_id,event_id,action,summary,status,args) values(a.id,eid,'dongbo','Đồng bộ lịch tháng '||to_char(today,'MM/YYYY'),'queued',jsonb_build_object('period',to_char(today,'YYYY-MM')));
   return 'Đang đồng bộ lịch tháng '||to_char(today,'MM/YYYY')||'. Mình sẽ báo khi xong.';
 end if;
 if k in ('xac nhan','huy') or k ~ '^xac nhan [a-f0-9]{6}$' then
   select * into task from zalo_actions where admin_id=a.id and status='preview' for update;
   if not found then return 'Không có thao tác chờ xác nhận. Nhắn /menu để chọn việc cần làm.'; end if;
   if k='huy' or task.created_at<now()-interval '5 minutes' then
     update zalo_actions set status='cancelled' where id=task.id;
     return case when k='huy' then 'Đã hủy yêu cầu. Chưa thay đổi dữ liệu.' else 'Đã hủy vì quá 5 phút. Anh Quân gửi lại yêu cầu để xem trước nhé.' end;
   end if;
   if k<>task.args->>'pass' then return 'Mã chưa khớp. Anh Quân sao chép cả dòng xác nhận kèm mã trong tin gần nhất nhé.'; end if;
   begin
     update zalo_actions set status='done' where id=task.id;
     body:=zalo_execute(a,task);
   exception when integrity_constraint_violation or no_data_found then
     update zalo_actions set status='conflict' where id=task.id;
     return 'Dữ liệu đã thay đổi hoặc bị trùng. Anh Quân kiểm tra lại nhé.';
   end;
   return body;
 end if;
 msg:=case when k ~ '^[1-9]$' then '0'||k else k end;
 msg:=case msg when '01' then '/tongquan' when '02' then '/tuan' when '03' then '/thang' when '04' then '/baitap'
 when '05' then '/giaobai' when '06' then '/bainop' when '07' then '/lich' when '08' then '/diemdanh'
 when '09' then '/catrong' when '10' then '/hocsinh' when '11' then '/danglam' when '12' then '/hocphi'
 when '13' then '/guitin' when '14' then '/lienket' when '15' then '/hanmuc' else trim(raw) end;
 if k in ('nhac em ay','nhac em ay di','nhac bai em ay','gui lich em ay') then
   select p.full_name into names from zalo_dialogs d join student_profiles p on p.id=d.picked where d.chat_id=a.chat_id and d.expires>now();
   if names is null then return 'Anh Quân nhắn /hoso Họ tên trước nhé.'; end if;
   msg:=case when k='gui lich em ay' then '/guilich ' else '/nhacbai ' end||names;
 end if;
 if k like 'nhac bai %' and k<>'nhac bai em ay' then msg:='/nhacbai '||substr(msg,10); end if;
 if k like 'gui lich cho %' then msg:='/guilich '||substr(msg,14); end if;
 if k like 'gia han %' then msg:='/giahan '||regexp_replace(regexp_replace(substr(msg,9),'^(bài|bai) (tập |tap )?','','i'),' (đến|den) ',' | ','i'); end if;
 if k like 'giao bai %' then msg:='/giaobai '||regexp_replace(substr(msg,10),' cho (tất cả học sinh |tat ca hoc sinh )?',' | ','i'); end if;
 if k in ('lich tuan nay','lich tuan toi') then msg:=case when k='lich tuan nay' then '/tuannay' else '/tuantoi' end;
 elsif k like 'lich %' then msg:='/lich '||substr(msg,6); end if;
 op:=zalo_key(ltrim(split_part(msg,' ',1),'/')); arg:=trim(substr(msg,length(split_part(msg,' ',1))+1));
 parts:=regexp_split_to_array(arg,'\s*\|\s*'); q:=zalo_key(coalesce(parts[1],'')); v:=parts[2]; w:=parts[3];
 action_label:=case op
 when 'duyet' then 'Duyệt liên kết' when 'tuchoi' then 'Từ chối liên kết' when 'huylienket' then 'Hủy liên kết'
 when 'batnhac' then 'Bật thông báo' when 'tatnhac' then 'Tạm dừng thông báo'
 when 'nhachan' then 'Nhắc hạn nộp' when 'nhacbai' then 'Nhắc bài chưa nộp' when 'guitin' then 'Gửi tin nhắn'
 when 'guilich' then case when zalo_key(v)='tuan toi' then 'Gửi lịch tuần tới' else 'Gửi lịch tuần này' end
 when 'guiketqua' then 'Gửi kết quả đã công bố' when 'guilai' then 'Gửi lại theo dữ liệu hiện tại'
 when 'themca' then 'Thêm ca học' when 'xoaca' then 'Gỡ học sinh khỏi ca' when 'doica' then 'Đổi ca học'
 when 'giahan' then 'Gia hạn nộp bài' when 'giaobai' then 'Giao bài' when 'thubai' then 'Thu hồi bài'
 when 'anbai' then 'Ẩn bài' when 'hienbai' then 'Hiển thị bài' when 'andiem' then 'Ẩn điểm'
 when 'congbo' then 'Công bố điểm' when 'suabai' then 'Sửa bài' when 'chamdiem' then 'Chấm điểm'
 when 'suadiem' then 'Sửa điểm' else op end;
 if op in ('menu','start','help') then
 return $menu$🎓 QUẢN TRỊ DBAQ LMS
Anh Quân nhắn số để chọn mục. Ví dụ, nhắn 7 để xem lịch dạy tuần này.

🔷 BÁO CÁO
01 · Hôm nay
02 · Từ đầu tuần đến nay
03 · Từ đầu tháng đến nay

🔷 BÀI TẬP
04 · Xem bài tập và Quiz
05 · Giao bài cho học sinh hoặc cả lớp
06 · Xem bài vừa nộp và điểm

🔷 LỊCH DẠY
07 · Xem lịch dạy tuần này
08 · Điểm danh các buổi còn thiếu
09 · Tìm ca trống trong tuần

🔷 HỌC SINH
10 · Xem danh sách và tra hồ sơ
11 · Xem ai đang làm bài
12 · Xem học phí tháng này

🔷 ZALO
13 · Gửi tin hoặc nhắc làm bài
14 · Duyệt liên kết tài khoản
15 · Kiểm tra số lượt gửi còn lại

/lenh · Xem ví dụ theo từng việc
/nhatky · Xem các thao tác gần đây$menu$;
 elsif op='lenh' then
 return case q
 when '1' then $guide$📚 QUẢN LÝ BÀI TẬP
/baitap · Tìm tên và mã bài
/hethan · Xem các bài đã hết hạn

Giao Đề A cho cả lớp 11
/giaobai Đề A | Lớp 11

Thu hồi bài của một em
/thubai Đề A | An Minh

Gia hạn hai bài đến 22 giờ ngày mai
/giahan Đề A; Đề B | mai 22:00

Đổi thời gian làm bài thành 45 phút
/suabai Đề A | phút | 45

Ẩn hoặc hiện lại đề
/anbai Đề A
/hienbai Đề A

/link Đề A · Lấy đường dẫn làm bài
/xuatpdf Đề A · Mở trang xuất PDF$guide$
 when '2' then $guide$📋 BÀI NỘP VÀ ĐIỂM
/danglam · Xem ai đang làm bài
/bainop Đề A · Xem bài đã nộp
/chuacham · Tìm bài chờ chấm
/thongkebai Đề A · Xem điểm trung bình
/theodoi Đề A · Mở trang theo dõi

Sửa tổng điểm trên thang 10
/suadiem Đề A | An Minh | 8,5
/suadiem Đề A | An Minh | tự động · Bỏ điểm nhập tay

Công bố điểm cho học sinh
/congbo Đề A

Ẩn điểm của bài
/andiem Đề A

Gửi điểm đã công bố cho một em
/guiketqua An Minh | Đề A$guide$
 when '3' then $guide$📅 LỊCH DẠY VÀ ĐIỂM DANH
/homnay · Lịch hôm nay
/ngaymai · Lịch ngày mai
/tuantoi · Lịch tuần tới
/catrong · Các ca còn trống

Đổi lịch cố định từ thứ Hai ca 1 sang thứ Ba ca 2
/doica An Minh | 2 Ca 1 | 3 Ca 2

Mở ca trống rồi thêm học sinh
/moca 2 | Ca 1
/themca An Minh | 2 Ca 1

Gỡ học sinh rồi đóng ca trống
/xoaca An Minh | 2 Ca 1
/dongca 2 | Ca 1

Dùng số 2 đến 7 cho thứ Hai đến thứ Bảy, số 8 cho Chủ nhật.

/dongbo · Đồng bộ tháng lên Google Calendar
/diemdanh · Xem buổi chưa điểm danh
/lichsuday · Tra mã buổi đã ghi
/suadiemdanh Mã | Toán · Sửa môn đã dạy$guide$
 when '4' then $guide$📋 HỌC SINH VÀ HỌC PHÍ
/hocsinh · Xem danh sách lớp
/hoso An Minh · Xem tiến độ làm bài
/xeplop An Minh | 11 · Xếp vào lớp 11

/hocphi · Xem học phí tháng này
/chuadong · Xem các khoản còn thiếu
/banggia · Xem đơn giá mỗi buổi

Ghi nhận vừa thu thêm 500.000 đồng
/dadong An Minh | 500000

Đổi đơn giá thành 250.000 đồng mỗi buổi, chỉ áp dụng khi điểm danh mới
/suagia An Minh | 250000$guide$
 when '5' then $guide$📋 TIN NHẮN VÀ LIÊN KẾT
/guitin · Xem mẫu gửi tin
/lienket · Tra mã liên kết
/duyet Mã · Duyệt yêu cầu
/tuchoi Mã · Từ chối yêu cầu
/huylienket Mã · Gỡ liên kết đã duyệt

/tatnhac An Minh · Tạm dừng thông báo
/batnhac An Minh · Cho nhận lại thông báo
/hangdoi · Kiểm tra tin chưa gửi được
/lichsutin · Tra mã tin đã gửi
/guilai Mã · Gửi lại theo dữ liệu hiện tại$guide$
 else $guide$📋 HƯỚNG DẪN NHANH
Anh Quân nhắn /lenh kèm số mục. Ví dụ, nhắn /lenh 3 để xem cách đổi ca.

/lenh 1 · Giao bài, sửa bài và gia hạn
/lenh 2 · Xem bài nộp và sửa điểm
/lenh 3 · Đổi lịch và điểm danh
/lenh 4 · Quản lý học sinh và học phí
/lenh 5 · Gửi tin và duyệt liên kết

Khi dùng mẫu, thay tên bài và họ tên học sinh. Giữ dấu | để ngăn cách các phần.

/hoantac · Hoàn tác thay đổi gần nhất nếu còn trong 5 phút và được hỗ trợ
/menu · Quay lại danh sách chính$guide$ end;
 elsif op in ('tongquan','tuan','thang') then
 select '📊 '||case op when 'tuan' then 'TUẦN NÀY' when 'thang' then 'THÁNG NÀY' else 'HÔM NAY' end||E'\n'||case when d=today then '' else to_char(d,'DD/MM')||' – ' end||to_char(today,'DD/MM/YYYY')||E'\nBuổi đã dạy: '||(select count(*) from teaching_sessions where teaching_date between d and today)||
 E'\nBài đã nộp: '||(select count(*) from submissions where submitted_at::date between d and today)||
 E'\n\n🔷 ĐANG CHỜ XỬ LÝ (mọi thời điểm)\nBài chờ chấm: '||(select count(*) from submissions where status='pending')||
 E'\nLiên kết chờ duyệt: '||(select count(*) from zalo_links where state='pending')||
 E'\nTin gửi thất bại: '||(select count(*) from zalo_jobs where state='failed') into body from (select case op when 'tuan' then monday when 'thang' then firstday else today end d) t;
 return body;
 elsif op in ('lich','homnay','ngaymai','tuannay','tuantoi','catrong','lichhs') then
 if q='hom nay' then op:='homnay';q:=''; elsif q in ('mai','ngay mai') then op:='ngaymai';q:=''; end if;
 select string_agg(to_char(dt,'DD/MM')||' · '||left(start_time::text,5)||' · '||name||' · '||coalesce(full_name,'Trống'),E'\n' order by dt,start_time) into body
 from (select monday+(case when op='tuantoi' or (op='ngaymai' and today=monday+6) then 7 else 0 end)+av.day_of_week-2 dt,h.start_time,h.name,p.full_name
 from available_schedules av join shifts h on av.shift_id=h.id left join schedule_registrations r on r.available_schedule_id=av.id left join student_profiles p on p.id=r.student_id) z
 where (op<>'homnay' or dt=today) and (op<>'ngaymai' or dt in (today+1,today-6)) and (op<>'catrong' or full_name is null)
 and (q='' or strpos(zalo_key(full_name),q)>0);
 return '📅 '||case op when 'homnay' then 'LỊCH HÔM NAY' when 'ngaymai' then 'LỊCH NGÀY MAI' when 'tuantoi' then 'LỊCH TUẦN TỚI' when 'catrong' then 'CA TRỐNG TUẦN NÀY' else 'LỊCH TUẦN NÀY' end||E'\n'||coalesce(body,case when op='catrong' then 'Không còn ca trống đã mở.' else 'Không có ca phù hợp.' end)||E'\n\n/lenh 3 · Xem cách thêm, đổi hoặc xóa ca';
 elsif op in ('baitap','hethan') then
 select string_agg(left(id::text,8)||' · '||title||' · '||coalesce(to_char(due_at,'DD/MM HH24:MI'),'Không hạn')||case when is_hidden then ' · Ẩn' else '' end,E'\n') into body
 from (select * from assignments where strpos(zalo_key(title),q)>0 and (op<>'hethan' or due_at<now()) order by created_at desc limit 25) x;
 return case when op='hethan' then '📚 BÀI ĐÃ HẾT HẠN' else '📚 BÀI TẬP VÀ QUIZ' end||E'\n'||coalesce(body,'Không tìm thấy bài phù hợp.')||E'\n\nHiển thị tối đa 25 bài mới nhất. Nhắn /baitap kèm vài chữ trong tên để tìm. Có thể dùng mã đầu dòng thay tên bài.\n/lenh 1 · Xem cách giao bài và gia hạn';
 elsif op='xeplop' then
 if coalesce(v,'') !~ '^([1-9]|1[012])$' then return '/xeplop Họ tên | 11'; end if;
 select * into strict person from student_profiles where zalo_key(full_name)=q;
 note:=person.full_name||' → Lớp '||v; j:=jsonb_build_object('target',person.id,'grade',v);
 elsif op in ('hocsinh','tim','hoso','diem','tientrinh') then
 if q='' or op in ('hocsinh','tim') then
 select string_agg(full_name||coalesce(' · Lớp '||c.grade,''),E'\n' order by full_name) into body from student_profiles p left join zalo_classes c on c.student_id=p.id where strpos(zalo_key(full_name),q)>0;
 return E'📋 DANH SÁCH HỌC SINH\n'||coalesce(body,'Không tìm thấy học sinh.')||E'\n\nĐể xem tiến độ, nhắn /hoso kèm họ tên đầy đủ. Ví dụ\n/hoso Nguyễn Minh Anh';
 end if;
 select * into strict person from student_profiles where zalo_key(full_name)=q;
 select string_agg((x->>'title')||case when x->>'done'='true' then ' · Đã nộp '||coalesce(x->>'score','') else ' · Chưa nộp' end,E'\n') into body from jsonb_array_elements(zalo_snapshot(person.id)->'work') x;
 update zalo_dialogs set picked=person.id,expires=now()+interval '5 minutes' where chat_id=a.chat_id;
 return person.full_name||E'\n'||coalesce(body,'Chưa có bài.')||E'\n\nĐể nhắc em làm bài, nhắn\n/nhacbai '||person.full_name;
 elsif op in ('bainop','chuacham','danglam') then
 if op='danglam' then
 select string_agg(s.student_name||' · '||t.title,E'\n') into body from student_sessions s join assignments t on t.id=s.assignment_id where s.status='active' and s.last_activity_at>now()-interval '2 minutes';
 else
 select string_agg(student_name||' · '||title||' · '||coalesce(score::text,'Chờ chấm')||E'\n'||base||'/admin/assignments/'||assignment_id||'?tab=students&sid='||id,E'\n') into body
 from (select s.*,t.title from submissions s join assignments t on t.id=s.assignment_id where (op<>'chuacham' or status='pending') and strpos(zalo_key(t.title),q)>0 order by submitted_at desc limit 10) x;
 end if;
 if op='danglam' then return E'📋 HỌC SINH ĐANG LÀM BÀI\n'||coalesce(body,'Không có em nào hoạt động trong 2 phút qua.'); end if;
 return case when op='chuacham' then '📋 BÀI CHỜ CHẤM' else '📋 BÀI NỘP GẦN NHẤT' end||E'\n'||coalesce(body,'Chưa có bài nộp phù hợp.')||E'\n\n/lenh 2 · Xem cách sửa và công bố điểm';

 elsif op in ('lichsuday','buoiday','suadiemdanh') then
 if op='suadiemdanh' then
 select t.*,s.name into strict rec from teaching_sessions t join students s on s.id=t.student_id where left(t.id::text,8)=q;
 if coalesce(zalo_key(v),'') not in ('toan','ly','hoa') then return '/suadiemdanh Mã | Toán hoặc Lý hoặc Hóa'; end if;
 note:='Sửa môn đã dạy · '||rec.name||' · '||to_char(rec.teaching_date,'DD/MM/YYYY')||' · '||case rec.subject when 'Toan' then 'Toán' when 'Ly' then 'Lý' else 'Hóa' end||' → '||v;
 j:=jsonb_build_object('target',rec.id,'old',rec.subject,'subject',initcap(zalo_key(v)));
 else
 select string_agg(left(t.id::text,8)||' · '||to_char(teaching_date,'DD/MM')||' · '||s.name||' · '||case t.subject when 'Toan' then 'Toán' when 'Ly' then 'Lý' else 'Hóa' end,E'\n' order by teaching_date desc) into body
 from teaching_sessions t join students s on s.id=t.student_id where teaching_date between firstday and today and strpos(zalo_key(s.name),q)>0;
 return E'📅 BUỔI ĐÃ DẠY THÁNG NÀY\n'||coalesce(body,'Chưa ghi buổi dạy nào.')||E'\n\nDùng mã đầu dòng để sửa môn. Ví dụ\n/suadiemdanh Mã | Toán';
 end if;
 elsif op in ('hocphi','phieuthu','chuadong','doanhthu','banggia') then
 with fees as (select s.name,s.salary_per_session price,
 coalesce((select sum(session_fee) from teaching_sessions where student_id=s.id and teaching_date between firstday and today),0) fee,
 (select count(*) from teaching_sessions where student_id=s.id and teaching_date between firstday and today) lessons,
 coalesce((select sum(amount_paid.amount) from zalo_payments amount_paid where student_id=s.id and period=firstday),0) paid
 from students s where strpos(zalo_key(s.name),q)>0)
 select string_agg(name||case when op='banggia' then ' · '||translate(to_char(price,'FM999,999,999,990'),',','.')||'đ/buổi'
 else ' · '||lessons||E' buổi\nHọc phí: '||translate(to_char(fee,'FM999,999,999,990'),',','.')||'đ · Đã thu: '||translate(to_char(paid,'FM999,999,999,990'),',','.')||'đ'||
 case when paid<fee then E'\nCòn thiếu: '||translate(to_char(fee-paid,'FM999,999,999,990'),',','.')||'đ' else '' end end,E'\n\n' order by name)
 ||case when op='banggia' then '' else E'\n\n🔷 TỔNG CỘNG\nDự kiến: '||translate(to_char(sum(fee),'FM999,999,999,990'),',','.')||E'đ\nĐã thu: '||translate(to_char(sum(paid),'FM999,999,999,990'),',','.')||'đ' end into body from fees where op<>'chuadong' or fee>paid;
 return case op when 'banggia' then '📋 ĐƠN GIÁ MỖI BUỔI' when 'chuadong' then '📋 HỌC PHÍ CÒN THIẾU' else '📋 HỌC PHÍ' end||
 ' · '||to_char(today,'MM/YYYY')||E'\n'||coalesce(body,'Không có khoản phù hợp.')||E'\n\n/lenh 4 · Xem cách ghi nhận tiền đã thu';
 elsif op in ('dadong','dongmotphan','suagia') then
 if coalesce(v,'') !~ '^[1-9][0-9]{0,8}$' then return '/'||op||' Họ tên | Số tiền (VD 500000)'; end if;
 select * into strict st from students where zalo_key(name)=q;
 note:=case when op='suagia' then 'Đổi đơn giá mỗi buổi (chỉ áp dụng khi điểm danh mới)' else 'Ghi thêm tiền đã thu tháng '||to_char(today,'MM/YYYY') end||' · '||st.name||' · '||translate(to_char(v::bigint,'FM999,999,999,990'),',','.')||'đ';
 j:=jsonb_build_object('target',st.id,'amount',v,'old',st.salary_per_session,'period',firstday);
 elsif op='hoantac' then
 select * into strict task from zalo_actions where admin_id=a.id and status='done' and created_at>now()-interval '5 minutes' order by created_at desc limit 1;
 note:='Hoàn tác · '||task.summary||' (không thu hồi tin đã gửi)';
 if task.action in ('dadong','dongmotphan') then j:=jsonb_build_object('target',task.id);
 elsif task.args?'after' then
   op:='restore';j:=jsonb_build_object('target',task.args->>'target','before',task.args->'after','old',task.args->'before');
 else return 'Thao tác gần nhất không hỗ trợ hoàn tác.'; end if;
 elsif op='nhatky' then
 select string_agg(to_char(created_at,'DD/MM HH24:MI')||' · '||
 case status when 'preview' then 'Chờ xác nhận' when 'done' then 'Đã xử lý' when 'queued' then 'Chờ xử lý'
 when 'running' then 'Đang xử lý' when 'expired' then 'Hết hạn xác nhận' when 'cancelled' then 'Đã hủy'
 when 'conflict' then 'Dữ liệu đã thay đổi' else 'Cần kiểm tra' end||E'\n'||summary||coalesce(E'\n'||result,''),E'\n\n' order by created_at desc)
 into body from (select * from zalo_actions where admin_id=a.id order by created_at desc limit 10) x;
 return E'📋 THAO TÁC GẦN ĐÂY\n'||coalesce(body,'Chưa có thao tác nào qua Zalo.');
 elsif op='hanmuc' then
 select E'📊 LƯỢT GỬI ZALO · '||to_char(today,'MM/YYYY')||E'\nĐã dùng '||spent||' trong '||budget||E' lượt.\nCòn '||greatest(0,budget-spent)||E' lượt theo hạn mức đã đặt trên LMS.\n\nĐể đổi hạn mức, vào Zalo Bot → Thông báo trên web.' into body from (select budget,case when period=firstday then used else 0 end spent from zalo_config) z; return body;
 elsif op in ('hangdoi','lichsutin') then
 select string_agg(left(id::text,8)||' · '||case state when 'sent' then 'Đã gửi' when 'queued' then 'Chờ gửi'
 when 'sending' then 'Đang gửi' when 'failed' then 'Gửi thất bại' when 'retry' then 'Chờ gửi lại'
 when 'skipped' then 'Đã bỏ qua' else 'Chưa rõ kết quả' end||E'\n'||coalesce(left(payload->>'sentText',120),left(payload->>'text',120),
 case kind when 'results' then 'Thông báo điểm' when 'new' then 'Bài tập mới' when 'extension' then 'Gia hạn bài tập'
 when 'reminder' then 'Tin nhắc học sinh' when 'decision' then 'Kết quả duyệt liên kết' else 'Thông báo cho học sinh' end),E'\n\n' order by created_at desc) into body
 from (select * from zalo_jobs where link_id is not null and (op='lichsutin' or state in ('queued','retry','failed')) order by created_at desc limit 10) x;
 return case when op='hangdoi' then '📋 TIN CHỜ GỬI HOẶC GỬI THẤT BẠI' else '📋 TIN GẦN NHẤT GỬI CHO HỌC SINH' end||E'\n'||coalesce(body,'Không có tin nào.');
 elsif op in ('lienket','duyet','tuchoi','huylienket','batnhac','tatnhac') then
 if op='lienket' then
 select string_agg(case z.state when 'pending' then 'Chờ duyệt' else 'Đã liên kết' end||' · Mã '||left(z.id::text,8)||E'\nHọc sinh: '||p.full_name||E'\nZalo: '||z.display_name,E'\n\n' order by z.state desc,z.created_at desc) into body from zalo_links z join student_profiles p on p.id=z.student_id where z.state in ('pending','approved');
 return E'📋 LIÊN KẾT ZALO\n'||coalesce(body,'Chưa có yêu cầu liên kết.')||
 case when exists(select from zalo_links where state='pending') then E'\n\nKiểm tra họ tên và tài khoản Zalo, rồi thay Mã bằng mã của yêu cầu chờ duyệt.\n/duyet Mã · Chấp nhận\n/tuchoi Mã · Từ chối' else '' end;
 end if;
 select z.* into strict l from zalo_links z join student_profiles p on p.id=z.student_id where (zalo_key(p.full_name)=q or left(z.id::text,8)=q)
 and z.state=case when op in ('duyet','tuchoi') then 'pending' else 'approved' end;
 select full_name into names from student_profiles where id=l.student_id;
 note:=action_label||E'\nHọc sinh: '||names||E'\nZalo: '||l.display_name||E'\nMã liên kết: '||left(l.id::text,8);
 j:=jsonb_build_object('target',l.id,'changed',l.changed_at,'state',l.state);
 elsif op in ('nhachan','nhacbai','guilich','guitin','guiketqua','guilai') then
 if q='' or (op='guitin' and (coalesce(v,'')='' or w is not null)) then return $send$📋 GỬI TIN CHO HỌC SINH
Anh Quân chọn một mẫu, thay họ tên rồi gửi lại cho bot để xem trước.

🔷 Tin nhắn riêng
/guitin An Minh | Em nhớ mang máy tính nhé!

🔷 Nhắc các bài chưa nộp
/nhacbai An Minh

🔷 Nhắc những bài còn hạn nộp
/nhachan An Minh

🔷 Gửi lịch học tuần tới
/guilich An Minh | tuần tới

Có thể thay An Minh bằng Lớp 11 hoặc tất cả. Bot chỉ xếp hàng gửi sau khi Anh Quân xác nhận.$send$; end if;
 if op='guiketqua' and v is not null then
 select z.id,p.full_name,t.id aid,t.title into strict rec from zalo_links z join zalo_active p on p.id=z.student_id
 join assignment_assignments aa on aa.student_id=p.id join assignments t on t.id=aa.assignment_id
 where zalo_key(p.full_name)=q and zalo_key(t.title)=zalo_key(v) and z.state='approved' and not z.paused and not z.opted_out
 and z.notifications->'results' is distinct from 'false'::jsonb and exists(select from zalo_config where settings->'results'='true'::jsonb)
 and not t.is_hidden and not t.hide_score and exists(select from submissions u join zalo_owners o on o.submission_id=u.id and o.submitted_at=u.submitted_at
 where u.assignment_id=t.id and u.status='scored' and u.score is not null and o.student_id=p.id);
 select value into strict j from jsonb_array_elements(zalo_snapshot((select student_id from zalo_links where id=rec.id))->'work')
 where value->>'id'=rec.aid::text and value->>'score' is not null;
 j:=jsonb_build_object('kind','results','payload',jsonb_build_object('id',rec.aid,'score',j->'score'));sid:=rec.id;
 elsif op in ('guilai','guiketqua') then
 select * into strict rec from zalo_jobs where left(id::text,8)=q and link_id is not null and state='sent' and (op='guilai' or kind='results');
 j:=jsonb_build_object('kind','resend','payload',jsonb_build_object('sourceJob',rec.id));
 sid:=rec.link_id;
 else
 j:=case when op='guitin' then jsonb_build_object('kind','manual','payload',jsonb_build_object('text',v))
 else jsonb_build_object('kind','reminder','payload',jsonb_build_object('template',case when op='nhachan' then 'deadline' when op='nhacbai' then 'homework' when zalo_key(v)='tuan toi' then 'nextWeek' else 'currentWeek' end)) end;
 end if;
 select array_agg(z.id),string_agg(p.full_name,', ') into ids,names from zalo_links z join zalo_active p on p.id=z.student_id
 where z.state='approved' and not z.paused and not z.opted_out and
 (case when sid is not null then z.id=sid else q='tat ca' or zalo_key(p.full_name)=q or exists(select from zalo_classes where student_id=p.id and 'lop '||grade=q) end);
 if ids is null then return 'Chưa có người nhận phù hợp. Anh Quân kiểm tra liên kết và cài đặt nhận tin của học sinh trên web nhé.'; end if;
 if q<>'tat ca' and q !~ '^lop ([1-9]|1[012])$' and cardinality(ids)>1 then return 'Có nhiều học sinh trùng tên. Anh Quân chọn người nhận trên web để tránh gửi nhầm nhé.'; end if;
 note:=action_label||E'\nNgười nhận ('||cardinality(ids)||'): '||names||case when op='guitin' then E'\n\n'||v when op='guiketqua' and v is not null then E'\nBài: '||v else '' end;
 j:=j||jsonb_build_object('ids',ids);
 elsif op in ('dongbo','xac') and (op='dongbo' or k='xac nhan dong bo') then
 op:='dongbo';note:='Đồng bộ lịch tháng '||to_char(today,'MM/YYYY')||' lên Google Calendar';
 j:=jsonb_build_object('period',to_char(today,'YYYY-MM'));
 elsif op in ('moca','dongca') then
 if q !~ '^[2-8]$' then return E'Ví dụ cho ca 1 thứ Hai (Chủ nhật dùng số 8)\n/'||op||' 2 | Ca 1'; end if;
 select id into strict sid from shifts where zalo_key(name)=zalo_key(v);
 if op='dongca' then select av.id into strict sid from available_schedules av where day_of_week=q::int and shift_id=sid and not exists(select from schedule_registrations where available_schedule_id=av.id); end if;
 note:=case op when 'moca' then 'Mở' else 'Đóng' end||' ca trống · '||arg;
 j:=jsonb_build_object('target',sid,'day',q);
 elsif op in ('themca','doica','xoaca') then
 if coalesce(v,'') !~ '^[2-8] .+' or (op='doica' and coalesce(w,'') !~ '^[2-8] .+') then return E'Anh Quân ghi thứ trước tên ca. Chủ nhật dùng số 8. Ví dụ\n/'||op||' An Minh | 2 Ca 1'||case when op='doica' then ' | 3 Ca 2' else '' end; end if;
 select * into strict person from student_profiles where id in (select id from zalo_active) and zalo_key(full_name)=q;
 if op<>'themca' then
 select r.id,av.id into strict sid,original from schedule_registrations r join available_schedules av on av.id=r.available_schedule_id join shifts h on h.id=av.shift_id
 where r.student_id=person.id and av.day_of_week=left(v,1)::int and zalo_key(h.name)=zalo_key(substr(v,3));
 end if;
 if op<>'xoaca' then
 atime:=case op when 'doica' then w else v end;
 select av.id into strict dest from available_schedules av join shifts h on h.id=av.shift_id where av.day_of_week=left(atime,1)::int and zalo_key(h.name)=zalo_key(substr(atime,3))
 and not exists(select from schedule_registrations where available_schedule_id=av.id);
 end if;
 j:=jsonb_build_object('studentId',person.id,'scheduleId',dest,'registrationId',sid,'fromScheduleId',original);
 note:=action_label||' hằng tuần · '||person.full_name||E'\n'||case when op='doica' then 'Từ ' else '' end||
 case when left(v,1)='8' then 'Chủ nhật' else 'Thứ '||left(v,1) end||' · '||substr(v,3)||
 case when op='doica' then E'\nSang '||case when left(w,1)='8' then 'Chủ nhật' else 'Thứ '||left(w,1) end||' · '||substr(w,3) else '' end;
 elsif op in ('nghihoc','hoctiep') then
 return 'Quản lý tài khoản cần đăng nhập trên web. '||base||'/admin/stats';
 elsif op in ('themhs','suahs','xoahs','qr','daybu','lamlai','nghi','diemdanh','chuadiemdanh') then
 if op in ('diemdanh','chuadiemdanh','nghi') then return zalo_pending_lessons(a.id); end if;
 return 'Anh Quân mở trang quản trị để xử lý yêu cầu này nhé.'||E'\n'||base||'/admin/'||case when op in ('qr','daybu') then 'schedule' when op='lamlai' then 'assignments' else 'stats' end;
 elsif op in ('link','thongkebai','giahan','giaobai','thubai','congbo','andiem','anbai','hienbai','suabai','suadiem','chamdiem','xoabai','xuatpdf','theodoi') then
 if q='' and op='giaobai' then return $assign$📚 GIAO BÀI
Nhắn /baitap để tìm tên hoặc mã bài. Sau đó chọn một mẫu và thay thông tin của lớp mình.

🔷 Giao cho một em
/giaobai Đề A | An Minh

🔷 Giao cho hai em
/giaobai Đề A | An Minh, Gia Hân

🔷 Giao cho cả lớp
/giaobai Đề A | Lớp 11

Dùng dấu | giữa tên bài và người nhận. Bot sẽ bỏ qua những em đã được giao và cho Anh Quân xem danh sách trước khi xác nhận.$assign$; end if;
 if q='' then return 'Anh Quân nhắn /baitap để tra tên bài rồi thử lại theo mẫu này.'||E'\n/'||op||' Đề A'||case op when 'giahan' then ' | mai 22:00' when 'thubai' then ' | An Minh' when 'suabai' then ' | Tên mới' when 'suadiem' then ' | An Minh | 8,5' when 'chamdiem' then ' | An Minh | 8,5' else '' end; end if;
 group_titles:=regexp_split_to_array(q,'\s*;\s*');
 if cardinality(group_titles)>1 and op not in ('giaobai','giahan','congbo','andiem','anbai','hienbai') then return 'Lệnh này chỉ nhận một bài.'; end if;
 select * into strict b from assignments where zalo_key(title)=group_titles[1] or left(id::text,8)=group_titles[1];
 if op='link' then return base||'/assignments/'||b.id||'/start'; end if;
 if op in ('xoabai','xuatpdf','theodoi','thongkebai') then
 select 'Đã giao '||(select count(*) from assignment_assignments where assignment_id=b.id)||' · Bài nộp '||count(*)||' · TB '||coalesce(round(avg(score),2)::text,'—') into body from submissions where assignment_id=b.id;
 return b.title||E'\n'||body||E'\n\n'||case op when 'xuatpdf' then 'Mở tab Soạn câu hỏi rồi chọn Xuất PDF.' when 'xoabai' then 'Để xóa bài, Anh Quân cần xác nhận trên web.' else 'Mở trang bài nộp để xem từng học sinh.' end||E'\n'||base||'/admin/assignments/'||b.id||'?tab='||case op when 'xuatpdf' then 'questions' when 'xoabai' then 'overview' else 'students' end;
 end if;
 note:=action_label||' · '||b.title;
 j:=jsonb_build_object('target',b.id,'before',to_jsonb(b));
 if op='giahan' then
 if w is not null then return 'Gia hạn áp dụng cho toàn bài. Nhắn /giahan Tên bài | mai 22:00'; end if;
 atime:=replace(replace(zalo_key(v),'ngay mai','mai'),'h',':');
 if atime ~ '^[0-9]{1,2}:([0-9]{2})? mai$' then atime:='mai '||split_part(atime,' ',1); end if;
 if right(atime,1)=':' then atime:=atime||'00'; end if;
 if coalesce(atime,'') !~ '^(mai|[0-9]{2}/[0-9]{2}/[0-9]{4}) ([01]?[0-9]|2[0-3]):[0-5][0-9]$' then return E'Anh Quân nhập ngày và giờ theo định dạng 24 giờ. Ví dụ\n/giahan Đề A | mai 22:00\n/giahan Đề A | 25/12/2027 22:00'; end if;
 due:=(case when atime like 'mai %' then today+1 else to_date(split_part(atime,' ',1),'DD/MM/YYYY') end+split_part(atime,' ',2)::time) at time zone 'Asia/Ho_Chi_Minh';
 if due<=greatest(b.due_at,now()) then return 'Hạn mới cần muộn hơn '||to_char(greatest(b.due_at,now()),'HH24:MI DD/MM/YYYY')||'. Anh Quân chọn lại thời gian nhé.'; end if;
 note:=note||' → '||to_char(due,'DD/MM/YYYY HH24:MI')||' · Áp dụng cho toàn bài';
 j:=j||jsonb_build_object('due',due);
 elsif op='suabai' then
 if coalesce(v,'')='' then return '/suabai Tên cũ | Tên mới'; end if;
 if zalo_key(v)='phut' and w ~ '^[1-9][0-9]{0,2}$' then
   note:=note||' → '||w||' phút';j:=j||jsonb_build_object('duration',w);
 elsif zalo_key(v)='diem' and w ~ '^[1-9][0-9]?$' then
   note:=note||' → '||w||' điểm';j:=j||jsonb_build_object('total',w);
 elsif w is null then note:=note||' → '||v;j:=j||jsonb_build_object('title',v);
 else return '/suabai Tên bài | phút | 45 hoặc /suabai Tên bài | điểm | 10'; end if;
 elsif op in ('suadiem','chamdiem') then
 select * into strict sub from submissions where assignment_id=b.id and zalo_key(student_name)=zalo_key(v);
 if zalo_key(w)='tu dong' then
   select calculated_score::text into w from submission_score_overrides where submission_id=sub.id and submitted_at=sub.submitted_at;
   if w is null then return 'Chưa có điểm tự động để khôi phục. Anh Quân chấm từng câu trên web trước nhé.'; end if;
   j:=jsonb_build_object('target',sub.id,'before',to_jsonb(sub),'reset',true,'score',w);
   note:=note||' · '||sub.student_name||' → dùng lại điểm tự động '||w||'/10';
 else
 if coalesce(w,'') !~ '^[0-9]{1,3}([.,][0-9]{1,2})?$' or replace(w,',','.')::numeric>10 then return E'Nhập điểm từ 0 đến 10, tối đa hai chữ số sau dấu phẩy. Ví dụ\n/suadiem Đề A | An Minh | 8,5'; end if;
 note:=note||' · '||sub.student_name||' → '||w||' điểm (giữ khi chấm lại từng câu)';
 j:=jsonb_build_object('target',sub.id,'before',to_jsonb(sub),'score',replace(w,',','.'));
 end if;
 elsif op in ('giaobai','thubai') then
 if coalesce(v,'')='' then return '/giaobai Tên bài | Họ tên, Họ tên'; end if;
 if zalo_key(v) ~ '^lop ([1-9]|1[012])$' and op='giaobai' then
 select array_agg(p.id),string_agg(p.full_name,E'\n• ' order by p.full_name) into ids,names from zalo_active p join zalo_classes c on c.student_id=p.id
 where c.grade=split_part(zalo_key(v),' ',2)::int and (cardinality(group_titles)>1 or not exists(select from assignment_assignments where assignment_id=b.id and student_id=p.id));
 if ids is null then return 'Không còn học sinh cần giao. Nhắn /xeplop Họ tên | 11 để xếp lớp.'; end if;
 note:=note||' · '||v||E'\n• '||names;
 else
 foreach atime in array string_to_array(v,',') loop
 select * into strict person from student_profiles where id in (select id from zalo_active) and zalo_key(full_name)=zalo_key(atime);
 if op='giaobai' then
   if (cardinality(group_titles)=1 and exists(select from assignment_assignments where assignment_id=b.id and student_id=person.id)) or person.id=any(ids) then continue; end if;
   sid:=person.id;
 else select id into strict sid from assignment_assignments where student_id=person.id and assignment_id=b.id; end if;
 ids:=array_append(ids,sid);note:=note||E'\n• '||person.full_name;
 end loop;
 end if;
 if ids is null then return 'Các em đã được giao bài này rồi.'; end if;
 j:=j||jsonb_build_object('ids',ids);
 end if;
 if cardinality(group_titles)>1 then
   note:=action_label||case when op='giahan' then ' → '||to_char(due,'DD/MM/YYYY HH24:MI') else '' end;
   foreach atime in array group_titles loop
     select * into strict b from assignments where zalo_key(title)=atime or left(id::text,8)=atime;
     if exists(select from jsonb_array_elements(batch) x where x->'before'->>'id'=b.id::text) then return 'Tên bài bị lặp.'; end if;
     if op='giahan' and b.due_at>=due then return 'Hạn mới phải muộn hơn hạn hiện tại của '||b.title; end if;
     if op='giaobai' then
       select array_agg(p.id),string_agg(p.full_name,', ') into member_ids,names from zalo_active p
       where p.id=any(ids) and not exists(select from assignment_assignments where assignment_id=b.id and student_id=p.id);
       if member_ids is null then continue; end if;
     end if;
     affected:=affected+coalesce(cardinality(member_ids),1);
     note:=note||E'\n• '||b.title||case when op='giaobai' then ' → '||names else '' end;
     batch:=batch||jsonb_build_array(jsonb_build_object('before',to_jsonb(b),'students',member_ids));
   end loop;
   if affected=0 then return 'Đã giao đủ bài rồi.'; end if;
   j:=jsonb_build_object('batch',batch,'count',affected,'due',due);
 end if;
 else return 'Anh Quân nhắn /menu hoặc /lenh để xem cách dùng nhé.'; end if;
 pass:='xac nhan'||case when op in ('restore','hoantac','suadiem','chamdiem','xoaca','huylienket','duyet','nghihoc','hoctiep','thubai','congbo','dadong','dongmotphan','suagia') or cardinality(ids)>1 or j?'batch' then ' '||left(keyid::text,6) else '' end;
 insert into zalo_actions(id,admin_id,event_id,action,summary,args) values(keyid,a.id,eid,op,note,j||jsonb_build_object('pass',pass));
 return E'📋 XEM LẠI THÔNG TIN\n'||note||E'\n\nNếu thông tin đúng, Anh Quân gửi dòng dưới đây trong vòng 5 phút.\nXÁC NHẬN'||substr(pass,9)||E'\n\nNhắn HỦY để bỏ qua.';
exception when no_data_found then return case
 when op='hoantac' then 'Không có thao tác nào có thể hoàn tác trong 5 phút qua.'
 when op in ('themca','xoaca','doica','moca','dongca') then 'Chưa tìm thấy ca phù hợp. Nhắn /lich để kiểm tra lịch hiện tại và /catrong để tìm ca còn trống.'
 when op in ('duyet','tuchoi','huylienket','batnhac','tatnhac') then 'Không tìm thấy liên kết ở trạng thái cần xử lý. Nhắn /lienket để xem mã và trạng thái mới nhất.'
 when op='guiketqua' then 'Chưa thể gửi điểm. Kiểm tra tên bài, học sinh, quyền công bố điểm và cài đặt nhận tin.'
 when op in ('hoso','xeplop','diem','tientrinh') then 'Không tìm thấy học sinh. Nhắn /hocsinh để kiểm tra họ tên đầy đủ.'
 when op in ('dadong','suagia','dongmotphan') then 'Không tìm thấy em này trong sổ dạy. Nhắn /banggia để kiểm tra tên.'
 else 'Chưa tìm thấy thông tin khớp. Anh Quân nhắn /baitap để tra mã bài hoặc /hocsinh để kiểm tra họ tên nhé.' end;
 when too_many_rows then return 'Có nhiều kết quả trùng nhau. Anh Quân dùng mã hoặc kiểm tra trên web nhé.';
 when data_exception then return 'Mình chưa đọc được thông tin vừa nhập. Anh Quân nhắn /lenh để xem mẫu rồi gửi lại nhé.';
end $$;
revoke all on function public.zalo_execute(zalo_admins,zalo_actions),public.zalo_command(zalo_admins,text,text),public.zalo_web_attendance() from public,anon,authenticated;
create or replace function public.zalo_mark_lessons(a public.zalo_admins, msg text) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare item zalo_attendance; token text; cmd text; sid uuid; subject_code text;
 today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; pending bigint[]; month_count bigint; out_text text:='';
begin
 cmd:=trim(regexp_replace(replace(replace(lower(msg),'toán','t'),'lý','l'),'[,;[:space:]]+',' ','g'));
 cmd:=replace(replace(cmd,'toan','t'),'ly','l');
 cmd:=replace(replace(cmd,'nghỉ','n'),'nghi','n');
 select array_agg(code) into pending from zalo_attendance
 where admin_id=a.id and not done and lesson_date between today-6 and today;
 if cmd in ('t','l','n') and cardinality(pending)=1 then cmd:=pending[1]::text||cmd; end if;
 if pending is null or cmd !~ '^[0-9]{1,15}[tln]( [0-9]{1,15}[tln])*$' then
   return zalo_pending_lessons(a.id);
 end if;
 -- Validate the whole batch before recording any attendance.
 if (select count(distinct left(x,-1)) from unnest(string_to_array(cmd,' ')) x)<>cardinality(string_to_array(cmd,' ')) then
   return 'Có mã ca bị lặp nên chưa ghi buổi nào. Anh Quân nhắn /diemdanh để xem lại nhé.'; end if;
 begin
 foreach token in array string_to_array(cmd,' ') loop
   select * into strict item from zalo_attendance where code=left(token,-1)::bigint and admin_id=a.id
     and not done and lesson_date between today-6 and today for update;
   if right(token,1)='n' then
     update zalo_attendance set done=true where code=item.code;
     out_text:=out_text||'#'||item.code||' '||item.student_name||E' · Nghỉ, không ghi buổi\n';
     continue;
   end if;
   subject_code:=case right(token,1) when 't' then 'Toan' else 'Ly' end;
   select s.id into strict sid from students s join student_profiles p on lower(trim(p.full_name))=lower(trim(s.name))
     where lower(trim(p.full_name))=lower(trim(item.student_name)) and p.id=item.profile_id
     and not exists(select 1 from student_profiles x where x.id<>p.id and lower(trim(x.full_name))=lower(trim(p.full_name)));
   lock table teaching_sessions in share row exclusive mode;
   if (select count(*) from teaching_sessions where student_id=sid and teaching_date=item.lesson_date
      and subject in (subject_code,case subject_code when 'Toan' then 'Toán' else 'Lý' end)) <=
      (select count(*) from zalo_attendance where admin_id=a.id and profile_id=item.profile_id
       and lesson_date=item.lesson_date and recorded_subject=subject_code) then
     perform set_config('dbaq.bot_mark','yes',true);
     insert into teaching_sessions(student_id,teaching_date,subject) values(sid,item.lesson_date,subject_code);
     perform set_config('dbaq.bot_mark','no',true);
   else
     out_text:=out_text||'Đã có trong sổ · ';
   end if;
   update zalo_attendance set done=true,recorded_subject=subject_code where code=item.code;
   select count(*) into month_count from teaching_sessions where student_id=sid
     and teaching_date>=date_trunc('month',item.lesson_date)::date
     and teaching_date<date_trunc('month',item.lesson_date)+interval '1 month';
   out_text:=out_text||'#'||item.code||' '||item.student_name||' · '||to_char(item.lesson_date,'DD/MM')||' · '||
     case subject_code when 'Toan' then 'Toán' else 'Lý' end||
     ' · Tháng '||to_char(item.lesson_date,'MM')||': '||month_count||E' buổi\n';
 end loop;
 exception when no_data_found or too_many_rows then
   return 'Chưa ghi buổi nào. Anh Quân kiểm tra mã ca bằng /diemdanh nhé. Nếu mã đúng, xem lại hồ sơ học sinh trong Lịch dạy.';
 end;
 return E'✅ ĐIỂM DANH\n'||out_text;
end $$;

-- Cron every five minutes, Vietnam local time. Also scan submissions on event wakes.
create or replace function public.zalo_admin_scan(origin text, event_only boolean) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare a zalo_admins; local_now timestamp:=now() at time zone 'Asia/Ho_Chi_Minh';
 today date:=local_now::date; hr int:=extract(hour from local_now); rec record; body text; details text;
 work_count int:=0; assigned bigint:=0; submitted bigint:=0; recipients bigint; completed bigint; tuition bigint;
 due boolean; scheduled boolean; ticket bigint; tally text; key_date text:=today::text;
begin
 if not exists(select from zalo_config where enabled) then return; end if;
 if not event_only then
   delete from zalo_admins where state<>'approved' and requested_at<now()-interval '10 minutes';
   delete from zalo_attendance where lesson_date<today-6;
 end if;
 select * into a from zalo_admins where state='approved';
 if not found then return; end if;
 for rec in select x.id,x.duration_seconds,x.submitted_at,x.student_name,x.score,x.status,t.title,t.id aid
   from submissions x join assignments t on t.id=x.assignment_id
   where a.preferences->'submission' is distinct from 'false'::jsonb and x.submitted_at>=greatest(a.approved_at,now()-interval '24 hours') and x.submitted_at<=now()
   and not exists(select from zalo_jobs where dedup='admin:'||a.id||':submission:'||x.id||':'||extract(epoch from x.submitted_at)||':0')
 loop
   perform zalo_admin_send(a,'submission',rec.id||':'||extract(epoch from rec.submitted_at),
    E'📚 BÀI VỪA NỘP\n'||rec.student_name||E'\n🔷 '||rec.title||E'\n'||
    case when rec.status='scored' and rec.score is not null then 'Điểm: '||round(rec.score::numeric,2)||'/10' else 'Chờ chấm điểm' end||
    case when rec.duration_seconds is null then '' else E'\nThời gian làm bài: '||
      case when rec.duration_seconds>=60 then (rec.duration_seconds/60)||' phút ' else '' end||
      (rec.duration_seconds%60)||' giây' end||
    E'\n\n👉 Xem bài làm\n'||origin||'/admin/assignments/'||rec.aid||'?tab=students&sid='||rec.id,now()+interval '1 day');
 end loop;
 if event_only then return; end if;
 update zalo_actions set status='expired' where status='preview' and created_at<now()-interval '5 minutes';
 update zalo_actions set status='expired' where status='queued' and created_at<now()-interval '10 minutes';
 update zalo_actions set status='failed',result='Quá thời gian. Kiểm tra Google Calendar trước khi thử lại.' where status='running' and created_at<now()-interval '15 minutes';
 if extract(day from today)=1 and hr>=7 and a.preferences->'commands' is distinct from 'false'::jsonb
 and not exists(select from calendar_sync_months where period=to_char(today,'YYYY-MM'))
 and not exists(select from zalo_actions where admin_id=a.id and action='dongbo' and args->>'period'=to_char(today,'YYYY-MM') and status in ('queued','running'))
 and not exists(select from zalo_jobs where dedup='admin:'||a.id||':sync:'||to_char(today,'YYYY-MM')||':0') then
   perform zalo_admin_send(a,'sync',to_char(today,'YYYY-MM'),
    E'📅 THÁNG MỚI · '||to_char(today,'MM/YYYY')||E'\nAnh Quân muốn đồng bộ lịch tháng này lên Google Calendar không? Nhắn ĐỒNG BỘ '||to_char(today,'MM/YYYY')||' để xác nhận hôm nay, hoặc bỏ qua nếu chưa cần nhé.',
    (today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
 end if;
 scheduled:=hr=21 and not exists(select from zalo_jobs where dedup='admin:'||a.id||':daily:'||key_date||':0');
 body:='';
 for rec in select t.id,t.title,t.due_at from assignments t
    where not t.is_hidden and ((scheduled and t.due_at>now()) or
      (t.due_at<=now() and t.due_at>=greatest(a.approved_at,now()-interval '24 hours')
       and not exists(select from zalo_jobs where dedup='admin:'||a.id||':expired:'||t.id||':'||extract(epoch from t.due_at)||':0')))
    and exists(select from questions q where q.assignment_id=t.id and q.type<>'section')
    order by t.due_at,t.id
 loop
   due:=rec.due_at<=now();
   select case when due then
      'Đã nộp: '||count(x.id)||'/'||count(*)||' · Điểm TB: '||coalesce(round(avg(x.score) filter(where x.status='scored')::numeric,2)::text,'chưa có điểm')
      ||E'\nChưa nộp ('||count(*) filter(where x.id is null)||'): '||coalesce(string_agg(p.full_name,', ' order by p.full_name) filter(where x.id is null),'Không có')
    else
      'Chưa nộp: '||coalesce(string_agg(p.full_name,', ' order by p.full_name) filter(where x.id is null),'Không có')
      ||E'\nĐã nộp: '||coalesce(string_agg(p.full_name,', ' order by p.full_name) filter(where x.id is not null),'Chưa có')
    end,count(*),count(x.id) into details,recipients,completed
   from assignment_assignments aa join zalo_active p on p.id=aa.student_id
   left join lateral (
     select s.id,s.status,s.score from submissions s
     left join zalo_owners o on o.submission_id=s.id and o.submitted_at=s.submitted_at
     where s.assignment_id=rec.id and (o.student_id=p.id or
       (o.student_id is null and lower(trim(s.student_name))=lower(trim(p.full_name))
       and not exists(select from student_profiles other where other.id<>p.id and lower(trim(other.full_name))=lower(trim(p.full_name)))))
     order by s.submitted_at desc,s.id desc limit 1
   ) x on true where aa.assignment_id=rec.id having count(*)>0;
   if details is null then continue; end if;
   if due then
     perform zalo_admin_send(a,'expired',rec.id||':'||extract(epoch from rec.due_at),
       E'⌛ BÀI TẬP ĐÃ HẾT HẠN\n🔷 '||rec.title||E'\n'||details||
       case when completed=recipients then E'\n\nCả lớp đã nộp đủ bài.'
         else E'\n\nAnh Quân có muốn gia hạn cho các em chưa nộp không?\n'||origin||'/admin/assignments/'||rec.id||'?tab=overview' end,now()+interval '1 day');
   else
     work_count:=work_count+1;
     assigned:=assigned+recipients;
     submitted:=submitted+completed;
     body:=body||E'\n\n🔷 '||rec.title||' · '||to_char(rec.due_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI DD/MM')||E'\n'||details;
   end if;
 end loop;
 if scheduled and body<>'' then
   perform zalo_admin_send(a,'daily',key_date,'📚 BÀI CÒN HẠN · '||to_char(today,'DD/MM')||
      E'\n'||work_count||' bài · Còn thiếu '||(assigned-submitted)||E' lượt nộp\nĐã nộp: '||
      submitted||'/'||assigned||' lượt ('||round(100.0*submitted/assigned,1)||'%)'||body,(today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
 end if;
 if hr in (10,16,21) and a.preferences->'attendance' is distinct from 'false'::jsonb then
   body:='';
   for rec in select p.id,p.full_name,v.id slot_id,case hr when 10 then 'Sáng' when 16 then 'Chiều' else 'Tối' end period
     from schedule_registrations r join available_schedules v on v.id=r.available_schedule_id
     join shifts h on h.id=v.shift_id join zalo_active p on p.id=r.student_id
     where v.day_of_week=extract(isodow from today)+1 and lower(trim(h.name)) in
       (case hr when 10 then 'ca 1' when 16 then 'ca 2' else 'ca 3' end,
        case hr when 10 then 'ca sáng' when 16 then 'ca chiều' else 'ca tối' end)
     and not exists(select from zalo_attendance old where old.admin_id=a.id and old.lesson_date=today and old.slot_id=v.id and old.profile_id=p.id)
     order by p.full_name
   loop
     insert into zalo_attendance(admin_id,lesson_date,slot_id,profile_id,student_name,period)
     values(a.id,today,rec.slot_id,rec.id,rec.full_name,rec.period) on conflict do nothing returning code into ticket;
     if found then body:=body||E'\n#'||ticket||' · '||rec.period||' · '||rec.full_name; end if;
   end loop;
   if body<>'' then
     perform zalo_admin_send(a,'attendance',key_date||':'||hr||':'||md5(body),
       zalo_pending_lessons(a.id),
       now()+interval '3 hours');
   end if;
 end if;
 if hr=23 and extract(day from today+1)=1 then
   select count(*)||' buổi · '||count(distinct student_id)||E' học sinh\nToán: '||count(*) filter(where subject in ('Toan','Toán'))||
     ' · Lý: '||count(*) filter(where subject in ('Ly','Lý')) into tally from teaching_sessions
     where teaching_date between date_trunc('month',today)::date and today;
   select string_agg(student_name||': '||lessons||' buổi · '||
       replace(to_char(fee,'FM999,999,999,999,990'),',','.')||' đ',E'\n' order by student_name),coalesce(sum(fee),0)
     into details,tuition from (
     select st.name student_name,count(*) lessons,sum(ts.session_fee) fee from teaching_sessions ts join students st on st.id=ts.student_id
     where teaching_date between date_trunc('month',today)::date and today group by st.id,st.name
   ) totals;
   tally:=concat_ws(E'\n\n',tally,details,'Học phí dự kiến: '||replace(to_char(tuition,'FM999,999,999,999,990'),',','.')||' đ');
   perform zalo_admin_send(a,'monthly',key_date,'📊 THỐNG KÊ DẠY · '||to_char(today,'MM/YYYY')||E'\n'||tally||
     E'\n\n👉 Xem và xuất thống kê dạy\n'||origin||'/admin/schedule',now()+interval '1 day');
 end if;
end $$;
-- BEGIN ZALO_CHAT
alter table public.zalo_inbox add column if not exists chat_id text,
 add column if not exists sender_name text, add column if not exists message_text text;
create index if not exists zalo_chat_incoming on public.zalo_inbox(chat_id,created_at desc);
create index if not exists zalo_chat_sent on public.zalo_jobs(updated_at desc) where state='sent';

-- Only delivered jobs belong in conversations. Unsent attempts stay in the delivery log.
create or replace view public.zalo_messages with(security_invoker=true) as
 select chat_id,'in:'||event_id as id,created_at as at_time,true as incoming,
 message_text as body,'[]'::jsonb as styles from public.zalo_inbox
 where chat_id is not null and message_text is not null and created_at>=now()-interval '30 days'
 union all
 select coalesce(j.chat_id,l.chat_id),'out:'||j.id,j.updated_at,false,
 case when j.payload?'verifyAdmin' then '[Đã ẩn mã xác minh]'
 when j.payload?'adminId' then regexp_replace(coalesce(j.payload->>'sentText',j.payload->>'text','[Tin cũ chưa lưu nội dung]'),'XÁC NHẬN [a-f0-9]{6}','XÁC NHẬN ******','gi')
 else coalesce(j.payload->>'sentText',j.payload->>'text','[Tin cũ chưa lưu nội dung]') end,
 coalesce(j.payload->'sentStyles','[]'::jsonb)
 from public.zalo_jobs j left join public.zalo_links l on l.id=j.link_id
 where j.state='sent' and j.updated_at>=now()-interval '30 days' and coalesce(j.chat_id,l.chat_id) is not null;

create or replace view public.zalo_threads with(security_invoker=true) as
 select m.chat_id,m.at_time,m.incoming,left(m.body,120) as preview,
 coalesce(nullif(i.sender_name,''),a.display_name,l.display_name,'Khách Zalo') as display_name,
 p.full_name as student_name,l.id as link_id,a.id is not null as is_admin
 from (select distinct on(chat_id) * from public.zalo_messages order by chat_id,at_time desc,id desc) m
 left join lateral (select sender_name from public.zalo_inbox where chat_id=m.chat_id order by created_at desc limit 1) i on true
 left join lateral (select id,display_name,student_id from public.zalo_links where chat_id=m.chat_id order by created_at desc limit 1) l on true
 left join public.student_profiles p on p.id=l.student_id
 left join public.zalo_admins a on a.chat_id=m.chat_id and a.state='approved';
revoke all on public.zalo_messages,public.zalo_threads from public,anon,authenticated;
grant select(id,full_name) on public.student_profiles to service_role;
grant select on public.zalo_messages,public.zalo_threads to service_role;

create or replace function public.zalo_receive(eid text, cid text, sender text, msg text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare adm zalo_admins; d zalo_dialogs; l zalo_links; answer text; cmd text:=lower(trim(regexp_replace(msg,'[[:space:]]+',' ','g'))); ids uuid[]; n text;
begin
 if not exists(select from zalo_config where enabled) then return; end if;
 insert into zalo_inbox(event_id,created_at,chat_id,sender_name,message_text)
 values(eid,now(),cid,left(sender,100),case
 when msg ~* '^\s*(xác nhận|xac nhan)\s+[a-f0-9]{6}\s*$' then 'XÁC NHẬN [ẩn mã]'
 when msg ~* '^\s*[a-f0-9]{8}\s*$' then '[Đã ẩn mã xác minh]'
 else left(msg,4000) end) on conflict do nothing;
 if not found then return; end if;
 if length(msg)>160 then msg:='/help'; cmd:='/help'; end if;
 insert into zalo_dialogs(chat_id) values(cid) on conflict do nothing;
 select * into d from zalo_dialogs where chat_id=cid for update;
 if d.window_at<now()-interval '5 minutes' then d.hits:=0; d.window_at:=now(); end if;
 if d.hits>=20 and not (d.hits<80 and exists(select from zalo_admins where chat_id=cid and state='approved')) then
  return;
 end if;
 update zalo_dialogs set hits=d.hits+1,window_at=d.window_at where chat_id=cid;
 select * into adm from zalo_admins where chat_id=cid for update;
 if adm.state='approved' then
   if zalo_key(msg) not in ('xac nhan','huy') and zalo_key(msg) !~ '^xac nhan [a-f0-9]{6}$' then
     update zalo_actions set status='cancelled' where admin_id=adm.id and status='preview';
   end if;
   if adm.preferences->'commands'='false'::jsonb then
     update zalo_actions set status='cancelled' where admin_id=adm.id and status='preview';
     answer:='Quản trị qua tin nhắn đang tắt.';
   elsif cmd in ('/diemdanh','/chuadiemdanh','8','08','nghỉ','nghi','toan','toán','lý','ly','t','l','n') or cmd ~ '^[0-9]+(t|l|n|toán|lý|nghỉ)' then
     if adm.preferences->'attendance'='false'::jsonb then answer:='Tính năng điểm danh đang tắt trong cài đặt Zalo Bot.';
     else answer:=zalo_mark_lessons(adm,cmd); end if;
   else answer:=zalo_command(adm,eid,msg); end if;
   perform zalo_admin_send(adm,'reply',eid,answer,now()+interval '10 minutes');
   return;
 elsif cmd='admin' then
   insert into zalo_admins(chat_id,display_name,state) values(cid,left(sender,100),'confirm')
   on conflict(chat_id) do update set requested_at=now(),state='confirm',code=null,display_name=excluded.display_name
     where zalo_admins.state<>'approved';
   update zalo_dialogs set picked=null,candidates=null where chat_id=cid;
   answer:='Anh Quân muốn dùng Zalo này để quản lý lớp học đúng không? Nhắn XÁC NHẬN để liên kết hoặc HỦY để dừng.';
 elsif adm.state='confirm' and cmd in ('xác nhận','xac nhan') and adm.requested_at>now()-interval '10 minutes' then
   update zalo_admins set state='pending',requested_at=now(),code=upper(left(gen_random_uuid()::text,8)) where id=adm.id;
   insert into zalo_jobs(dedup,chat_id,kind,payload,expires) values('reply:'||eid,cid,'public',
    jsonb_build_object('verifyAdmin',adm.id),now()+interval '10 minutes');
   return;
 elsif adm.state='pending' and adm.requested_at>now()-interval '10 minutes' and cmd not in ('hủy','huy','/start') then
   answer:='Anh Quân vào Zalo Bot → Cài đặt trên web để duyệt liên kết nhé.';
 else
   delete from zalo_admins where chat_id=cid and state<>'approved';
 select * into l from zalo_links where chat_id=cid and state in ('pending','approved') for update;
 if l.state='approved' then
  insert into zalo_jobs(dedup,link_id,kind,payload,expires) values('reply:'||eid,l.id,'reply',jsonb_build_object('cmd',left(cmd,60)),now()+interval '10 minutes');
  return;
 elsif l.state='pending' then answer:='Mình đã nhận yêu cầu của em. Em chờ anh Quân duyệt nhé!';
 elsif cmd in ('/start','/help','hủy','huy') or d.hits=0 and cmd like '/%' then
  update zalo_dialogs set picked=null,candidates=null where chat_id=cid;
  answer:='Chào em! Em nhắn họ tên đầy đủ có dấu như trên LMS để liên kết tài khoản nhé.';
 elsif cmd in ('xác nhận','xac nhan') then
  if d.picked is not null and d.expires>now() then
   insert into zalo_links(chat_id,display_name,student_id)
     select cid,left(sender,100),p.id from zalo_active p where p.id=d.picked
       and not exists(select 1 from zalo_active other where other.id<>p.id
         and lower(trim(regexp_replace(other.full_name,'[[:space:]]+',' ','g')))=lower(trim(regexp_replace(p.full_name,'[[:space:]]+',' ','g'))));
   answer:=case when found then 'Mình đã gửi yêu cầu cho anh Quân duyệt rồi nhé!'
     else 'Mình chưa xác định được tài khoản của em. Em nhắn anh Quân kiểm tra giúp nhé.' end;
  else answer:='Em gửi lại họ tên đầy đủ có dấu để mình kiểm tra nhé.';
  end if;
  update zalo_dialogs set candidates=null,picked=null,expires=null where chat_id=cid;
 else
  select array_agg(id),min(full_name) into ids,n from zalo_active
   where cmd<>'' and lower(trim(regexp_replace(full_name,'[[:space:]]+',' ','g')))=cmd;
  update zalo_dialogs set candidates=null,picked=case when cardinality(ids)=1 then ids[1] end,
    expires=now()+interval '10 minutes' where chat_id=cid;
  answer:=case when ids is null then 'Mình chưa tìm thấy tên này. Em kiểm tra lại họ tên và dấu tiếng Việt trên LMS nhé.'
    when cardinality(ids)>1 then 'Có nhiều bạn trùng họ tên với em. Em nhắn anh Quân kiểm tra giúp để tránh liên kết nhầm nhé.'
    else 'Em là '||n||E' đúng không?\n\nNếu đúng, em nhắn XÁC NHẬN nhé. Nếu chưa đúng, em gửi lại họ tên.' end;
 end if;
 end if;
 insert into zalo_jobs(dedup,chat_id,kind,payload,expires) values('reply:'||eid,cid,'public',jsonb_build_object('text',answer),now()+interval '10 minutes');
end $$;

-- END ZALO_CHAT
revoke all on function public.zalo_admin_send(public.zalo_admins,text,text,text,timestamptz),
 public.zalo_mark_lessons(public.zalo_admins,text),public.zalo_admin_scan(text,boolean),
 public.zalo_receive(text,text,text,text) from public,anon,authenticated;
grant execute on function public.zalo_admin_scan(text,boolean),public.zalo_receive(text,text,text,text) to service_role;
-- END ZALO_COMMANDS
-- END ZALO_REPORTS_AND_LINKING

commit;
