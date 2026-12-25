-- T-097 tests: lessons outside effective schedule on get_day/week_schedule.
-- Synthetic data; begin…rollback. Prefer owner JWT via set_config.
-- NOT RUN against live by Grok (no SQL executor).

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_class uuid;
  v_subject uuid;
  v_term uuid;
  v_fail text := '';
  v_n int;
  v_lid uuid;
  v_lid2 uuid;
  v_slot smallint;
  v_se_id uuid;
  v_sched_null int;
  v_sched_set int;
  v_eff text;
  v_status public.lesson_status;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-097: no owner profile';
  end if;

  select j.id, j.class_id, j.subject_id into v_journal, v_class, v_subject
  from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id into v_term from public.terms t where t.name like '[ДЕМО]%' order by t.starts_on limit 1;
  if v_journal is null then
    raise exception 'T-097: need a journal for owner';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  select se.slot_number, se.id into v_slot, v_se_id
  from public.schedule_entries se where se.journal_id = v_journal limit 1;
  if v_slot is null then v_slot := 3; end if;

  delete from public.lessons
  where topic like '[ДЕМО] T-097%'
     or (journal_id = v_journal and lesson_date in (
          date '2026-12-24', date '2026-12-25', date '2026-12-26',
          date '2026-11-01', date '2027-07-01'
        ) and topic like '[ДЕМО]%');

  -- 1. Lesson without schedule match on a weekday that has no entry for this slot
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-12-24', 1, 'planned', 'regular', '[ДЕМО] T-097 orphan-1')
  returning id into v_lid;

  select count(*) into v_n
  from public.get_day_schedule(date '2026-12-24', null)
  where lesson_id = v_lid
    and schedule_entry_id is null
    and override_entry_id is null;
  if v_n <> 1 then
    v_fail := v_fail || format('orphan lesson expected 1 row got %s; ', v_n);
  else
    raise notice 'PASS orphan lesson appears once (outside schedule)';
  end if;

  -- 2. Lesson that matches schedule entry: single row, schedule_entry_id set
  if v_se_id is not null then
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-12-24', v_slot, 'held', 'regular', '[ДЕМО] T-097 matched')
    returning id into v_lid2;

    select count(*) into v_n
    from public.get_day_schedule(date '2026-12-24', null)
    where lesson_id = v_lid2;
    if v_n <> 1 then
      v_fail := v_fail || format('matched lesson should be 1 row got %s; ', v_n);
    end if;

    select count(*) into v_sched_set
    from public.get_day_schedule(date '2026-12-24', null)
    where lesson_id = v_lid2 and schedule_entry_id is not null;
    if v_sched_set <> 1 then
      v_fail := v_fail || 'matched lesson should keep schedule_entry_id; ';
    else
      raise notice 'PASS matched lesson single row with schedule_entry_id';
    end if;
  else
    raise notice 'SKIP matched-entry (no schedule_entries for journal)';
  end if;

  -- 3. Same slot, different journal would need second journal — soft check: no duplicate of orphan
  select count(*) into v_n
  from public.get_day_schedule(date '2026-12-24', null)
  where lesson_id = v_lid;
  if v_n <> 1 then
    v_fail := v_fail || format('orphan duplicated %s; ', v_n);
  end if;

  -- 4. Calendar / off day: schedule rows empty, orphan still visible
  -- Use a date we mark in calendar_days if possible; else weekend with orphan only
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-12-25', 2, 'planned', 'extra', '[ДЕМО] T-097 holiday-extra')
  returning id into v_lid2;

  select count(*) into v_n
  from public.get_day_schedule(date '2026-12-25', null)
  where lesson_id = v_lid2 and schedule_entry_id is null;
  if v_n <> 1 then
    v_fail := v_fail || format('holiday/orphan extra expected 1 got %s; ', v_n);
  else
    raise notice 'PASS lesson on holiday/weekend visible outside schedule';
  end if;

  -- 5. Outside term: still returned; effective_topic = own topic
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2027-07-01', 4, 'planned', 'regular', '[ДЕМО] T-097 outside-term')
  returning id into v_lid2;

  select count(*), max(effective_topic) into v_n, v_eff
  from public.get_day_schedule(date '2027-07-01', null)
  where lesson_id = v_lid2;
  if v_n <> 1 then
    v_fail := v_fail || format('outside-term expected 1 got %s; ', v_n);
  elsif v_eff is distinct from '[ДЕМО] T-097 outside-term' then
    v_fail := v_fail || format('outside-term effective_topic got %s; ', v_eff);
  else
    raise notice 'PASS outside-term lesson + own topic';
  end if;

  -- 6. Teacher filter: foreign teacher uuid → 0 for our orphan
  select count(*) into v_n
  from public.get_day_schedule(
    date '2026-12-24',
    '00000000-0000-4000-8000-000000000001'::uuid
  )
  where lesson_id = v_lid;
  if v_n <> 0 then
    v_fail := v_fail || format('teacher filter should hide orphan got %s; ', v_n);
  else
    raise notice 'PASS p_teacher_id filter on orphan';
  end if;

  -- 7. get_week_schedule includes orphan on that day
  select count(*) into v_n
  from public.get_week_schedule(date '2026-12-21', null)
  where day = date '2026-12-24' and lesson_id = v_lid;
  if v_n <> 1 then
    v_fail := v_fail || format('week schedule orphan expected 1 got %s; ', v_n);
  else
    raise notice 'PASS get_week_schedule includes orphan';
  end if;

  -- 8. anon denied
  begin
    set local role anon;
    begin
      perform * from public.get_day_schedule(date '2026-12-24', null);
      v_fail := v_fail || 'anon get_day_schedule ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied get_day_schedule';
    when others then
      if sqlstate <> '42501' then
        v_fail := v_fail || format('anon day unexpected %s; ', sqlstate);
      end if;
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- cleanup fixtures
  delete from public.lessons where topic like '[ДЕМО] T-097%';

  if v_fail <> '' then
    raise exception 'T-097 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-097 tests ALL PASSED';
end $$;

rollback;
