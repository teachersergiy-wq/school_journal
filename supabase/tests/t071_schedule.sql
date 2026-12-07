-- T-071 tests — after migration. Service role / SQL Editor.
-- Failures collected and raised at end.

do $$
declare
  v_owner text;
  v_fail  text := '';
  v_journal uuid;
  v_teacher uuid;
  v_id uuid;
  v_n int;
  v_ok boolean;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-071 test: no owner profile';
  end if;

  select j.id into v_journal
  from public.journals j
  where j.teacher_id = v_teacher
  limit 1;
  if v_journal is null then
    raise exception 'T-071 test: no journal for owner (run seed_demo)';
  end if;

  -- Owner can insert a schedule row and read it
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
    ) values (
      v_teacher, v_journal, 2, 9, 'T-071', date '2090-01-01', date '2090-06-30'
    ) returning id into v_id;

    select count(*) into v_n from public.schedule_entries where id = v_id;
    if v_n <> 1 then
      v_fail := v_fail || 'owner insert/select schedule failed; ';
    else
      raise notice 'PASS owner write schedule_entries';
    end if;
    delete from public.schedule_entries where id = v_id;
  exception
    when others then
      v_fail := v_fail || format('owner write: %s; ', sqlerrm);
  end;

  -- Overlap same teacher/weekday/slot → exclusion
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
    ) values (
      v_teacher, v_journal, 3, 8, date '2091-01-01', date '2091-06-30'
    );
    begin
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
      ) values (
        v_teacher, v_journal, 3, 8, date '2091-06-01', date '2091-12-31'
      );
      v_fail := v_fail || 'overlap insert succeeded; ';
    exception
      when sqlstate '23P01' then
        v_ok := true;
        raise notice 'PASS schedule overlap blocked (23P01)';
      when others then
        v_fail := v_fail || format('overlap unexpected %s %s; ', sqlstate, sqlerrm);
    end;
    delete from public.schedule_entries
    where teacher_id = v_teacher and weekday = 3 and slot_number = 8
      and valid_from >= date '2091-01-01';
  exception
    when others then
      v_fail := v_fail || format('overlap outer: %s; ', sqlerrm);
  end;
  if not v_ok and position('overlap' in v_fail) = 0 then
    v_fail := v_fail || 'overlap: expected 23P01; ';
  end if;

  -- teacher_id mismatch rejected
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    begin
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from
      ) values (
        '00000000-0000-4000-8000-000000000099', v_journal, 4, 7, date '2092-01-01'
      );
      v_fail := v_fail || 'teacher mismatch insert succeeded; ';
    exception
      when others then
        v_ok := true;
        raise notice 'PASS teacher_id must match journal: %', sqlerrm;
    end;
  exception
    when others then
      v_fail := v_fail || format('teacher match outer: %s; ', sqlerrm);
  end;

  -- get_day_schedule callable
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    select count(*) into v_n from public.get_day_schedule(date '2026-09-02');
    -- may be 0 if no demo entries yet — call must succeed
    raise notice 'PASS get_day_schedule returned % rows', v_n;
  exception
    when others then
      v_fail := v_fail || format('get_day_schedule: %s; ', sqlerrm);
  end;

  -- anon denied
  v_ok := false;
  begin
    set local role anon;
    begin
      perform count(*) from public.schedule_entries;
      v_fail := v_fail || 'anon select schedule succeeded; ';
    exception
      when sqlstate '42501' then
        v_ok := true;
        raise notice 'PASS anon denied schedule_entries';
      when others then
        v_fail := v_fail || format('anon unexpected %s %s; ', sqlstate, sqlerrm);
    end;
  exception
    when others then
      v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  if v_fail <> '' then
    raise exception 'T-071 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-071 tests ALL PASSED';
end $$;
