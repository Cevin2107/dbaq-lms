CREATE OR REPLACE FUNCTION public.close_empty_schedule_slot(slot_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Block foreign-key checks on this slot until the occupancy check and deletion finish.
  PERFORM 1 FROM public.available_schedules WHERE id = slot_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.schedule_registrations WHERE available_schedule_id = slot_id) THEN
    RETURN false;
  END IF;
  DELETE FROM public.available_schedules WHERE id = slot_id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.close_empty_schedule_slot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_empty_schedule_slot(uuid) TO service_role;
