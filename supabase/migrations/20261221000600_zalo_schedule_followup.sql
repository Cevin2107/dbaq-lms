begin;
create function public.zalo_schedule_followup() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  insert into public.zalo_jobs (dedup, link_id, kind, payload, expires)
  values (new.dedup || ':week', new.link_id, 'changes_week',
    jsonb_build_object('after', new.payload->'after'), new.expires)
  on conflict (dedup) do nothing;
  return null;
end;
$$;

create trigger zalo_schedule_followup
after update of state on public.zalo_jobs
for each row when (old.state is distinct from new.state and new.state = 'sent' and new.kind = 'changes')
execute function public.zalo_schedule_followup();

revoke execute on function public.zalo_schedule_followup() from public, anon, authenticated;
commit;
