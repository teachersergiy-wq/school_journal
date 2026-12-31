-- T-121: homework_text column; generate keeps data; mark_lesson_held refuses future.
-- Run as postgres/service after migration. Mutating blocks BEGIN…ROLLBACK.
-- Expect NOTICE lines; paste into handoff after live run.
-- Fixed REWORK: negative checks use flags; generate via real generate_lessons_core.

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
    v_blocked boolean := false;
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
    exception
      when check_violation then
        v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'expected lessons_homework_text_len (check_violation for length 501)';
    end if;
    raise notice 't121 length 501 blocked';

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
    v_blocked boolean := false;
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
    exception
      when others then
        v_msg := sqlerrm;
        if v_msg like '%lesson_hold_future%' then
          v_blocked := true;
        else
          raise;
        end if;
    end;
    if not v_blocked then
      raise exception 'expected lesson_hold_future for future lesson date';
    end if;
    raise notice 't121 future hold blocked';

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

-- homework_text as data: real generate_lessons_core (dry + apply) inside BEGIN…ROLLBACK
begin;
  do $$
  declare
    v_journal uuid;
    v_term uuid;
    v_lid uuid;
    v_starts date;
    v_ends date;
    v_date date;
    v_slot smallint := 9;
  begin
    select j.id into v_journal from public.journals j limit 1;
    select t.id, t.starts_on, t.ends_on
      into v_term, v_starts, v_ends
    from public.terms t
    order by t.starts_on desc
    limit 1;
    if v_journal is null or v_term is null then
      raise notice 't121 skip generate test: no journal/term';
      return;
    end if;

    -- Date inside term that is NOT expected from schedule for this journal
    v_date := v_starts;
    while v_date <= v_ends loop
      if not exists (
        select 1
        from private.effective_schedule_entries(v_date, null) e
        where e.journal_id = v_journal
          and e.slot_number = v_slot
      ) and not exists (
        select 1 from public.calendar_days c where c.day = v_date
      ) then
        exit;
      end if;
      v_date := v_date + 1;
    end loop;

    if v_date > v_ends then
      v_date := v_starts + 1;
      v_slot := 10;
    end if;

    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, homework_text
    ) values (
      v_journal, v_date, v_slot, 'planned', 'regular', 'Вправа 12'
    ) returning id into v_lid;

    perform private.generate_lessons_core(v_term, true);
    perform private.generate_lessons_core(v_term, false);

    if not exists (select 1 from public.lessons where id = v_lid) then
      raise exception 'generate_lessons_core removed lesson that has homework_text';
    end if;
    if not exists (
      select 1 from public.lessons
      where id = v_lid
        and homework_text = 'Вправа 12'
        and status = 'planned'
        and kind = 'regular'
    ) then
      raise exception 'homework_text or status/kind lost after generate';
    end if;
    raise notice 't121 generate keeps lesson with homework_text (date %, slot %)', v_date, v_slot;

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
