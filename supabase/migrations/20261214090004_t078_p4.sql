-- T-078 part 4: continues previous parts. Apply in timestamp order.
-- REWORK 2: status planned/cancelled/replaced is auto-aligned only when the
-- effective row comes from a day_override. Manual cancelled/replaced without
-- an override are left unchanged (card T-078 E.1/E.3; no provenance column).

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
  v_status public.lesson_status;
  v_kind public.lesson_kind;
  v_want_status public.lesson_status;
begin
  select t.starts_on, t.ends_on into v_starts, v_ends
  from public.terms t where t.id = p_term_id;
  if v_starts is null then
    raise exception 'generate_lessons: term % not found or not visible', p_term_id;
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
    select l.id, l.status, l.kind into v_existing, v_status, v_kind
    from public.lessons l
    where l.journal_id = r.journal_id
      and l.lesson_date = r.lesson_date
      and l.lesson_number = r.slot_number;

    if v_existing is not null then
      insert into _gl_counts (journal_id, skipped_exists)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set skipped_exists = _gl_counts.skipped_exists + 1;

      -- Align status only under an active day_override. Manual cancelled/replaced
      -- on a standard day are not rewritten to planned (REWORK 2).
      if not p_dry_run
         and r.from_override
         and v_kind = 'regular'
         and v_status in ('planned', 'cancelled', 'replaced')
         and r.want_status in ('cancelled', 'replaced', 'planned')
         and v_status is distinct from r.want_status
      then
        update public.lessons
        set
          status = r.want_status,
          other_teacher_name = case
            when r.want_status = 'replaced' then r.other_teacher_name
            when r.want_status = 'planned' then null
            else other_teacher_name
          end
        where id = v_existing
          and kind = 'regular'
          and status in ('planned', 'cancelled', 'replaced');
      end if;
    else
      insert into _gl_counts (journal_id, created)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set created = _gl_counts.created + 1;
      if not p_dry_run then
        insert into public.lessons (
          journal_id, lesson_date, lesson_number, status, kind, other_teacher_name
        ) values (
          r.journal_id, r.lesson_date, r.slot_number, r.want_status, 'regular',
          case when r.want_status = 'replaced' then r.other_teacher_name else null end
        );
      end if;
    end if;
  end loop;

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
    else
      insert into _gl_counts (journal_id, removed)
      values (r.journal_id, 1)
      on conflict (journal_id) do update
        set removed = _gl_counts.removed + 1;
      if not p_dry_run then
        delete from public.lessons where id = r.id and status = 'planned' and kind = 'regular';
      end if;
    end if;
  end loop;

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
    end if;
  end loop;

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
