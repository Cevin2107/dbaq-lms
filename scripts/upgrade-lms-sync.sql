-- Run once in Supabase SQL Editor on the existing DBAQ LMS with Zalo commands.
begin;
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
commit;
