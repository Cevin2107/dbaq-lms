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
      draft_answers = jsonb_set(coalesce(draft_answers,  '{}'::jsonb), '{__sessionMeta}',
        coalesce(draft_answers -> '__sessionMeta', '{}'::jsonb) ||
          jsonb_build_object('activeSince', null, 'activeDurationSeconds', p_duration))
    where id = p_session_id;
  end if;
  return jsonb_build_object('submissionId', saved_id, 'score', p_score);
end;
$$;

revoke all on function public.save_scored_submission(uuid, text, uuid, timestamptz, integer, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.save_scored_submission(uuid, text, uuid, timestamptz, integer, numeric, jsonb) to service_role;
