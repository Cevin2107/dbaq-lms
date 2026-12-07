create or replace function public.reorder_questions(p_assignment uuid, p_ordered_ids uuid[], p_expected_ids uuid[] default null)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_assignment public.assignments%rowtype;
  v_current uuid[];
  v_ranges jsonb;
begin
  select * into v_assignment from public.assignments where id = p_assignment for update;
  if not found then return 'missing'; end if;

  select array(select id from public.questions where assignment_id = p_assignment order by "order", id)
    into v_current;
  if v_current = p_ordered_ids then return 'saved'; end if;
  if p_expected_ids is not null and v_current <> p_expected_ids then return 'conflict'; end if;
  if cardinality(v_current) <> cardinality(p_ordered_ids)
    or not (v_current @> p_ordered_ids and p_ordered_ids @> v_current) then return 'conflict'; end if;

  v_ranges := case when jsonb_typeof(v_assignment.point_ranges) = 'array' then v_assignment.point_ranges else '[]'::jsonb end;
  with numbered as (
    select q.id, q.type, desired.position,
      count(*) filter (where q.type <> 'section') over (order by desired.position) as question_number,
      count(*) filter (where q.type <> 'section') over () as total
    from unnest(p_ordered_ids) with ordinality as desired(id, position)
    join public.questions q on q.id = desired.id and q.assignment_id = p_assignment
  )
  update public.questions as q set "order" = numbered.position::integer,
    points = case
      when numbered.type = 'section' then q.points
      when jsonb_array_length(v_ranges) = 0 then coalesce(v_assignment.total_score, 0) / numbered.total
      else coalesce((
        select (r->>'totalPoints')::numeric / nullif((r->>'toQuestion')::integer - (r->>'fromQuestion')::integer + 1, 0)
        from jsonb_array_elements(v_ranges) with ordinality as ranges(r, position)
        where numbered.question_number between (r->>'fromQuestion')::integer and (r->>'toQuestion')::integer
        order by position limit 1
      ), 0)
    end
  from numbered where q.id = numbered.id;
  return 'saved';
end;
$$;

revoke execute on function public.reorder_questions(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_questions(uuid, uuid[], uuid[]) to service_role;
