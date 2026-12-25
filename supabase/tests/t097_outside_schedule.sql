-- T-097 tests: lessons outside effective schedule on get_day/week_schedule.
-- Synthetic data; begin…rollback. Prefer owner JWT via set_config.
-- NOT RUN against live by Grok (no SQL executor).
-- Fixtures use topic '[ДЕМО] T-097%' and high slots / isolated dates to avoid clashing with seed.

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_journal2 uuid;
  v_class uuid;
  v_subject uuid;
  v_subject2 uuid;
  v_term uuid;
  v_fail text := '';
  v_n int;
  v_lid uuid;
  v_lid2 uuid;
  v_lid3 uuid;
  v_slot smallint;
  v_weekday smallint;
  v_se_id uuid;
  v_match_day date;
  v_orphan_day date;
  v_cal_day date;
  v_eff text;
  v_num int;
  v_created_j2 boolean := false;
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

  -- Prefer existing schedule entry; derive a matching weekday date inside validity
  select se.slot_number, se.id, se.weekday
    into v_slot, v_se_id, v_weekday
  from public.schedule_entries se
  where se.journal_id = v_journal
  order by se.valid_from
  limit 1;

  if v_slot is null then
    v_slot := 3;
    v_weekday := 2; -- Tuesday (demo default)
  end if;

  -- First occurrence of schedule weekday on/after 2026-09-08 (demo Tue),
  -- not colliding with seed lessons 2026-09-01..05 lesson 1.
  v_match_day := date '2026-09-08';
  while extract(isodow from v_match_day)::int <> v_weekday loop
    v_match_day := v_match_day + 1;
  end loop;

  -- Orphan day: same week but different weekday so it does not match the entry
  v_orphan_day := v_match_day + 1;
  if extract(isodow from v_orphan_day)::int = v_weekday then
    v_orphan_day := v_match_day + 2;
  end if;

  -- Prefer seeded calendar_days holiday
  select c.day into v_cal_day
  from public.calendar_days c
  where c.day in (date '2026-12-25', date '2026-10-01', date '2026-11-03')
  order by c.day desc
  limit 1;
  if v_cal_day is null then
    v_cal_day := date '2026-12-25';
    insert into public.calendar_days (day, kind, name)
    values (v_cal_day, 'holiday', '[ДЕМО] T-097 temp holiday')
    on conflict (day) do nothing;
  end if;

  delete from public.lessons where topic like '[ДЕМО] T-097%';

  -- 1. Orphan: lesson on a non-schedule weekday (or unmatched slot)
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, v_orphan_day, 9, 'planned', 'regular', '[ДЕМО] T-097 orphan-1')
  returning id into v_lid;

  select count(*) into v_n
  from public.get_day_schedule(v_orphan_day, null)
  where lesson_id = v_lid
    and schedule_entry_id is null
    and override_entry_id is null;
  if v_n <> 1 then
    v_fail := v_fail || format('orphan lesson expected 1 row got %s; ', v_n);
  else
    raise notice 'PASS orphan lesson appears once (outside schedule) day=%', v_orphan_day;
  end if;

  -- 2. On-schedule: date with same ISO weekday as schedule_entries row
  if v_se_id is not null then
    -- Remove any prior fixture on this exact key only (topic-scoped already deleted)
    delete from public.lessons
    where journal_id = v_journal
      and lesson_date = v_match_day
      and lesson_number = v_slot
      and topic like '[ДЕМО] T-097%';

    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, v_match_day, v_slot, 'held', 'regular', '[ДЕМО] T-097 matched')
    returning id into v_lid2;

    select count(*) into v_n
    from public.get_day_schedule(v_match_day, null)
    where lesson_id = v_lid2;
    if v_n <> 1 then
      v_fail := v_fail || format('matched lesson should be 1 row got %s day=%s slot=%s; ',
        v_n, v_match_day, v_slot);
    end if;

    select count(*) into v_n
    from public.get_day_schedule(v_match_day, null)
    where lesson_id = v_lid2 and schedule_entry_id is not null;
    if v_n <> 1 then
      v_fail := v_fail || format(
        'matched lesson should keep schedule_entry_id (day=%s weekday=%s slot=%s); ',
        v_match_day, v_weekday, v_slot);
    else
      raise notice 'PASS matched lesson single row with schedule_entry_id day=%', v_match_day;
    end if;
  else
    raise notice 'SKIP matched-entry (no schedule_entries for journal)';
  end if;

  -- 3. Two journals, same slot on same day: both visible (second journal temp)
  select s.id into v_subject2
  from public.subjects s
  where s.id is distinct from v_subject
  order by s.name
  limit 1;

  if v_subject2 is not null and v_class is not null then
    select j.id into v_journal2
    from public.journals j
    where j.teacher_id = v_teacher
      and j.class_id = v_class
      and j.subject_id = v_subject2
    limit 1;

    if v_journal2 is null then
      insert into public.journals (class_id, subject_id, teacher_id)
      values (v_class, v_subject2, v_teacher)
      returning id into v_journal2;
      v_created_j2 := true;
    end if;

    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal2, v_orphan_day, 9, 'planned', 'regular', '[ДЕМО] T-097 second-j')
    returning id into v_lid3;

    select count(*) into v_n
    from public.get_day_schedule(v_orphan_day, null)
    where lesson_number = 9
      and lesson_id in (v_lid, v_lid3);
    if v_n <> 2 then
      v_fail := v_fail || format('two journals same slot expected 2 rows got %s; ', v_n);
    else
      raise notice 'PASS two journals same slot both visible';
    end if;
  else
    raise notice 'SKIP two-journals (need second subject)';
  end if;

  -- 4. calendar_days: schedule rows suppressed; orphan lesson still returned
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, v_cal_day, 9, 'planned', 'regular', '[ДЕМО] T-097 on-calendar')
  returning id into v_lid2;

  select count(*) into v_n
  from public.get_day_schedule(v_cal_day, null)
  where schedule_entry_id is not null;
  if v_n <> 0 then
    v_fail := v_fail || format('calendar_days should suppress schedule rows got %s; ', v_n);
  end if;

  select count(*) into v_n
  from public.get_day_schedule(v_cal_day, null)
  where lesson_id = v_lid2 and schedule_entry_id is null;
  if v_n <> 1 then
    v_fail := v_fail || format('calendar orphan expected 1 got %s; ', v_n);
  else
    raise notice 'PASS calendar_days: no schedule rows, orphan lesson visible day=%', v_cal_day;
  end if;

  -- 5. extra without continuous_number still returned
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, v_orphan_day, 10, 'planned', 'extra', '[ДЕМО] T-097 extra-no-num')
  returning id into v_lid2;

  select continuous_number into v_num
  from public.get_day_schedule(v_orphan_day, null)
  where lesson_id = v_lid2;
  select count(*) into v_n
  from public.get_day_schedule(v_orphan_day, null)
  where lesson_id = v_lid2 and schedule_entry_id is null;
  if v_n <> 1 then
    v_fail := v_fail || format('extra row expected 1 got %s; ', v_n);
  elsif v_num is not null then
    -- extra should not consume continuous numbering
    v_fail := v_fail || format('extra continuous_number should be NULL got %s; ', v_num);
  else
    raise notice 'PASS extra without continuous_number still listed';
  end if;

  -- 6. Outside term: effective_topic = own topic
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2027-07-01', 9, 'planned', 'regular', '[ДЕМО] T-097 outside-term')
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

  -- 7. Teacher filter
  select count(*) into v_n
  from public.get_day_schedule(
    v_orphan_day,
    '00000000-0000-4000-8000-000000000001'::uuid
  )
  where lesson_id = v_lid;
  if v_n <> 0 then
    v_fail := v_fail || format('teacher filter should hide orphan got %s; ', v_n);
  else
    raise notice 'PASS p_teacher_id filter on orphan';
  end if;

  -- 8. week schedule includes orphan
  select count(*) into v_n
  from public.get_week_schedule(
    (v_orphan_day - (extract(isodow from v_orphan_day)::int - 1)),
    null
  )
  where day = v_orphan_day and lesson_id = v_lid;
  if v_n <> 1 then
    v_fail := v_fail || format('week schedule orphan expected 1 got %s; ', v_n);
  else
    raise notice 'PASS get_week_schedule includes orphan';
  end if;

  -- 9. anon denied
  begin
    set local role anon;
    begin
      perform * from public.get_day_schedule(v_orphan_day, null);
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

  delete from public.lessons where topic like '[ДЕМО] T-097%';
  if v_created_j2 and v_journal2 is not null then
    delete from public.journals where id = v_journal2
      and not exists (select 1 from public.lessons l where l.journal_id = v_journal2);
  end if;
  delete from public.calendar_days
  where day = v_cal_day and name = '[ДЕМО] T-097 temp holiday';

  if v_fail <> '' then
    raise exception 'T-097 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-097 tests ALL PASSED';
end $$;

rollback;
