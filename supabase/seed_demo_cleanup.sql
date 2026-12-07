-- Demo cleanup: remove ONLY demo lessons, schedule, and [ДЕМО] dictionary rows.
-- Journal deleted only if no lessons remain. Students/class kept.

do $$
declare
  v_owner   uuid;
  v_class   uuid;
  v_subject uuid;
  v_journal uuid;
  v_left    int;
begin
  select id into v_owner from public.profiles where role = 'owner' limit 1;
  select id into v_class from public.classes
  where grade = 8 and letter = 'А' and school_year = 2026 limit 1;
  select id into v_subject from public.subjects where name = 'Алгебра' limit 1;

  if to_regclass('public.schedule_entries') is not null then
    delete from public.schedule_entries
    where room like '[ДЕМО]%'
       or (valid_from = date '2026-09-01' and valid_to = date '2026-12-24'
           and journal_id in (
             select id from public.journals j
             where j.class_id = v_class and j.subject_id = v_subject
           ));
  end if;

  delete from public.calendar_days where name like '[ДЕМО]%';

  delete from public.bell_slots
  where term_id in (select id from public.terms where name like '[ДЕМО]%');

  delete from public.terms where name like '[ДЕМО]%';

  if v_owner is null or v_class is null or v_subject is null then
    raise notice 'seed_demo cleanup: dictionaries cleaned; journal skipped';
    return;
  end if;

  select id into v_journal from public.journals
  where class_id = v_class and subject_id = v_subject and teacher_id = v_owner limit 1;

  if v_journal is null then
    raise notice 'seed_demo cleanup: journal not found';
    return;
  end if;

  if to_regclass('public.schedule_entries') is not null then
    delete from public.schedule_entries where journal_id = v_journal;
  end if;

  delete from public.assessments
  where lesson_id in (
    select id from public.lessons
    where journal_id = v_journal and topic like '[ДЕМО]%'
  );

  delete from public.lesson_exits
  where record_id in (
    select lr.id from public.lesson_records lr
    join public.lessons l on l.id = lr.lesson_id
    where l.journal_id = v_journal and l.topic like '[ДЕМО]%'
  );

  delete from public.lesson_record_behavior
  where record_id in (
    select lr.id from public.lesson_records lr
    join public.lessons l on l.id = lr.lesson_id
    where l.journal_id = v_journal and l.topic like '[ДЕМО]%'
  );

  delete from public.lesson_records
  where lesson_id in (
    select id from public.lessons
    where journal_id = v_journal and topic like '[ДЕМО]%'
  );

  delete from public.lessons
  where journal_id = v_journal and topic like '[ДЕМО]%';

  select count(*) into v_left from public.lessons where journal_id = v_journal;
  if v_left = 0 then
    delete from public.journals where id = v_journal;
    raise notice 'seed_demo cleanup OK: demo schedule + lessons + term removed; empty journal deleted';
  else
    raise notice 'seed_demo cleanup OK: demo data removed; journal kept (% non-demo lessons)', v_left;
  end if;
end $$;
