-- T-078 tests — day overrides, shortened bells, generate_lessons/preview.
-- Synthetic data only ([ДЕМО] prefix). Run in a transaction and ROLLBACK.

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_class uuid;
  v_subj uuid;
  v_term uuid;
  v_fail text := '';
  v_n int;
  v_id uuid;
  v_oid uuid;
  v_starts time;
  v_ends time;
  v_exc boolean;
  v_state public.override_state;
  v_note text;
  v_status public.lesson_status;
  v_created int;
  v_exists int;
  v_cal int;
  v_removed int;
  v_kept int;
  v_prev_created int;
  v_day date := date '2026-09-15';
  v_wd smallint;
  v_slot smallint;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-078 test: no owner profile';
  end if;

  select j.id, j.class_id, j.subject_id into v_journal, v_class, v_subj
  from public.journals j where j.teacher_id = v_teacher limit 1;
  if v_journal is null then
    raise exception 'T-078 test: no journal (run seed_demo)';
  end if;

  select t.id into v_term
  from public.terms t
  where v_day between t.starts_on and t.ends_on
  order by t.starts_on limit 1;
  if v_term is null then
    raise exception 'T-078 test: no term covering %', v_day;
  end if;

  v_wd := extract(isodow from v_day)::smallint;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- 1. Bell exception
  begin
    insert into public.bell_day_exceptions (day, name)
    values (v_day, '[ДЕМО] T-078 shortened')
    on conflict (day) do update set name = excluded.name;

    delete from public.bell_day_exception_slots where day = v_day;
    insert into public.bell_day_exception_slots (day, slot_number, starts_at, ends_at)
    values
      (v_day, 1, time '08:00', time '08:30'),
      (v_day, 2, time '08:35', time '09:05'),
      (v_day, 3, time '09:10', time '09:40');

    select starts_at, ends_at, is_exception
      into v_starts, v_ends, v_exc
    from public.get_bell_schedule(v_day)
    where slot_number = 3;

    if v_starts is distinct from time '09:10' or v_ends is distinct from time '09:40' or not v_exc then
      v_fail := v_fail || format('bell exception slot3 got %s-%s exc=%s; ', v_starts, v_ends, v_exc);
    else
      raise notice 'PASS bell exception on target day';
    end if;

    select count(*) filter (where is_exception) into v_n
    from public.get_bell_schedule(v_day + 1);
    if v_n <> 0 then
      v_fail := v_fail || 'neighbour day has is_exception; ';
    else
      raise notice 'PASS neighbour day no exception';
    end if;

    select count(*) into v_n from public.get_bell_schedule(v_day) where slot_number = 7;
    if v_n <> 0 then
      v_fail := v_fail || 'missing exception slot should not appear; ';
    else
      raise notice 'PASS missing exception slot absent';
    end if;

    -- REWORK 2: explicit smallint (function arg is smallint)
    select starts_at, ends_at into v_starts, v_ends
    from private.bell_times_for_date(v_day, 1::smallint);
    if v_starts is distinct from time '08:00' then
      v_fail := v_fail || 'bell_times_for_date ignores exception; ';
    else
      raise notice 'PASS bell_times_for_date uses exception';
    end if;
  exception when others then
    v_fail := v_fail || format('bell exception: %s; ', sqlerrm);
  end;

  -- 2. Day override + copy_standard_day
  begin
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher
      and se.weekday = v_wd
      and se.valid_from <= v_day
      and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number
    limit 1;

    if v_slot is null then
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
      ) values (
        v_teacher, v_journal, v_wd, 3, '[ДЕМО] T-078 room', date '2026-09-01', date '2026-12-24'
      );
      v_slot := 3;
    end if;

    v_oid := public.copy_standard_day(v_teacher, v_day);

    begin
      perform public.copy_standard_day(v_teacher, v_day);
      v_fail := v_fail || 'copy_standard_day second call succeeded; ';
    exception when others then
      if sqlerrm ilike 'override_exists%' then
        raise notice 'PASS copy_standard_day override_exists';
      else
        v_fail := v_fail || format('copy second: %s; ', sqlerrm);
      end if;
    end;

    insert into public.day_override_entries (
      override_id, slot_number, journal_id, state, note
    ) values (
      v_oid, 9, v_journal, 'cancelled', '[ДЕМО] cancelled slot'
    )
    on conflict (override_id, slot_number) do update
      set state = 'cancelled', note = excluded.note;

    select override_state, override_note into v_state, v_note
    from public.get_day_schedule(v_day, v_teacher)
    where slot_number = 9;
    if v_state is distinct from 'cancelled' then
      v_fail := v_fail || format('override cancelled state got %s; ', v_state);
    else
      raise notice 'PASS override cancelled visible in get_day_schedule';
    end if;

    delete from public.day_overrides where id = v_oid;
    select count(*) into v_n
    from public.get_day_schedule(v_day, v_teacher)
    where override_entry_id is not null;
    if v_n <> 0 then
      v_fail := v_fail || 'after delete override columns still set; ';
    else
      raise notice 'PASS delete override restores standard';
    end if;
  exception when others then
    v_fail := v_fail || format('day override: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- 3–4. replaced + other_teacher_name rule
  begin
    v_oid := public.copy_standard_day(v_teacher, v_day);

    insert into public.day_override_entries (
      override_id, slot_number, journal_id, state, other_teacher_name
    ) values (
      v_oid, 8, v_journal, 'replaced', '[ДЕМО] Колега І.П.'
    )
    on conflict (override_id, slot_number) do update
      set state = 'replaced', other_teacher_name = excluded.other_teacher_name;

    select override_state, lesson_other_teacher_name
      into v_state, v_note
    from public.get_day_schedule(v_day, v_teacher)
    where slot_number = 8;
    if v_state is distinct from 'replaced' or v_note is distinct from '[ДЕМО] Колега І.П.' then
      v_fail := v_fail || format('replaced entry state/name %s/%s; ', v_state, v_note);
    else
      raise notice 'PASS replaced override visible with colleague name';
    end if;

    begin
      insert into public.day_override_entries (
        override_id, slot_number, journal_id, state, other_teacher_name
      ) values (
        v_oid, 7, v_journal, 'normal', '[ДЕМО] bad'
      );
      v_fail := v_fail || 'other_teacher_name on normal allowed; ';
    exception when check_violation then
      raise notice 'PASS other_teacher_name only for replaced';
    when others then
      if sqlstate = '23514' then
        raise notice 'PASS other_teacher_name only for replaced';
      else
        v_fail := v_fail || format('other_name unexpected: %s; ', sqlerrm);
      end if;
    end;

    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('cancelled/replaced: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- 5. Calendar day wins
  begin
    select day into v_day from public.calendar_days order by day limit 1;
    if found then
      delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
      insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
      returning id into v_oid;
      insert into public.day_override_entries (override_id, slot_number, journal_id, state)
      values (v_oid, 1, v_journal, 'normal');
      select count(*) into v_n from public.get_day_schedule(v_day, v_teacher);
      if v_n <> 0 then
        v_fail := v_fail || format('calendar day with override returned %s; ', v_n);
      else
        raise notice 'PASS calendar day wins over override';
      end if;
      delete from public.day_overrides where id = v_oid;
    else
      raise notice 'SKIP calendar day test (no calendar_days rows)';
    end if;
    v_day := date '2026-09-15';
  exception when others then
    v_fail := v_fail || format('calendar override: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher
      and day in (select day from public.calendar_days);
    v_day := date '2026-09-15';
  end;

  -- 6. Week schedule
  begin
    v_oid := public.copy_standard_day(v_teacher, v_day);
    select count(*) into v_n
    from public.get_week_schedule(date_trunc('week', v_day)::date, v_teacher)
    where day = v_day and override_entry_id is not null;
    if v_n < 1 then
      v_fail := v_fail || 'week schedule missing override rows; ';
    else
      raise notice 'PASS get_week_schedule shows override day';
    end if;
    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('week schedule: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- 7–8. generate_lessons + preview
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    v_oid := public.copy_standard_day(v_teacher, v_day);

    update public.day_override_entries
    set state = 'cancelled'
    where override_id = v_oid and slot_number = (
      select min(slot_number) from public.day_override_entries where override_id = v_oid
    );

    select coalesce(sum(to_create),0)::int into v_prev_created
    from public.generate_lessons_preview(v_term);

    select created, skipped_exists, skipped_calendar, removed, kept_with_data
      into v_created, v_exists, v_cal, v_removed, v_kept
    from public.generate_lessons(v_term);

    raise notice 'NOTICE preview to_create=% real created=%', v_prev_created, v_created;

    select created into v_n from public.generate_lessons(v_term);
    if v_n <> 0 then
      v_fail := v_fail || format('second generate_lessons created=%s; ', v_n);
    else
      raise notice 'PASS generate_lessons idempotent';
    end if;

    select count(*) into v_n
    from public.lessons l
    join public.day_override_entries e on e.override_id = v_oid
    where l.journal_id = e.journal_id
      and l.lesson_date = v_day
      and l.lesson_number = e.slot_number
      and e.state = 'cancelled'
      and l.status = 'cancelled';
    if v_n < 1 then
      v_fail := v_fail || 'cancelled override did not create cancelled lesson; ';
    else
      raise notice 'PASS cancelled override → cancelled lesson';
    end if;

    select l.id into v_id
    from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.kind = 'regular'
    order by l.lesson_number limit 1;

    if v_id is not null then
      update public.lessons set topic = '[ДЕМО] protected topic' where id = v_id;
      delete from public.day_override_entries where override_id = v_oid;
      perform public.generate_lessons(v_term);
      if not exists (select 1 from public.lessons where id = v_id) then
        v_fail := v_fail || 'lesson with topic was deleted; ';
      else
        raise notice 'PASS lesson with data kept';
      end if;
    end if;

    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('generate_lessons: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 2: manual cancelled stays without override; override still sets cancelled
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;

    -- Ensure a planned regular lesson exists on standard slot
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal
      and se.weekday = v_wd
      and se.valid_from <= v_day
      and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;

    if v_slot is null then
      v_slot := 3;
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
      ) values (
        v_teacher, v_journal, v_wd, v_slot, date '2026-09-01', date '2026-12-24'
      )
      on conflict do nothing;
    end if;

    -- Create or find lesson, set manual cancelled
    select l.id into v_id
    from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day
      and l.lesson_number = v_slot and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
      values (v_journal, v_day, v_slot, 'planned', 'regular')
      returning id into v_id;
    end if;
    update public.lessons set status = 'cancelled', topic = null, plan_item_id = null
    where id = v_id and kind = 'regular';

    -- No override: generate must not flip to planned
    perform public.generate_lessons(v_term);
    select status into v_status from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' then
      v_fail := v_fail || format('manual cancelled flipped to %s; ', v_status);
    else
      raise notice 'PASS manual cancelled unchanged without override';
    end if;

    -- With override cancelled on same slot: align to cancelled (already is)
    v_oid := public.copy_standard_day(v_teacher, v_day);
    update public.day_override_entries
    set state = 'cancelled'
    where override_id = v_oid and slot_number = v_slot;
    -- If slot missing from copy, insert
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled')
    on conflict (override_id, slot_number) do update set state = 'cancelled';

    update public.lessons set status = 'planned' where id = v_id;
    perform public.generate_lessons(v_term);
    select status into v_status from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' then
      v_fail := v_fail || format('override did not set cancelled, got %s; ', v_status);
    else
      raise notice 'PASS override sets cancelled on generate';
    end if;

    -- Delete override: status stays cancelled (no auto restore without provenance)
    delete from public.day_overrides where id = v_oid;
    perform public.generate_lessons(v_term);
    select status into v_status from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' then
      v_fail := v_fail || format('after override delete status became %s; ', v_status);
    else
      raise notice 'PASS after override delete cancelled kept (no silent restore)';
    end if;

    -- cleanup lesson back to planned for other tests noise
    update public.lessons set status = 'planned' where id = v_id;
  exception when others then
    v_fail := v_fail || format('manual vs override status: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- 9. Empty outside terms
  begin
    select count(*) into v_n from public.get_bell_schedule(date '2099-01-01');
    if v_n <> 0 then
      v_fail := v_fail || 'bells outside term not empty; ';
    else
      raise notice 'PASS get_bell_schedule empty outside terms';
    end if;
  exception when others then
    v_fail := v_fail || format('bells outside: %s; ', sqlerrm);
  end;

  -- 12. anon denied
  begin
    set local role anon;
    begin
      perform count(*) from public.day_overrides;
      v_fail := v_fail || 'anon select day_overrides; ';
    exception
      when sqlstate '42501' then
        raise notice 'PASS anon denied day_overrides';
      when others then
        v_fail := v_fail || format('anon unexpected %s; ', sqlerrm);
    end;
    begin
      perform public.get_bell_schedule(date '2026-09-15');
      v_fail := v_fail || 'anon execute get_bell_schedule; ';
    exception
      when sqlstate '42501' then
        raise notice 'PASS anon denied get_bell_schedule';
      when others then
        v_fail := v_fail || format('anon get_bell: %s; ', sqlerrm);
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  delete from public.bell_day_exceptions where day = date '2026-09-15' and name = '[ДЕМО] T-078 shortened';
  delete from public.day_overrides where teacher_id = v_teacher and day = date '2026-09-15';

  if v_fail <> '' then
    raise exception 'T-078 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-078 tests ALL PASSED';
end $$;
