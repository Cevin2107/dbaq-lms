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
