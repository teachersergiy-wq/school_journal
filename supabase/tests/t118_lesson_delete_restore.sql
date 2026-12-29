-- T-118: lesson delete guard + restore_lesson.
-- Run as postgres/service after migration. Mutating blocks BEGIN…ROLLBACK.
-- Expect NOTICE lines; paste into handoff after live run.

do $$
declare
  v_owner text;
begin
  select id::text into v_owner from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'no profiles.role = owner';
  end if;
  perform set_config('app.t118_owner', v_owner, false);
  raise notice 't118 owner: %', v_owner;
end $$;

-- Static: trigger + function exist
do $$
begin
  if to_regprocedure('public.restore_lesson(uuid)') is null then
    raise exception 'missing public.restore_lesson(uuid)';
  end if;
  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'lessons'
      and t.tgname = 'lessons_forbid_delete_held_or_marked'
  ) then
    raise exception 'missing trigger lessons_forbid_delete_held_or_marked';
  end if;
  raise notice 't118 structure OK';
end $$;

-- ------------------------------------------------------------
-- Delete guard branches
-- ------------------------------------------------------------
begin;
  do $$
  declare
    v_journal uuid;
    v_student uuid;
    v_lid uuid;
    v_msg text;
  begin
    select j.id into v_journal from public.journals j limit 1;
    select s.id into v_student from public.students s limit 1;
    if v_journal is null then
      raise notice 't118 skip delete tests: no journal';
      return;
    end if;

    -- (a) held without marks → forbidden
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
    values (v_journal, '2099-01-06', 9, 'held', 'regular')
    returning id into v_lid;

    begin
      delete from public.lessons where id = v_lid;
      raise exception 'expected lesson_delete_forbidden for held';
    exception
      when others then
        v_msg := sqlerrm;
        if v_msg not like '%lesson_delete_forbidden%' then
          raise;
        end if;
        raise notice 't118 delete held blocked';
    end;

    delete from public.lessons where id = v_lid; -- still blocked; drop via status first
    update public.lessons set status = 'planned' where id = v_lid;
    delete from public.lessons where id = v_lid;
    raise notice 't118 planned delete ok';

    -- (b) planned with assessment → forbidden
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
    values (v_journal, '2099-01-07', 9, 'planned', 'regular')
    returning id into v_lid;

    if v_student is not null then
      insert into public.assessments (lesson_id, student_id, value, kind)
      values (v_lid, v_student, 10, 'current');

      begin
        delete from public.lessons where id = v_lid;
        raise exception 'expected lesson_delete_forbidden for marks';
      exception
        when others then
          v_msg := sqlerrm;
          if v_msg not like '%lesson_delete_forbidden%' then
            raise;
          end if;
          raise notice 't118 delete with assessment blocked';
      end;

      delete from public.assessments where lesson_id = v_lid;
    end if;

    -- (c) planned with topic_marks → forbidden
    if v_student is not null then
      insert into public.topic_marks (lesson_id, student_id, manual_topic_grade)
      values (v_lid, v_student, 8);

      begin
        delete from public.lessons where id = v_lid;
        raise exception 'expected lesson_delete_forbidden for topic_marks';
      exception
        when others then
          v_msg := sqlerrm;
          if v_msg not like '%lesson_delete_forbidden%' then
            raise;
          end if;
          raise notice 't118 delete with topic_marks blocked';
      end;

      delete from public.topic_marks where lesson_id = v_lid;
    end if;

    delete from public.lessons where id = v_lid;
  end $$;
rollback;

-- ------------------------------------------------------------
-- restore_lesson branches
-- ------------------------------------------------------------
begin;
  do $$
  declare
    v_journal uuid;
    v_student uuid;
    v_lid uuid;
    v_lid2 uuid;
    v_out public.lesson_status;
    v_msg text;
  begin
    select j.id into v_journal from public.journals j limit 1;
    select s.id into v_student from public.students s limit 1;
    if v_journal is null then
      raise notice 't118 skip restore tests: no journal';
      return;
    end if;

    -- cancelled → planned
    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, other_teacher_name, status_from_override
    ) values (
      v_journal, '2099-02-03', 8, 'cancelled', 'regular', null, true
    ) returning id into v_lid;

    v_out := public.restore_lesson(v_lid);
    if v_out is distinct from 'planned' then
      raise exception 'expected planned, got %', v_out;
    end if;
    if exists (
      select 1 from public.lessons
      where id = v_lid and (status <> 'planned' or other_teacher_name is not null
                            or status_from_override)
    ) then
      raise exception 'cancelled restore did not clear fields';
    end if;
    raise notice 't118 restore cancelled → planned';

    -- replaced → planned
    update public.lessons
    set status = 'replaced', other_teacher_name = 'Колега', status_from_override = true
    where id = v_lid;
    v_out := public.restore_lesson(v_lid);
    if v_out is distinct from 'planned' then
      raise exception 'replaced restore expected planned';
    end if;
    raise notice 't118 restore replaced → planned';

    -- held without marks → planned
    update public.lessons set status = 'held' where id = v_lid;
    v_out := public.restore_lesson(v_lid);
    if v_out is distinct from 'planned' then
      raise exception 'held bare restore expected planned';
    end if;
    raise notice 't118 restore held bare → planned';

    -- held with marks → forbidden
    update public.lessons set status = 'held' where id = v_lid;
    if v_student is not null then
      insert into public.assessments (lesson_id, student_id, value, kind)
      values (v_lid, v_student, 9, 'current');
      begin
        perform public.restore_lesson(v_lid);
        raise exception 'expected lesson_restore_forbidden';
      exception
        when others then
          v_msg := sqlerrm;
          if v_msg not like '%lesson_restore_forbidden%' then
            raise;
          end if;
          raise notice 't118 restore held+marks blocked';
      end;
      delete from public.assessments where lesson_id = v_lid;
    end if;

    -- slot occupied
    update public.lessons set status = 'cancelled' where id = v_lid;
    insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind)
    values (v_journal, '2099-02-03', 8, 'planned', 'regular')
    returning id into v_lid2;

    begin
      perform public.restore_lesson(v_lid);
      raise exception 'expected slot occupied error';
    exception
      when others then
        v_msg := sqlerrm;
        if v_msg not like '%lesson_restore_forbidden%' then
          raise;
        end if;
        raise notice 't118 restore slot occupied blocked';
    end;

    delete from public.lessons where id in (v_lid, v_lid2);
  end $$;
rollback;

-- anon cannot execute restore_lesson
begin;
  do $$
  begin
    set local role anon;
    begin
      perform public.restore_lesson('00000000-0000-4000-8000-000000000001');
      raise exception 'anon must not execute restore_lesson';
    exception
      when insufficient_privilege then
        raise notice 't118 anon denied restore_lesson';
    end;
  end $$;
rollback;

do $$
begin
  raise notice 't118 tests finished (mutating blocks rolled back)';
end $$;
