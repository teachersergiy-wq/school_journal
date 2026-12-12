-- T-094 part 2: automatic held rule (D6)
-- Continues 20261212210000_replacements_held_rule.sql
-- REWORK: grant try_hold_lesson to authenticated; school_now/time_passed as Kyiv wall-clock.

-- F. Automatic held rule
-- school_now returns timestamptz of the current instant (no zone shift).
-- lesson_time_passed compares Kyiv-local wall times derived from that instant.
create or replace function private.school_now()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$
  select clock_timestamp();
$$;

revoke all on function private.school_now() from public, anon, authenticated;
grant execute on function private.school_now() to authenticated;

comment on function private.school_now() is
  'Current instant (timestamptz). Lesson end times are interpreted in Europe/Kyiv.';

create or replace function private.lesson_has_marks(p_lesson_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    exists (
      select 1 from public.assessments a where a.lesson_id = p_lesson_id
    )
    or exists (
      select 1 from public.lesson_records lr
      where lr.lesson_id = p_lesson_id
        and (
          lr.is_absent is true
          or lr.homework is not null
          or lr.has_notebook is not null
          or lr.has_textbook is not null
          or lr.not_taking_notes is true
          or lr.board_refused is true
          or lr.late_minutes is not null
        )
    )
    or exists (
      select 1
      from public.lesson_records lr
      join public.lesson_record_behavior lrb on lrb.record_id = lr.id
      where lr.lesson_id = p_lesson_id
    )
    or exists (
      select 1
      from public.lesson_records lr
      join public.lesson_exits le on le.record_id = lr.id
      where lr.lesson_id = p_lesson_id
    );
$$;

revoke all on function private.lesson_has_marks(uuid) from public, anon, authenticated;
grant execute on function private.lesson_has_marks(uuid) to authenticated;

-- Compare Kyiv wall-clock: now in Kyiv vs (date + slot end) in Kyiv.
-- p_now is optional explicit timestamptz for tests.
create or replace function private.lesson_time_passed(
  p_lesson_date date,
  p_slot smallint,
  p_now timestamptz default null
)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_now_ts timestamptz := coalesce(p_now, private.school_now());
  v_now_local timestamp;
  v_ends time;
  v_end_local timestamp;
begin
  v_now_local := v_now_ts at time zone 'Europe/Kyiv';

  select bt.ends_at into v_ends
  from private.bell_times_for_date(p_lesson_date, p_slot) bt;

  if v_ends is null then
    -- no bell: eligible after end of calendar day in Kyiv
    v_end_local := (p_lesson_date + time '23:59:59.999');
  else
    v_end_local := (p_lesson_date + v_ends);
  end if;

  return v_now_local >= v_end_local;
end;
$$;

revoke all on function private.lesson_time_passed(date, smallint, timestamptz) from public, anon, authenticated;
grant execute on function private.lesson_time_passed(date, smallint, timestamptz) to authenticated;

create or replace function private.try_hold_lesson(p_lesson_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.lesson_status;
  v_kind public.lesson_kind;
  v_date date;
  v_slot smallint;
  v_journal uuid;
  v_topic text;
  v_term uuid;
  v_item uuid;
  v_work public.work_type;
  v_manual boolean;
begin
  select l.status, l.kind, l.lesson_date, l.lesson_number, l.journal_id, l.topic
    into v_status, v_kind, v_date, v_slot, v_journal, v_topic
  from public.lessons l
  where l.id = p_lesson_id;

  if v_journal is null then
    return false;
  end if;
  if v_status is distinct from 'planned' then
    return false;
  end if;
  if v_kind not in ('regular', 'extra', 'substitution') then
    return false;
  end if;
  if not private.lesson_time_passed(v_date, v_slot, null) then
    return false;
  end if;
  if not private.lesson_has_marks(p_lesson_id) then
    return false;
  end if;

  select t.id into v_term
  from public.terms t
  where v_date between t.starts_on and t.ends_on
  order by t.starts_on
  limit 1;

  v_manual := (v_topic is not null and btrim(v_topic) <> '');

  if v_term is not null
     and not v_manual
     and v_kind = 'regular'
  then
    select pa.plan_item_id, pa.effective_topic, pa.item_work_type
      into v_item, v_topic, v_work
    from private.plan_assignments(v_journal, v_term) pa
    where pa.lesson_id = p_lesson_id;
  end if;

  update public.lessons l
  set
    status = 'held',
    topic = coalesce(nullif(btrim(l.topic), ''), v_topic, l.topic),
    plan_item_id = coalesce(l.plan_item_id, v_item),
    work_type = coalesce(l.work_type, v_work)
  where l.id = p_lesson_id
    and l.status = 'planned';

  return found;
end;
$$;

revoke all on function private.try_hold_lesson(uuid) from public, anon;
grant execute on function private.try_hold_lesson(uuid) to authenticated;

create or replace function public.sync_held_lessons(p_journal_id uuid default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
  v_n int := 0;
begin
  for r in
    select l.id
    from public.lessons l
    where l.status = 'planned'
      and l.kind in ('regular', 'extra', 'substitution')
      and (p_journal_id is null or l.journal_id = p_journal_id)
  loop
    if private.try_hold_lesson(r.id) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.sync_held_lessons(uuid) from public, anon;
grant execute on function public.sync_held_lessons(uuid) to authenticated;

comment on function public.sync_held_lessons(uuid) is
  'D6: mark qualifying planned lessons held (time passed + marks). Same plan fix as mark_lesson_held.';

create or replace function private.hold_on_marks_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lid uuid;
begin
  if tg_table_name = 'assessments' then
    v_lid := coalesce(new.lesson_id, old.lesson_id);
  else
    v_lid := coalesce(new.lesson_id, old.lesson_id);
  end if;
  if v_lid is not null then
    perform private.try_hold_lesson(v_lid);
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists assessments_hold_on_marks on public.assessments;
create trigger assessments_hold_on_marks
  after insert or update on public.assessments
  for each row execute function private.hold_on_marks_change();

drop trigger if exists lesson_records_hold_on_marks on public.lesson_records;
create trigger lesson_records_hold_on_marks
  after insert or update on public.lesson_records
  for each row execute function private.hold_on_marks_change();

revoke all on function private.hold_on_marks_change() from public, anon, authenticated;
