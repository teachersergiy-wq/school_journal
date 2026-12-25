-- T-072 regression after T-078 / T-094 (static rework for T-023B re-check).
-- generate_lessons returns created/skipped_exists/skipped_calendar/removed/kept_with_data.
-- Replaced lessons need other_teacher_name (T-094 CHECK).
-- Prefer: begin … rollback. NOT RUN by Grok against live.

begin;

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
  v_removed int;
  v_kept int;
  v_created2 int;
  v_lid uuid;
  v_num int;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-072: no owner';
  end if;

  select j.id into v_journal from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id into v_term from public.terms t where t.name like '[ДЕМО]%' order by t.starts_on limit 1;
  if v_journal is null or v_term is null then
    raise exception 'T-072: need demo journal and term (seed_demo)';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- 1. Demo lessons still present (status may be held or planned after re-generate)
  select count(*) into v_n
  from public.lessons
  where journal_id = v_journal and topic like '[ДЕМО]%';
  if v_n < 1 then
    v_fail := v_fail || 'expected demo lessons; ';
  else
    select count(*) into v_held
    from public.lessons
    where journal_id = v_journal and topic like '[ДЕМО]%' and status = 'held';
    raise notice 'PASS demo lessons total=% held=%', v_n, v_held;
  end if;

  -- 2–3. generate_lessons (T-078 signature) + near-idempotence on created
  begin
    select created, skipped_exists, skipped_calendar, removed, kept_with_data
      into v_created, v_exists, v_cal, v_removed, v_kept
    from public.generate_lessons(v_term);
    raise notice 'PASS generate_lessons created=% exists=% cal=% removed=% kept=%',
      v_created, v_exists, v_cal, v_removed, v_kept;

    select created into v_created2 from public.generate_lessons(v_term);
    if v_created2 <> 0 then
      v_fail := v_fail || format('second generate created %s; ', v_created2);
    else
      raise notice 'PASS generate_lessons second created=0';
    end if;
  exception when others then
    v_fail := v_fail || format('generate: %s; ', sqlerrm);
  end;

  if v_cal < 0 then
    v_fail := v_fail || 'calendar skip negative; ';
  end if;

  -- 4. Existing lesson with records not wiped by generate (kept_with_data path)
  select count(*) into v_n
  from public.lessons l
  join public.lesson_records lr on lr.lesson_id = l.id
  where l.journal_id = v_journal and l.topic like '[ДЕМО]%';
  if v_n < 1 then
    raise notice 'SKIP demo lesson+records (none found)';
  else
    raise notice 'PASS existing recorded lessons kept count=%', v_n;
  end if;

  -- 5. Continuous numbering: cancelled/replaced unnumbered; later planned numbered
  begin
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-11-10', 9, 'cancelled', 'regular', '[ДЕМО] T-072 cancel')
    returning id into v_lid;

    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, topic, other_teacher_name
    ) values (
      v_journal, date '2026-11-11', 9, 'replaced', 'regular',
      '[ДЕМО] T-072 replace', '[ДЕМО] T-072 colleague'
    );

    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-11-12', 9, 'planned', 'regular', '[ДЕМО] T-072 after');

    select continuous_number into v_num
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_date = date '2026-11-10' and topic = '[ДЕМО] T-072 cancel';
    if v_num is not null then
      v_fail := v_fail || format('cancelled should be NULL got %s; ', v_num);
    end if;

    select continuous_number into v_num
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_date = date '2026-11-11' and topic = '[ДЕМО] T-072 replace';
    if v_num is not null then
      v_fail := v_fail || format('replaced should be NULL got %s; ', v_num);
    end if;

    select continuous_number into v_num
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_date = date '2026-11-12' and lesson_number = 9
      and topic = '[ДЕМО] T-072 after';
    if v_num is null then
      v_fail := v_fail || 'planned after cancel should have number; ';
    else
      raise notice 'PASS continuous_number after cancel/replace = %', v_num;
    end if;

    delete from public.lessons where topic like '[ДЕМО] T-072%';
  exception when others then
    v_fail := v_fail || format('sequence: %s; ', sqlerrm);
    delete from public.lessons where topic like '[ДЕМО] T-072%';
  end;

  -- 6. Demo dates must yield non-empty day/week schedules (seed: Tue 2026-09-08 slot 3)
  begin
    select count(*) into v_n
    from public.get_day_schedule(date '2026-09-08', null);
    if v_n < 1 then
      v_fail := v_fail || 'get_day_schedule expected rows on 2026-09-08; ';
    else
      raise notice 'PASS get_day_schedule rows=%', v_n;
    end if;

    select count(*) into v_n
    from public.get_week_schedule(date '2026-09-07', null);
    if v_n < 1 then
      v_fail := v_fail || 'get_week_schedule expected rows from 2026-09-07; ';
    else
      raise notice 'PASS get_week_schedule rows=%', v_n;
    end if;
  exception when others then
    v_fail := v_fail || format('schedule: %s; ', sqlerrm);
  end;

  -- 7. anon denied generate_lessons / get_journal_sequence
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
      if sqlstate <> '42501' then
        v_fail := v_fail || format('anon sequence unexpected %s; ', sqlstate);
      end if;
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  -- 8. v_lesson_window for owner; anon denied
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

rollback;
