-- T-078 part 4: generate_lessons + status_from_override (REWORK 6).
-- Apply after 90001–90003. Do not apply to live without ACCEPTED + owner signal.

alter table public.lessons
  add column if not exists status_from_override boolean not null default false;

comment on column public.lessons.status_from_override is
  'T-078 technical: true when cancelled/replaced was set by generate_lessons from a day_override; cleared on manual status change. Not for app UI.';

create or replace function private.clear_status_from_override_on_manual()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_setting('app.sj_generate_lessons', true) = '1' then
    return new;
  end if;
  if new.status is distinct from old.status then
    new.status_from_override := false;
  end if;
  return new;
end;
$$;

revoke all on function private.clear_status_from_override_on_manual()
  from public, anon, authenticated;

drop trigger if exists lessons_clear_status_from_override on public.lessons;
create trigger lessons_clear_status_from_override
  before update of status on public.lessons
  for each row
  execute function private.clear_status_from_override_on_manual();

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

  -- Lessons already counted in kept_with_data / removed (avoid double count)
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
        or exists (select 1 from public.assessments a where a.lesson_id = v_existing);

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

      -- Manual cancelled/replaced: never change under any override state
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
            -- REWORK 5: name-only change on override-sourced replaced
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

  -- Override deleted / slot gone: override-sourced cancelled/replaced not in expected.
  -- REWORK 6: marks OR topic OR plan_item_id → keep as planned (clear flag/name),
  -- count kept_with_data once; else remove. Preview counts match real.
  for r in
    select l.id, l.journal_id, l.status, l.status_from_override,
           l.topic, l.plan_item_id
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
      or (r.topic is not null and btrim(r.topic) <> '')
      or r.plan_item_id is not null;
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

  -- Remove bare planned regular no longer expected
  for r in
    select l.id, l.journal_id, l.lesson_date, l.lesson_number, l.status, l.kind,
           l.topic, l.plan_item_id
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
      or (r.topic is not null and btrim(r.topic) <> '')
      or r.plan_item_id is not null;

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

  -- Other lessons not in expected and not yet counted (held, extra, manual cancelled, etc.)
  for r in
    select l.id, l.journal_id, l.status, l.kind, l.topic, l.plan_item_id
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
      or (r.topic is not null and btrim(r.topic) <> '')
      or r.plan_item_id is not null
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

  -- REWORK 5: always clear generation flag before returning (same transaction)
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

drop function if exists public.generate_lessons(uuid);

create or replace function public.generate_lessons(p_term_id uuid)
returns table (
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
begin
  return query
  select
    coalesce(sum(c.created), 0)::int,
    coalesce(sum(c.skipped_exists), 0)::int,
    coalesce(sum(c.skipped_calendar), 0)::int,
    coalesce(sum(c.removed), 0)::int,
    coalesce(sum(c.kept_with_data), 0)::int
  from private.generate_lessons_core(p_term_id, false) c;
end;
$$;

revoke all on function public.generate_lessons(uuid) from public, anon;
grant execute on function public.generate_lessons(uuid) to authenticated;

comment on function public.generate_lessons(uuid) is
  'T-078: create/update/remove lessons from effective schedule; returns aggregates including removed and kept_with_data.';

create or replace function public.generate_lessons_preview(p_term_id uuid)
returns table (
  journal_id uuid,
  class_grade smallint,
  class_letter text,
  subject_name text,
  to_create integer,
  already_exist integer,
  skipped_calendar integer,
  to_remove integer,
  kept_with_data integer
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return query
  select
    c.journal_id,
    c.class_grade,
    c.class_letter,
    c.subject_name,
    c.created,
    c.skipped_exists,
    c.skipped_calendar,
    c.removed,
    c.kept_with_data
  from private.generate_lessons_core(p_term_id, true) c;
end;
$$;

revoke all on function public.generate_lessons_preview(uuid) from public, anon;
grant execute on function public.generate_lessons_preview(uuid) to authenticated;

comment on function public.generate_lessons_preview(uuid) is
  'T-078: dry-run of generate_lessons per journal (shared core). Writes nothing.';

create or replace function public.set_lesson_replaced(
  p_lesson_id uuid,
  p_other_teacher_name text default null,
  p_note text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_kind public.lesson_kind;
  v_status public.lesson_status;
  v_name text := nullif(btrim(coalesce(p_other_teacher_name, '')), '');
begin
  select l.kind, l.status into v_kind, v_status
  from public.lessons l
  where l.id = p_lesson_id;

  if v_kind is null then
    raise exception 'set_lesson_replaced: lesson % not found or not visible', p_lesson_id;
  end if;

  if v_kind is distinct from 'regular' and v_status is distinct from 'replaced' then
    raise exception 'lesson_not_replaceable: only regular lessons can be marked replaced'
      using errcode = 'P0001';
  end if;

  if v_status = 'replaced' then
    update public.lessons
    set
      other_teacher_name = coalesce(v_name, other_teacher_name),
      note = case when p_note is null then note else nullif(btrim(p_note), '') end,
      status_from_override = false
    where id = p_lesson_id;
    return;
  end if;

  if v_kind is distinct from 'regular' then
    raise exception 'lesson_not_replaceable: only regular lessons can be marked replaced'
      using errcode = 'P0001';
  end if;

  update public.lessons
  set
    status = 'replaced',
    other_teacher_name = v_name,
    note = case when p_note is null then note else nullif(btrim(p_note), '') end,
    status_from_override = false
  where id = p_lesson_id;
end;
$$;

revoke all on function public.set_lesson_replaced(uuid, text, text) from public, anon;
grant execute on function public.set_lesson_replaced(uuid, text, text) to authenticated;

comment on function public.set_lesson_replaced(uuid, text, text) is
  'D6: mark regular lesson replaced; clears status_from_override (manual).';
