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
     insert into teaching_sessions(student_id,teaching_date,subject) values(sid,item.lesson_date,subject_code);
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
     select st.name student_name,count(*) lessons,count(*)*coalesce(st.salary_per_session,0) fee from teaching_sessions ts join students st on st.id=ts.student_id
     where teaching_date between date_trunc('month',today)::date and today group by st.id,st.name,st.salary_per_session
   ) totals;
   tally:=concat_ws(E'\n\n',tally,details,'Học phí dự kiến: '||replace(to_char(tuition,'FM999,999,999,999,990'),',','.')||' đ');
   perform zalo_admin_send(a,'monthly',key_date,'📊 THỐNG KÊ DẠY · '||to_char(today,'MM/YYYY')||E'\n'||tally||
     E'\n\n👉 Xem và xuất thống kê dạy\n'||origin||'/admin/schedule',now()+interval '1 day');
 end if;
end $$;
create or replace function public.zalo_receive(eid text, cid text, sender text, msg text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare adm zalo_admins; d zalo_dialogs; l zalo_links; answer text; cmd text:=lower(trim(regexp_replace(msg,'[[:space:]]+',' ','g'))); ids uuid[]; n text;
begin
 if not exists(select from zalo_config where enabled) then return; end if;
 insert into zalo_inbox values(eid,now()) on conflict do nothing;
 if not found then return; end if;
 insert into zalo_dialogs(chat_id) values(cid) on conflict do nothing;
 select * into d from zalo_dialogs where chat_id=cid for update;
 if d.window_at<now()-interval '5 minutes' then d.hits:=0; d.window_at:=now(); end if;
 if d.hits>=20 then
  return;
 end if;
 update zalo_dialogs set hits=d.hits+1,window_at=d.window_at where chat_id=cid;
 select * into adm from zalo_admins where chat_id=cid for update;
 if adm.state='approved' then
   if adm.preferences->'attendance'='false'::jsonb then answer:='Tính năng điểm danh đang tắt trong cài đặt Zalo Bot.';
   elsif cmd in ('/start','/help') then answer:='Chào anh Quân! Nhắn /diemdanh để xem các ca còn thiếu trong 7 ngày qua nhé.';
   else answer:=zalo_mark_lessons(adm,cmd); end if;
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

revoke all on function public.zalo_admin_send(public.zalo_admins,text,text,text,timestamptz),
 public.zalo_mark_lessons(public.zalo_admins,text),public.zalo_admin_scan(text,boolean),
 public.zalo_receive(text,text,text,text) from public,anon,authenticated;
grant execute on function public.zalo_admin_scan(text,boolean),public.zalo_receive(text,text,text,text) to service_role;
-- END ZALO_REPORTS_AND_LINKING

commit;
