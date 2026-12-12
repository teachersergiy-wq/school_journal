-- T-092 continuous numbering tests. Synthetic only. Prefer begin … rollback.
-- D5: whole year; only regular planned/held get №N; extra/substitution/cancelled/replaced = NULL.

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_term uuid;
  v_term2 uuid;
  v_class uuid;
  v_subject uuid;
  v_subject2 uuid;
  v_subject5 uuid;
  v_j2 uuid;
  v_j5 uuid;
  v_fail text := '';
  v_lid uuid;
  v_lids uuid[] := '{}';
  v_i int;
  v_n int;
  v_num int;
  v_num_a int;
  v_num_b int;
  v_kind public.lesson_kind;
  v_status public.lesson_status;
  v_created int;
  v_exists int;
  v_cal int;
  v_max1 int;
  v_min2 int;
  v_max2 int;
  v_first int;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then raise exception 'T-092: no owner'; end if;

  select j.id, j.class_id, j.subject_id
    into v_journal, v_class, v_subject
  from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id into v_term from public.terms t where t.name like '[ДЕМО]%' order by t.starts_on limit 1;
  if v_journal is null or v_term is null then
    raise exception 'T-092: need demo journal+term';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  delete from public.lessons
  where journal_id = v_journal
    and (
      topic like '[ДЕМО] T-092%'
      or (lesson_date between date '2026-11-01' and date '2026-11-30' and lesson_number in (8, 9, 10))
    );

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values
    (v_journal, date '2026-11-05', 9, 'planned', 'regular', '[ДЕМО] T-092 A'),
    (v_journal, date '2026-11-06', 9, 'planned', 'regular', '[ДЕМО] T-092 B'),
    (v_journal, date '2026-11-07', 9, 'planned', 'regular', '[ДЕМО] T-092 C');

  select continuous_number into v_num_a
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 A';
  select continuous_number into v_num_b
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 B';
  if v_num_a is null or v_num_b is null or v_num_b <> v_num_a + 1 then
    v_fail := v_fail || format('chrono A/B expected consecutive got %s/%s; ', v_num_a, v_num_b);
  else
    raise notice 'PASS chronological numbers A=% B=%', v_num_a, v_num_b;
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2026-11-04', 9, 'planned', 'regular', '[ДЕМО] T-092 early');
  select continuous_number into v_n
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 A';
  if v_n is distinct from (v_num_a + 1) then
    v_fail := v_fail || format('insert earlier expected A=%s got %s; ', v_num_a + 1, v_n);
  else
    raise notice 'PASS insert earlier renumbers later';
  end if;

  update public.lessons set lesson_date = date '2026-11-08'
  where topic = '[ДЕМО] T-092 A';
  select continuous_number into v_num
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 B';
  select continuous_number into v_n
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 A';
  if v_n is null or v_num is null or v_n <= v_num then
    v_fail := v_fail || format('date move A should be after B, got B=%s A=%s; ', v_num, v_n);
  else
    raise notice 'PASS date move renumbers';
  end if;

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values
    (v_journal, date '2026-11-10', 8, 'planned', 'regular', '[ДЕМО] T-092 slot8'),
    (v_journal, date '2026-11-10', 10, 'planned', 'regular', '[ДЕМО] T-092 slot10');
  select continuous_number into v_num_a
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 slot8';
  select continuous_number into v_num_b
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 slot10';
  if v_num_a is null or v_num_b is distinct from (v_num_a + 1) then
    v_fail := v_fail || format('same-day slots expected consecutive got %s/%s; ', v_num_a, v_num_b);
  else
    raise notice 'PASS same-day slot order';
  end if;

  delete from public.lessons where topic = '[ДЕМО] T-092 slot8';
  select continuous_number into v_n
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 slot10';
  if v_n is distinct from v_num_a then
    v_fail := v_fail || format('delete should close gap expected %s got %s; ', v_num_a, v_n);
  else
    raise notice 'PASS delete closes gap';
  end if;

  select continuous_number into v_num_a
  from public.get_journal_sequence(v_journal, v_term)
  where topic = '[ДЕМО] T-092 B';

  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values
    (v_journal, date '2026-11-05', 8, 'planned', 'extra', '[ДЕМО] T-092 extra'),
    (v_journal, date '2026-11-05', 10, 'planned', 'substitution', '[ДЕМО] T-092 sub'),
    (v_journal, date '2026-11-09', 9, 'cancelled', 'regular', '[ДЕМО] T-092 cancel'),
    (v_journal, date '2026-11-09', 10, 'replaced', 'regular', '[ДЕМО] T-092 replace');

  select continuous_number into v_num from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 extra';
  if v_num is not null then v_fail := v_fail || format('extra must be NULL got %s; ', v_num); end if;
  select continuous_number into v_num from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 sub';
  if v_num is not null then v_fail := v_fail || format('substitution must be NULL got %s; ', v_num); end if;
  select continuous_number into v_num from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 cancel';
  if v_num is not null then v_fail := v_fail || format('cancelled must be NULL got %s; ', v_num); end if;
  select continuous_number into v_num from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 replace';
  if v_num is not null then v_fail := v_fail || format('replaced must be NULL got %s; ', v_num); end if;

  select continuous_number into v_n from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 B';
  if v_n is distinct from v_num_a then
    v_fail := v_fail || format('extra/cancel must not shift B %s→%s; ', v_num_a, v_n);
  else
    raise notice 'PASS extra/sub/cancel/replace NULL and no shift';
  end if;

  select continuous_number into v_num_a from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 B';
  select continuous_number into v_num from public.v_lesson_numbers n join public.lessons l on l.id = n.lesson_id where l.topic = '[ДЕМО] T-092 B';
  if v_num is distinct from v_num_a then v_fail := v_fail || format('v_lesson_numbers mismatch seq=%s view=%s; ', v_num_a, v_num); end if;
  select lesson_continuous_number, lesson_kind into v_n, v_kind from public.v_lesson_window where topic = '[ДЕМО] T-092 B' limit 1;
  if v_n is distinct from v_num_a or v_kind is distinct from 'regular'::public.lesson_kind then
    v_fail := v_fail || format('v_lesson_window num/kind got %s/%s; ', v_n, v_kind);
  end if;
  select continuous_number into v_num from public.get_day_schedule(date '2026-11-06', null) where lesson_topic = '[ДЕМО] T-092 B';
  if v_num is distinct from v_num_a then v_fail := v_fail || format('day_schedule mismatch %s vs %s; ', v_num, v_num_a); end if;
  select continuous_number into v_num from public.get_week_schedule(date '2026-11-02', null) where lesson_topic = '[ДЕМО] T-092 B';
  if v_num is distinct from v_num_a then
    v_fail := v_fail || format('week_schedule mismatch %s vs %s; ', v_num, v_num_a);
  else
    raise notice 'PASS same number on sequence/view/window/day/week = %', v_num_a;
  end if;

  select lesson_continuous_number, lesson_kind into v_n, v_kind from public.v_lesson_window where topic = '[ДЕМО] T-092 extra' limit 1;
  if v_n is not null or v_kind is distinct from 'extra'::public.lesson_kind then
    v_fail := v_fail || format('window extra expected NULL/extra got %s/%s; ', v_n, v_kind);
  end if;

  select t.id into v_term2 from public.terms t where t.starts_on > (select ends_on from public.terms where id = v_term) order by t.starts_on limit 1;
  if v_term2 is null then
    insert into public.terms (school_year, number, name, starts_on, ends_on)
    values (2027, 2, '[ДЕМО] T-092 term2', date '2027-01-10', date '2027-01-31')
    returning id into v_term2;
    insert into public.bell_slots (term_id, slot_number, starts_at, ends_at)
    select v_term2, s, time '08:00' + (s - 1) * interval '45 minutes', time '08:45' + (s - 1) * interval '45 minutes'
    from generate_series(1, 10) s on conflict do nothing;
  end if;

  select coalesce(max(continuous_number), 0) into v_max1 from public.get_journal_sequence(v_journal, v_term) where continuous_number is not null;
  insert into public.lessons (journal_id, lesson_date, lesson_number, status, kind, topic)
  values (v_journal, date '2027-01-12', 3, 'planned', 'regular', '[ДЕМО] T-092 term2 first');
  select continuous_number into v_min2 from public.get_journal_sequence(v_journal, v_term2) where topic = '[ДЕМО] T-092 term2 first';
  if v_min2 is distinct from (v_max1 + 1) then
    v_fail := v_fail || format('term2 should continue at %s got %s; ', v_max1 + 1, v_min2);
  else
    raise notice 'PASS whole-year: term2 starts at %', v_min2;
  end if;

  select continuous_number into v_n from public.get_journal_sequence(v_journal, null) where topic = '[ДЕМО] T-092 term2 first';
  if v_n is distinct from v_min2 then v_fail := v_fail || format('NULL term filter mismatch %s vs %s; ', v_n, v_min2); end if;
  select count(*) into v_n from public.get_journal_sequence(v_journal, v_term) where topic = '[ДЕМО] T-092 term2 first';
  if v_n <> 0 then v_fail := v_fail || 'term1 filter leaked term2 lesson; '; else raise notice 'PASS p_term_id filters rows without changing numbers'; end if;

  begin
    set local role anon;
    begin
      perform count(*) from public.v_lesson_numbers;
      v_fail := v_fail || 'anon select v_lesson_numbers ok; ';
    exception when sqlstate '42501' then raise notice 'PASS anon denied v_lesson_numbers';
    when others then v_fail := v_fail || format('anon numbers unexpected %s; ', sqlstate);
    end;
    begin
      perform * from public.get_journal_sequence(v_journal, v_term);
      v_fail := v_fail || 'anon get_journal_sequence ok; ';
    exception when sqlstate '42501' then raise notice 'PASS anon denied get_journal_sequence';
    when others then if sqlstate <> '42501' then v_fail := v_fail || format('anon sequence unexpected %s; ', sqlstate); end if;
    end;
  exception when others then v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  delete from public.lessons where topic like '[ДЕМО] T-092 ACC%';
  delete from public.schedule_entries where room = '[ДЕМО] T-092 ACC';
  delete from public.journals where id in (select j.id from public.journals j join public.subjects s on s.id = j.subject_id where s.name like '[ДЕМО] T-092 ACC%');
  delete from public.subjects where name like '[ДЕМО] T-092 ACC%';
  delete from public.terms where name like '[ДЕМО] T-092 ACC%';

  insert into public.terms (school_year, number, name, starts_on, ends_on) values
    (2028, 1, '[ДЕМО] T-092 ACC t1', date '2028-09-04', date '2028-12-22'),
    (2028, 2, '[ДЕМО] T-092 ACC t2', date '2029-01-08', date '2029-05-18');
  select id into v_term from public.terms where name = '[ДЕМО] T-092 ACC t1';
  select id into v_term2 from public.terms where name = '[ДЕМО] T-092 ACC t2';

  insert into public.bell_slots (term_id, slot_number, starts_at, ends_at)
  select v_term, s, time '08:00' + (s - 1) * interval '45 minutes', time '08:45' + (s - 1) * interval '45 minutes' from generate_series(1, 5) s on conflict do nothing;
  insert into public.bell_slots (term_id, slot_number, starts_at, ends_at)
  select v_term2, s, time '08:00' + (s - 1) * interval '45 minutes', time '08:45' + (s - 1) * interval '45 minutes' from generate_series(1, 5) s on conflict do nothing;

  insert into public.subjects (name) values ('[ДЕМО] T-092 ACC 3/w') returning id into v_subject;
  insert into public.subjects (name) values ('[ДЕМО] T-092 ACC 2/w') returning id into v_subject2;
  insert into public.subjects (name) values ('[ДЕМО] T-092 ACC 5/w') returning id into v_subject5;

  insert into public.journals (class_id, subject_id, teacher_id) values (v_class, v_subject, v_teacher) returning id into v_journal;
  insert into public.journals (class_id, subject_id, teacher_id) values (v_class, v_subject2, v_teacher) returning id into v_j2;
  insert into public.journals (class_id, subject_id, teacher_id) values (v_class, v_subject5, v_teacher) returning id into v_j5;

  insert into public.schedule_entries (journal_id, weekday, slot_number, teacher_id, valid_from, room) values
    (v_journal, 1, 2, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_journal, 3, 2, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_journal, 5, 2, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC');
  insert into public.schedule_entries (journal_id, weekday, slot_number, teacher_id, valid_from, room) values
    (v_j2, 2, 2, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_j2, 4, 2, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC');
  insert into public.schedule_entries (journal_id, weekday, slot_number, teacher_id, valid_from, room) values
    (v_j5, 1, 3, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_j5, 2, 3, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_j5, 3, 3, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_j5, 4, 3, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC'),
    (v_j5, 5, 3, v_teacher, date '2028-09-01', '[ДЕМО] T-092 ACC');

  select created, skipped_exists, skipped_calendar into v_created, v_exists, v_cal from public.generate_lessons(v_term);
  select created into v_n from public.generate_lessons(v_term2);
  raise notice 'ACC generate term1 created=% term2 created=%', v_created, v_n;

  select count(*), coalesce(max(continuous_number), 0) into v_n, v_max1 from public.get_journal_sequence(v_journal, v_term) where continuous_number is not null;
  if v_n is distinct from 48 or v_max1 is distinct from 48 then
    v_fail := v_fail || format('3/w term1 expected 48 lessons/max got count=%s max=%s; ', v_n, v_max1);
  end if;

  select count(*), coalesce(min(continuous_number), 0), coalesce(max(continuous_number), 0) into v_n, v_min2, v_max2 from public.get_journal_sequence(v_journal, v_term2) where continuous_number is not null;
  if v_n is distinct from 57 or v_min2 is distinct from 49 or v_max2 is distinct from 105 then
    v_fail := v_fail || format('3/w term2 expected 57 lessons min=49 max=105 got count=%s min=%s max=%s; ', v_n, v_min2, v_max2);
  else
    raise notice 'PASS acceptance 3/w: term1 ends 48, term2 49..105';
  end if;

  select continuous_number into v_first from public.get_journal_sequence(v_j2, v_term) where continuous_number is not null order by lesson_date, slot_number limit 1;
  if v_first is distinct from 1 then v_fail := v_fail || format('2/w first expected 1 got %s; ', v_first); end if;
  select continuous_number into v_first from public.get_journal_sequence(v_j5, v_term) where continuous_number is not null order by lesson_date, slot_number limit 1;
  if v_first is distinct from 1 then v_fail := v_fail || format('5/w first expected 1 got %s; ', v_first); else raise notice 'PASS 2/w and 5/w journals count independently from 1'; end if;

  select count(*) into v_n from public.get_journal_sequence(v_j2, v_term) where continuous_number is not null;
  if v_n is distinct from 32 then v_fail := v_fail || format('2/w term1 expected 32 got %s; ', v_n); end if;
  select count(*) into v_n from public.get_journal_sequence(v_j5, v_term) where continuous_number is not null;
  if v_n is distinct from 80 then v_fail := v_fail || format('5/w term1 expected 80 got %s; ', v_n); end if;

  delete from public.lessons where journal_id in (v_journal, v_j2, v_j5);
  delete from public.schedule_entries where room = '[ДЕМО] T-092 ACC';
  delete from public.journals where id in (v_journal, v_j2, v_j5);
  delete from public.subjects where name like '[ДЕМО] T-092 ACC%';
  delete from public.bell_slots where term_id in (v_term, v_term2);
  delete from public.terms where name like '[ДЕМО] T-092 ACC%';
  delete from public.lessons where topic like '[ДЕМО] T-092%';

  if v_fail <> '' then raise exception 'T-092 tests FAILED: %', v_fail; end if;
  raise notice 'T-092 tests ALL PASSED';
end $$;

rollback;
