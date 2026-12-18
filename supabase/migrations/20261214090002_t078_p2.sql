-- T-078 part 2: continues previous parts. Apply in timestamp order.

-- =============================================================================
-- C. Effective-day helpers (private)
-- =============================================================================

-- Effective bells for a date: exception slots if present, else term bell_slots.
create or replace function private.effective_bells(p_day date)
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
  with term_for_day as (
    select t.id as term_id
    from public.terms t
    where p_day between t.starts_on and t.ends_on
    order by t.starts_on
    limit 1
  ),
  has_exc as (
    select exists (
      select 1 from public.bell_day_exceptions e where e.day = p_day
    ) as yes
  )
  select
    es.slot_number,
    es.starts_at,
    es.ends_at,
    true as is_exception,
    td.term_id
  from has_exc h
  join term_for_day td on true
  join public.bell_day_exception_slots es on es.day = p_day
  where h.yes

  union all

  select
    bs.slot_number,
    bs.starts_at,
    bs.ends_at,
    false as is_exception,
    td.term_id
  from has_exc h
  join term_for_day td on true
  join public.bell_slots bs on bs.term_id = td.term_id
  where not h.yes;
$$;

revoke all on function private.effective_bells(date) from public, anon, authenticated;
grant execute on function private.effective_bells(date) to authenticated;

comment on function private.effective_bells(date) is
  'T-078: effective bell slots for a date (exception wins over term bells).';

-- One slot lookup used by held rule and reports.
create or replace function private.bell_times_for_date(
  p_date date,
  p_slot smallint
)
returns table (starts_at time, ends_at time)
language sql
stable
security invoker
set search_path = ''
as $$
  select eb.starts_at, eb.ends_at
  from private.effective_bells(p_date) eb
  where eb.slot_number = p_slot
  limit 1;
$$;

revoke all on function private.bell_times_for_date(date, smallint) from public, anon, authenticated;
grant execute on function private.bell_times_for_date(date, smallint) to authenticated;

-- Effective schedule rows for a teacher on a date (override replaces standard completely).
-- calendar_days → no rows (calendar wins).
create or replace function private.effective_schedule_entries(
  p_day date,
  p_teacher_id uuid default null
)
returns table (
  slot_number smallint,
  journal_id uuid,
  teacher_id uuid,
  room text,
  schedule_entry_id uuid,
  override_entry_id uuid,
  override_state public.override_state,
  override_note text,
  other_teacher_name text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with day_info as (
    select
      p_day as d,
      extract(isodow from p_day)::smallint as wd,
      exists (select 1 from public.calendar_days c where c.day = p_day) as is_off
  ),
  teachers as (
    select distinct x.teacher_id
    from (
      select o.teacher_id
      from public.day_overrides o
      join day_info di on o.day = di.d
      where not di.is_off
        and (p_teacher_id is null or o.teacher_id = p_teacher_id)
      union
      select se.teacher_id
      from public.schedule_entries se
      join day_info di on true
      where not di.is_off
        and se.weekday = di.wd
        and se.valid_from <= di.d
        and (se.valid_to is null or se.valid_to >= di.d)
        and (p_teacher_id is null or se.teacher_id = p_teacher_id)
    ) x
  ),
  with_override as (
    select t.teacher_id, o.id as override_id
    from teachers t
    left join public.day_overrides o
      on o.teacher_id = t.teacher_id and o.day = p_day
  )
  select
    e.slot_number,
    e.journal_id,
    w.teacher_id,
    e.room,
    null::uuid as schedule_entry_id,
    e.id as override_entry_id,
    e.state as override_state,
    e.note as override_note,
    e.other_teacher_name
  from with_override w
  join public.day_override_entries e on e.override_id = w.override_id
  where w.override_id is not null

  union all

  select
    se.slot_number,
    se.journal_id,
    se.teacher_id,
    se.room,
    se.id as schedule_entry_id,
    null::uuid as override_entry_id,
    null::public.override_state as override_state,
    null::text as override_note,
    null::text as other_teacher_name
  from with_override w
  join day_info di on true
  join public.schedule_entries se
    on se.teacher_id = w.teacher_id
   and se.weekday = di.wd
   and se.valid_from <= di.d
   and (se.valid_to is null or se.valid_to >= di.d)
  where w.override_id is null
    and not di.is_off;
$$;

revoke all on function private.effective_schedule_entries(date, uuid)
  from public, anon, authenticated;
grant execute on function private.effective_schedule_entries(date, uuid) to authenticated;

comment on function private.effective_schedule_entries(date, uuid) is
  'T-078: effective day schedule; override replaces standard completely; calendar_days empty.';
