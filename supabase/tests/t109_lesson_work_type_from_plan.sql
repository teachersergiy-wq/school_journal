-- T-109 tests: lesson_work_type inherits from plan item on get_day/week_schedule.
-- Synthetic data; begin…rollback. Prefer owner JWT via set_config.
-- Avoid 23505: pick a free (journal, date, number) inside the term, or reuse/clear one row.
-- Fixtures marked '[ДЕМО] T-109%'.

begin;

do $$
declare
  v_owner text;
  v_teacher uuid;
  v_journal uuid;
  v_term uuid;
  v_term_from date;
  v_term_to date;
  v_fail text := '';
  v_wt public.work_type;
  v_lid uuid;
  v_item uuid;
  v_slot smallint;
  v_weekday smallint;
  v_day date;
  v_orphan_day date;
  v_orphan_slot smallint := 9;
  v_week_start date;
  v_n int;
  v_d date;
  v_found boolean;
begin
  select id::text, id into v_owner, v_teacher
  from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-109: no owner profile';
  end if;

  select j.id into v_journal
  from public.journals j where j.teacher_id = v_teacher limit 1;
  select t.id, t.starts_on, t.ends_on
    into v_term, v_term_from, v_term_to
  from public.terms t
  where t.name like '[ДЕМО]%'
  order by t.starts_on
  limit 1;
  if v_journal is null or v_term is null then
    raise exception 'T-109: need journal and demo term';
  end if;

  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  select se.slot_number, se.weekday
    into v_slot, v_weekday
  from public.schedule_entries se
  where se.journal_id = v_journal
    and se.valid_from <= v_term_to
    and (se.valid_to is null or se.valid_to >= v_term_from)
  order by se.valid_from
  limit 1;

  if v_slot is null then
    v_slot := 4;
    v_weekday := 3;
  end if;

  -- Free on-schedule day inside term: schedule weekday, no lesson at (journal, day, slot)
  v_found := false;
  v_d := greatest(v_term_from, date '2026-09-01');
  while v_d <= least(v_term_to, date '2026-12-20') loop
    if extract(isodow from v_d)::int = v_weekday
       and not exists (
         select 1 from public.lessons l
         where l.journal_id = v_journal
           and l.lesson_date = v_d
           and l.lesson_number = v_slot
       )
       and not exists (select 1 from public.calendar_days c where c.day = v_d)
    then
      v_day := v_d;
      v_found := true;
      exit;
    end if;
    v_d := v_d + 1;
  end loop;

  -- Fallback: reuse existing lesson on that weekday+slot (update in this tx only)
  if not v_found then
    select l.id, l.lesson_date
      into v_lid, v_day
    from public.lessons l
    where l.journal_id = v_journal
      and l.lesson_number = v_slot
      and l.lesson_date between v_term_from and v_term_to
      and extract(isodow from l.lesson_date)::int = v_weekday
    order by l.lesson_date
    limit 1;
    if v_lid is null then
      -- Last resort: delete one conflicting seed row for a chosen day (rolled back)
      v_day := v_term_from;
      while extract(isodow from v_day)::int <> v_weekday loop
        v_day := v_day + 1;
      end loop;
      if v_day > v_term_to then
        raise exception 'T-109: cannot place schedule fixture inside term';
      end if;
      delete from public.lessons
      where journal_id = v_journal
        and lesson_date = v_day
        and lesson_number = v_slot;
    end if;
  end if;

  -- Free orphan day+slot: not matching this journal's effective schedule slot on that day
  v_found := false;
  v_d := greatest(v_term_from, date '2026-09-01');
  while v_d <= least(v_term_to, date '2026-12-20') loop
    if v_d is distinct from v_day
       and not exists (
         select 1 from public.lessons l
         where l.journal_id = v_journal
           and l.lesson_date = v_d
           and l.lesson_number = v_orphan_slot
       )
    then
      -- Prefer a day where slot 9 is not an effective schedule row for this journal
      v_orphan_day := v_d;
      v_found := true;
      exit;
    end if;
    v_d := v_d + 1;
  end loop;
  if not v_found then
    v_orphan_day := least(v_term_to, v_day + 3);
    delete from public.lessons
    where journal_id = v_journal
      and lesson_date = v_orphan_day
      and lesson_number = v_orphan_slot;
  end if;

  v_week_start := v_orphan_day - ((extract(isodow from v_orphan_day)::int) - 1);

  -- Isolated plan item (unique position; unique plan_item_id on lessons)
  delete from public.lesson_plan_items
  where journal_id = v_journal and term_id = v_term and position = 9901;

  insert into public.lesson_plan_items (journal_id, term_id, position, topic, work_type)
  values (v_journal, v_term, 9901, '[ДЕМО] T-109 plan control', 'control')
  returning id into v_item;

  -- Schedule-row lesson: insert or update
  if v_lid is null then
    insert into public.lessons (
      journal_id, lesson_date, lesson_number, status, kind, work_type, topic, plan_item_id
    ) values (
      v_journal, v_day, v_slot, 'planned', 'regular', null, null, v_item
    ) returning id into v_lid;
  else
    update public.lessons
    set status = 'planned',
        kind = 'regular',
        work_type = null,
        topic = null,
        plan_item_id = v_item,
        lesson_date = v_day,
        lesson_number = v_slot
    where id = v_lid;
  end if;

  -- 1) inherit from plan
  select g.lesson_work_type into v_wt
  from public.get_day_schedule(v_day, v_teacher) g
  where g.lesson_id = v_lid;
  if v_wt is distinct from 'control'::public.work_type then
    v_fail := v_fail || format(' inherit-from-plan got %s (day=%s slot=%s); ', v_wt, v_day, v_slot);
  end if;

  -- 2) own type wins
  update public.lessons set work_type = 'independent' where id = v_lid;
  select g.lesson_work_type into v_wt
  from public.get_day_schedule(v_day, v_teacher) g
  where g.lesson_id = v_lid;
  if v_wt is distinct from 'independent'::public.work_type then
    v_fail := v_fail || format(' own-wins got %s; ', v_wt);
  end if;

  -- 3) clear own → plan again
  update public.lessons set work_type = null where id = v_lid;
  select g.lesson_work_type into v_wt
  from public.get_day_schedule(v_day, v_teacher) g
  where g.lesson_id = v_lid;
  if v_wt is distinct from 'control'::public.work_type then
    v_fail := v_fail || format(' clear-own-restores-plan got %s; ', v_wt);
  end if;

  -- 4) neither → null (manual topic, no plan, no own work_type)
  update public.lessons
  set plan_item_id = null,
      work_type = null,
      topic = '[ДЕМО] T-109 manual'
  where id = v_lid;
  select g.lesson_work_type into v_wt
  from public.get_day_schedule(v_day, v_teacher) g
  where g.lesson_id = v_lid;
  if v_wt is not null then
    v_fail := v_fail || format(' neither-null got %s; ', v_wt);
  end if;

  -- 5) orphan outside schedule inherits from plan
  -- Move same row to free orphan key (delete any leftover on target first)
  delete from public.lessons
  where journal_id = v_journal
    and lesson_date = v_orphan_day
    and lesson_number = v_orphan_slot
    and id is distinct from v_lid;

  update public.lessons
  set lesson_date = v_orphan_day,
      lesson_number = v_orphan_slot,
      plan_item_id = v_item,
      work_type = null,
      topic = null,
      status = 'planned',
      kind = 'regular'
  where id = v_lid;

  select g.lesson_work_type into v_wt
  from public.get_day_schedule(v_orphan_day, v_teacher) g
  where g.lesson_id = v_lid
    and g.schedule_entry_id is null;
  if v_wt is distinct from 'control'::public.work_type then
    v_fail := v_fail || format(' orphan-inherit got %s (day=%s slot=%s); ', v_wt, v_orphan_day, v_orphan_slot);
  end if;

  -- 6) week schedule same value
  select count(*) into v_n
  from public.get_week_schedule(v_week_start, v_teacher) w
  where w.day = v_orphan_day
    and w.lesson_id = v_lid
    and w.lesson_work_type is not distinct from 'control'::public.work_type;
  if v_n <> 1 then
    v_fail := v_fail || format(' week-match count=%s; ', v_n);
  end if;

  if v_fail <> '' then
    raise exception 'T-109 FAIL: %', v_fail;
  end if;

  raise notice 'T-109 PASS day=% slot=% orphan_day=% orphan_slot=%', v_day, v_slot, v_orphan_day, v_orphan_slot;
end;
$$;

rollback;
