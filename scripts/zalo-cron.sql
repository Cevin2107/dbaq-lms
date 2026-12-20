-- Only after migration, project approval, enabling pg_cron + pg_net + Vault,
-- and storing dbaq_origin (HTTPS origin without trailing slash) and dbaq_cron_secret.
begin;
create or replace function public.zalo_wake(is_event boolean) returns void
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare origin text; bearer text;
begin
 select decrypted_secret into origin from vault.decrypted_secrets where name='dbaq_origin';
 select decrypted_secret into bearer from vault.decrypted_secrets where name='dbaq_cron_secret';
 if origin is null or origin !~ '^https://[a-zA-Z0-9.-]+$' or bearer is null or length(bearer)<16 then
   raise exception 'Missing Zalo Cron Vault configuration';
 end if;
 perform net.http_post(url:=origin||'/api/zalo/cron'||case when is_event then '?event=1' else '' end,
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||bearer),
 body:='{}'::jsonb,timeout_milliseconds:=60000);
end $$;
revoke all on function public.zalo_wake(boolean) from public,anon,authenticated,service_role;
create or replace function public.zalo_wake_after_event() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 perform public.zalo_wake(true);
 return null;
exception when others then raise warning 'Zalo wake deferred'; return null;
end $$;
revoke all on function public.zalo_wake_after_event() from public,anon,authenticated,service_role;
create trigger zalo_wake_event after insert on public.zalo_events for each row execute function public.zalo_wake_after_event();
select cron.schedule('dbaq-zalo','*/5 * * * *','select public.zalo_wake(false)');
commit;
