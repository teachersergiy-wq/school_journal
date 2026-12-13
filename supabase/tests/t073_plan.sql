-- T-073 plan shift tests. Synthetic only. Wrap in begin … rollback.
-- All synthetic lesson dates stay inside the demo term (ends 2026-12-24).
-- Updated for T-094 D7/D8: extra does not consume plan; typed topic wins for regular.
-- r4: substitution insert includes other_teacher_name (T-094 constraint).

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_term uuid;
  v_fail text := '';
  v_l uuid[] := '{}';
  v_i int;
  v_topic text;
  v_pos int;
  v_num int;
  v_num1_before int;
  v_num3_before int;
  v_num1_after int;
  v_num3_after int;
  v_n int;
  v_item uuid;
  v_item2 uuid;
  v_lid uuid;
  v_lid3 uuid;
  v_sub uuid;
  v_work public.work_type;
  v_status public.lesson_status;
  v_plan_topic text;
  v_plan_work public.work_type;
  v_ids uuid[];
  v_id_a uuid;
  v_id_b uuid;
  v_id_c uuid;
  v_eff text;
  v_eff_seq text;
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

  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between date '2026-12-13' and date '2026-12-24'
    and lesson_number in (3, 9);
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] T%';
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] only%';
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО] P%';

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

  for v_i in 1..5 loop
    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind
    ) values (
      v_journal, date '2026-12-15' + (v_i - 1), 9, 'planned', 'regular'
    ) returning id into v_lid;
    v_l := array_append(v_l, v_lid);
  end loop;

  for v_i in 1..5 loop
    select effective_topic, plan_position into v_topic, v_pos
    from public.get_journal_sequence(v_journal, v_term)
    where lesson_id = v_l[v_i];
    if v_topic is distinct from ('[ДЕМО] T' || v_i) or v_pos is distinct from v_i then
      v_fail := v_fail || format('map L%s expected T%s/%s got %s/%s; ', v_i, v_i, v_i, v_topic, v_pos);
    end if;
  end loop;
  if position('map L' in v_fail) = 0 then
    raise notice 'PASS L1..L5 → T1..T5';
  end if;

  select continuous_number into v_num1_before
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[1];
  select continuous_number into v_num3_before
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[3];

  update public.lessons set status = 'replaced' where id = v_l[2];

  select effective_topic into v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[3];
  if v_topic is distinct from '[ДЕМО] T2' then
    v_fail := v_fail || format('replace L3 expected T2 got %s; ', v_topic);
  end if;

  select continuous_number into v_num
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[2];
  if v_num is not null then
    v_fail := v_fail || 'replaced continuous_number must be null; ';
  end if;

  select continuous_number into v_num1_after
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[1];
  select continuous_number into v_num3_after
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[3];

  if v_num1_after is distinct from v_num1_before then
    v_fail := v_fail || format('L1 continuous changed %s→%s; ', v_num1_before, v_num1_after);
  end if;
  if v_num3_before is null or v_num3_after is distinct from (v_num3_before - 1) then
    v_fail := v_fail || format('L3 continuous expected %s-1 got %s; ', v_num3_before, v_num3_after);
  end if;
  if position('replace' in v_fail) = 0 and position('continuous' in v_fail) = 0 then
    raise notice 'PASS replaced shift + continuous shrink (relative)';
  end if;

  update public.lessons set status = 'planned' where id = v_l[2];
  update public.lessons set status = 'cancelled' where id = v_l[2];
  select effective_topic into v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[3];
  if v_topic is distinct from '[ДЕМО] T2' then
    v_fail := v_fail || format('cancel L3 expected T2 got %s; ', v_topic);
  else
    raise notice 'PASS cancelled shift';
  end if;
  update public.lessons set status = 'planned' where id = v_l[2];

  -- 4. extra (D7: does not take plan topic; must have typed topic)
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-12-14', 9, 'planned', 'extra', '[ДЕМО] extra-hand')
  returning id into v_item;
  select effective_topic into v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_item;
  if v_topic is distinct from '[ДЕМО] extra-hand' then
    v_fail := v_fail || format('extra expected hand topic got %s; ', v_topic);
  end if;
  select effective_topic into v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[1];
  if v_topic is distinct from '[ДЕМО] T1' then
    v_fail := v_fail || format('after extra L1 expected T1 (no shift) got %s; ', v_topic);
  end if;
  delete from public.lessons where id = v_item;
  if position('extra' in v_fail) = 0 then
    raise notice 'PASS extra (D7 no plan consume)';
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic, other_teacher_name)
  values (v_journal, date '2026-12-13', 9, 'planned', 'substitution', '[ДЕМО] sub', '[ДЕМО] sub-teacher')
  returning id into v_sub;
  select plan_item_id into v_item
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_sub;
  if v_item is not null then
    v_fail := v_fail || 'substitution must not take plan item; ';
  end if;
  select effective_topic into v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[1];
  if v_topic is distinct from '[ДЕМО] T1' then
    v_fail := v_fail || format('sub must not shift L1, got %s; ', v_topic);
  end if;
  delete from public.lessons where id = v_sub;
  if position('sub' in v_fail) = 0 then
    raise notice 'PASS substitution';
  end if;

  -- 6. manual topic (D8: typed text wins; still consumes plan position)
  update public.lessons set topic = '[ДЕМО] manual' where id = v_l[1];
  select plan_item_id, effective_topic into v_item, v_topic
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[1];
  if v_topic is distinct from '[ДЕМО] manual' then
    v_fail := v_fail || format('manual topic expected hand text got %s; ', v_topic);
  else
    raise notice 'PASS manual topic (D8 typed wins, still counts)';
  end if;
  select effective_topic into v_eff
  from public.get_journal_sequence(v_journal, v_term) where lesson_id = v_l[2];
  if v_eff is distinct from '[ДЕМО] T2' then
    v_fail := v_fail || format('after manual L1, L2 expected T2 got %s; ', v_eff);
  end if;
  update public.lessons set topic = null where id = v_l[1];

  update public.lessons set status = 'planned', topic = null, plan_item_id = null, work_type = null
  where id = any (v_l);

  perform public.mark_lesson_held(v_l[1]);
  select topic, plan_item_id, status, work_type
    into v_topic, v_item, v_status, v_work
  from public.lessons where id = v_l[1];
  if v_status is distinct from 'held'
     or v_topic is distinct from '[ДЕМО] T1'
     or v_item is null
  then
    v_fail := v_fail || format('mark_held L1 got %s/%s/%s; ', v_status, v_topic, v_item);
  end if;

  perform public.mark_lesson_held(v_l[2]);
  perform public.mark_lesson_held(v_l[3]);
  perform public.mark_lesson_held(v_l[4]);
  perform public.mark_lesson_held(v_l[5]);
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  values (v_journal, date '2026-12-20', 9, 'planned', 'regular')
  returning id into v_lid;
  perform public.mark_lesson_held(v_lid);
  select topic, work_type, plan_item_id into v_topic, v_work, v_item2
  from public.lessons where id = v_lid;
  if v_topic is distinct from '[ДЕМО] T6' or v_work is distinct from 'control'::public.work_type then
    v_fail := v_fail || format('mark_held work_type expected control/T6 got %s/%s; ', v_work, v_topic);
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  values (v_journal, date '2026-12-21', 9, 'planned', 'regular')
  returning id into v_sub;
  update public.lessons set status = 'cancelled' where id = v_sub;
  select topic, plan_item_id, status into v_topic, v_item, v_status
  from public.lessons where id = v_l[1];
  if v_status is distinct from 'held'
     or v_topic is distinct from '[ДЕМО] T1'
     or v_item is null
  then
    v_fail := v_fail || 'held L1 changed after later cancel; ';
  else
    raise notice 'PASS mark_lesson_held + work_type + held stable';
  end if;
  delete from public.lessons where id in (v_lid, v_sub);

  select i.topic, i.work_type into v_plan_topic, v_plan_work
  from public.lesson_plan_items i
  where i.id = (select plan_item_id from public.lessons where id = v_l[1]);

  update public.lessons set status = 'cancelled' where id = v_l[1];
  select plan_item_id, topic, work_type, status
    into v_item, v_topic, v_work, v_status
  from public.lessons where id = v_l[1];
  if v_status is distinct from 'cancelled' or v_item is not null then
    v_fail := v_fail || format('unhold cancel expected free plan_item got %s/%s; ', v_item, v_status);
  end if;
  if v_plan_topic is not null and v_topic is not null then
    v_fail := v_fail || format('unhold should clear matching topic, still %s; ', v_topic);
  end if;
  if v_plan_work is not null and v_work is not null then
    v_fail := v_fail || format('unhold should clear matching work_type, still %s; ', v_work);
  end if;

  update public.lessons
  set status = 'planned', topic = null, plan_item_id = null, work_type = null
  where id = any (v_l);
  perform public.mark_lesson_held(v_l[1]);
  perform public.mark_lesson_held(v_l[2]);
  perform public.mark_lesson_held(v_l[3]);
  perform public.mark_lesson_held(v_l[4]);
  perform public.mark_lesson_held(v_l[5]);
  select topic, work_type into v_topic, v_work from public.lessons where id = v_l[5];
  if v_work is distinct from 'control'::public.work_type then
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
    values (v_journal, date '2026-12-22', 9, 'planned', 'regular')
    returning id into v_lid;
    perform public.mark_lesson_held(v_lid);
    select topic, work_type into v_topic, v_work from public.lessons where id = v_lid;
    if v_work is distinct from 'control'::public.work_type then
      v_fail := v_fail || format('setup control held failed got %s/%s; ', v_work, v_topic);
    else
      update public.lessons set status = 'cancelled' where id = v_lid;
      select work_type, plan_item_id into v_work, v_item from public.lessons where id = v_lid;
      if v_item is not null or v_work is not null then
        v_fail := v_fail || format('unhold control left work_type/plan %s/%s; ', v_work, v_item);
      end if;
      delete from public.lessons where id = v_lid;
    end if;
  else
    update public.lessons set status = 'cancelled' where id = v_l[5];
    select work_type, plan_item_id into v_work, v_item from public.lessons where id = v_l[5];
    if v_item is not null or v_work is not null then
      v_fail := v_fail || format('unhold control left work_type/plan %s/%s; ', v_work, v_item);
    end if;
  end if;

  update public.lessons
  set status = 'planned', topic = null, plan_item_id = null, work_type = null
  where id = v_l[2];
  perform public.mark_lesson_held(v_l[2]);
  update public.lessons set topic = '[ДЕМО] custom-kept' where id = v_l[2];
  update public.lessons set status = 'replaced' where id = v_l[2];
  select plan_item_id, topic into v_item, v_topic from public.lessons where id = v_l[2];
  if v_item is not null then
    v_fail := v_fail || 'unhold replace must free plan_item; ';
  end if;
  if v_topic is distinct from '[ДЕМО] custom-kept' then
    v_fail := v_fail || format('custom topic must survive unhold, got %s; ', v_topic);
  end if;

  update public.lessons
  set status = 'planned', topic = null, plan_item_id = null, work_type = null
  where id = v_l[3];
  perform public.mark_lesson_held(v_l[3]);
  update public.lessons set status = 'planned' where id = v_l[3];
  select plan_item_id into v_item from public.lessons where id = v_l[3];
  if v_item is not null then
    v_fail := v_fail || 'unhold planned must free plan_item; ';
  end if;
  if position('unhold' in v_fail) = 0 and position('control' in v_fail) = 0 then
    raise notice 'PASS clear_plan_on_unhold (topic + work_type)';
  end if;

  update public.lessons
  set status = 'planned', topic = null, plan_item_id = null, work_type = null
  where id = any (v_l);

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  select v_journal, date '2026-12-20' + g, 9, 'planned', 'regular'
  from generate_series(0, 4) g
  where date '2026-12-20' + g <= date '2026-12-24';
  select count(*) into v_n
  from public.get_journal_sequence(v_journal, v_term)
  where status = 'planned' and effective_topic is null and slot_number = 9;
  if v_n < 1 then
    v_fail := v_fail || 'expected NULL topics when plan exhausted; ';
  else
    raise notice 'PASS exhausted plan nulls=%', v_n;
  end if;

  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between date '2026-12-13' and date '2026-12-24'
    and lesson_number in (3, 9);
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term;

  perform public.save_lesson_plan(
    v_journal, v_term,
    jsonb_build_array(
      jsonb_build_object('topic', '[ДЕМО] P1'),
      jsonb_build_object('topic', '[ДЕМО] P2'),
      jsonb_build_object('topic', '[ДЕМО] P3')
    )
  );
  select array_agg(id order by position) into v_ids
  from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term;
  v_id_a := v_ids[1]; v_id_b := v_ids[2]; v_id_c := v_ids[3];

  perform public.save_lesson_plan(
    v_journal, v_term,
    jsonb_build_array(
      jsonb_build_object('id', v_id_c, 'topic', '[ДЕМО] P3'),
      jsonb_build_object('id', v_id_a, 'topic', '[ДЕМО] P1'),
      jsonb_build_object('id', v_id_b, 'topic', '[ДЕМО] P2')
    )
  );
  select count(*) into v_n from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and position = 1 and topic = '[ДЕМО] P3';
  if v_n <> 1 then
    v_fail := v_fail || 'reorder failed; ';
  end if;

  perform public.save_lesson_plan(
    v_journal, v_term,
    jsonb_build_array(
      jsonb_build_object('id', v_id_c, 'topic', '[ДЕМО] P3'),
      jsonb_build_object('id', v_id_a, 'topic', '[ДЕМО] P1'),
      jsonb_build_object('id', v_id_b, 'topic', '[ДЕМО] P2'),
      jsonb_build_object('topic', '[ДЕМО] P4')
    )
  );
  select count(*) into v_n from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term;
  if v_n <> 4 then
    v_fail := v_fail || format('insert expected 4 items got %s; ', v_n);
  end if;

  perform public.save_lesson_plan(
    v_journal, v_term,
    jsonb_build_array(
      jsonb_build_object('id', v_id_c, 'topic', '[ДЕМО] P3'),
      jsonb_build_object('id', v_id_a, 'topic', '[ДЕМО] P1'),
      jsonb_build_object('id', v_id_b, 'topic', '[ДЕМО] P2')
    )
  );
  select count(*) into v_n from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term;
  if v_n <> 3 then
    v_fail := v_fail || format('delete expected 3 items got %s; ', v_n);
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
  values (v_journal, date '2026-12-15', 9, 'planned', 'regular')
  returning id into v_lid;
  perform public.mark_lesson_held(v_lid);
  begin
    perform public.save_lesson_plan(
      v_journal, v_term,
      jsonb_build_array(
        jsonb_build_object('id', v_id_a, 'topic', '[ДЕМО] P1'),
        jsonb_build_object('id', v_id_b, 'topic', '[ДЕМО] P2')
      )
    );
    v_fail := v_fail || 'expected plan_item_in_use; ';
  exception when others then
    if sqlerrm not like 'plan_item_in_use%' then
      v_fail := v_fail || format('wrong error %s; ', sqlerrm);
    else
      raise notice 'PASS save_lesson_plan reorder/insert/delete + plan_item_in_use';
    end if;
  end;

  begin
    set local role anon;
    begin
      perform count(*) from public.lesson_plan_items;
      v_fail := v_fail || 'anon select plan ok; ';
    exception when sqlstate '42501' then null;
    when others then v_fail := v_fail || format('anon select unexpected %s; ', sqlstate);
    end;
    begin
      perform public.mark_lesson_held(v_lid);
      v_fail := v_fail || 'anon mark_lesson_held ok; ';
    exception when sqlstate '42501' then null;
    when others then
      if sqlstate <> '42501' then v_fail := v_fail || format('anon mark unexpected %s; ', sqlstate); end if;
    end;
    begin
      perform public.save_lesson_plan(v_journal, v_term, '[]'::jsonb);
      v_fail := v_fail || 'anon save_lesson_plan ok; ';
    exception when sqlstate '42501' then null;
    when others then
      if sqlstate <> '42501' then v_fail := v_fail || format('anon save unexpected %s; ', sqlstate); end if;
    end;
  exception when others then
    v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  delete from public.lessons
  where journal_id = v_journal
    and lesson_date between date '2026-12-13' and date '2026-12-24'
    and lesson_number in (3, 9);
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and topic like '[ДЕМО]%';

  if v_fail <> '' then raise exception 'T-073 tests FAILED: %', v_fail; end if;
  raise notice 'T-073 tests ALL PASSED';
end $$;

rollback;
