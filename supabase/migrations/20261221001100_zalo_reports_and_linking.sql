begin;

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
commit;
