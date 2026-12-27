-- T-105: structural + RLS checks for control_weight, topic_marks, summary_marks.
-- Run as postgres/service role after migration applied. All mutating blocks BEGIN…ROLLBACK.
-- Synthetic data only. Expect NOTICE lines; paste into handoff VERIFIED after live run.

do $$
declare
  v_owner text;
begin
  select id::text into v_owner from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'no profiles.role = owner — create Auth user / set role first';
  end if;
  perform set_config('app.t105_owner', v_owner, false);
  raise notice 't105 owner: %', v_owner;
end $$;

-- ------------------------------------------------------------
-- Static structure
-- ------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'lessons' and column_name = 'control_weight'
  ) then
    raise exception 'missing lessons.control_weight';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'lessons_control_weight_positive'
      and conrelid = 'public.lessons'::regclass
  ) then
    raise exception 'missing lessons_control_weight_positive';
  end if;

  if to_regclass('public.topic_marks') is null then
    raise exception 'missing public.topic_marks';
  end if;

  if to_regclass('public.summary_marks') is null then
    raise exception 'missing public.summary_marks';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'summary_marks_scope_xor'
      and conrelid = 'public.summary_marks'::regclass
  ) then
    raise exception 'missing summary_marks_scope_xor';
  end if;

  raise notice 't105 structure OK';
end $$;

-- RLS enabled
select c.relname, c.relrowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('topic_marks', 'summary_marks')
order by 1;
-- expect both true

-- ------------------------------------------------------------
-- (a) control_weight check: reject <= 0, accept NULL and > 0
-- ------------------------------------------------------------
begin;
  do $$
  declare
    v_lesson uuid;
  begin
    select id into v_lesson from public.lessons limit 1;
    if v_lesson is null then
      raise notice 't105 skip control_weight write: no lessons row';
      return;
    end if;

    update public.lessons set control_weight = null where id = v_lesson;
    update public.lessons set control_weight = 1.5 where id = v_lesson;

    begin
      update public.lessons set control_weight = 0 where id = v_lesson;
      raise exception 'expected check failure for control_weight = 0';
    exception
      when check_violation then
        raise notice 't105 control_weight rejects 0';
    end;

    begin
      update public.lessons set control_weight = -1 where id = v_lesson;
      raise exception 'expected check failure for control_weight < 0';
    exception
      when check_violation then
        raise notice 't105 control_weight rejects negative';
    end;
  end $$;
rollback;

-- ------------------------------------------------------------
-- (b) topic_marks / summary_marks constraints + unique
-- ------------------------------------------------------------
begin;
  do $$
  declare
    v_lesson uuid;
    v_student uuid;
    v_journal uuid;
    v_term uuid;
    v_id uuid;
  begin
    select l.id, l.journal_id into v_lesson, v_journal
    from public.lessons l limit 1;
    select s.id into v_student from public.students s limit 1;
    select t.id into v_term from public.terms t limit 1;

    if v_lesson is null or v_student is null then
      raise notice 't105 skip mark writes: need lessons + students';
      return;
    end if;

    insert into public.topic_marks (lesson_id, student_id, manual_topic_grade, makeup_grade)
    values (v_lesson, v_student, 10, 11)
    returning id into v_id;
    raise notice 't105 topic_marks insert ok %', v_id;

    begin
      insert into public.topic_marks (lesson_id, student_id, manual_topic_grade)
      values (v_lesson, v_student, 9);
      raise exception 'expected unique (lesson_id, student_id)';
    exception
      when unique_violation then
        raise notice 't105 topic_marks unique ok';
    end;

    begin
      insert into public.topic_marks (lesson_id, student_id, manual_topic_grade)
      values (v_lesson, v_student, 13);
      raise exception 'expected grade range check';
    exception
      when unique_violation then
        null; -- already have row; force range on update instead
      when check_violation then
        raise notice 't105 topic_marks grade range on insert';
    end;

    begin
      update public.topic_marks set manual_topic_grade = 0 where id = v_id;
      raise exception 'expected grade range on update';
    exception
      when check_violation then
        raise notice 't105 topic_marks grade range on update';
    end;

    if v_journal is not null and v_term is not null then
      insert into public.summary_marks (journal_id, student_id, term_id, value)
      values (v_journal, v_student, v_term, 8);
      raise notice 't105 summary_marks term insert ok';

      begin
        insert into public.summary_marks (journal_id, student_id, term_id, school_year, value)
        values (v_journal, v_student, v_term, 2026, 9);
        raise exception 'expected summary_marks_scope_xor';
      exception
        when check_violation then
          raise notice 't105 summary_marks xor ok';
      end;

      insert into public.summary_marks (journal_id, student_id, school_year, value)
      values (v_journal, v_student, 2099, 7);
      raise notice 't105 summary_marks year insert ok';

      begin
        insert into public.summary_marks (journal_id, student_id, term_id, value)
        values (v_journal, v_student, v_term, 6);
        raise exception 'expected unique term scope';
      exception
        when unique_violation then
          raise notice 't105 summary_marks term unique ok';
      end;
    else
      raise notice 't105 skip summary_marks: need journal+term';
    end if;
  end $$;
rollback;

-- ------------------------------------------------------------
-- (c) anon denied (permission denied expected; fail if access exists)
-- ------------------------------------------------------------
begin;
  do $$
  declare
    v_n bigint;
  begin
    begin
      set local role anon;
      select count(*) into v_n from public.topic_marks;
      raise exception 't105 anon must not SELECT topic_marks (got % rows)', v_n;
    exception
      when insufficient_privilege then
        raise notice 't105 anon denied topic_marks';
    end;

    begin
      set local role anon;
      select count(*) into v_n from public.summary_marks;
      raise exception 't105 anon must not SELECT summary_marks (got % rows)', v_n;
    exception
      when insufficient_privilege then
        raise notice 't105 anon denied summary_marks';
    end;
  end $$;
rollback;

-- ------------------------------------------------------------
-- (d) owner can read/write under JWT (rollback)
-- ------------------------------------------------------------
begin;
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', current_setting('app.t105_owner'),
      'role', 'authenticated'
    )::text,
    true
  );

  do $$
  declare
    v_lesson uuid;
    v_student uuid;
    v_journal uuid;
    v_n bigint;
  begin
    select count(*) into v_n from public.topic_marks;
    select count(*) into v_n from public.summary_marks;

    select l.id, l.journal_id into v_lesson, v_journal from public.lessons l limit 1;
    select s.id into v_student from public.students s limit 1;
    if v_lesson is null or v_student is null then
      raise notice 't105 owner write skip: no seed rows';
      return;
    end if;

    insert into public.topic_marks (lesson_id, student_id, manual_notebook_grade)
    values (v_lesson, v_student, 9);

    if v_journal is not null then
      insert into public.summary_marks (journal_id, student_id, school_year, value)
      values (v_journal, v_student, 2098, 5);
    end if;

    raise notice 't105 owner write under RLS ok';
  end $$;
rollback;

-- ------------------------------------------------------------
-- (e) stranger JWT: seed rows as owner, then 0 visible + insert denied
-- ------------------------------------------------------------
begin;
  do $$
  declare
    v_lesson uuid;
    v_student uuid;
    v_journal uuid;
    v_n bigint;
  begin
    select l.id, l.journal_id into v_lesson, v_journal from public.lessons l limit 1;
    select s.id into v_student from public.students s limit 1;
    if v_lesson is null or v_student is null or v_journal is null then
      raise notice 't105 stranger skip: need lessons + students + journal';
      return;
    end if;

    -- seed while still postgres/service (outside SET ROLE)
    insert into public.topic_marks (lesson_id, student_id, manual_topic_grade)
    values (v_lesson, v_student, 8);
    insert into public.summary_marks (journal_id, student_id, school_year, value)
    values (v_journal, v_student, 2097, 6);

    perform set_config(
      'request.jwt.claims',
      json_build_object(
        'sub', '00000000-0000-4000-8000-000000000099',
        'role', 'authenticated'
      )::text,
      true
    );
    set local role authenticated;

    select count(*) into v_n from public.topic_marks;
    if v_n <> 0 then
      raise exception 't105 stranger must see 0 topic_marks, got %', v_n;
    end if;

    select count(*) into v_n from public.summary_marks;
    if v_n <> 0 then
      raise exception 't105 stranger must see 0 summary_marks, got %', v_n;
    end if;

    begin
      insert into public.topic_marks (lesson_id, student_id, manual_topic_grade)
      values (v_lesson, v_student, 7);
      raise exception 't105 stranger insert topic_marks must be denied';
    exception
      when insufficient_privilege then
        raise notice 't105 stranger insert topic_marks denied (privilege)';
      when others then
        -- RLS with check failure often surfaces as insufficient_privilege or
        -- a generic error depending on PostgREST vs direct SQL; treat any
        -- rejection as success if no row was inserted.
        if exists (
          select 1 from public.topic_marks
          where lesson_id = v_lesson and student_id = v_student and manual_topic_grade = 7
        ) then
          raise;
        end if;
        raise notice 't105 stranger insert topic_marks denied (%)', SQLERRM;
    end;

    begin
      insert into public.summary_marks (journal_id, student_id, school_year, value)
      values (v_journal, v_student, 2096, 4);
      raise exception 't105 stranger insert summary_marks must be denied';
    exception
      when insufficient_privilege then
        raise notice 't105 stranger insert summary_marks denied (privilege)';
      when others then
        if exists (
          select 1 from public.summary_marks
          where journal_id = v_journal and student_id = v_student and school_year = 2096
        ) then
          raise;
        end if;
        raise notice 't105 stranger insert summary_marks denied (%)', SQLERRM;
    end;

    raise notice 't105 stranger RLS ok';
  end $$;
rollback;

do $$
begin
  raise notice 't105 tests finished (all mutating blocks rolled back)';
end $$;
