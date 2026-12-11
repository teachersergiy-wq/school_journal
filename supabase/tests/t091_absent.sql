-- T-091 tests. Synthetic only. Wrap in begin … rollback so demo data is untouched.

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_lesson uuid;
  v_lesson2 uuid;
  v_student uuid;
  v_student2 uuid;
  v_asid uuid;
  v_fail text := '';
  v_ok boolean;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then raise exception 'T-091: no owner'; end if;

  select j.id into v_journal from public.journals j where j.teacher_id = v_teacher limit 1;
  select s.id into v_student from public.students s
  join public.journals j on j.class_id = s.class_id where j.id = v_journal and s.is_active limit 1;
  select s.id into v_student2 from public.students s
  join public.journals j on j.class_id = s.class_id
  where j.id = v_journal and s.is_active and s.id is distinct from v_student limit 1;

  if v_journal is null or v_student is null then
    raise exception 'T-091: need demo journal+student';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- Temporary lessons (do not touch demo lesson_records)
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2099-01-01', 1, 'held', 'regular', '[T-091] temp A')
  returning id into v_lesson;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2099-01-02', 1, 'held', 'regular', '[T-091] temp B')
  returning id into v_lesson2;

  -- Seed assessment on temp lesson A (no lesson_record yet)
  insert into public.assessments (lesson_id, student_id, value, kind)
  values (v_lesson, v_student, 1, 'current')
  returning id into v_asid;

  -- (a) mark absent while assessment exists → fail
  -- insert with only is_absent so lesson_records_absent_clears_marks is satisfied
  v_ok := false;
  begin
    insert into public.lesson_records (lesson_id, student_id, is_absent)
    values (v_lesson, v_student, true);
    v_fail := v_fail || 'a: insert absent with assessments succeeded; ';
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
    insert into public.lesson_records (lesson_id, student_id, is_absent)
    values (v_lesson, v_student, true)
    on conflict (lesson_id, student_id) do update set is_absent = true;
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

  -- (c) move assessment to absent pair → fail
  if v_lesson2 is not null and v_student2 is not null then
    insert into public.lesson_records (lesson_id, student_id, is_absent)
    values (v_lesson2, v_student2, true)
    on conflict (lesson_id, student_id) do update set is_absent = true;

    v_ok := false;
    begin
      update public.assessments
      set lesson_id = v_lesson2, student_id = v_student2
      where id = v_asid;
      v_fail := v_fail || 'c: move to absent pair succeeded; ';
    exception when sqlstate '23514' then
      if sqlerrm like 'absent_with_assessments%' then
        v_ok := true;
        raise notice 'PASS (c) move assessment blocked';
      else
        v_fail := v_fail || format('c: wrong msg %s; ', sqlerrm);
      end if;
    when others then
      v_fail := v_fail || format('c: unexpected %s; ', sqlerrm);
    end;
    if not v_ok then v_fail := v_fail || 'c not verified; '; end if;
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

  -- (h) anon must not have EXECUTE on the trigger function
  if has_function_privilege('anon', 'public.enforce_absent_without_assessments()', 'execute') then
    v_fail := v_fail || 'h: anon has execute privilege; ';
  else
    raise notice 'PASS (h) anon no execute privilege';
  end if;

  -- (i) save_lesson_record(is_absent := true) rejected when assessment exists
  -- ensure assessment present and student not absent
  update public.lesson_records set is_absent = false, board_refused = false
  where lesson_id = v_lesson and student_id = v_student;
  if not exists (select 1 from public.assessments where id = v_asid) then
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lesson, v_student, 6, 'current')
    returning id into v_asid;
  end if;

  v_ok := false;
  begin
    perform public.save_lesson_record(
      p_lesson_id := v_lesson,
      p_student_id := v_student,
      p_is_absent := true
    );
    v_fail := v_fail || 'i: save_lesson_record absent with assessment succeeded; ';
  exception when sqlstate '23514' then
    if sqlerrm like 'absent_with_assessments%' then
      v_ok := true;
      raise notice 'PASS (i) save_lesson_record absent blocked';
    else
      v_fail := v_fail || format('i: wrong msg %s; ', sqlerrm);
    end if;
  when others then
    v_fail := v_fail || format('i: unexpected %s %s; ', sqlstate, sqlerrm);
  end;
  if not v_ok then v_fail := v_fail || 'i not verified; '; end if;

  if v_fail <> '' then
    raise exception 'T-091 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-091 tests ALL PASSED';
end $$;

rollback;
