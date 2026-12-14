-- T-078 part 5: continues previous parts. Apply in timestamp order.

-- =============================================================================
-- F. get_bell_schedule
-- =============================================================================
create or replace function public.get_bell_schedule(p_day date)
returns table (
  slot_number smallint,
  starts_at time,
  ends_at time,
  is_exception boolean,
  term_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select eb.slot_number, eb.starts_at, eb.ends_at, eb.is_exception, eb.term_id
  from private.effective_bells(p_day) eb
  order by eb.slot_number;
$$;

revoke all on function public.get_bell_schedule(date) from public, anon;
grant execute on function public.get_bell_schedule(date) to authenticated;

comment on function public.get_bell_schedule(date) is
  'T-078: effective bells for a date (exception or term); empty outside terms.';

-- =============================================================================
-- H. copy_standard_day
-- =============================================================================
create or replace function public.copy_standard_day(
  p_teacher_id uuid,
  p_day date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_override_id uuid;
  v_wd smallint;
begin
  if exists (
    select 1 from public.day_overrides o
    where o.teacher_id = p_teacher_id and o.day = p_day
  ) then
    raise exception 'override_exists: day override already present for teacher % on %',
      p_teacher_id, p_day
      using errcode = 'P0001';
  end if;

  v_wd := extract(isodow from p_day)::smallint;

  insert into public.day_overrides (teacher_id, day)
  values (p_teacher_id, p_day)
  returning id into v_override_id;

  insert into public.day_override_entries (
    override_id, slot_number, journal_id, room, state
  )
  select
    v_override_id,
    se.slot_number,
    se.journal_id,
    se.room,
    'normal'::public.override_state
  from public.schedule_entries se
  where se.teacher_id = p_teacher_id
    and se.weekday = v_wd
    and se.valid_from <= p_day
    and (se.valid_to is null or se.valid_to >= p_day);

  return v_override_id;
end;
$$;

revoke all on function public.copy_standard_day(uuid, date) from public, anon;
grant execute on function public.copy_standard_day(uuid, date) to authenticated;

comment on function public.copy_standard_day(uuid, date) is
  'T-078: create day_override from standard schedule_entries; error override_exists if present. App should call generate_lessons after edits.';
