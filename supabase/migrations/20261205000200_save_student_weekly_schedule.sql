ALTER TABLE public.schedule_registrations ADD COLUMN IF NOT EXISTS google_calendar_event_id text;

CREATE OR REPLACE FUNCTION public.save_student_weekly_schedule(
  target_student uuid,
  target_slots uuid[],
  expected_slots uuid[],
  new_events jsonb
)
RETURNS text[]
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  allowed integer;
  current_slots uuid[];
  removed_events text[];
BEGIN
  SELECT COALESCE(max_shifts, 3) INTO allowed FROM public.student_profiles WHERE id = target_student FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student profile does not exist' USING ERRCODE = '23503';
  END IF;

  SELECT ARRAY(
    SELECT available_schedule_id FROM public.schedule_registrations
    WHERE student_id = target_student ORDER BY available_schedule_id FOR UPDATE
  ) INTO current_slots;

  IF current_slots <> expected_slots THEN
    RAISE EXCEPTION 'Schedule changed' USING ERRCODE = '40001';
  END IF;

  IF cardinality(target_slots) > allowed THEN
    RAISE EXCEPTION 'Student shift limit reached' USING ERRCODE = '23514';
  END IF;

  WITH removed AS (
    DELETE FROM public.schedule_registrations
    WHERE student_id = target_student AND NOT (available_schedule_id = ANY(target_slots))
    RETURNING google_calendar_event_id
  )
  SELECT ARRAY(SELECT google_calendar_event_id FROM removed WHERE google_calendar_event_id IS NOT NULL) INTO removed_events;

  INSERT INTO public.schedule_registrations (student_id, available_schedule_id, google_calendar_event_id)
  SELECT target_student, slot, new_events ->> slot::text
  FROM unnest(target_slots) AS slots(slot)
  WHERE NOT (slot = ANY(current_slots))
  ORDER BY slot;

  RETURN removed_events;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_student_weekly_schedule(uuid, uuid[], uuid[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_student_weekly_schedule(uuid, uuid[], uuid[], jsonb) TO service_role;
