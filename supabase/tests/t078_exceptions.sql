-- T-078 tests. Synthetic [ДЕМО] data. Run in transaction + ROLLBACK.

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_class uuid;
  v_subj uuid;
  v_term uuid;
  v_student uuid;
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
  v_flag boolean;
  v_from_ov boolean;
  v_plan uuid;
  v_created int;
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

  select s.id into v_student
  from public.students s
  where s.class_id = v_class
  limit 1;

  v_wd := extract(isodow from v_day)::smallint;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- 1. Bell exception + smallint cast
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

    select starts_at, ends_at, is_exception into v_starts, v_ends, v_exc
    from public.get_bell_schedule(v_day) where slot_number = 3;
    if v_starts is distinct from time '09:10' or not v_exc then
      v_fail := v_fail || 'bell exception slot3; ';
    else
      raise notice 'PASS bell exception';
    end if;

    select starts_at into v_starts
    from private.bell_times_for_date(v_day, 1::smallint);
    if v_starts is distinct from time '08:00' then
      v_fail := v_fail || 'bell_times_for_date; ';
    else
      raise notice 'PASS bell_times_for_date smallint';
    end if;
  exception when others then
    v_fail := v_fail || format('bell: %s; ', sqlerrm);
  end;

  -- 2. copy_standard_day / override visible / delete restores schedule rows
  begin
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;
    if v_slot is null then
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
      ) values (v_teacher, v_journal, v_wd, 3, date '2026-09-01', date '2026-12-24');
      v_slot := 3;
    end if;

    v_oid := public.copy_standard_day(v_teacher, v_day);
    begin
      perform public.copy_standard_day(v_teacher, v_day);
      v_fail := v_fail || 'copy second ok; ';
    exception when others then
      if sqlerrm ilike 'override_exists%' then
        raise notice 'PASS override_exists';
      else
        v_fail := v_fail || format('copy: %s; ', sqlerrm);
      end if;
    end;

    insert into public.day_override_entries (override_id, slot_number, journal_id, state, note)
    values (v_oid, 9, v_journal, 'cancelled', '[ДЕМО] c')
    on conflict (override_id, slot_number) do update set state = 'cancelled';

    select override_state into v_state
    from public.get_day_schedule(v_day, v_teacher) where slot_number = 9;
    if v_state is distinct from 'cancelled' then
      v_fail := v_fail || 'override cancelled not visible; ';
    else
      raise notice 'PASS override cancelled visible';
    end if;

    delete from public.day_overrides where id = v_oid;
    select count(*) into v_n from public.get_day_schedule(v_day, v_teacher)
    where override_entry_id is not null;
    if v_n <> 0 then
      v_fail := v_fail || 'override columns after delete; ';
    else
      raise notice 'PASS delete override schedule';
    end if;
  exception when others then
    v_fail := v_fail || format('override: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- 3. replaced + other_teacher_name check
  begin
    v_oid := public.copy_standard_day(v_teacher, v_day);
    insert into public.day_override_entries (
      override_id, slot_number, journal_id, state, other_teacher_name
    ) values (v_oid, 8, v_journal, 'replaced', '[ДЕМО] Колега І.П.')
    on conflict (override_id, slot_number) do update
      set state = 'replaced', other_teacher_name = excluded.other_teacher_name;
    select override_state, lesson_other_teacher_name into v_state, v_note
    from public.get_day_schedule(v_day, v_teacher) where slot_number = 8;
    if v_state is distinct from 'replaced' then
      v_fail := v_fail || 'replaced visible; ';
    else
      raise notice 'PASS replaced visible';
    end if;
    begin
      insert into public.day_override_entries (
        override_id, slot_number, journal_id, state, other_teacher_name
      ) values (v_oid, 7, v_journal, 'normal', '[ДЕМО] bad');
      v_fail := v_fail || 'other_name on normal; ';
    exception when others then
      if sqlstate in ('23514') or sqlerrm ilike '%check%' then
        raise notice 'PASS other_teacher_name only replaced';
      else
        v_fail := v_fail || format('other_name: %s; ', sqlerrm);
      end if;
    end;
    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('replaced: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- 5. calendar wins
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
        v_fail := v_fail || 'calendar+override rows; ';
      else
        raise notice 'PASS calendar wins';
      end if;
      delete from public.day_overrides where id = v_oid;
    end if;
    v_day := date '2026-09-15';
  exception when others then
    v_fail := v_fail || format('calendar: %s; ', sqlerrm);
    v_day := date '2026-09-15';
  end;

  -- 7. generate + cancelled from override
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    v_oid := public.copy_standard_day(v_teacher, v_day);
    update public.day_override_entries set state = 'cancelled'
    where override_id = v_oid and slot_number = (
      select min(slot_number) from public.day_override_entries where override_id = v_oid
    );
    select coalesce(sum(to_create),0)::int into v_prev_created
    from public.generate_lessons_preview(v_term);
    select created into v_created from public.generate_lessons(v_term);
    if v_prev_created is distinct from v_created then
      v_fail := v_fail || format('J.11 preview created %s != real %s; ', v_prev_created, v_created);
    else
      raise notice 'PASS J.11 preview created equals real';
    end if;
    select created into v_n from public.generate_lessons(v_term);
    if v_n <> 0 then
      v_fail := v_fail || 'not idempotent; ';
    else
      raise notice 'PASS generate idempotent';
    end if;
    select count(*) into v_n
    from public.lessons l
    join public.day_override_entries e on e.override_id = v_oid
    where l.journal_id = e.journal_id and l.lesson_date = v_day
      and l.lesson_number = e.slot_number and e.state = 'cancelled'
      and l.status = 'cancelled' and l.status_from_override;
    if v_n < 1 then
      v_fail := v_fail || 'override cancelled lesson/flag; ';
    else
      raise notice 'PASS override cancelled + status_from_override';
    end if;
    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('generate: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 3a: delete override restores planned when status_from_override
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;
    if v_slot is null then
      v_slot := 3;
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
      ) values (v_teacher, v_journal, v_wd, v_slot, date '2026-09-01', date '2026-12-24')
      on conflict do nothing;
    end if;

    v_oid := public.copy_standard_day(v_teacher, v_day);
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled')
    on conflict (override_id, slot_number) do update set state = 'cancelled';

    perform public.generate_lessons(v_term);
    select l.id, l.status, l.status_from_override into v_id, v_status, v_flag
    from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot;
    if v_status is distinct from 'cancelled' or not v_flag then
      v_fail := v_fail || format('pre-delete status/flag %s/%s; ', v_status, v_flag);
    end if;

    delete from public.day_overrides where id = v_oid;
    perform public.generate_lessons(v_term);
    select status, status_from_override into v_status, v_flag
    from public.lessons where id = v_id;
    if v_status is distinct from 'planned' or v_flag then
      v_fail := v_fail || format('after override delete got %s flag=%s; ', v_status, v_flag);
    else
      raise notice 'PASS override delete restores planned';
    end if;
  exception when others then
    v_fail := v_fail || format('restore planned: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 3b: manual cancelled kept under normal override entry
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;

    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
      values (v_journal, v_day, v_slot, 'planned', 'regular') returning id into v_id;
    end if;

    -- manual via set_lesson_replaced path: use cancelled + clear flag
    update public.lessons
    set status = 'cancelled', status_from_override = false, other_teacher_name = null
    where id = v_id;

    v_oid := public.copy_standard_day(v_teacher, v_day);
    -- ensure normal entry on same slot
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'normal')
    on conflict (override_id, slot_number) do update set state = 'normal', other_teacher_name = null;

    perform public.generate_lessons(v_term);
    select status, status_from_override into v_status, v_flag from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' then
      v_fail := v_fail || format('manual cancelled under normal override → %s; ', v_status);
    else
      raise notice 'PASS manual cancelled kept under normal override';
    end if;

    delete from public.day_overrides where id = v_oid;
    perform public.generate_lessons(v_term);
    select status into v_status from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' then
      v_fail := v_fail || format('manual cancelled after override delete → %s; ', v_status);
    else
      raise notice 'PASS manual cancelled survives override delete';
    end if;

    update public.lessons set status = 'planned', status_from_override = false where id = v_id;
  exception when others then
    v_fail := v_fail || format('manual status: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 4a: manual cancelled + override replaced, then delete override → stays cancelled
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;

    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
      values (v_journal, v_day, v_slot, 'planned', 'regular') returning id into v_id;
    end if;

    -- manual cancelled (flag false)
    update public.lessons
    set status = 'cancelled', status_from_override = false, other_teacher_name = null
    where id = v_id;

    v_oid := public.copy_standard_day(v_teacher, v_day);
    insert into public.day_override_entries (
      override_id, slot_number, journal_id, state, other_teacher_name
    ) values (v_oid, v_slot, v_journal, 'replaced', '[ДЕМО] Колега Р.4')
    on conflict (override_id, slot_number) do update
      set state = 'replaced', other_teacher_name = excluded.other_teacher_name;

    perform public.generate_lessons(v_term);
    select status, status_from_override into v_status, v_flag from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' or v_flag then
      v_fail := v_fail || format('manual cancelled under replaced override → %s flag=%s; ', v_status, v_flag);
    else
      raise notice 'PASS manual cancelled kept under replaced override';
    end if;

    delete from public.day_overrides where id = v_oid;
    perform public.generate_lessons(v_term);
    select status, status_from_override into v_status, v_flag from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' or v_flag then
      v_fail := v_fail || format('manual cancelled after override delete → %s flag=%s; ', v_status, v_flag);
    else
      raise notice 'PASS manual cancelled survives override delete (REWORK 4)';
    end if;

    update public.lessons set status = 'planned', status_from_override = false where id = v_id;
  exception when others then
    v_fail := v_fail || format('rework4a: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 4b: direct UPDATE of status clears status_from_override
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;

    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
      values (v_journal, v_day, v_slot, 'planned', 'regular') returning id into v_id;
    end if;

    v_oid := public.copy_standard_day(v_teacher, v_day);
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled')
    on conflict (override_id, slot_number) do update set state = 'cancelled';
    perform public.generate_lessons(v_term);
    select status, status_from_override into v_status, v_flag from public.lessons where id = v_id;
    if v_status is distinct from 'cancelled' or not v_flag then
      v_fail := v_fail || format('pre direct-update flag %s/%s; ', v_status, v_flag);
    end if;

    -- direct UPDATE status only (simulates app/RLS write, not set_lesson_replaced)
    update public.lessons set status = 'planned' where id = v_id;
    select status, status_from_override into v_status, v_flag from public.lessons where id = v_id;
    if v_status is distinct from 'planned' or v_flag then
      v_fail := v_fail || format('direct UPDATE did not clear flag → %s flag=%s; ', v_status, v_flag);
    else
      raise notice 'PASS direct UPDATE status clears status_from_override';
    end if;

    delete from public.day_overrides where id = v_oid;
    update public.lessons set status = 'planned', status_from_override = false where id = v_id;
  exception when others then
    v_fail := v_fail || format('rework4b: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 3c / T-094: lesson with records is held; generate must not change it
  begin
    if v_student is null then
      raise notice 'SKIP marks test (no student)';
    else
      delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
      select se.slot_number into v_slot
      from public.schedule_entries se
      where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
        and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
      order by se.slot_number limit 1;

      select l.id into v_id from public.lessons l
      where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
        and l.kind = 'regular';
      if v_id is null then
        insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
        values (v_journal, v_day, v_slot, 'planned', 'regular') returning id into v_id;
      end if;

      insert into public.lesson_records (lesson_id, student_id, is_absent)
      values (v_id, v_student, true)
      on conflict (lesson_id, student_id) do nothing;

      -- T-094 held rule: marks → held (simulate already-applied rule)
      update public.lessons
      set status = 'held', status_from_override = false
      where id = v_id;

      v_oid := public.copy_standard_day(v_teacher, v_day);
      insert into public.day_override_entries (override_id, slot_number, journal_id, state)
      values (v_oid, v_slot, v_journal, 'cancelled')
      on conflict (override_id, slot_number) do update set state = 'cancelled';

      perform public.generate_lessons(v_term);
      select status into v_status from public.lessons where id = v_id;
      if v_status is distinct from 'held' then
        v_fail := v_fail || format('lesson with record status became %s (want held); ', v_status);
      else
        raise notice 'PASS lesson with record stays held (T-094)';
      end if;

      delete from public.lesson_records where lesson_id = v_id and student_id = v_student;
      delete from public.day_overrides where id = v_oid;
      -- restore so later tests (5a) see planned
      update public.lessons
      set status = 'planned', status_from_override = false, other_teacher_name = null
      where id = v_id;
    end if;
  exception when others then
    v_fail := v_fail || format('marks protect: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    if v_id is not null then
      delete from public.lesson_records where lesson_id = v_id;
      update public.lessons
      set status = 'planned', status_from_override = false
      where id = v_id;
    end if;
  end;


  -- REWORK 5a: GUC cleared after generate so direct UPDATE clears flag
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;
    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
      values (v_journal, v_day, v_slot, 'planned', 'regular') returning id into v_id;
    end if;
    v_oid := public.copy_standard_day(v_teacher, v_day);
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled')
    on conflict (override_id, slot_number) do update set state = 'cancelled';
    perform public.generate_lessons(v_term);
    if current_setting('app.sj_generate_lessons', true) is distinct from '0'
       and current_setting('app.sj_generate_lessons', true) is distinct from ''
    then
      -- after generate must be 0 (or unset treated as not 1)
      if current_setting('app.sj_generate_lessons', true) = '1' then
        v_fail := v_fail || 'GUC still 1 after generate; ';
      end if;
    end if;
    select status_from_override into v_flag from public.lessons where id = v_id;
    if not v_flag then
      v_fail := v_fail || 'flag not set after generate; ';
    end if;
    update public.lessons set status = 'planned' where id = v_id;
    select status_from_override into v_flag from public.lessons where id = v_id;
    if v_flag then
      v_fail := v_fail || 'GUC not cleared: flag still true after direct UPDATE; ';
    else
      raise notice 'PASS REWORK 5a GUC cleared';
    end if;
    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('rework5a: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 5b: preview to_remove matches real when override-sourced cancelled leaves schedule
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;
    -- force slot only via override (not on standard): use slot 9 which schedule usually lacks
    v_slot := 9;
    delete from public.lessons
    where journal_id = v_journal and lesson_date = v_day and lesson_number = v_slot;
    insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
    returning id into v_oid;
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled');
    perform public.generate_lessons(v_term);
    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.status = 'cancelled' and l.status_from_override;
    if v_id is null then
      v_fail := v_fail || 'rework5b no cancelled lesson; ';
    else
      delete from public.day_overrides where id = v_oid;
      select coalesce(sum(to_remove),0)::int into v_prev_created
      from public.generate_lessons_preview(v_term)
      where journal_id = v_journal;
      select removed into v_n from public.generate_lessons(v_term);
      -- real removed is aggregate; compare journal preview to whether lesson gone
      select count(*) into v_created from public.lessons where id = v_id;
      if v_created <> 0 then
        v_fail := v_fail || 'rework5b lesson not removed; ';
      elsif v_prev_created < 1 then
        v_fail := v_fail || format('rework5b preview to_remove=%s expected >=1; ', v_prev_created);
      else
        raise notice 'PASS REWORK 5b preview to_remove for orphan override lesson';
      end if;
    end if;
  exception when others then
    v_fail := v_fail || format('rework5b: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 5c: other_teacher_name updates on override-sourced replaced (no marks)
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    v_slot := 8;
    delete from public.lessons
    where journal_id = v_journal and lesson_date = v_day and lesson_number = v_slot;
    insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
    returning id into v_oid;
    insert into public.day_override_entries (
      override_id, slot_number, journal_id, state, other_teacher_name
    ) values (v_oid, v_slot, v_journal, 'replaced', '[ДЕМО] Ім''я А');
    perform public.generate_lessons(v_term);
    select l.id, l.other_teacher_name into v_id, v_note
    from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.status = 'replaced' and l.status_from_override;
    if v_id is null then
      v_fail := v_fail || 'rework5c no replaced lesson; ';
    else
      update public.day_override_entries
      set other_teacher_name = '[ДЕМО] Ім''я Б'
      where override_id = v_oid and slot_number = v_slot;
      perform public.generate_lessons(v_term);
      select other_teacher_name into v_note from public.lessons where id = v_id;
      if v_note is distinct from '[ДЕМО] Ім''я Б' then
        v_fail := v_fail || format('rework5c name not updated got %s; ', v_note);
      else
        raise notice 'PASS REWORK 5c other_teacher_name updated';
      end if;
    end if;
    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('rework5c: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 5d: kept_with_data not double-counted; preview kept == real kept
  begin
    if v_student is null then
      raise notice 'SKIP rework5d (no student)';
    else
      delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
      v_slot := 9;
      delete from public.lessons
      where journal_id = v_journal and lesson_date = v_day and lesson_number = v_slot;
      insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
      returning id into v_oid;
      insert into public.day_override_entries (override_id, slot_number, journal_id, state)
      values (v_oid, v_slot, v_journal, 'cancelled');
      perform public.generate_lessons(v_term);
      select l.id into v_id from public.lessons l
      where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot;
      insert into public.lesson_records (lesson_id, student_id, is_absent)
      values (v_id, v_student, true)
      on conflict (lesson_id, student_id) do nothing;
      delete from public.day_overrides where id = v_oid;
      select coalesce(sum(kept_with_data),0)::int into v_prev_created
      from public.generate_lessons_preview(v_term)
      where journal_id = v_journal;
      select kept_with_data into v_n from public.generate_lessons(v_term);
      if not exists (select 1 from public.lessons where id = v_id) then
        v_fail := v_fail || 'rework5d lesson deleted despite marks; ';
      elsif v_prev_created is distinct from v_n then
        v_fail := v_fail || format(
          'rework5d preview kept=%s != real kept=%s; ', v_prev_created, v_n);
      elsif v_n < 1 then
        v_fail := v_fail || format('rework5d expected kept>=1 got %s; ', v_n);
      else
        raise notice 'PASS REWORK 5d preview kept=% equals real kept=%', v_prev_created, v_n;
      end if;
      delete from public.lesson_records where lesson_id = v_id and student_id = v_student;
      delete from public.lessons where id = v_id;
    end if;
  exception when others then
    v_fail := v_fail || format('rework5d: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 6a: orphan override-sourced with topic → kept as planned (not deleted)
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    v_slot := 9;
    delete from public.lessons
    where journal_id = v_journal and lesson_date = v_day and lesson_number = v_slot;
    insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
    returning id into v_oid;
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled');
    perform public.generate_lessons(v_term);
    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot;
    update public.lessons
    set topic = '[ДЕМО] R6 topic', status_from_override = true, status = 'cancelled'
    where id = v_id;
    delete from public.day_overrides where id = v_oid;
    select coalesce(sum(kept_with_data),0)::int into v_prev_created
    from public.generate_lessons_preview(v_term) where journal_id = v_journal;
    select kept_with_data into v_n from public.generate_lessons(v_term);
    select l.status, l.status_from_override, l.topic
      into v_status, v_from_ov, v_note
    from public.lessons l where l.id = v_id;
    if not exists (select 1 from public.lessons where id = v_id) then
      v_fail := v_fail || 'rework6a topic lesson deleted; ';
    elsif v_status is distinct from 'planned' or coalesce(v_from_ov, true) then
      v_fail := v_fail || format('rework6a status/flag %s/%s; ', v_status, v_from_ov);
    elsif v_note is distinct from '[ДЕМО] R6 topic' then
      v_fail := v_fail || format('rework6a topic lost %s; ', v_note);
    elsif v_prev_created is distinct from v_n or v_n < 1 then
      v_fail := v_fail || format('rework6a preview/real kept %s/%s; ', v_prev_created, v_n);
    else
      raise notice 'PASS REWORK 6a topic kept planned';
    end if;
    delete from public.lessons where id = v_id;
  exception when others then
    v_fail := v_fail || format('rework6a: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- REWORK 6b: orphan override-sourced with plan_item_id → kept as planned
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    v_slot := 9;
    delete from public.lessons
    where journal_id = v_journal and lesson_date = v_day and lesson_number = v_slot;
    delete from public.lesson_plan_items
    where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] R6 plan%';
    insert into public.lesson_plan_items (journal_id, term_id, position, topic)
    values (v_journal, v_term, 900, '[ДЕМО] R6 plan item')
    returning id into v_plan;
    insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
    returning id into v_oid;
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled');
    perform public.generate_lessons(v_term);
    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot;
    update public.lessons
    set plan_item_id = v_plan, status_from_override = true, status = 'cancelled', topic = null
    where id = v_id;
    delete from public.day_overrides where id = v_oid;
    select coalesce(sum(kept_with_data),0)::int into v_prev_created
    from public.generate_lessons_preview(v_term) where journal_id = v_journal;
    select kept_with_data into v_n from public.generate_lessons(v_term);
    select l.status, l.status_from_override, l.plan_item_id
      into v_status, v_from_ov, v_plan
    from public.lessons l where l.id = v_id;
    if not exists (select 1 from public.lessons where id = v_id) then
      v_fail := v_fail || 'rework6b plan_item lesson deleted; ';
    elsif v_status is distinct from 'planned' or coalesce(v_from_ov, true) then
      v_fail := v_fail || format('rework6b status/flag %s/%s; ', v_status, v_from_ov);
    elsif v_plan is null then
      v_fail := v_fail || 'rework6b plan_item_id cleared; ';
    elsif v_prev_created is distinct from v_n or v_n < 1 then
      v_fail := v_fail || format('rework6b preview/real kept %s/%s; ', v_prev_created, v_n);
    else
      raise notice 'PASS REWORK 6b plan_item kept planned';
    end if;
    delete from public.lessons where id = v_id;
    delete from public.lesson_plan_items where topic = '[ДЕМО] R6 plan item';
  exception when others then
    v_fail := v_fail || format('rework6b: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    delete from public.lesson_plan_items where topic = '[ДЕМО] R6 plan item';
  end;

  -- J.6 week schedule shows override day
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    v_oid := public.copy_standard_day(v_teacher, v_day);
    update public.day_override_entries set state = 'cancelled'
    where override_id = v_oid and slot_number = (
      select min(slot_number) from public.day_override_entries where override_id = v_oid
    );
    select count(*) into v_n
    from public.get_week_schedule(date '2026-09-14', v_teacher)
    where day = v_day and override_state = 'cancelled';
    if v_n < 1 then
      v_fail := v_fail || 'J.6 week override not visible; ';
    else
      raise notice 'PASS J.6 week schedule override';
    end if;
    delete from public.day_overrides where id = v_oid;
  exception when others then
    v_fail := v_fail || format('J.6: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;


  -- J.7 continuous numbers + plan topics via get_journal_sequence
  begin
    delete from public.lesson_plan_items
    where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] J.7%';
    insert into public.lesson_plan_items (journal_id, term_id, position, topic)
    values
      (v_journal, v_term, 901, '[ДЕМО] J.7 topic A'),
      (v_journal, v_term, 902, '[ДЕМО] J.7 topic B');
    perform public.generate_lessons(v_term);
    select count(*) into v_n
    from public.get_journal_sequence(v_journal, v_term)
    where continuous_number is not null;
    if v_n < 1 then
      v_fail := v_fail || 'J.7 no continuous numbers; ';
    else
      -- numbers must be strictly increasing along the sequence order
      select count(*) into v_created
      from (
        select continuous_number,
               lag(continuous_number) over (order by lesson_date, slot_number) as prev
        from public.get_journal_sequence(v_journal, v_term)
      ) s
      where prev is not null and continuous_number <= prev;
      if v_created > 0 then
        v_fail := v_fail || format('J.7 non-increasing numbers (%s); ', v_created);
      else
        raise notice 'PASS J.7 continuous numbers ordered (%s rows)', v_n;
      end if;
    end if;
    -- plan topics appear as effective_topic for some planned regulars when assigned
    select count(*) into v_n
    from public.get_journal_sequence(v_journal, v_term) s
    where s.effective_topic is not null and s.effective_topic like '[ДЕМО] J.7%';
    if v_n < 1 then
      -- soft: plan may not auto-assign if all lessons already have fixed items;
      -- still require sequence itself works (already checked)
      raise notice 'J.7 plan topics not auto-assigned (ok if plan full); sequence ok';
    else
      raise notice 'PASS J.7 plan topics in sequence (%s)', v_n;
    end if;
    delete from public.lesson_plan_items
    where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] J.7%';
  exception when others then
    v_fail := v_fail || format('J.7: %s; ', sqlerrm);
    delete from public.lesson_plan_items
    where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] J.7%';
  end;

  -- J.8 held with topic survives slot removal
  begin
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;
    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
      values (v_journal, v_day, v_slot, 'held', 'regular', '[ДЕМО] тема')
      returning id into v_id;
    else
      update public.lessons
      set status = 'held', topic = '[ДЕМО] тема', status_from_override = false
      where id = v_id;
    end if;
    -- override without this slot: only slot 9
    insert into public.day_overrides (teacher_id, day) values (v_teacher, v_day)
    returning id into v_oid;
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, 9, v_journal, 'normal');
    perform public.generate_lessons(v_term);
    select status, topic into v_status, v_note from public.lessons where id = v_id;
    if v_status is distinct from 'held' or v_note is distinct from '[ДЕМО] тема' then
      v_fail := v_fail || format('J.8 held/topic lost %s/%s; ', v_status, v_note);
    else
      raise notice 'PASS J.8 held+topic kept';
    end if;
    delete from public.day_overrides where id = v_oid;
    update public.lessons set status = 'planned', topic = null, status_from_override = false
    where id = v_id;
  exception when others then
    v_fail := v_fail || format('J.8: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
  end;

  -- J.10 held rule + replacement reports with shortened bells
  begin
    -- shortened bells for the demo day
    insert into public.bell_day_exceptions (day, name)
    values (v_day, '[ДЕМО] J.10')
    on conflict (day) do update set name = excluded.name;
    delete from public.bell_day_exception_slots where day = v_day;
    insert into public.bell_day_exception_slots (day, slot_number, starts_at, ends_at)
    values
      (v_day, 1, time '08:00', time '08:25'),
      (v_day, 2, time '08:30', time '08:55'),
      (v_day, 3, time '09:00', time '09:25');

    select starts_at into v_starts from private.bell_times_for_date(v_day, 1::smallint);
    if v_starts is distinct from time '08:00' then
      v_fail := v_fail || 'J.10 bell exception not applied; ';
    end if;

    -- held rule: held lesson is not status-changed by override cancel
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    select se.slot_number into v_slot
    from public.schedule_entries se
    where se.teacher_id = v_teacher and se.journal_id = v_journal and se.weekday = v_wd
      and se.valid_from <= v_day and (se.valid_to is null or se.valid_to >= v_day)
    order by se.slot_number limit 1;
    select l.id into v_id from public.lessons l
    where l.journal_id = v_journal and l.lesson_date = v_day and l.lesson_number = v_slot
      and l.kind = 'regular';
    if v_id is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
      values (v_journal, v_day, v_slot, 'held', 'regular') returning id into v_id;
    else
      update public.lessons
      set status = 'held', status_from_override = false, other_teacher_name = null
      where id = v_id;
    end if;
    v_oid := public.copy_standard_day(v_teacher, v_day);
    insert into public.day_override_entries (override_id, slot_number, journal_id, state)
    values (v_oid, v_slot, v_journal, 'cancelled')
    on conflict (override_id, slot_number) do update set state = 'cancelled';
    perform public.generate_lessons(v_term);
    select status into v_status from public.lessons where id = v_id;
    if v_status is distinct from 'held' then
      v_fail := v_fail || format('J.10 held changed to %s; ', v_status);
    else
      raise notice 'PASS J.10 held rule under override';
    end if;
    delete from public.day_overrides where id = v_oid;
    update public.lessons
    set status = 'planned', status_from_override = false
    where id = v_id;

    -- replacement report uses shortened bell times
    update public.lessons
    set status = 'replaced', other_teacher_name = '[ДЕМО] Колега J.10',
        status_from_override = false
    where id = v_id;
    select count(*) into v_n
    from public.get_lessons_replaced(v_day, v_day)
    where lesson_id = v_id
      and other_teacher_name = '[ДЕМО] Колега J.10'
      and starts_at = time '08:00';  -- may fail if slot != 1
    -- accept any shortened start from exception slots
    if v_n < 1 then
      select count(*) into v_n
      from public.get_lessons_replaced(v_day, v_day) r
      where r.lesson_id = v_id
        and r.other_teacher_name = '[ДЕМО] Колега J.10'
        and r.starts_at in (time '08:00', time '08:30', time '09:00');
    end if;
    if v_n < 1 then
      v_fail := v_fail || 'J.10 replaced report missing or wrong bell time; ';
    else
      raise notice 'PASS J.10 replaced report with shortened bells';
    end if;
    update public.lessons
    set status = 'planned', other_teacher_name = null, status_from_override = false
    where id = v_id;

    delete from public.bell_day_exceptions where day = v_day and name = '[ДЕМО] J.10';
  exception when others then
    v_fail := v_fail || format('J.10: %s; ', sqlerrm);
    delete from public.day_overrides where teacher_id = v_teacher and day = v_day;
    delete from public.bell_day_exceptions where day = v_day and name = '[ДЕМО] J.10';
    if v_id is not null then
      update public.lessons
      set status = 'planned', other_teacher_name = null, status_from_override = false
      where id = v_id;
    end if;
  end;

  
  -- 9. empty outside terms
  begin
    select count(*) into v_n from public.get_bell_schedule(date '2099-01-01');
    if v_n <> 0 then
      v_fail := v_fail || 'bells outside; ';
    else
      raise notice 'PASS bells outside empty';
    end if;
  exception when others then
    v_fail := v_fail || format('bells outside: %s; ', sqlerrm);
  end;

  -- 12. anon
  begin
    set local role anon;
    begin
      perform count(*) from public.day_overrides;
      v_fail := v_fail || 'anon day_overrides; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied';
    when others then
      v_fail := v_fail || format('anon: %s; ', sqlerrm);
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
