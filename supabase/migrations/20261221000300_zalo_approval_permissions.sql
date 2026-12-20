-- Approval validates auth.users through the trigger owner, without exposing it to service_role.
alter function public.zalo_link_change() security definer;
revoke execute on function public.zalo_link_change() from public, anon, authenticated;
