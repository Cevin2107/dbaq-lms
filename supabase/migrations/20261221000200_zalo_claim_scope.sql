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
