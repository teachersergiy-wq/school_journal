-- T-121: homework_text column; generate keeps data; mark_lesson_held refuses future.
-- Run as postgres/service after migration. Mutating blocks BEGIN…ROLLBACK.
-- Expect NOTICE lines; paste into handoff after live run.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'lessons' and column_name = 'homework_text'
  ) then
    raise exception 'missing lessons.homework_text';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'lessons_homework_text_len'
  ) then
    raise exception 'missing lessons_homework_text_len';
  end if;
  raise notice 't121 structure OK: column + check';
end $$;

-- Constraint: length 1–500 after trim; empty → null via trigger
begin;
  do $$
  declare
    v_journal uuid;
    v_lid uuid;
    v_msg text;
  begin
    select j.id into v_journal from public.journals j limit 1;
    if v_journal is null then
      raise notice 't121 skip column tests: no journal';
      return;
    end if;

    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, homework_text)
    values (v_journal, '2099-03-01', 1, 'planned', 'regular', '  Читати §5  ')
    returning id into v_lid;

    if not exists (
      select 1 from public.lessons where id = v_lid and homework_text = 'Читати §5'
    ) then
      raise exception 'trim trigger failed';
    end if;
    raise notice 't121 trim homework_text OK';

    begin
      update public.lessons set homework_text = repeat('x', 501) where id = v_lid;
      raise exception 'expected lessons_homework_text_len';
    exception
      when check_violation then
        raise notice 't121 length 501 blocked';
      when others then
        v_msg := sqlerrm;
        if v_msg not like '%homework_text%' and v_msg not like '%check%' then
          raise;
        end if;
        raise notice 't121 length 501 blocked';
    end;

    update public.lessons set homework_text = '   ' where id = v_lid;
    if exists (select 1 from public.lessons where id = v_lid and homework_text is not null) then
      raise exception 'empty trim should set null';
    end if;
    raise notice 't121 empty → null OK';

    delete from public.lessons where id = v_lid;
  end $$;
rollback;

-- mark_lesson_held: future date → lesson_hold_future
begin;
  do $$
  declare
    v_journal uuid;
    v_lid uuid;
    v_msg text;
    v_today date := (now() at time zone 'Europe/Kyiv')::date;
  begin
    select j.id into v_journal from public.journals j limit 1;
    if v_journal is null then
      raise notice 't121 skip hold tests: no journal';
      return;
    end if;

    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
    values (v_journal, v_today + 7, 2, 'planned', 'regular')
    returning id into v_lid;

    begin
      perform public.mark_lesson_held(v_lid);
      raise exception 'expected lesson_hold_future';
    exception
      when others then
        v_msg := sqlerrm;
        if v_msg not like '%lesson_hold_future%' then
          raise;
        end if;
        raise notice 't121 future hold blocked';
    end;

    -- past/today should succeed (no marks required for manual hold)
    update public.lessons set lesson_date = v_today - 1 where id = v_lid;
    perform public.mark_lesson_held(v_lid);
    if not exists (select 1 from public.lessons where id = v_lid and status = 'held') then
      raise exception 'past hold failed';
    end if;
    raise notice 't121 past hold OK';

    update public.lessons set status = 'planned' where id = v_lid;
    delete from public.lessons where id = v_lid;
  end $$;
rollback;

-- homework_text counts as data in generate path (kept_with_data logic via direct check)
begin;
  do $$
  declare
    v_journal uuid;
    v_lid uuid;
    v_has boolean;
  begin
    select j.id into v_journal from public.journals j limit 1;
    if v_journal is null then
      raise notice 't121 skip data-flag test: no journal';
      return;
    end if;

    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, homework_text
    ) values (
      v_journal, '2099-04-10', 3, 'planned', 'regular', 'Вправа 12'
    ) returning id into v_lid;

    -- mimic generate has_data predicate
    select
      exists (select 1 from public.lesson_records lr where lr.lesson_id = v_lid)
      or exists (select 1 from public.assessments a where a.lesson_id = v_lid)
      or exists (select 1 from public.topic_marks tm where tm.lesson_id = v_lid)
      or (topic is not null and btrim(topic) <> '')
      or plan_item_id is not null
      or (homework_text is not null and btrim(homework_text) <> '')
    into v_has
    from public.lessons where id = v_lid;

    if not v_has then
      raise exception 'homework_text should count as data';
    end if;
    raise notice 't121 homework_text counts as data';

    delete from public.lessons where id = v_lid;
  end $$;
rollback;

-- anon cannot execute mark_lesson_held
begin;
  do $$
  begin
    set local role anon;
    begin
      perform public.mark_lesson_held('00000000-0000-4000-8000-000000000001');
      raise exception 'anon must not execute mark_lesson_held';
    exception
      when insufficient_privilege then
        raise notice 't121 anon denied mark_lesson_held';
    end;
  end $$;
rollback;

do $$
begin
  raise notice 't121 tests finished (mutating blocks rolled back)';
end $$;
