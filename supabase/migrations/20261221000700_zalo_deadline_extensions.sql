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
