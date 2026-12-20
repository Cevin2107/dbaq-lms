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
 elsif l.state='pending' then answer:='Mình đã nhận yêu cầu của em. Em chờ gia sư duyệt giúp mình nhé!';
 elsif cmd in ('/start','/help','hủy','huy') or d.hits=0 and cmd like '/%' then
  update zalo_dialogs set picked=null,candidates=null where chat_id=cid;
  answer:='Chào em! Mình là trợ lý ĐBAQ LMS. Em gửi mình họ tên đầy đủ có dấu như trên LMS để mình tìm hồ sơ nhé.';
 elsif cmd in ('đồng ý','dong y','xác nhận','xac nhan') and d.picked is not null and d.expires>now() then
  insert into zalo_links(chat_id,display_name,student_id) select cid,left(sender,100),id from zalo_active where id=d.picked;
  answer:=case when found then 'Mình đã gửi yêu cầu rồi. Em chờ gia sư xác nhận nhé!' else 'Mình không tìm thấy hồ sơ này nữa. Em nhắn /start để thử lại nhé.' end;
  update zalo_dialogs set picked=null,candidates=null where chat_id=cid;
 elsif cmd ~ '^[1-5]$' and d.expires>now() and d.candidates[case when cmd ~ '^[1-5]$' then cmd::int end] is not null then
  select full_name into n from zalo_active where id=d.candidates[cmd::int];
  update zalo_dialogs set picked=d.candidates[cmd::int] where chat_id=cid;
  answer:='Mình ghi nhận em chọn '||coalesce(n,'hồ sơ đã hết hạn')||' · '||left(d.candidates[cmd::int]::text,6)||'. Nếu đúng, em nhắn XÁC NHẬN nhé. Em có thể nhắn HỦY để chọn lại.';
 else
  select array_agg(id order by id),string_agg(i||'. '||full_name||' · '||left(id::text,6),E'\n' order by id) into ids,n
   from (select *,row_number() over(order by id) i from zalo_active where length(cmd)>=3 and lower(trim(full_name))=cmd order by id limit 5) matches;
  update zalo_dialogs set candidates=ids,picked=null,expires=now()+interval '10 minutes' where chat_id=cid;
  answer:=case when ids is null then 'Em gửi mình họ tên đầy đủ có dấu như trên ĐBAQ LMS nhé. Nếu muốn bắt đầu lại, em nhắn /start.'
    else E'Mình tìm được hồ sơ bên dưới. Em nhắn số tương ứng để chọn nhé. Nếu trùng tên, em hỏi gia sư mã bên cạnh để chọn đúng hồ sơ.\n'||n end;
 end if;
 insert into zalo_jobs(dedup,chat_id,kind,payload,expires) values('reply:'||eid,cid,'public',jsonb_build_object('text',answer),now()+interval '10 minutes');
end $$;
