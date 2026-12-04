CREATE OR REPLACE FUNCTION public.save_assignment_recipients(
  target_assignment uuid,
  recipient_ids uuid[],
  expected_recipient_ids uuid[] DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  current_ids uuid[];
  target_ids uuid[];
  expected_ids uuid[];
BEGIN
  PERFORM 1 FROM public.assignments WHERE id = target_assignment FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;

  SELECT ARRAY(SELECT DISTINCT id FROM unnest(recipient_ids) AS ids(id) ORDER BY id) INTO target_ids;
  SELECT ARRAY(
    SELECT student_id FROM public.assignment_assignments
    WHERE assignment_id = target_assignment AND student_id IS NOT NULL
    ORDER BY student_id
  ) INTO current_ids;

  IF current_ids = target_ids THEN
    RETURN 'saved';
  END IF;

  IF expected_recipient_ids IS NOT NULL THEN
    SELECT ARRAY(SELECT DISTINCT id FROM unnest(expected_recipient_ids) AS ids(id) ORDER BY id) INTO expected_ids;
    IF current_ids <> expected_ids THEN
      RETURN 'conflict';
    END IF;
  END IF;

  DELETE FROM public.assignment_assignments
    WHERE assignment_id = target_assignment
    AND (student_id IS NULL OR NOT (student_id = ANY(target_ids)));

  INSERT INTO public.assignment_assignments (assignment_id, student_id)
    SELECT target_assignment, id FROM unnest(target_ids) AS ids(id)
    ON CONFLICT (assignment_id, student_id) DO NOTHING;

  RETURN 'saved';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_assignment_recipients(uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_assignment_recipients(uuid, uuid[], uuid[]) TO service_role;
