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
