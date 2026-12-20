begin;
create table public.zalo_config(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false, settings jsonb not null default '{}',
 last_run timestamptz, last_error text, blocked_until timestamptz,
 budget integer not null default 0 check(budget>=0), period date, used integer not null default 0,
 next_call timestamptz
);
insert into public.zalo_config default values;
create table public.zalo_links(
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

create function public.zalo_snapshot(sid uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('name',p.full_name,'work',coalesce((
 select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'subject',a.subject,'due',a.due_at,
 'done',sub.id is not null or exists(select from submissions x where x.assignment_id=a.id
 and lower(trim(x.student_name))=lower(trim(p.full_name))
 and not exists(select from student_profiles y where y.id<>p.id and lower(trim(y.full_name))=lower(trim(p.full_name)))),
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

create function public.zalo_link_change() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.state='approved' and not exists(select from zalo_active where id=new.student_id) then raise exception 'inactive'; end if;
 insert into zalo_history(link_id,state,paused,opted_out) values(new.id,new.state,new.paused,new.opted_out);
 if tg_op='UPDATE' and old.state='pending' and new.state in ('approved','rejected') then
  insert into zalo_jobs(dedup,link_id,kind,payload) values('decision:'||new.id,new.id,'decision',jsonb_build_object('state',new.state));
 end if;
 return new;
end $$;
create trigger zalo_link_log after insert or update of state,paused,opted_out on public.zalo_links for each row execute function public.zalo_link_change();

create function public.zalo_receive(eid text, cid text, sender text, msg text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare d zalo_dialogs; l zalo_links; answer text; cmd text:=lower(trim(msg)); ids uuid[]; n text;
begin
 if not exists(select from zalo_config where enabled) then return; end if;
 insert into zalo_inbox values(eid,now()) on conflict do nothing;
 if not found then return; end if;
 insert into zalo_dialogs(chat_id) values(cid) on conflict do nothing;
 select * into d from zalo_dialogs where chat_id=cid for update;
 if d.window_at<now()-interval '5 minutes' then d.hits:=0; d.window_at:=now(); end if;
 if d.hits>=20 then
  if cmd='/stop' then update zalo_links set opted_out=true,changed_at=now() where chat_id=cid and state='approved' and not opted_out; end if;
  return;
 end if;
 update zalo_dialogs set hits=d.hits+1,window_at=d.window_at where chat_id=cid;
 select * into l from zalo_links where chat_id=cid and state in ('pending','approved') for update;
 if l.state='approved' then
  if cmd in ('/stop','/resume') then
   update zalo_links set opted_out=(cmd='/stop'),changed_at=now() where id=l.id;
  end if;
  insert into zalo_jobs(dedup,link_id,kind,payload,expires) values('reply:'||eid,l.id,'reply',jsonb_build_object('cmd',left(cmd,60)),now()+interval '10 minutes');
  return;
 elsif l.state='pending' then answer:='Yêu cầu đang chờ gia sư duyệt. Em chưa cần đăng ký lại.';
 elsif cmd in ('/start','/help','hủy','huy') or d.hits=0 and cmd like '/%' then
  update zalo_dialogs set picked=null,candidates=null where chat_id=cid;
  answer:='Chào em! Thầy là trợ lý ĐBAQ LMS. Em có thể xem bài tập, lịch học và điểm sau khi liên kết. Hãy gửi đầy đủ họ tên có dấu để tìm hồ sơ.';
 elsif cmd in ('đồng ý','dong y','xác nhận','xac nhan') and d.picked is not null and d.expires>now() then
  insert into zalo_links(chat_id,display_name,student_id) select cid,left(sender,100),id from zalo_active where id=d.picked;
  answer:=case when found then 'Đã gửi yêu cầu. Em chờ gia sư xác nhận nhé!' else 'Hồ sơ không còn khả dụng.' end;
  update zalo_dialogs set picked=null,candidates=null where chat_id=cid;
 elsif cmd ~ '^[1-5]$' and d.expires>now() and d.candidates[case when cmd ~ '^[1-5]$' then cmd::int end] is not null then
  select full_name into n from zalo_active where id=d.candidates[cmd::int];
  update zalo_dialogs set picked=d.candidates[cmd::int] where chat_id=cid;
  answer:='Em chọn '||coalesce(n,'hồ sơ đã hết hạn')||' · '||left(d.candidates[cmd::int]::text,6)||'. Nhắn XÁC NHẬN hoặc HỦY.';
 else
  select array_agg(id order by id),string_agg(i||'. '||full_name||' · '||left(id::text,6),E'\n' order by id) into ids,n
   from (select *,row_number() over(order by id) i from zalo_active where length(cmd)>=3 and lower(trim(full_name))=cmd order by id limit 5) matches;
  update zalo_dialogs set candidates=ids,picked=null,expires=now()+interval '10 minutes' where chat_id=cid;
  answer:=case when ids is null then 'Xin chào! Để xem bài tập, lịch học và điểm, em gửi đầy đủ họ tên có dấu như trên ĐBAQ LMS. Nhắn /start để bắt đầu lại.'
    else E'Chào em! Chọn hồ sơ bằng số. Nếu trùng tên, hỏi gia sư mã bên cạnh trước khi chọn.\n'||n end;
 end if;
 insert into zalo_jobs(dedup,chat_id,kind,payload,expires) values('reply:'||eid,cid,'public',jsonb_build_object('text',answer),now()+interval '10 minutes');
end $$;
-- Snapshot comparison also covers bulk imports and schedule replacements.
alter table public.zalo_links add column baseline jsonb, add column revision bigint not null default 0;
create function public.zalo_baseline() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.state='approved' then new.baseline:=zalo_snapshot(new.student_id); end if;
 return new;
end $$;
create trigger zalo_initial before update of state,paused,opted_out on public.zalo_links for each row execute function public.zalo_baseline();

create function public.zalo_scan() returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare l zalo_links; s jsonb; item jsonb; prev jsonb; k text; cfg zalo_config;
begin
 select * into cfg from zalo_config;
 for l in select * from zalo_links where state='approved' order by id for update loop
  s:=zalo_snapshot(l.student_id);
  if s is not distinct from l.baseline then continue; end if;
  update zalo_links set baseline=s,revision=revision+1 where id=l.id;
  if not cfg.enabled or l.paused or l.opted_out or s is null or l.baseline is null then continue; end if;
  if s->'slots'<>l.baseline->'slots' and cfg.settings->'changes' is distinct from 'false'::jsonb then
   insert into zalo_jobs(dedup,kind,link_id,payload) values(l.id||':slots:'||l.revision,'changes',l.id,jsonb_build_object('before',l.baseline->'slots','after',s->'slots'));
  end if;
  for item in select value from jsonb_array_elements(s->'work') loop
   select value into prev from jsonb_array_elements(l.baseline->'work') where value->>'id'=item->>'id';
   k:=case when item->>'score' is not null and item->>'score' is distinct from prev->>'score' then 'results'
           when prev is null and item->>'done'='false' then 'new' end;
   if k is not null and cfg.settings->k is distinct from 'false'::jsonb then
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

create function public.zalo_claim() returns setof public.zalo_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare c zalo_config; j zalo_jobs; m date:=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 select * into c from zalo_config for update;
 if not c.enabled or c.next_call>now() or c.blocked_until>now() then return; end if;
 if c.period is distinct from m then c.used:=0; end if;
 if c.used>=c.budget then return; end if;
 select * into j from zalo_jobs where state in ('queued','retry') and available<=now() and expires>now()
 order by (kind in ('public','reply','decision')) desc,created_at limit 1 for update skip locked;
 if not found then return; end if;
 update zalo_config set used=c.used+1,period=m,next_call=now()+interval '1 second';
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
 ('zalo_snapshot','zalo_receive','zalo_scan','zalo_claim','zalo_audit','zalo_mark','zalo_baseline','zalo_link_change') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
commit;
