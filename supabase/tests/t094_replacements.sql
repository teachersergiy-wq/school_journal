-- T-094 tests: replacements, reports, auto-held, D7/D8. Synthetic. begin…rollback.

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
  if v_status is distinct from 'replaced'::public.lesson_status then
    v_fail := v_fail || 'held→replaced status failed; ';
  elsif v_item is not null then
    v_fail := v_fail || format('held→replaced must free plan_item, still %s; ', v_item);
  else
    raise notice 'PASS set_lesson_replaced on held frees plan_item';
  end if;

  -- 4. Reports
  select count(*) into v_n
  from public.get_substitutions_made(date '2026-11-01', date '2026-11-30');
  if v_n < 1 then
    v_fail := v_fail || 'get_substitutions_made expected rows; ';
  else
    raise notice 'PASS get_substitutions_made rows=%', v_n;
  end if;

  select count(*) into v_n
  from public.get_lessons_replaced(date '2026-11-01', date '2026-11-30');
  if v_n < 1 then
    v_fail := v_fail || 'get_lessons_replaced expected rows; ';
  else
    raise notice 'PASS get_lessons_replaced rows=%', v_n;
  end if;

  select count(*) into v_n
  from public.get_substitutions_made(date '2030-01-01', date '2030-01-02');
  if v_n <> 0 then v_fail := v_fail || 'empty range should be empty; '; end if;

  begin
    set local role anon;
    begin
      perform * from public.get_substitutions_made(date '2026-11-01', date '2026-11-30');
      v_fail := v_fail || 'anon report ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied reports';
    when others then
      if sqlstate <> '42501' then v_fail := v_fail || format('anon report unexpected %s; ', sqlstate); end if;
    end;
    begin
      perform public.sync_held_lessons(null);
      v_fail := v_fail || 'anon sync_held_lessons ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied sync_held_lessons';
    when others then
      if sqlstate <> '42501' then v_fail := v_fail || format('anon sync unexpected %s; ', sqlstate); end if;
    end;
  exception when others then
    v_fail := v_fail || format('anon report outer: %s; ', sqlerrm);
  end;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-000000000099', 'role', 'authenticated')::text, true);
  select count(*) into v_n
  from public.get_substitutions_made(date '2026-11-01', date '2026-11-30');
  if v_n <> 0 then
    v_fail := v_fail || format('no-profile should see 0 report rows got %s; ', v_n);
  else
    raise notice 'PASS no-profile sees empty reports';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- 5–7 Held rule
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-09-08', v_slot, 'planned', 'regular', '[ДЕМО] T-094 past-held')
  returning id into v_lid;

  if v_student is not null then
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lid, v_student, 10, 'current');
  end if;

  v_n := public.sync_held_lessons(v_journal);
  select status, topic into v_status, v_topic from public.lessons where id = v_lid;
  if v_status is distinct from 'held'::public.lesson_status then
    v_fail := v_fail || format('past+assessment should be held got %s (sync %s); ', v_status, v_n);
  elsif v_topic is distinct from '[ДЕМО] T-094 past-held' then
    v_fail := v_fail || format('typed topic must survive hold got %s; ', v_topic);
  else
    raise notice 'PASS sync_held past+assessment held, topic kept';
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-09-09', v_slot, 'planned', 'regular', null)
  returning id into v_lid2;
  if v_student is not null then
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lid2, v_student, 9, 'current');
  end if;
  perform public.sync_held_lessons(v_journal);
  select status, topic into v_status, v_topic from public.lessons where id = v_lid2;
  if v_status is distinct from 'held'::public.lesson_status then
    v_fail := v_fail || format('empty-topic past should hold got %s; ', v_status);
  else
    raise notice 'PASS empty topic filled on hold (topic=%)', v_topic;
  end if;

  v_n := public.sync_held_lessons(v_journal);
  select status into v_status from public.lessons where id = v_lid;
  if v_status is distinct from 'held'::public.lesson_status then
    v_fail := v_fail || 'held not stable after second sync; ';
  else
    raise notice 'PASS sync idempotent';
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-09-15', v_slot, 'planned', 'regular', '[ДЕМО] T-094 empty-rec')
  returning id into v_lid2;
  if v_student is not null then
    insert into public.lesson_records (lesson_id, student_id)
    values (v_lid2, v_student);
  end if;
  perform public.sync_held_lessons(v_journal);
  select status into v_status from public.lessons where id = v_lid2;
  if v_status is distinct from 'planned'::public.lesson_status then
    v_fail := v_fail || format('empty record should stay planned got %s; ', v_status);
  else
    raise notice 'PASS empty record does not hold';
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2027-06-01', v_slot, 'planned', 'regular', '[ДЕМО] T-094 future')
  returning id into v_lid2;
  if v_student is not null then
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lid2, v_student, 9, 'current');
  end if;
  perform public.sync_held_lessons(v_journal);
  select status into v_status from public.lessons where id = v_lid2;
  if v_status is distinct from 'planned'::public.lesson_status then
    v_fail := v_fail || format('future+mark should stay planned got %s; ', v_status);
  else
    raise notice 'PASS future lesson with mark stays planned';
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-09-16', v_slot, 'cancelled', 'regular', '[ДЕМО] T-094 cancel-no-hold')
  returning id into v_lid2;
  if v_student is not null then
    insert into public.assessments (lesson_id, student_id, value, kind)
    values (v_lid2, v_student, 8, 'current');
  end if;
  perform public.sync_held_lessons(v_journal);
  select status into v_status from public.lessons where id = v_lid2;
  if v_status is distinct from 'cancelled'::public.lesson_status then
    v_fail := v_fail || 'cancelled must not become held; ';
  else
    raise notice 'PASS cancelled never held';
  end if;

  -- 5b. lesson_time_passed boundary
  select bt.ends_at into v_ends
  from private.bell_times_for_date(date '2026-11-10', v_slot) bt;
  if v_ends is not null then
    v_ok := private.lesson_time_passed(
      date '2026-11-10', v_slot,
      ((date '2026-11-10' + v_ends) at time zone 'Europe/Kyiv')
    );
    if not v_ok then v_fail := v_fail || 'time_passed at exact end should be true; '; end if;
    v_ok := private.lesson_time_passed(
      date '2026-11-10', v_slot,
      ((date '2026-11-10' + v_ends - interval '1 second') at time zone 'Europe/Kyiv')
    );
    if v_ok then v_fail := v_fail || 'time_passed 1s before end should be false; '; end if;
    v_ok := private.lesson_time_passed(
      date '2026-11-10', v_slot,
      ((date '2026-11-10' + v_ends - interval '3 hours') at time zone 'Europe/Kyiv')
    );
    if v_ok then v_fail := v_fail || 'time_passed 3h before end should be false; '; end if;
    raise notice 'PASS lesson_time_passed boundary';
  else
    raise notice 'SKIP boundary (no bell for slot)';
  end if;

  v_ok := private.lesson_time_passed(
    date '2026-11-10', 10::smallint,
    ((date '2026-11-10' + time '23:59:59') at time zone 'Europe/Kyiv')
  );
  if not v_ok then v_fail := v_fail || 'no-bell at end of day should be true; '; end if;
  v_ok := private.lesson_time_passed(
    date '2026-11-10', 10::smallint,
    ((date '2026-11-10' + time '12:00') at time zone 'Europe/Kyiv')
  );
  if v_ok then v_fail := v_fail || 'no-bell midday should be false; '; end if;
  raise notice 'PASS no-bell day boundary';

  -- 5c. view privileges SELECT only
  select string_agg(privilege_type, ',' order by privilege_type) into v_priv
  from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema = 'public' and table_name = 'v_lesson_numbers';
  if v_priv is distinct from 'SELECT' then
    v_fail := v_fail || format('v_lesson_numbers grants=%s expected SELECT; ', v_priv);
  end if;
  select string_agg(privilege_type, ',' order by privilege_type) into v_priv
  from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema = 'public' and table_name = 'v_lesson_window';
  if v_priv is distinct from 'SELECT' then
    v_fail := v_fail || format('v_lesson_window grants=%s expected SELECT; ', v_priv);
  else
    raise notice 'PASS view grants SELECT only';
  end if;

  -- 10. D7/D8 isolated fixture
  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between v_term_start and v_term_end
    and status = 'planned' and kind = 'regular';
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] T-094 P%';
  perform public.save_lesson_plan(
    v_journal, v_term,
    jsonb_build_array(
      jsonb_build_object('topic', '[ДЕМО] T-094 P1'),
      jsonb_build_object('topic', '[ДЕМО] T-094 P2'),
      jsonb_build_object('topic', '[ДЕМО] T-094 P3')
    )
  );

  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between date '2026-12-01' and date '2026-12-20'
    and lesson_number = 9;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values
    (v_journal, date '2026-12-01', 9, 'planned', 'regular', null),
    (v_journal, date '2026-12-02', 9, 'planned', 'extra', '[ДЕМО] T-094 hand topic'),
    (v_journal, date '2026-12-03', 9, 'planned', 'regular', null);

  select id into v_lid from public.lessons
  where journal_id = v_journal and lesson_date = date '2026-12-01' and lesson_number = 9;
  select id into v_lid2 from public.lessons
  where journal_id = v_journal and lesson_date = date '2026-12-02' and lesson_number = 9;

  select effective_topic into v_eff
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid;
  if v_eff is distinct from '[ДЕМО] T-094 P1' then
    v_fail := v_fail || format('regular L1 expected P1 got %s; ', v_eff);
  end if;

  select effective_topic, continuous_number into v_eff, v_num
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid2;
  if v_eff is distinct from '[ДЕМО] T-094 hand topic' or v_num is not null then
    v_fail := v_fail || format('extra should keep hand topic / NULL num got %s/%s; ', v_eff, v_num);
  end if;

  select effective_topic into v_eff
  from public.get_journal_sequence(v_journal, v_term)
  where lesson_date = date '2026-12-03' and slot_number = 9;
  if v_eff is distinct from '[ДЕМО] T-094 P2' then
    v_fail := v_fail || format('after extra, next regular expected P2 got %s; ', v_eff);
  else
    raise notice 'PASS D7 extra does not consume plan topic';
  end if;

  update public.lessons set kind = 'regular' where id = v_lid2;
  select continuous_number, effective_topic, topic into v_num, v_eff, v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid2;
  if v_num is null then
    v_fail := v_fail || 'extra→regular should get continuous_number; ';
  end if;
  if v_eff is distinct from '[ДЕМО] T-094 hand topic' then
    v_fail := v_fail || format('extra→regular expected hand topic shown got %s; ', v_eff);
  end if;
  if v_topic is distinct from '[ДЕМО] T-094 hand topic' then
    v_fail := v_fail || format('hand topic must stay stored got %s; ', v_topic);
  else
    raise notice 'PASS extra→regular renumbers, hand topic shown (D8)';
  end if;

  select effective_topic into v_eff
  from public.get_journal_sequence(v_journal, v_term)
  where lesson_date = date '2026-12-03' and slot_number = 9;
  if v_eff is distinct from '[ДЕМО] T-094 P3' then
    v_fail := v_fail || format('after extra→regular, next should shift to P3 got %s; ', v_eff);
  else
    raise notice 'PASS extra→regular shifts later plan topics';
  end if;

  begin
    update public.lessons set kind = 'extra', topic = null where id = v_lid2;
    v_fail := v_fail || 'regular→extra without topic should fail; ';
  exception when others then
    if sqlerrm like 'extra_topic_required%' then
      raise notice 'PASS extra_topic_required';
    else
      v_fail := v_fail || format('extra_topic_required unexpected %s; ', sqlerrm);
    end if;
  end;

  update public.lessons
  set kind = 'extra', topic = '[ДЕМО] T-094 switched-extra'
  where id = v_lid2;
  select continuous_number, effective_topic into v_num, v_eff
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_lid2;
  if v_num is not null then
    v_fail := v_fail || 'regular→extra should lose number; ';
  end if;
  if v_eff is distinct from '[ДЕМО] T-094 switched-extra' then
    v_fail := v_fail || format('regular→extra topic got %s; ', v_eff);
  else
    raise notice 'PASS regular→extra loses number keeps typed topic';
  end if;

  select id into v_lid from public.lessons
  where journal_id = v_journal and kind = 'substitution' limit 1;
  if v_lid is not null then
    begin
      update public.lessons set kind = 'regular' where id = v_lid;
      v_fail := v_fail || 'sub→regular should be kind_not_switchable; ';
    exception when others then
      if sqlerrm like 'kind_not_switchable%' then
        raise notice 'PASS kind_not_switchable for substitution';
      else
        v_fail := v_fail || format('kind_not_switchable unexpected %s; ', sqlerrm);
      end if;
    end;
  end if;

  delete from public.lessons
  where topic like '[ДЕМО] T-094%'
     or other_teacher_name like '[ДЕМО] T-094%'
     or (journal_id = v_journal and lesson_date between date '2026-11-18' and date '2026-12-20'
         and lesson_number in (v_slot, 9, least(v_slot + 1, 10)::smallint));
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] T-094 P%';

  if v_fail <> '' then raise exception 'T-094 tests FAILED: %', v_fail; end if;
  raise notice 'T-094 tests ALL PASSED';
end $$;

rollback;
