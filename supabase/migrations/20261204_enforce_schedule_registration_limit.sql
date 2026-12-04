CREATE OR REPLACE FUNCTION public.enforce_schedule_registration_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  allowed_shifts integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.student_id = OLD.student_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(max_shifts, 3) INTO allowed_shifts
  FROM public.student_profiles
  WHERE id = NEW.student_id
  FOR UPDATE;

  IF (SELECT count(*) FROM public.schedule_registrations WHERE student_id = NEW.student_id) >= allowed_shifts THEN
    RAISE EXCEPTION 'Student shift limit reached' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_schedule_registration_limit ON public.schedule_registrations;
CREATE TRIGGER enforce_schedule_registration_limit
BEFORE INSERT OR UPDATE OF student_id ON public.schedule_registrations
FOR EACH ROW EXECUTE FUNCTION public.enforce_schedule_registration_limit();
