-- T-071 tests — after migration + seed_demo. Leaves no permanent helper rows.

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_class uuid;
  v_subj_other uuid;
  v_subj_created boolean := false;
  v_journal2 uuid;
  v_class2 uuid;
  v_journal_other_class uuid;
  v_fail text := '';
  v_id uuid;
  v_n int;
  v_starts time;
  v_ends time;
  v_ok boolean;
  v_msg text;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-071 test: no owner profile';
  end if;

  select j.id, j.class_id into v_journal, v_class
  from public.journals j where j.teacher_id = v_teacher limit 1;
  if v_journal is null then
    raise exception 'T-071 test: no journal for owner (run seed_demo)';
  end if;

  -- Owner write / delete ephemeral row
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
    ) values (
      v_teacher, v_journal, 2, 9, 'T-071-tmp', date '2090-01-01', date '2090-06-30'
    ) returning id into v_id;
    select count(*) into v_n from public.schedule_entries where id = v_id;
    if v_n <> 1 then
      v_fail := v_fail || 'owner insert/select failed; ';
    else
      raise notice 'PASS owner write schedule_entries';
    end if;
    delete from public.schedule_entries where id = v_id;
  exception when others then
    v_fail := v_fail || format('owner write: %s; ', sqlerrm);
  end;

  -- Exclusion (23P01): same teacher+weekday+slot, DIFFERENT classes
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

    insert into public.classes (grade, letter, school_year)
    values (9, 'Т', 2091)
    returning id into v_class2;

    select id into v_subj_other from public.subjects where name = 'Алгебра' limit 1;
    insert into public.journals (class_id, subject_id, teacher_id)
    values (v_class2, v_subj_other, v_teacher)
    returning id into v_journal_other_class;

    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
    ) values (v_teacher, v_journal, 3, 8, date '2091-01-01', date '2091-06-30');

    begin
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
      ) values (v_teacher, v_journal_other_class, 3, 8, date '2091-06-01', date '2091-12-31');
      v_fail := v_fail || 'exclusion insert succeeded; ';
    exception
      when sqlstate '23P01' then
        v_ok := true;
        raise notice 'PASS teacher slot exclusion (23P01)';
      when others then
        v_fail := v_fail || format('exclusion unexpected %s %s; ', sqlstate, sqlerrm);
    end;

    delete from public.schedule_entries where weekday = 3 and slot_number = 8
      and valid_from >= date '2091-01-01';
    delete from public.journals where id = v_journal_other_class;
    delete from public.classes where id = v_class2;
  exception when others then
    v_fail := v_fail || format('exclusion outer: %s; ', sqlerrm);
    delete from public.schedule_entries where weekday = 3 and slot_number = 8 and valid_from >= date '2091-01-01';
    delete from public.journals where class_id in (select id from public.classes where grade = 9 and letter = 'Т' and school_year = 2091);
    delete from public.classes where grade = 9 and letter = 'Т' and school_year = 2091;
  end;
  if not v_ok then
    v_fail := v_fail || 'exclusion 23P01 not verified; ';
  end if;

  -- O-1 two journals same class
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

    select id into v_subj_other from public.subjects where name = '[ДЕМО] T-071-tmp' limit 1;
    if v_subj_other is null then
      insert into public.subjects (name) values ('[ДЕМО] T-071-tmp') returning id into v_subj_other;
      v_subj_created := true;
    end if;

    insert into public.journals (class_id, subject_id, teacher_id)
    values (v_class, v_subj_other, v_teacher)
    returning id into v_journal2;

    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
    ) values (v_teacher, v_journal, 5, 6, date '2093-01-01', date '2093-12-31');

    begin
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from, valid_to
      ) values (v_teacher, v_journal2, 5, 6, date '2093-01-01', date '2093-12-31');
      v_fail := v_fail || 'O-1 cross-journal insert succeeded; ';
    exception
      when sqlstate '23505' then
        if sqlerrm ilike '%O-1%' then
          v_ok := true;
          raise notice 'PASS O-1 two journals same class/slot';
        else
          v_fail := v_fail || format('O-1 wrong message: %s; ', sqlerrm);
        end if;
      when others then
        v_fail := v_fail || format('O-1 unexpected %s %s; ', sqlstate, sqlerrm);
    end;

    delete from public.schedule_entries where weekday = 5 and slot_number = 6 and valid_from = date '2093-01-01';
    delete from public.journals where id = v_journal2;
    if v_subj_created then
      delete from public.subjects where id = v_subj_other;
    end if;
  exception when others then
    v_fail := v_fail || format('O-1 outer: %s; ', sqlerrm);
    delete from public.schedule_entries where weekday = 5 and slot_number = 6 and valid_from = date '2093-01-01';
    delete from public.journals where id = v_journal2;
    if v_subj_created then
      delete from public.subjects where name = '[ДЕМО] T-071-tmp';
    end if;
  end;
  if not v_ok then
    v_fail := v_fail || 'O-1 cross-journal not verified; ';
  end if;

  -- teacher mismatch exact message
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    begin
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, valid_from
      ) values (
        '00000000-0000-4000-8000-000000000099', v_journal, 4, 7, date '2092-01-01'
      );
      v_fail := v_fail || 'teacher mismatch insert succeeded; ';
    exception when others then
      v_msg := sqlerrm;
      if v_msg ilike '%teacher_id must equal journals.teacher_id%' then
        v_ok := true;
        raise notice 'PASS teacher mismatch message';
      else
        v_fail := v_fail || format('teacher mismatch wrong msg: %s; ', v_msg);
      end if;
    end;
  exception when others then
    v_fail := v_fail || format('teacher mismatch outer: %s; ', sqlerrm);
  end;

  -- 2026-09-08: assert times on slot 3 specifically
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*), min(starts_at), min(ends_at)
      into v_n, v_starts, v_ends
    from public.get_day_schedule(date '2026-09-08', null)
    where slot_number = 3;
    if v_n < 1 then
      v_fail := v_fail || 'get_day_schedule slot 3 expected >=1 (run seed_demo); ';
    elsif v_starts is null or v_ends is null then
      v_fail := v_fail || 'get_day_schedule slot 3 times null; ';
    else
      raise notice 'PASS get_day_schedule slot 3 starts % ends %', v_starts, v_ends;
    end if;
  exception when others then
    v_fail := v_fail || format('get_day_schedule slot3: %s; ', sqlerrm);
  end;

  -- Slot without bell: shown with NULL times
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
    ) values (
      v_teacher, v_journal, 2, 8, 'T-071-no-bell', date '2026-09-01', date '2026-12-24'
    ) returning id into v_id;
    select count(*), min(starts_at), min(ends_at)
      into v_n, v_starts, v_ends
    from public.get_day_schedule(date '2026-09-08', null)
    where slot_number = 8;
    if v_n <> 1 then
      v_fail := v_fail || format('no-bell slot expected 1 row got %s; ', v_n);
    elsif v_starts is not null or v_ends is not null then
      v_fail := v_fail || 'no-bell times expected NULL; ';
    else
      raise notice 'PASS slot without bell shown with NULL times';
    end if;
    delete from public.schedule_entries where id = v_id;
  exception when others then
    v_fail := v_fail || format('no-bell: %s; ', sqlerrm);
    delete from public.schedule_entries where room = 'T-071-no-bell';
  end;

  -- Teacher filter (owner)
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*) into v_n from public.get_day_schedule(date '2026-09-08', null);
    if v_n < 1 then
      v_fail := v_fail || 'owner null filter expected >=1; ';
    else
      raise notice 'PASS owner p_teacher_id null rows=%', v_n;
    end if;
    select count(*) into v_n from public.get_day_schedule(date '2026-09-08', v_teacher);
    if v_n < 1 then
      v_fail := v_fail || 'owner own id filter expected >=1; ';
    else
      raise notice 'PASS owner p_teacher_id=own rows=%', v_n;
    end if;
    select count(*) into v_n
    from public.get_day_schedule(
      date '2026-09-08',
      '00000000-0000-4000-8000-000000000099'::uuid
    );
    if v_n <> 0 then
      v_fail := v_fail || format('owner random teacher expected 0 got %s; ', v_n);
    else
      raise notice 'PASS owner random teacher 0 rows';
    end if;
  exception when others then
    v_fail := v_fail || format('teacher filter owner: %s; ', sqlerrm);
  end;

  -- Non-owner with owner's id → 0 (RLS)
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object(
        'sub', '00000000-0000-4000-8000-000000000099',
        'role', 'authenticated'
      )::text, true);
    select count(*) into v_n from public.get_day_schedule(date '2026-09-08', v_teacher);
    if v_n <> 0 then
      v_fail := v_fail || format('non-owner with owner id expected 0 got %s; ', v_n);
    else
      raise notice 'PASS non-owner filter owner id → 0';
    end if;
  exception when others then
    v_fail := v_fail || format('non-owner filter: %s; ', sqlerrm);
  end;

  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*) into v_n from public.get_day_schedule(date '2026-11-03', null);
    if v_n <> 0 then
      v_fail := v_fail || format('off-day returned %s; ', v_n);
    else
      raise notice 'PASS calendar off-day';
    end if;
  exception when others then
    v_fail := v_fail || format('off-day: %s; ', sqlerrm);
  end;

  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*) into v_n from public.get_day_schedule(date '2027-03-02', null);
    if v_n <> 0 then
      v_fail := v_fail || format('outside term returned %s; ', v_n);
    else
      raise notice 'PASS outside term empty';
    end if;
  exception when others then
    v_fail := v_fail || format('outside term: %s; ', sqlerrm);
  end;

  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    select count(*) into v_n from public.get_week_schedule(date '2026-09-07', null);
    if v_n < 1 then
      v_fail := v_fail || 'get_week_schedule expected >=1; ';
    else
      raise notice 'PASS get_week_schedule rows=%', v_n;
    end if;
  exception when others then
    v_fail := v_fail || format('get_week_schedule: %s; ', sqlerrm);
  end;

  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object(
        'sub', '00000000-0000-4000-8000-000000000099',
        'role', 'authenticated'
      )::text, true);
    select count(*) into v_n from public.schedule_entries;
    if v_n <> 0 then
      v_fail := v_fail || format('stranger saw %s rows; ', v_n);
    else
      raise notice 'PASS non-owner 0 schedule rows';
    end if;
  exception when others then
    v_fail := v_fail || format('stranger: %s; ', sqlerrm);
  end;

  begin
    set local role anon;
    begin
      perform count(*) from public.schedule_entries;
      v_fail := v_fail || 'anon select succeeded; ';
    exception
      when sqlstate '42501' then
        raise notice 'PASS anon denied';
      when others then
        v_fail := v_fail || format('anon unexpected %s %s; ', sqlstate, sqlerrm);
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  if v_fail <> '' then
    raise exception 'T-071 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-071 tests ALL PASSED';
end $$;
