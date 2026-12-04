-- T-024 / T-069 / T-070 synthetic demo data
-- ONLY fictional names («Учень NN»). Idempotent for pure-demo journals.
-- Requires: migrations, starter seed, profiles.role = 'owner'.
-- Topics/terms/calendar names prefixed «[ДЕМО]».
-- Never overwrites non-demo dictionary rows.

do $$
declare
  v_owner   uuid;
  v_class   uuid;
  v_subject uuid;
  v_journal uuid;
  v_lesson  uuid;
  v_student uuid;
  v_record  uuid;
  v_mark_disrupts uuid;
  v_mark_active uuid;
  v_mark_helps uuid;
  v_aid uuid;
  v_term uuid;
  v_term_name text;
  v_day date;
  v_day_name text;
  d date;
  i int;
  student_rec record;
  v_topic text;
  v_non_demo int;
begin
  select id into v_owner from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'seed_demo: no profiles.role = owner. Create Auth user and set role first.';
  end if;

  select id into v_class from public.classes
  where grade = 8 and letter = 'А' and school_year = 2026 limit 1;
  if v_class is null then
    raise exception 'seed_demo: class 8-А 2026 missing. Run supabase/seed.sql first.';
  end if;

  select id into v_subject from public.subjects where name = 'Алгебра' limit 1;
  if v_subject is null then
    raise exception 'seed_demo: subject Алгебра missing. Run supabase/seed.sql first.';
  end if;

  select id into v_mark_disrupts from public.behavior_marks where code = 'disrupts';
  select id into v_mark_active from public.behavior_marks where code = 'active';
  select id into v_mark_helps from public.behavior_marks where code = 'helps';

  -- ------------------------------------------------------------------
  -- T-070: demo term — only if missing or already named [ДЕМО]…
  -- ------------------------------------------------------------------
  select id, name into v_term, v_term_name
  from public.terms
  where school_year = 2026 and number = 1
  limit 1;

  if v_term is not null and (v_term_name is null or v_term_name not like '[ДЕМО]%') then
    raise exception
      'seed_demo: term 2026/1 already exists as non-demo (%). Refusing to overwrite. Use another year/number or rename.',
      v_term_name;
  end if;

  if v_term is null then
    insert into public.terms (school_year, number, name, starts_on, ends_on)
    values (2026, 1, '[ДЕМО] I семестр', date '2026-09-01', date '2026-12-24')
    returning id into v_term;
  end if;
  -- existing [ДЕМО] term: leave dates as-is (idempotent, no forced overwrite of real calendar)

  -- Bells only for this demo term (unique term+slot); safe upsert on demo term only
  insert into public.bell_slots (term_id, slot_number, starts_at, ends_at)
  values
    (v_term, 1, time '08:30', time '09:15'),
    (v_term, 2, time '09:25', time '10:10'),
    (v_term, 3, time '10:20', time '11:05'),
    (v_term, 4, time '11:25', time '12:10'),
    (v_term, 5, time '12:20', time '13:05'),
    (v_term, 6, time '13:15', time '14:00'),
    (v_term, 7, time '14:10', time '14:55')
  on conflict (term_id, slot_number) do update
    set starts_at = excluded.starts_at,
        ends_at = excluded.ends_at;

  -- Calendar days: abort if date exists without [ДЕМО] name; else insert or skip
  foreach v_day, v_day_name in array array[
    (date '2026-10-01', '[ДЕМО] День захисників'),
    (date '2026-12-25', '[ДЕМО] Різдво'),
    (date '2026-11-03', '[ДЕМО] Осінні канікули (зразок)')
  ]
  loop
    null; -- placeholder; use explicit checks below
  end loop;

  -- 2026-10-01 holiday
  if exists (
    select 1 from public.calendar_days c
    where c.day = date '2026-10-01'
      and (c.name is null or c.name not like '[ДЕМО]%')
  ) then
    raise exception 'seed_demo: calendar_days 2026-10-01 is non-demo. Refusing to overwrite.';
  elsif not exists (select 1 from public.calendar_days where day = date '2026-10-01') then
    insert into public.calendar_days (day, kind, name)
    values (date '2026-10-01', 'holiday', '[ДЕМО] День захисників');
  end if;

  -- 2026-12-25 holiday
  if exists (
    select 1 from public.calendar_days c
    where c.day = date '2026-12-25'
      and (c.name is null or c.name not like '[ДЕМО]%')
  ) then
    raise exception 'seed_demo: calendar_days 2026-12-25 is non-demo. Refusing to overwrite.';
  elsif not exists (select 1 from public.calendar_days where day = date '2026-12-25') then
    insert into public.calendar_days (day, kind, name)
    values (date '2026-12-25', 'holiday', '[ДЕМО] Різдво');
  end if;

  -- 2026-11-03 break
  if exists (
    select 1 from public.calendar_days c
    where c.day = date '2026-11-03'
      and (c.name is null or c.name not like '[ДЕМО]%')
  ) then
    raise exception 'seed_demo: calendar_days 2026-11-03 is non-demo. Refusing to overwrite.';
  elsif not exists (select 1 from public.calendar_days where day = date '2026-11-03') then
    insert into public.calendar_days (day, kind, name)
    values (date '2026-11-03', 'break', '[ДЕМО] Осінні канікули (зразок)');
  end if;

  -- ------------------------------------------------------------------
  -- Journal + demo lessons (existing T-024/T-069)
  -- ------------------------------------------------------------------
  select id into v_journal from public.journals
  where class_id = v_class and subject_id = v_subject and teacher_id = v_owner limit 1;

  if v_journal is null then
    insert into public.journals (class_id, subject_id, teacher_id)
    values (v_class, v_subject, v_owner)
    returning id into v_journal;
  end if;

  select count(*) into v_non_demo
  from public.lessons
  where journal_id = v_journal
    and (topic is null or topic not like '[ДЕМО]%');

  if v_non_demo > 0 then
    raise exception
      'seed_demo: journal already has % non-demo lesson(s). Refusing to modify real data.',
      v_non_demo;
  end if;

  for i in 1..5 loop
    d := date '2026-09-01' + (i - 1);
    v_topic := '[ДЕМО] ' || case i
      when 1 then 'Лінійні рівняння'
      when 2 then 'Системи рівнянь'
      when 3 then 'Квадратні рівняння'
      when 4 then 'Нерівності'
      else 'Повторення'
    end;

    select id into v_lesson from public.lessons
    where journal_id = v_journal and lesson_date = d and lesson_number = 1 limit 1;

    if v_lesson is null then
      insert into public.lessons (journal_id, lesson_date, lesson_number, topic)
      values (v_journal, d, 1, v_topic)
      returning id into v_lesson;
    end if;

    for student_rec in
      select s.id, s.full_name,
             row_number() over (order by s.full_name) as rn
      from public.students s
      where s.class_id = v_class and s.is_active
    loop
      v_student := student_rec.id;

      select id into v_record from public.lesson_records
      where lesson_id = v_lesson and student_id = v_student limit 1;

      if v_record is null then
        if student_rec.rn = 1 then
          insert into public.lesson_records (
            lesson_id, student_id, is_absent, homework, has_notebook, has_textbook,
            not_taking_notes, board_refused, late_minutes
          ) values (
            v_lesson, v_student, true, null, null, null, null, false, null
          ) returning id into v_record;
        elsif student_rec.rn = 2 then
          insert into public.lesson_records (
            lesson_id, student_id, is_absent, homework, has_notebook, has_textbook,
            not_taking_notes, board_refused, late_minutes
          ) values (
            v_lesson, v_student, false, 'not_done', false, true, true, false, 7
          ) returning id into v_record;
          if v_mark_disrupts is not null then
            insert into public.lesson_record_behavior (record_id, mark_id)
            values (v_record, v_mark_disrupts) on conflict do nothing;
          end if;
          insert into public.lesson_exits (record_id, reason)
          values (v_record, 'toilet');
        elsif student_rec.rn = 3 then
          insert into public.lesson_records (
            lesson_id, student_id, is_absent, homework, has_notebook, has_textbook,
            not_taking_notes, board_refused, late_minutes
          ) values (
            v_lesson, v_student, false, 'partial', true, true, false, true, null
          ) returning id into v_record;
          if v_mark_active is not null then
            insert into public.lesson_record_behavior (record_id, mark_id)
            values (v_record, v_mark_active) on conflict do nothing;
          end if;
        elsif student_rec.rn = 4 then
          insert into public.lesson_records (
            lesson_id, student_id, is_absent, homework, has_notebook, has_textbook,
            not_taking_notes, board_refused, late_minutes
          ) values (
            v_lesson, v_student, false, 'done', true, true, false, false, null
          ) returning id into v_record;
          if v_mark_helps is not null then
            insert into public.lesson_record_behavior (record_id, mark_id)
            values (v_record, v_mark_helps) on conflict do nothing;
          end if;
          insert into public.lesson_exits (record_id, reason)
          values (v_record, 'phone'), (v_record, 'other');
        else
          insert into public.lesson_records (
            lesson_id, student_id, is_absent, homework, has_notebook, has_textbook,
            not_taking_notes, board_refused, late_minutes
          ) values (
            v_lesson, v_student, false, 'done', true, true, false, false, null
          ) returning id into v_record;
        end if;
      end if;

      if student_rec.rn between 3 and 6 and i = 1 then
        if not exists (
          select 1 from public.assessments a
          where a.lesson_id = v_lesson and a.student_id = v_student and a.kind = 'current'
        ) then
          insert into public.assessments (lesson_id, student_id, value, kind)
          values (v_lesson, v_student, 8 + (student_rec.rn % 4), 'current');
        end if;
      end if;

      if student_rec.rn = 4 and i = 2 then
        if not exists (
          select 1 from public.assessments a
          where a.lesson_id = v_lesson and a.student_id = v_student and a.kind = 'thematic'
        ) then
          insert into public.assessments (lesson_id, student_id, value, kind)
          values (v_lesson, v_student, 10, 'thematic');
        end if;
      end if;

      if student_rec.rn = 4 and i = 1 then
        if not exists (
          select 1 from public.assessments a
          where a.lesson_id = v_lesson and a.student_id = v_student and a.kind = 'board'
        ) then
          insert into public.assessments (lesson_id, student_id, value, kind)
          values (v_lesson, v_student, 9, 'board');
        end if;
        select id into v_aid from public.assessments
        where lesson_id = v_lesson and student_id = v_student and kind = 'board' limit 1;
        if v_aid is not null then
          perform public.set_journal_mark(v_aid);
        end if;
      end if;

      if student_rec.rn = 5 and i = 1 then
        if not exists (
          select 1 from public.assessments a
          where a.lesson_id = v_lesson and a.student_id = v_student and a.kind = 'independent'
        ) then
          insert into public.assessments (lesson_id, student_id, value, kind)
          values (v_lesson, v_student, 8, 'independent');
        end if;
        perform public.clear_journal_mark(v_lesson, v_student);
      end if;

      if student_rec.rn = 6 and i = 1 then
        if not exists (
          select 1 from public.assessments a
          where a.lesson_id = v_lesson and a.student_id = v_student and a.kind = 'control'
        ) then
          insert into public.assessments (lesson_id, student_id, value, kind)
          values (v_lesson, v_student, 10, 'control');
        end if;
        select id into v_aid from public.assessments
        where lesson_id = v_lesson and student_id = v_student and kind = 'control' limit 1;
        if v_aid is not null then
          perform public.set_journal_mark(v_aid);
        end if;
      end if;

    end loop;
  end loop;

  raise notice 'seed_demo OK: term %, journal %, demo lessons + bells', v_term, v_journal;
end $$;
