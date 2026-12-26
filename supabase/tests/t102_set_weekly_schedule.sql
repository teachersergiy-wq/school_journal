-- T-102 tests for set_weekly_schedule. Entire block rolled back.
-- Covers: close prior rows, tail after p_to (pre-period and in-period start),
-- overlap rollback, second semester untouched, lessons untouched, anon deny.
-- Status: NOT RUN on live until NOTICE lines are recorded in docs/T-102_HANDOFF.md.

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_class uuid;
  v_subject uuid;
  v_subj2 uuid;
  v_journal2 uuid;
  v_fail text := '';
  v_n int;
  v_id uuid;
  v_from date;
  v_to date;
  v_vt date;
  v_room text;
  v_ok boolean;
  v_lessons_before int;
  v_lessons_after int;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-102: no owner profile';
  end if;

  select j.id, j.class_id, j.subject_id
    into v_journal, v_class, v_subject
  from public.journals j
  where j.teacher_id = v_teacher
  limit 1;
  if v_journal is null then
    raise exception 'T-102: need a journal for owner (seed_demo)';
  end if;

  select count(*) into v_lessons_before from public.lessons;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text,
    true
  );

  -- Synthetic ranges that will not clash with demo semester I (2026-09-01..2026-12-24).
  delete from public.schedule_entries
  where teacher_id = v_teacher
    and (
      (valid_from >= date '2090-01-01' and valid_from <= date '2090-12-31')
      or room like '[ДЕМО] T-102%'
    );

  -- Prior: starts before p_from, open-ended → close + open-ended tail.
  insert into public.schedule_entries (
    teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
  ) values (
    v_teacher, v_journal, 2, 4, '[ДЕМО] T-102 prior',
    date '2090-01-01', null
  ) returning id into v_id;

  -- In-period start, ends after p_to → tail with valid_from = p_to + 1.
  insert into public.schedule_entries (
    teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
  ) values (
    v_teacher, v_journal, 4, 6, '[ДЕМО] T-102 mid',
    date '2090-04-01', date '2090-08-15'
  );

  -- Second-semester marker (must stay intact).
  insert into public.schedule_entries (
    teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
  ) values (
    v_teacher, v_journal, 2, 5, '[ДЕМО] T-102 semester2',
    date '2090-09-01', date '2090-12-31'
  );

  v_from := date '2090-03-01';
  v_to := date '2090-06-30';

  select public.set_weekly_schedule(
    v_from,
    v_to,
    jsonb_build_array(
      jsonb_build_object(
        'weekday', 2,
        'slot_number', 4,
        'journal_id', v_journal,
        'room', '[ДЕМО] T-102 new'
      )
    )
  ) into v_n;

  if v_n <> 1 then
    v_fail := v_fail || format('expected 1 inserted, got %s; ', v_n);
  else
    raise notice 'PASS set_weekly_schedule inserted=%', v_n;
  end if;

  -- Prior row closed at p_from - 1.
  select valid_to, room into v_vt, v_room
  from public.schedule_entries
  where id = v_id;
  if v_vt is distinct from date '2090-02-28' then
    v_fail := v_fail || format('prior close expected 2090-02-28 got %s; ', v_vt);
  else
    raise notice 'PASS prior closed at p_from-1';
  end if;

  -- Tail after p_to for pre-period open-ended row.
  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and journal_id = v_journal
    and weekday = 2 and slot_number = 4
    and valid_from = date '2090-07-01'
    and valid_to is null
    and room = '[ДЕМО] T-102 prior';
  if v_n <> 1 then
    v_fail := v_fail || format('pre-period tail missing (count=%s); ', v_n);
  else
    raise notice 'PASS pre-period tail after p_to kept';
  end if;

  -- In-period start (2090-04-01..2090-08-15): original gone, tail from p_to+1.
  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and room = '[ДЕМО] T-102 mid'
    and valid_from = date '2090-04-01';
  if v_n <> 0 then
    v_fail := v_fail || format('in-period original should be gone (count=%s); ', v_n);
  else
    raise notice 'PASS in-period original removed';
  end if;

  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and journal_id = v_journal
    and weekday = 4 and slot_number = 6
    and valid_from = date '2090-07-01'
    and valid_to = date '2090-08-15'
    and room = '[ДЕМО] T-102 mid';
  if v_n <> 1 then
    v_fail := v_fail || format('in-period tail missing (count=%s); ', v_n);
  else
    raise notice 'PASS in-period tail valid_from=p_to+1 kept';
  end if;

  -- New grid row for the period.
  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and journal_id = v_journal
    and weekday = 2 and slot_number = 4
    and valid_from = v_from and valid_to = v_to
    and room = '[ДЕМО] T-102 new';
  if v_n <> 1 then
    v_fail := v_fail || format('new period row missing (count=%s); ', v_n);
  else
    raise notice 'PASS new period row inserted';
  end if;

  -- Second semester marker untouched.
  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and room = '[ДЕМО] T-102 semester2'
    and valid_from = date '2090-09-01'
    and valid_to = date '2090-12-31';
  if v_n <> 1 then
    v_fail := v_fail || format('second semester row changed (count=%s); ', v_n);
  else
    raise notice 'PASS second semester untouched';
  end if;

  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and valid_from = date '2026-09-01'
    and valid_to = date '2026-12-24';
  if v_n < 1 then
    raise notice 'NOTE: no demo semester-I schedule rows (ok if seed differs)';
  else
    raise notice 'PASS demo semester I still present (count=%s)', v_n;
  end if;

  select count(*) into v_lessons_after from public.lessons;
  if v_lessons_after <> v_lessons_before then
    v_fail := v_fail || format(
      'lessons changed %s -> %s; ', v_lessons_before, v_lessons_after
    );
  else
    raise notice 'PASS lessons untouched';
  end if;

  -- Overlap rollback (teacher exclusion 23P01 or class O-1 23505).
  select s.id into v_subj2
  from public.subjects s
  where s.id is distinct from v_subject
  limit 1;
  if v_subj2 is null then
    insert into public.subjects (name) values ('[ДЕМО] T-102 Subj')
    returning id into v_subj2;
  end if;

  insert into public.journals (class_id, subject_id, teacher_id)
  values (v_class, v_subj2, v_teacher)
  on conflict do nothing;

  select j.id into v_journal2
  from public.journals j
  where j.teacher_id = v_teacher
    and j.class_id = v_class
    and j.subject_id = v_subj2
  limit 1;

  if v_journal2 is null then
    insert into public.classes (grade, letter, school_year)
    values (9, 'Z', 2090)
    returning id into v_class;
    insert into public.journals (class_id, subject_id, teacher_id)
    values (v_class, v_subject, v_teacher)
    returning id into v_journal2;
  end if;

  v_ok := false;
  begin
    perform public.set_weekly_schedule(
      date '2090-03-01',
      date '2090-06-30',
      jsonb_build_array(
        jsonb_build_object(
          'weekday', 3,
          'slot_number', 7,
          'journal_id', v_journal
        ),
        jsonb_build_object(
          'weekday', 3,
          'slot_number', 7,
          'journal_id', v_journal2
        )
      )
    );
    v_fail := v_fail || 'overlap insert succeeded; ';
  exception
    when sqlstate '23P01' then
      v_ok := true;
      raise notice 'PASS overlap rolls back (23P01 teacher exclusion)';
    when sqlstate '23505' then
      v_ok := true;
      raise notice 'PASS overlap rolls back (23505 O-1)';
    when others then
      v_fail := v_fail || format('overlap unexpected %s %s; ', sqlstate, sqlerrm);
  end;

  if not v_ok then
    v_fail := v_fail || 'overlap did not raise; ';
  end if;

  select count(*) into v_n
  from public.schedule_entries
  where teacher_id = v_teacher
    and weekday = 3 and slot_number = 7
    and valid_from = date '2090-03-01'
    and valid_to = date '2090-06-30';
  if v_n <> 0 then
    v_fail := v_fail || format('partial overlap rows left count=%s; ', v_n);
  else
    raise notice 'PASS no partial rows after overlap failure';
  end if;

  begin
    set local role anon;
    begin
      perform public.set_weekly_schedule(
        date '2090-03-01', date '2090-06-30', '[]'::jsonb
      );
      v_fail := v_fail || 'anon execute ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied set_weekly_schedule';
    when others then
      v_fail := v_fail || format('anon unexpected %s; ', sqlstate);
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  if v_fail <> '' then
    raise exception 'T-102 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-102 tests ALL PASSED';
end $$;

rollback;
