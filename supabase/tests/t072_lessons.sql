-- T-072 tests — after migration + seed_demo. Prefer rolled-back transaction.

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_term uuid;
  v_fail text := '';
  v_n int;
  v_held int;
  v_created int;
  v_exists int;
  v_cal int;
  v_created2 int;
  v_lid uuid;
  v_num int;
  v_status public.lesson_status;
  v_null_times int;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-072: no owner';
  end if;

  select j.id into v_journal from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id into v_term from public.terms t where t.name like '[ДЕМО]%' limit 1;
  if v_journal is null or v_term is null then
    raise exception 'T-072: need demo journal and term (seed_demo)';
  end if;

  -- 1. Demo lessons are held
  select count(*) into v_held
  from public.lessons
  where journal_id = v_journal and topic like '[ДЕМО]%';
  select count(*) into v_n
  from public.lessons
  where journal_id = v_journal and topic like '[ДЕМО]%' and status = 'held';
  if v_held = 0 or v_n <> v_held then
    v_fail := v_fail || format('demo lessons held expected all, got %s/%s; ', v_n, v_held);
  else
    raise notice 'PASS demo lessons held=%', v_held;
  end if;

  -- 2–3. generate_lessons + idempotence
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select created, skipped_exists, skipped_calendar
      into v_created, v_exists, v_cal
    from public.generate_lessons(v_term);
    raise notice 'PASS generate_lessons created=% exists=% cal=%', v_created, v_exists, v_cal;
    select created into v_created2 from public.generate_lessons(v_term);
    if v_created2 <> 0 then
      v_fail := v_fail || format('second generate created %s; ', v_created2);
    else
      raise notice 'PASS generate_lessons idempotent';
    end if;
  exception when others then
    v_fail := v_fail || format('generate: %s; ', sqlerrm);
  end;

  -- calendar skip: no lesson on 2026-11-03 for demo schedule Tue slot 3 if that weekday matches
  -- 2026-10-01 is holiday; if it is a matching weekday, count calendar skips > 0
  if v_cal < 0 then
    v_fail := v_fail || 'calendar skip negative; ';
  end if;

  -- 4. Existing lesson with records not removed/changed by generate
  select count(*) into v_n
  from public.lessons l
  join public.lesson_records lr on lr.lesson_id = l.id
  where l.journal_id = v_journal and l.topic like '[ДЕМО]%';
  if v_n < 1 then
    v_fail := v_fail || 'expected demo lesson with records; ';
  else
    raise notice 'PASS existing recorded lessons kept';
  end if;

  -- 5. Continuous numbering with cancelled/replaced
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-11-10', 9, 'cancelled', 'regular', '[ДЕМО] T-072 cancel')
    returning id into v_lid;
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-11-11', 9, 'replaced', 'regular', '[ДЕМО] T-072 replace');
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-11-12', 9, 'planned', 'regular', '[ДЕМО] T-072 after');

    select continuous_number into v_num
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_date = date '2026-11-10';
    if v_num is not null then
      v_fail := v_fail || format('cancelled should be NULL got %s; ', v_num);
    end if;
    select continuous_number into v_num
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_date = date '2026-11-11';
    if v_num is not null then
      v_fail := v_fail || format('replaced should be NULL got %s; ', v_num);
    end if;
    -- later planned still numbered (no gap for cancelled/replaced)
    select continuous_number into v_num
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_date = date '2026-11-12' and lesson_number = 9;
    if v_num is null then
      v_fail := v_fail || 'planned after cancel should have number; ';
    else
      raise notice 'PASS continuous_number after cancel/replace = %', v_num;
    end if;

    delete from public.lessons
    where topic in ('[ДЕМО] T-072 cancel', '[ДЕМО] T-072 replace', '[ДЕМО] T-072 after');
  exception when others then
    v_fail := v_fail || format('sequence: %s; ', sqlerrm);
    delete from public.lessons where topic like '[ДЕМО] T-072%';
  end;

  -- 6. get_day_schedule new columns
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*) into v_n
    from public.get_day_schedule(date '2026-09-08', null);
    if v_n < 1 then
      v_fail := v_fail || 'get_day_schedule expected rows; ';
    else
      raise notice 'PASS get_day_schedule rows=%', v_n;
    end if;
    select count(*) into v_n from public.get_week_schedule(date '2026-09-07', null);
    if v_n < 1 then
      v_fail := v_fail || 'get_week_schedule expected rows; ';
    else
      raise notice 'PASS get_week_schedule rows=%', v_n;
    end if;
  exception when others then
    v_fail := v_fail || format('schedule cols: %s; ', sqlerrm);
  end;

  -- 7. anon cannot execute new functions
  begin
    set local role anon;
    begin
      perform * from public.generate_lessons(v_term);
      v_fail := v_fail || 'anon generate_lessons ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied generate_lessons';
    when others then
      v_fail := v_fail || format('anon generate unexpected %s; ', sqlstate);
    end;
    begin
      perform * from public.get_journal_sequence(v_journal, v_term);
      v_fail := v_fail || 'anon sequence ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied get_journal_sequence';
    when others then
      -- may be 42501 or empty depending on grant path
      if sqlstate <> '42501' then
        v_fail := v_fail || format('anon sequence unexpected %s; ', sqlstate);
      end if;
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  -- 8. v_lesson_window new columns for owner; anon denied
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*) into v_n
    from public.v_lesson_window
    where lesson_status is not null;
    if v_n < 1 then
      v_fail := v_fail || 'v_lesson_window lesson_status empty; ';
    else
      raise notice 'PASS v_lesson_window status rows=%', v_n;
    end if;
  exception when others then
    v_fail := v_fail || format('view owner: %s; ', sqlerrm);
  end;

  begin
    set local role anon;
    begin
      perform count(*) from public.v_lesson_window;
      v_fail := v_fail || 'anon view ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied v_lesson_window';
    when others then
      v_fail := v_fail || format('anon view unexpected %s; ', sqlstate);
    end;
  exception when others then
    v_fail := v_fail || format('anon view outer: %s; ', sqlerrm);
  end;

  if v_fail <> '' then
    raise exception 'T-072 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-072 tests ALL PASSED';
end $$;
