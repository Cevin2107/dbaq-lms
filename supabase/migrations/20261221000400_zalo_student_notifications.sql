begin;
alter table public.zalo_links add column notifications jsonb not null default '{}'::jsonb
 check (jsonb_typeof(notifications) = 'object');

create or replace function public.zalo_receive(eid text, cid text, sender text, msg text) returns void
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
  return;
 end if;
 update zalo_dialogs set hits=d.hits+1,window_at=d.window_at where chat_id=cid;
 select * into l from zalo_links where chat_id=cid and state in ('pending','approved') for update;
 if l.state='approved' then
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

-- Preserve existing pauses and allow administrators to resume legacy opt-outs.
update public.zalo_links
set paused = true, opted_out = false
where state = 'approved' and opted_out;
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
   k:=case when item->>'score' is not null and item->>'score' is distinct from prev->>'score' then 'results'
           when prev is null and item->>'done'='false' then 'new' end;
   if k is not null and cfg.settings->k is distinct from 'false'::jsonb
    and l.notifications->k is distinct from 'false'::jsonb then
    insert into zalo_jobs(dedup,kind,link_id,payload) values(l.id||':'||l.revision||':'||k||':'||(item->>'id'),k,l.id,item);
   end if;
  end loop;
 end loop;
end $$;

commit;
