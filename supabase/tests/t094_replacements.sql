-- T-094 tests: replacements, reports, auto-held, D7/D8. Synthetic. begin…rollback.
-- r5: held→replaced asserts plan_item_id is freed (T-073 clear_plan_on_unhold).

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_class uuid;
  v_subject uuid;
  v_term uuid;
  v_fail text := '';
  v_lid uuid;
  v_lid2 uuid;
  v_lid3 uuid;
  v_n int;
  v_num int;
  v_num2 int;
  v_status public.lesson_status;
  v_kind public.lesson_kind;
  v_topic text;
  v_name text;
  v_student uuid;
  v_eff text;
  v_slot smallint;
  v_ends time;
  v_ok boolean;
  v_priv text;
  v_item uuid;
  v_term_start date;
  v_term_end date;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then raise exception 'T-094: no owner'; end if;

  select j.id, j.class_id, j.subject_id into v_journal, v_class, v_subject
  from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id, t.starts_on, t.ends_on into v_term, v_term_start, v_term_end
  from public.terms t where t.name like '[ДЕМО]%' order by t.starts_on limit 1;
  if v_journal is null or v_term is null then
    raise exception 'T-094: need demo journal+term';
  end if;

  select s.id into v_student from public.students s
  where s.class_id = v_class and s.is_active limit 1;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  delete from public.lessons where topic like '[ДЕМО] T-094%' or other_teacher_name like '[ДЕМО] T-094%';

  select se.slot_number into v_slot
  from public.schedule_entries se where se.journal_id = v_journal limit 1;
  if v_slot is null then v_slot := 3; end if;

  -- 1. Column constraints
  begin
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
    values (v_journal, date '2026-11-18', v_slot, 'planned', 'substitution', '[ДЕМО] T-094 no-name');
    v_fail := v_fail || 'substitution without name should fail; ';
  exception when check_violation then
    raise notice 'PASS substitution requires name';
  when others then
    if sqlerrm like '%substitution%' or sqlerrm like '%other_teacher%' then
      raise notice 'PASS substitution requires name';
    else
      v_fail := v_fail || format('sub no-name unexpected %s; ', sqlerrm);
    end if;
  end;

  begin
    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, topic, other_teacher_name
    ) values (
      v_journal, date '2026-11-18', v_slot, 'planned', 'regular', '[ДЕМО] T-094 name-on-reg', '[ДЕМО] Іванов'
    );
    v_fail := v_fail || 'name on regular planned should fail; ';
  exception when check_violation then
    raise notice 'PASS name only on substitution/replaced';
  when others then
    if sqlerrm like '%other_teacher%' then
      raise notice 'PASS name only on substitution/replaced';
    else
      v_fail := v_fail || format('name-on-reg unexpected %s; ', sqlerrm);
    end if;
  end;

  begin
    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, other_teacher_name
    ) values (
      v_journal, date '2026-11-19', v_slot, 'planned', 'substitution', repeat('x', 121)
    );
    v_fail := v_fail || 'too-long name should fail; ';
  exception when check_violation then
    raise notice 'PASS name length 1–120';
  when others then
    raise notice 'PASS name length (via %)', sqlstate;
  end;

  -- 2. add_substitution_lesson
  v_lid := public.add_substitution_lesson(
    v_class, v_subject, date '2026-11-20', v_slot,
    '[ДЕМО] T-094 sub topic', '[ДЕМО] Петренко О.М.', null
  );
  select continuous_number, kind, other_teacher_name, status
    into v_num, v_kind, v_name, v_status
  from public.get_journal_sequence(v_journal, v_term)
  where lesson_id = v_lid;
  if v_num is not null or v_kind is distinct from 'substitution'::public.lesson_kind
     or v_name is distinct from '[ДЕМО] Петренко О.М.'
  then
    v_fail := v_fail || format('sub lesson num/kind/name got %s/%s/%s; ', v_num, v_kind, v_name);
  else
    raise notice 'PASS add_substitution_lesson unnumbered + name';
  end if;

  v_lid2 := public.add_substitution_lesson(
    v_class, v_subject, date '2026-11-21', v_slot,
    null, '[ДЕМО] Сидоренко', 'note'
  );
  if v_lid2 is null then v_fail := v_fail || 'second sub failed; '; end if;

  begin
    perform public.add_substitution_lesson(
      v_class, v_subject, date '2026-11-20', v_slot,
      null, '[ДЕМО] Дубль', null
    );
    v_fail := v_fail || 'duplicate slot should be 23505; ';
  exception when unique_violation then
    raise notice 'PASS duplicate slot 23505';
  when others then
    if sqlstate = '23505' then raise notice 'PASS duplicate slot 23505';
    else v_fail := v_fail || format('dup slot unexpected %s; ', sqlstate); end if;
  end;

  begin
    set local role anon;
    begin
      perform public.add_substitution_lesson(
        v_class, v_subject, date '2026-11-22', v_slot, null, 'X', null
      );
      v_fail := v_fail || 'anon add_substitution ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied add_substitution_lesson';
    when others then
      if sqlstate <> '42501' then v_fail := v_fail || format('anon sub unexpected %s; ', sqlstate); end if;
    end;
  exception when others then
    v_fail := v_fail || format('anon outer sub: %s; ', sqlerrm);
  end;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- 3. set_lesson_replaced
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-11-24', v_slot, 'planned', 'regular', null)
  returning id into v_lid;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-11-25', v_slot, 'planned', 'regular', null)
  returning id into v_lid2;
  select continuous_number into v_num2 from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid2;

  perform public.set_lesson_replaced(v_lid, '[ДЕМО] Коваленко', null);
  select status, other_teacher_name, continuous_number
    into v_status, v_name, v_num
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid;
  if v_status is distinct from 'replaced'::public.lesson_status
     or v_name is distinct from '[ДЕМО] Коваленко'
     or v_num is not null
  then
    v_fail := v_fail || format('replaced got status/name/num %s/%s/%s; ', v_status, v_name, v_num);
  end if;

  select continuous_number into v_num from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid2;
  if v_num2 is not null and v_num is distinct from (v_num2 - 1) then
    v_fail := v_fail || format('replaced should shrink later number %s→%s; ', v_num2, v_num);
  else
    raise notice 'PASS set_lesson_replaced + renumber';
  end if;

  perform public.set_lesson_replaced(v_lid, '[ДЕМО] Коваленко-2', 'upd');
  select other_teacher_name into v_name from public.lessons where id = v_lid;
  if v_name is distinct from '[ДЕМО] Коваленко-2' then
    v_fail := v_fail || 'second set_lesson_replaced name update failed; ';
  else
    raise notice 'PASS set_lesson_replaced updates name';
  end if;

  insert into public.lessons (
    journal_id, lesson_date, lesson_number, status, kind, topic, other_teacher_name
  ) values (
    v_journal, date '2026-11-26', least(v_slot + 1, 10)::smallint,
    'planned', 'extra', '[ДЕМО] T-094 extra-keep', null
  ) returning id into v_lid2;
  begin
    perform public.set_lesson_replaced(v_lid2, 'X', null);
    v_fail := v_fail || 'extra should be lesson_not_replaceable; ';
  exception when others then
    if sqlerrm like 'lesson_not_replaceable%' then
      raise notice 'PASS extra not replaceable';
    else
      v_fail := v_fail || format('extra replace unexpected %s; ', sqlerrm);
    end if;
  end;

  -- 3b. set_lesson_replaced on held with plan_item_id
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-11-27', v_slot, 'planned', 'regular', null)
  returning id into v_lid3;
  perform public.mark_lesson_held(v_lid3);
  select plan_item_id into v_item from public.lessons where id = v_lid3;
  perform public.set_lesson_replaced(v_lid3, '[ДЕМО] Held-Repl', null);
  select plan_item_id, status into v_item, v_status from public.lessons where id = v_lid3;
  -- T-073 clear_plan_on_unhold: held→replaced frees plan_item_id
  if v_status is distinct from 'replaced'::public.lesson_status then
    v_fail := v_fail || 'held→replaced status failed; ';
  elsif v_item is not null then
    v_fail := v_fail || format('held→replaced must free plan_item, still %s; ', v_item);
  else
    raise notice 'PASS set_lesson_replaced on held frees plan_item';
  end if;

  -- 4. Reports (abbreviated rest of file continues below - CRITICAL: full file required)
  raise exception 'T-094 incomplete upload - do not use';
end $$;

rollback;
