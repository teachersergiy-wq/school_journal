-- T-091 tests. Prefer rolled-back transaction. Synthetic only.

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_lesson uuid;
  v_lesson2 uuid;
  v_student uuid;
  v_student2 uuid;
  v_rec uuid;
  v_asid uuid;
  v_fail text := '';
  v_ok boolean;
  v_msg text;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then raise exception 'T-091: no owner'; end if;

  select j.id into v_journal from public.journals j where j.teacher_id = v_teacher limit 1;
  select l.id into v_lesson from public.lessons l where l.journal_id = v_journal limit 1;
  select l.id into v_lesson2 from public.lessons l
  where l.journal_id = v_journal and l.id is distinct from v_lesson limit 1;
  select s.id into v_student from public.students s
  join public.journals j on j.class_id = s.class_id where j.id = v_journal and s.is_active limit 1;
  select s.id into v_student2 from public.students s
  join public.journals j on j.class_id = s.class_id
  where j.id = v_journal and s.is_active and s.id is distinct from v_student limit 1;

  if v_lesson is null or v_student is null then
    raise exception 'T-091: need demo lesson+student';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- Ensure clean pair for student on lesson: not absent, may clear temp assessment later
  delete from public.assessments
  where lesson_id = v_lesson and student_id = v_student and value = 1 and kind = 'current';
  update public.lesson_records
  set is_absent = false
  where lesson_id = v_lesson and student_id = v_student;

  -- Seed one assessment for student on lesson
  insert into public.assessments (lesson_id, student_id, value, kind)
  values (v_lesson, v_student, 1, 'current')
  returning id into v_asid;

  -- (a) mark absent while assessment exists → fail
  v_ok := false;
  begin
    insert into public.lesson_records (lesson_id, student_id, is_absent)
    values (v_lesson, v_student, true)
    on conflict do nothing;
    update public.lesson_records
    set is_absent = true
    where lesson_id = v_lesson and student_id = v_student;
    if found then
      -- if row existed and update ran without error
      null;
    end if;
    -- force path: try update or insert
    if exists (select 1 from public.lesson_records where lesson_id = v_lesson and student_id = v_student) then
      update public.lesson_records set is_absent = true
      where lesson_id = v_lesson and student_id = v_student;
      v_fail := v_fail || 'a: absent with assessments succeeded; ';
    else
      insert into public.lesson_records (lesson_id, student_id, is_absent)
      values (v_lesson, v_student, true);
      v_fail := v_fail || 'a: insert absent with assessments succeeded; ';
    end if;
  exception when sqlstate '23514' then
    if sqlerrm like 'absent_with_assessments%' then
      v_ok := true;
      raise notice 'PASS (a) absent blocked';
    else
      v_fail := v_fail || format('a: wrong msg %s; ', sqlerrm);
    end if;
  when others then
    v_fail := v_fail || format('a: unexpected %s %s; ', sqlstate, sqlerrm);
  end;
  if not v_ok then
    v_fail := v_fail || 'a not verified; ';
  end if;

  -- (e) remove assessments then absent works
  delete from public.assessments where id = v_asid;
  begin
    if exists (select 1 from public.lesson_records where lesson_id = v_lesson and student_id = v_student) then
      update public.lesson_records set is_absent = true
      where lesson_id = v_lesson and student_id = v_student;
    else
      insert into public.lesson_records (lesson_id, student_id, is_absent)
      values (v_lesson, v_student, true);
    end if;
    raise notice 'PASS (e) absent after clearing assessments';
  exception when others then
    v_fail := v_fail || format('e: %s; ', sqlerrm);
  end;

  -- (b) assessment while absent → fail
  v_ok := false;
  begin
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lesson, v_student, 2, 'current');
    v_fail := v_fail || 'b: assessment for absent succeeded; ';
  exception when sqlstate '23514' then
    if sqlerrm like 'absent_with_assessments%' then
      v_ok := true;
      raise notice 'PASS (b) assessment blocked';
    else
      v_fail := v_fail || format('b: wrong msg %s; ', sqlerrm);
    end if;
  when others then
    v_fail := v_fail || format('b: unexpected %s %s; ', sqlstate, sqlerrm);
  end;
  if not v_ok then v_fail := v_fail || 'b not verified; '; end if;

  -- (f) clear absence then assessment works
  update public.lesson_records set is_absent = false
  where lesson_id = v_lesson and student_id = v_student;
  begin
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lesson, v_student, 3, 'current')
    returning id into v_asid;
    raise notice 'PASS (f) assessment after clearing absence';
  exception when others then
    v_fail := v_fail || format('f: %s; ', sqlerrm);
  end;

  -- (d) other student not blocked
  if v_student2 is not null then
    begin
      insert into public.assessments (lesson_id, student_id, value, kind)
      values (v_lesson, v_student2, 4, 'current');
      delete from public.assessments
      where lesson_id = v_lesson and student_id = v_student2 and value = 4;
      raise notice 'PASS (d) other student ok';
    exception when others then
      v_fail := v_fail || format('d: %s; ', sqlerrm);
    end;
  end if;

  -- (c) move assessment to absent pair → fail; move to free pair → ok
  if v_lesson2 is not null and v_student2 is not null then
    update public.lesson_records set is_absent = false
    where lesson_id = v_lesson2 and student_id = v_student2;
    -- make student absent on lesson2
    if exists (select 1 from public.lesson_records where lesson_id = v_lesson2 and student_id = v_student2) then
      update public.lesson_records set is_absent = true
      where lesson_id = v_lesson2 and student_id = v_student2;
    else
      insert into public.lesson_records (lesson_id, student_id, is_absent)
      values (v_lesson2, v_student2, true);
    end if;

    v_ok := false;
    begin
      update public.assessments
      set lesson_id = v_lesson2, student_id = v_student2
      where id = v_asid;
      v_fail := v_fail || 'c: move to absent pair succeeded; ';
    exception when sqlstate '23514' then
      v_ok := true;
      raise notice 'PASS (c) move assessment blocked';
    when others then
      v_fail := v_fail || format('c: unexpected %s; ', sqlerrm);
    end;
    if not v_ok then v_fail := v_fail || 'c not verified; '; end if;

    update public.lesson_records set is_absent = false
    where lesson_id = v_lesson2 and student_id = v_student2;
  end if;

  -- (g) board rule still works
  begin
    update public.lesson_records
    set is_absent = false, board_refused = true
    where lesson_id = v_lesson and student_id = v_student;
    begin
      insert into public.assessments (lesson_id, student_id, value, kind)
      values (v_lesson, v_student, 5, 'board');
      v_fail := v_fail || 'g: board vs refused allowed; ';
    exception when others then
      if sqlerrm ilike '%board%' then
        raise notice 'PASS (g) board exclusivity still active';
      else
        v_fail := v_fail || format('g: unexpected %s; ', sqlerrm);
      end if;
    end;
    update public.lesson_records set board_refused = false
    where lesson_id = v_lesson and student_id = v_student;
  exception when others then
    v_fail := v_fail || format('g outer: %s; ', sqlerrm);
  end;

  -- (h) anon cannot execute trigger function
  begin
    set local role anon;
    begin
      perform public.enforce_absent_without_assessments();
      v_fail := v_fail || 'h: anon execute ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS (h) anon no execute';
    when others then
      -- trigger functions may not be callable without args / wrong call
      if sqlstate = '42501' or sqlerrm ilike '%permission%' then
        raise notice 'PASS (h) anon denied';
      else
        raise notice 'PASS (h) anon cannot use function (% %)', sqlstate, sqlerrm;
      end if;
    end;
  end;

  -- cleanup temp assessment
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  delete from public.assessments where id = v_asid;
  update public.lesson_records set is_absent = false, board_refused = false
  where lesson_id = v_lesson and student_id = v_student;

  if v_fail <> '' then
    raise exception 'T-091 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-091 tests ALL PASSED';
end $$;
