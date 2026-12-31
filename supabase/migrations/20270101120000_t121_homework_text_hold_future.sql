-- T-121: lessons.homework_text; no holding of future lessons (D18).
-- Do not apply to live until Claude review + owner «зливай».

-- ---------------------------------------------------------------------------
-- 1. Column homework_text on lessons
-- ---------------------------------------------------------------------------
alter table public.lessons
  add column if not exists homework_text text;

comment on column public.lessons.homework_text is
  'T-121 / D18: text of homework assigned at this lesson (teacher-authored). Not student completion (see lesson_records.homework). Max 500 chars after trim.';

alter table public.lessons drop constraint if exists lessons_homework_text_len;
alter table public.lessons
  add constraint lessons_homework_text_len
  check (
    homework_text is null
    or char_length(btrim(homework_text)) between 1 and 500
  );

-- Trim empty → null on write
create or replace function public.trim_homework_text()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.homework_text is not null then
    new.homework_text := nullif(btrim(new.homework_text), '');
  end if;
  return new;
end;
$$;

drop trigger if exists lessons_trim_homework_text on public.lessons;
create trigger lessons_trim_homework_text
  before insert or update of homework_text on public.lessons
  for each row execute function public.trim_homework_text();

revoke all on function public.trim_homework_text() from public, anon, authenticated;

-- RLS: existing policies on lessons already cover the new column for authenticated
-- owners/teachers; anon has no policies → no access. No change required.

-- ---------------------------------------------------------------------------
-- 2. generate_lessons_core: non-empty homework_text counts as data
--    (does not make the lesson held by itself)
-- ---------------------------------------------------------------------------
create or replace function private.generate_lessons_core(
  p_term_id uuid,
  p_dry_run boolean
)
returns table (
  journal_id uuid,
  class_grade smallint,
  class_letter text,
  subject_name text,
  created integer,
  skipped_exists integer,
  skipped_calendar integer,
  removed integer,
  kept_with_data integer
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_starts date;
  v_ends date;
  r record;
  v_d date;
  v_existing uuid;
  v_has_data boolean;
  v_has_marks boolean;
  v_status public.lesson_status;
  v_kind public.lesson_kind;
  v_from_ov boolean;
  v_want_status public.lesson_status;
  v_cur_name text;
begin
  select t.starts_on, t.ends_on into v_starts, v_ends
  from public.terms t where t.id = p_term_id;
  if v_starts is null then
    raise exception 'generate_lessons: term % not found or not visible', p_term_id;
  end if;

  if not p_dry_run then
    perform set_config('app.sj_generate_lessons', '1', true);
  end if;

  create temporary table if not exists _gl_counts (
    journal_id uuid primary key,
    created int not null default 0,
    skipped_exists int not null default 0,
    skipped_calendar int not null default 0,
    removed int not null default 0,
    kept_with_data int not null default 0
  ) on commit drop;
  truncate _gl_counts;

  create temporary table if not exists _gl_expected (
    journal_id uuid not null,
    lesson_date date not null,
    slot_number smallint not null,
    want_status public.lesson_status not null,
    other_teacher_name text,
    from_override boolean not null default false,
    primary key (journal_id, lesson_date, slot_number)
  ) on commit drop;
  truncate _gl_expected;

  create temporary table if not exists _gl_counted (
    lesson_id uuid primary key
  ) on commit drop;
  truncate _gl_counted;

  v_d := v_starts;
  while v_d <= v_ends loop
    if exists (select 1 from public.calendar_days c where c.day = v_d) then
      for r in
        select distinct se.journal_id
        from public.schedule_entries se
        where se.weekday = extract(isodow from v_d)::int
          and se.valid_from <= v_d
          and (se.valid_to is null or se.valid_to >= v_d)
      loop
        insert into _gl_counts (journal_id, skipped_calendar)
        values (r.journal_id, 1)
        on conflict (journal_id) do update
          set skipped_calendar = _gl_counts.skipped_calendar + 1;
      end loop;
    else
      for r in
        select
          e.journal_id,
          e.slot_number,
          e.override_state,
          e.other_teacher_name,
          (e.override_entry_id is not null) as from_override
        from private.effective_schedule_entries(v_d, null) e
      loop
        v_want_status := case
          when r.override_state is null or r.override_state = 'normal' then 'planned'::public.lesson_status
          when r.override_state = 'cancelled' then 'cancelled'::public.lesson_status
          when r.override_state = 'replaced' then 'replaced'::public.lesson_status
          else 'planned'::public.lesson_status
        end;
        insert into _gl_expected (
          journal_id, lesson_date, slot_number, want_status, other_teacher_name, from_override
        )
        values (
          r.journal_id, v_d, r.slot_number, v_want_status, r.other_teacher_name, r.from_override
        )
        on conflict do nothing;
        insert into _gl_counts (journal_id) values (r.journal_id)
        on conflict do nothing;
      end loop;
    end if;
    v_d := v_d + 1;
  end loop;

  for r in select * from _gl_expected loop
    select l.id, l.status, l.kind, l.status_from_override, l.other_teacher_name
      into v_existing, v_status, v_kind, v_from_ov, v_cur_name
    from public.lessons l
    where l.journal_id = r.journal_id
      and l.lesson_date = r.lesson_date
      and l.lesson_number = r.slot_number;

    if v_existing is not null then
      insert into _gl_counts (journal_id, skipped_exists)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set skipped_exists = _gl_counts.skipped_exists + 1;

      if v_kind is distinct from 'regular' then
        continue;
      end if;
      if v_status not in ('planned', 'cancelled', 'replaced') then
        continue;
      end if;

      v_has_marks :=
        exists (select 1 from public.lesson_records lr where lr.lesson_id = v_existing)
        or exists (select 1 from public.assessments a where a.lesson_id = v_existing)
        or exists (select 1 from public.topic_marks tm where tm.lesson_id = v_existing);

      if v_has_marks then
        if v_status is distinct from r.want_status then
          insert into _gl_counts (journal_id, kept_with_data)
          values (r.journal_id, 1)
          on conflict (journal_id) do update
            set kept_with_data = _gl_counts.kept_with_data + 1;
          insert into _gl_counted (lesson_id) values (v_existing)
          on conflict do nothing;
        end if;
        continue;
      end if;

      if not coalesce(v_from_ov, false)
         and v_status in ('cancelled', 'replaced')
      then
        continue;
      end if;

      if not p_dry_run then
        if r.from_override then
          if r.want_status in ('cancelled', 'replaced')
             and v_status is distinct from r.want_status
          then
            update public.lessons
            set
              status = r.want_status,
              status_from_override = true,
              other_teacher_name = case
                when r.want_status = 'replaced' then r.other_teacher_name
                else null
              end
            where id = v_existing;
          elsif r.want_status in ('cancelled', 'replaced')
                and v_status = r.want_status
                and v_from_ov
                and r.want_status = 'replaced'
                and v_cur_name is distinct from r.other_teacher_name
          then
            update public.lessons
            set other_teacher_name = r.other_teacher_name
            where id = v_existing;
          elsif r.want_status = 'planned'
                and v_from_ov
                and v_status in ('cancelled', 'replaced')
          then
            update public.lessons
            set status = 'planned', status_from_override = false, other_teacher_name = null
            where id = v_existing;
          end if;
        else
          if v_from_ov and v_status in ('cancelled', 'replaced') then
            update public.lessons
            set status = 'planned', status_from_override = false, other_teacher_name = null
            where id = v_existing;
          end if;
        end if;
      end if;
    else
      insert into _gl_counts (journal_id, created)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set created = _gl_counts.created + 1;
      if not p_dry_run then
        insert into public.lessons (
          journal_id, lesson_date, lesson_number, status, kind,
          other_teacher_name, status_from_override
        ) values (
          r.journal_id, r.lesson_date, r.slot_number, r.want_status, 'regular',
          case when r.want_status = 'replaced' then r.other_teacher_name else null end,
          (r.want_status in ('cancelled', 'replaced') and r.from_override)
        );
      end if;
    end if;
  end loop;

  for r in
    select l.id, l.journal_id, l.status, l.status_from_override,
           l.topic, l.plan_item_id, l.homework_text
    from public.lessons l
    where l.lesson_date between v_starts and v_ends
      and l.kind = 'regular'
      and l.status_from_override
      and l.status in ('cancelled', 'replaced')
      and not exists (
        select 1 from _gl_expected e
        where e.journal_id = l.journal_id
          and e.lesson_date = l.lesson_date
          and e.slot_number = l.lesson_number
      )
  loop
    v_has_data :=
      exists (select 1 from public.lesson_records lr where lr.lesson_id = r.id)
      or exists (select 1 from public.assessments a where a.lesson_id = r.id)
      or exists (select 1 from public.topic_marks tm where tm.lesson_id = r.id)
      or (r.topic is not null and btrim(r.topic) <> '')
      or r.plan_item_id is not null
      or (r.homework_text is not null and btrim(r.homework_text) <> '');
    if v_has_data then
      insert into _gl_counts (journal_id, kept_with_data)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set kept_with_data = _gl_counts.kept_with_data + 1;
      insert into _gl_counted (lesson_id) values (r.id)
      on conflict do nothing;
      if not p_dry_run then
        update public.lessons
        set status = 'planned',
            status_from_override = false,
            other_teacher_name = null
        where id = r.id;
      end if;
    else
      insert into _gl_counts (journal_id, removed)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set removed = _gl_counts.removed + 1;
      insert into _gl_counted (lesson_id) values (r.id)
      on conflict do nothing;
      if not p_dry_run then
        delete from public.lessons where id = r.id;
      end if;
    end if;
  end loop;

  for r in
    select l.id, l.journal_id, l.lesson_date, l.lesson_number, l.status, l.kind,
           l.topic, l.plan_item_id, l.homework_text
    from public.lessons l
    where l.lesson_date between v_starts and v_ends
      and l.kind = 'regular'
      and l.status = 'planned'
      and not exists (
        select 1 from _gl_expected e
        where e.journal_id = l.journal_id
          and e.lesson_date = l.lesson_date
          and e.slot_number = l.lesson_number
      )
      and not exists (select 1 from _gl_counted c where c.lesson_id = l.id)
  loop
    v_has_data :=
      exists (select 1 from public.lesson_records lr where lr.lesson_id = r.id)
      or exists (select 1 from public.assessments a where a.lesson_id = r.id)
      or exists (select 1 from public.topic_marks tm where tm.lesson_id = r.id)
      or (r.topic is not null and btrim(r.topic) <> '')
      or r.plan_item_id is not null
      or (r.homework_text is not null and btrim(r.homework_text) <> '');

    if v_has_data then
      insert into _gl_counts (journal_id, kept_with_data)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set kept_with_data = _gl_counts.kept_with_data + 1;
      insert into _gl_counted (lesson_id) values (r.id)
      on conflict do nothing;
    else
      insert into _gl_counts (journal_id, removed)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set removed = _gl_counts.removed + 1;
      insert into _gl_counted (lesson_id) values (r.id)
      on conflict do nothing;
      if not p_dry_run then
        delete from public.lessons where id = r.id and status = 'planned' and kind = 'regular';
      end if;
    end if;
  end loop;

  for r in
    select l.id, l.journal_id, l.status, l.kind, l.topic, l.plan_item_id, l.homework_text
    from public.lessons l
    where l.lesson_date between v_starts and v_ends
      and not exists (
        select 1 from _gl_expected e
        where e.journal_id = l.journal_id
          and e.lesson_date = l.lesson_date
          and e.slot_number = l.lesson_number
      )
      and not exists (select 1 from _gl_counted c where c.lesson_id = l.id)
      and not (l.kind = 'regular' and l.status = 'planned')
  loop
    v_has_data :=
      r.status = 'held'
      or exists (select 1 from public.lesson_records lr where lr.lesson_id = r.id)
      or exists (select 1 from public.assessments a where a.lesson_id = r.id)
      or exists (select 1 from public.topic_marks tm where tm.lesson_id = r.id)
      or (r.topic is not null and btrim(r.topic) <> '')
      or r.plan_item_id is not null
      or (r.homework_text is not null and btrim(r.homework_text) <> '')
      or r.kind in ('extra', 'substitution');
    if v_has_data then
      insert into _gl_counts (journal_id, kept_with_data)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set kept_with_data = _gl_counts.kept_with_data + 1;
      insert into _gl_counted (lesson_id) values (r.id)
      on conflict do nothing;
    end if;
  end loop;

  perform set_config('app.sj_generate_lessons', '0', true);

  return query
  select
    c.journal_id,
    cl.grade,
    cl.letter,
    s.name,
    c.created,
    c.skipped_exists,
    c.skipped_calendar,
    c.removed,
    c.kept_with_data
  from _gl_counts c
  join public.journals j on j.id = c.journal_id
  join public.classes cl on cl.id = j.class_id
  join public.subjects s on s.id = j.subject_id
  order by cl.grade, cl.letter, s.name;
end;
$$;

revoke all on function private.generate_lessons_core(uuid, boolean)
  from public, anon, authenticated;
grant execute on function private.generate_lessons_core(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. mark_lesson_held: refuse future lesson dates (Europe/Kyiv)
-- ---------------------------------------------------------------------------
create or replace function public.mark_lesson_held(p_lesson_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.lesson_status;
  v_journal uuid;
  v_date date;
  v_term uuid;
  v_stored text;
  v_plan_topic text;
  v_item uuid;
  v_work public.work_type;
  v_kind public.lesson_kind;
  v_today date;
begin
  select l.status, l.journal_id, l.lesson_date, l.topic, l.kind, l.work_type
    into v_status, v_journal, v_date, v_stored, v_kind, v_work
  from public.lessons l
  where l.id = p_lesson_id;

  if v_journal is null then
    raise exception 'mark_lesson_held: lesson % not found or not visible', p_lesson_id;
  end if;

  if v_status = 'held' then
    return;
  end if;

  -- D18 / T-121: cannot mark a future lesson as held
  v_today := (private.school_now() at time zone 'Europe/Kyiv')::date;
  if v_date > v_today then
    raise exception 'lesson_hold_future: cannot hold lesson % on future date %',
      p_lesson_id, v_date
      using errcode = 'P0001';
  end if;

  select t.id into v_term
  from public.terms t
  where v_date between t.starts_on and t.ends_on
  order by t.starts_on
  limit 1;

  if v_term is not null
     and v_status = 'planned'
     and v_kind = 'regular'
  then
    select pa.plan_item_id, pa.item_work_type,
           (select i.topic from public.lesson_plan_items i where i.id = pa.plan_item_id)
      into v_item, v_work, v_plan_topic
    from private.plan_assignments(v_journal, v_term) pa
    where pa.lesson_id = p_lesson_id;
  end if;

  update public.lessons l
  set
    status = 'held',
    topic = coalesce(nullif(btrim(l.topic), ''), v_plan_topic, l.topic),
    plan_item_id = coalesce(l.plan_item_id, v_item),
    work_type = coalesce(l.work_type, v_work)
  where l.id = p_lesson_id;
end;
$$;

revoke all on function public.mark_lesson_held(uuid) from public, anon;
grant execute on function public.mark_lesson_held(uuid) to authenticated;

comment on function public.mark_lesson_held(uuid) is
  'Set held; plan topic fills only empty stored topic (D8); refuse future dates (lesson_hold_future, T-121/D18).';
