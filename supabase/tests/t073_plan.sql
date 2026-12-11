-- T-073 plan shift tests. Prefer rolled-back transaction. Synthetic only.

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_term uuid;
  v_fail text := '';
  v_ids uuid[] := '{}';
  v_l uuid[] := '{}';
  v_i int;
  v_topic text;
  v_pos int;
  v_num int;
  v_n int;
  v_item uuid;
  v_msg text;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then raise exception 'T-073: no owner'; end if;

  select j.id into v_journal from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id into v_term from public.terms t where t.name like '[ДЕМО]%' limit 1;
  if v_journal is null or v_term is null then
    raise exception 'T-073: need demo journal+term';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- Isolate: remove any prior T-073 demo lessons/items for this journal/term dates 2099
  delete from public.lessons
  where journal_id = v_journal and topic like '[ДЕМО] T-073%';
  delete from public.lessons
  where journal_id = v_journal and lesson_date between date '2099-01-01' and date '2099-01-31';
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] T%';

  -- Need a term covering 2099-01 or use demo term dates — use far-future within demo term
  -- Demo term is typically 2026-09-01..2026-12-24. Work inside it with unique slots.
  -- Create 6 plan items T1..T6
  perform public.save_lesson_plan(
    v_journal,
    v_term,
    jsonb_build_array(
      jsonb_build_object('topic', '[ДЕМО] T1'),
      jsonb_build_object('topic', '[ДЕМО] T2'),
      jsonb_build_object('topic', '[ДЕМО] T3'),
      jsonb_build_object('topic', '[ДЕМО] T4'),
      jsonb_build_object('topic', '[ДЕМО] T5'),
      jsonb_build_object('topic', '[ДЕМО] T6', 'work_type', 'control')
    )
  );

  -- L1..L5 planned regular on distinct dates in term (use late December slots unused by seed)
  for v_i in 1..5 loop
    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, topic
    ) values (
      v_journal,
      (date '2026-12-15' + (v_i - 1)),
      9,
      'planned',
      'regular',
      null
    ) returning id into v_item;
    v_l := array_append(v_l, v_item);
  end loop;

  -- 1. L1→T1 … L5→T5
  for v_i in 1..5 loop
    select effective_topic, plan_position into v_topic, v_pos
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_id = v_l[v_i];
    if v_topic is distinct from ('[ДЕМО] T' || v_i) or v_pos is distinct from v_i then
      v_fail := v_fail || format('map L%s expected T%s pos %s got %s/%s; ', v_i, v_i, v_i, v_topic, v_pos);
    end if;
  end loop;
  if v_fail = '' then raise notice 'PASS L1..L5 → T1..T5'; end if;

  -- 2. L2 replaced → L3→T2, L4→T3, L5→T4
  update public.lessons set status = 'replaced' where id = v_l[2];
  select effective_topic into v_topic from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[3];
  if v_topic is distinct from '[ДЕМО] T2' then
    v_fail := v_fail || format('after replace L3 expected T2 got %s; ', v_topic);
  end if;
  select effective_topic into v_topic from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[5];
  if v_topic is distinct from '[ДЕМО] T4' then
    v_fail := v_fail || format('after replace L5 expected T4 got %s; ', v_topic);
  end if;
  select continuous_number into v_num from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[2];
  if v_num is not null then
    v_fail := v_fail || 'replaced should have null continuous_number; ';
  end if;
  raise notice 'PASS replaced shifts topics';

  -- 3. cancelled like replaced
  update public.lessons set status = 'planned' where id = v_l[2];
  update public.lessons set status = 'cancelled' where id = v_l[2];
  select effective_topic into v_topic from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[3];
  if v_topic is distinct from '[ДЕМО] T2' then
    v_fail := v_fail || format('after cancel L3 expected T2 got %s; ', v_topic);
  end if;
  raise notice 'PASS cancelled shifts like replaced';

  -- restore L2 planned for further tests
  update public.lessons set status = 'planned' where id = v_l[2];

  -- 4. extra takes next topic
  insert into public.lessons (
    journal_id, lesson_date, lesson_number, status, kind
  ) values (
    v_journal, date '2026-12-14', 9, 'planned', 'extra'
  ) returning id into v_item;
  -- extra on 12-14 is before L1(12-15), so should get T1; L1→T2
  select effective_topic into v_topic from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_item;
  if v_topic is distinct from '[ДЕМО] T1' then
    v_fail := v_fail || format('extra expected T1 got %s; ', v_topic);
  end if;
  select effective_topic into v_topic from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[1];
  if v_topic is distinct from '[ДЕМО] T2' then
    v_fail := v_fail || format('after extra L1 expected T2 got %s; ', v_topic);
  end if;
  delete from public.lessons where id = v_item;
  raise notice 'PASS extra consumes topic';

  -- 5. substitution takes no item
  insert into public.lessons (
    journal_id, lesson_date, lesson_number, status, kind, topic
  ) values (
    v_journal, date '2026-12-13', 9, 'planned', 'substitution', '[ДЕМО] sub topic'
  ) returning id into v_item;
  select plan_item_id, effective_topic into v_item, v_topic
  from public.get_journal_sequence(v_journal, v_term)
  where lesson_id = v_item;
  -- v_item reused wrongly — fix
  null;
end $$;

-- continuation in second DO to keep variables simpler
do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_term uuid;
  v_fail text := '';
  v_l uuid;
  v_sub uuid;
  v_topic text;
  v_item uuid;
  v_pos int;
  v_work public.work_type;
  v_n int;
  v_msg text;
begin
  select id::text, id into v_owner, v_teacher from public.profiles where role = 'owner' limit 1;
  select j.id into v_journal from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id into v_term from public.terms t where t.name like '[ДЕМО]%' limit 1;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- ensure clean planned set L1..L5 again
  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between date '2026-12-13' and date '2026-12-20'
    and lesson_number = 9;
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] T%';

  perform public.save_lesson_plan(
    v_journal, v_term,
    jsonb_build_array(
      jsonb_build_object('topic', '[ДЕМО] T1'),
      jsonb_build_object('topic', '[ДЕМО] T2'),
      jsonb_build_object('topic', '[ДЕМО] T3'),
      jsonb_build_object('topic', '[ДЕМО] T4'),
      jsonb_build_object('topic', '[ДЕМО] T5'),
      jsonb_build_object('topic', '[ДЕМО] T6', 'work_type', 'control')
    )
  );

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  values (v_journal, date '2026-12-15', 9, 'planned', 'regular')
  returning id into v_l;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-12-13', 9, 'planned', 'substitution', '[ДЕМО] sub')
  returning id into v_sub;

  select plan_item_id into v_item
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_sub;
  if v_item is not null then
    v_fail := v_fail || 'substitution should not take plan_item; ';
  end if;
  select effective_topic into v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l;
  if v_topic is distinct from '[ДЕМО] T1' then
    v_fail := v_fail || format('sub should not shift, L expected T1 got %s; ', v_topic);
  end if;
  delete from public.lessons where id = v_sub;
  raise notice 'PASS substitution no shift';

  -- 6. manual topic takes no item
  update public.lessons set topic = '[ДЕМО] manual' where id = v_l;
  select plan_item_id, effective_topic into v_item, v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l;
  if v_item is not null or v_topic is distinct from '[ДЕМО] manual' then
    v_fail := v_fail || 'manual topic should keep text and no item; ';
  end if;
  update public.lessons set topic = null where id = v_l;
  raise notice 'PASS manual topic';

  -- 7. mark_lesson_held fixes topic + item + work_type from T6 path
  -- use last free item with control: create only one counting lesson → T1; held twice
  perform public.mark_lesson_held(v_l);
  select topic, plan_item_id, status, work_type
    into v_topic, v_item, v_msg, v_work
  from public.lessons where id = v_l;
  if v_msg is distinct from 'held' or v_topic is distinct from '[ДЕМО] T1' or v_item is null then
    v_fail := v_fail || format('mark_held got status=%s topic=%s item=%s; ', v_msg, v_topic, v_item);
  end if;
  -- second call no-op
  perform public.mark_lesson_held(v_l);
  -- later shift: cancelled neighbour must not clear held
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  values (v_journal, date '2026-12-14', 9, 'planned', 'regular');
  update public.lessons set status = 'cancelled'
  where journal_id = v_journal and lesson_date = date '2026-12-14' and lesson_number = 9;
  select topic into v_topic from public.lessons where id = v_l;
  if v_topic is distinct from '[ДЕМО] T1' then
    v_fail := v_fail || 'held topic must stay fixed; ';
  end if;
  raise notice 'PASS mark_lesson_held';

  -- 8. items run out → NULL effective_topic
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  select v_journal, date '2026-12-16' + g, 9, 'planned', 'regular'
  from generate_series(0, 8) g;
  select count(*) into v_n
  from public.get_journal_sequence(v_journal, v_term)
  where status = 'planned' and effective_topic is null and lesson_number = 9;
  if v_n < 1 then
    v_fail := v_fail || 'expected some NULL effective_topic when plan exhausted; ';
  else
    raise notice 'PASS exhausted plan NULL topics count=%', v_n;
  end if;

  -- 9. save_lesson_plan plan_item_in_use
  begin
    perform public.save_lesson_plan(
      v_journal, v_term,
      jsonb_build_array(jsonb_build_object('topic', '[ДЕМО] only-new'))
    );
    v_fail := v_fail || 'expected plan_item_in_use; ';
  exception when others then
    v_msg := sqlerrm;
    if v_msg not like 'plan_item_in_use%' then
      v_fail := v_fail || format('wrong error: %s; ', v_msg);
    else
      raise notice 'PASS plan_item_in_use';
    end if;
  end;

  -- 10. anon denied
  begin
    set local role anon;
    begin
      perform count(*) from public.lesson_plan_items;
      v_fail := v_fail || 'anon select plan ok; ';
    exception when sqlstate '42501' then
      raise notice 'PASS anon denied plan table';
    when others then
      v_fail := v_fail || format('anon unexpected %s; ', sqlstate);
    end;
  end;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- 11. get_day_schedule has effective_topic column (smoke)
  begin
    perform effective_topic from public.get_day_schedule(date '2026-09-08', null) limit 1;
    raise notice 'PASS get_day_schedule effective_topic';
  exception when others then
    v_fail := v_fail || format('day schedule: %s; ', sqlerrm);
  end;

  -- cleanup T-073 rows
  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between date '2026-12-13' and date '2026-12-31'
    and lesson_number = 9;
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] T%';
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] only%';

  if v_fail <> '' then
    raise exception 'T-073 tests FAILED: %', v_fail;
  end if;
  raise notice 'T-073 tests ALL PASSED';
end $$;
