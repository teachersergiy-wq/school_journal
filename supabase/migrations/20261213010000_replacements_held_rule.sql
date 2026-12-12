-- T-094: Replacements (other_teacher_name), reports, automatic held rule (D6),
-- and D7: extra no longer takes plan topic; kind switch extra ↔ regular.
-- Rebases on T-092 (v_lesson_numbers, get_* signatures).
-- Do not apply until Claude ACCEPTED + owner signal.
-- Part 1a: column A, D7 plan change, RPCs B+C. Parts 1b and 2 follow.
-- REWORK: enforce_lesson_kind_rules does not null other_teacher_name (CHECK handles it);
-- extra_topic_required only on INSERT extra or kind change to extra.
-- REWORK B4: counting includes all regular planned with null plan_item_id
-- (even when stored topic is non-empty after extra→regular); hand topic stays in column,
-- effective_topic comes from plan. manual excludes those rows.

do $$
declare
  v_n int;
begin
  select count(*) into v_n from public.lessons where kind = 'substitution';
  if v_n > 0 then
    raise exception
      'T-094: found % substitution lesson(s); other_teacher_name NOT NULL check cannot be added safely',
      v_n;
  end if;
end $$;

alter table public.lessons
  add column if not exists other_teacher_name text;

comment on column public.lessons.other_teacher_name is
  'D6: colleague name. Required for kind=substitution; optional for status=replaced.';

alter table public.lessons drop constraint if exists lessons_other_teacher_name_len;
alter table public.lessons
  add constraint lessons_other_teacher_name_len
  check (
    other_teacher_name is null
    or char_length(btrim(other_teacher_name)) between 1 and 120
  );

alter table public.lessons drop constraint if exists lessons_other_teacher_name_ctx;
alter table public.lessons
  add constraint lessons_other_teacher_name_ctx
  check (
    other_teacher_name is null
    or kind = 'substitution'
    or status = 'replaced'
  );

alter table public.lessons drop constraint if exists lessons_substitution_requires_name;
alter table public.lessons
  add constraint lessons_substitution_requires_name
  check (
    kind is distinct from 'substitution'
    or (other_teacher_name is not null and char_length(btrim(other_teacher_name)) between 1 and 120)
  );

create or replace function public.trim_other_teacher_name()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.other_teacher_name is not null then
    new.other_teacher_name := nullif(btrim(new.other_teacher_name), '');
  end if;
  return new;
end;
$$;

drop trigger if exists lessons_trim_other_teacher_name on public.lessons;
create trigger lessons_trim_other_teacher_name
  before insert or update of other_teacher_name on public.lessons
  for each row execute function public.trim_other_teacher_name();

revoke all on function public.trim_other_teacher_name() from public, anon, authenticated;

-- D7: only regular consumes plan topics.
-- B4: regular planned without plan_item_id always enters counting (topic may still hold
-- the old hand-typed text after extra→regular); effective_topic is the plan topic.
create or replace function private.plan_assignments(
  p_journal_id uuid,
  p_term_id uuid
)
returns table (
  lesson_id uuid,
  plan_item_id uuid,
  plan_position integer,
  effective_topic text,
  item_work_type public.work_type
)
language sql
stable
security invoker
set search_path = ''
as $$
  with term as (
    select t.starts_on, t.ends_on
    from public.terms t
    where t.id = p_term_id
  ),
  used as (
    select distinct l.plan_item_id as id
    from public.lessons l
    where l.plan_item_id is not null
  ),
  free_items as (
    select
      i.id,
      i.position,
      i.topic,
      i.work_type,
      row_number() over (order by i.position) as rn
    from public.lesson_plan_items i
    where i.journal_id = p_journal_id
      and i.term_id = p_term_id
      and not exists (select 1 from used u where u.id = i.id)
  ),
  counting as (
    select
      l.id as lesson_id,
      l.topic as stored_topic,
      l.status,
      l.kind,
      l.plan_item_id as fixed_item,
      row_number() over (order by l.lesson_date, l.lesson_number) as rn
    from public.lessons l
    join term t on l.lesson_date between t.starts_on and t.ends_on
    where l.journal_id = p_journal_id
      and l.status = 'planned'
      and l.kind = 'regular'
      and l.plan_item_id is null
  ),
  assigned as (
    select
      c.lesson_id,
      f.id as plan_item_id,
      f.position as plan_position,
      f.topic as effective_topic,
      f.work_type as item_work_type
    from counting c
    left join free_items f on f.rn = c.rn
  ),
  fixed as (
    select
      l.id as lesson_id,
      l.plan_item_id,
      i.position as plan_position,
      coalesce(nullif(btrim(l.topic), ''), i.topic) as effective_topic,
      coalesce(l.work_type, i.work_type) as item_work_type
    from public.lessons l
    join term t on l.lesson_date between t.starts_on and t.ends_on
    left join public.lesson_plan_items i on i.id = l.plan_item_id
    where l.journal_id = p_journal_id
      and l.plan_item_id is not null
  ),
  -- Hand-typed topics that are NOT regular planned (extra, substitution, cancelled, …).
  -- Regular planned with a leftover stored topic belong in counting, not here.
  manual as (
    select
      l.id as lesson_id,
      null::uuid as plan_item_id,
      null::integer as plan_position,
      l.topic as effective_topic,
      l.work_type as item_work_type
    from public.lessons l
    join term t on l.lesson_date between t.starts_on and t.ends_on
    where l.journal_id = p_journal_id
      and l.plan_item_id is null
      and l.topic is not null
      and btrim(l.topic) <> ''
      and not (l.status = 'planned' and l.kind = 'regular')
  ),
  other as (
    select
      l.id as lesson_id,
      null::uuid as plan_item_id,
      null::integer as plan_position,
      l.topic as effective_topic,
      l.work_type as item_work_type
    from public.lessons l
    join term t on l.lesson_date between t.starts_on and t.ends_on
    where l.journal_id = p_journal_id
      and l.plan_item_id is null
      and (l.topic is null or btrim(l.topic) = '')
      and not (
        l.status = 'planned'
        and l.kind = 'regular'
      )
  )
  select * from assigned
  union all select * from fixed
  union all select * from manual
  union all select * from other;
$$;

revoke all on function private.plan_assignments(uuid, uuid) from public, anon, authenticated;
grant execute on function private.plan_assignments(uuid, uuid) to authenticated;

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
  v_topic text;
  v_item uuid;
  v_work public.work_type;
  v_kind public.lesson_kind;
begin
  select l.status, l.journal_id, l.lesson_date, l.topic, l.kind, l.work_type
    into v_status, v_journal, v_date, v_topic, v_kind, v_work
  from public.lessons l
  where l.id = p_lesson_id;

  if v_journal is null then
    raise exception 'mark_lesson_held: lesson % not found or not visible', p_lesson_id;
  end if;

  if v_status = 'held' then
    return;
  end if;

  select t.id into v_term
  from public.terms t
  where v_date between t.starts_on and t.ends_on
  order by t.starts_on
  limit 1;

  -- Regular planned always takes plan assignment (D7 §I.1), even if stored topic
  -- still holds a previous hand-typed extra topic.
  if v_term is not null
     and v_status = 'planned'
     and v_kind = 'regular'
  then
    select pa.plan_item_id, pa.effective_topic, pa.item_work_type
      into v_item, v_topic, v_work
    from private.plan_assignments(v_journal, v_term) pa
    where pa.lesson_id = p_lesson_id;
  end if;

  update public.lessons l
  set
    status = 'held',
    -- Prefer plan topic when we just assigned one (topic that was shown);
    -- otherwise keep non-empty stored topic.
    topic = coalesce(v_topic, nullif(btrim(l.topic), ''), l.topic),
    plan_item_id = coalesce(l.plan_item_id, v_item),
    work_type = coalesce(l.work_type, v_work)
  where l.id = p_lesson_id;
end;
$$;

revoke all on function public.mark_lesson_held(uuid) from public, anon;
grant execute on function public.mark_lesson_held(uuid) to authenticated;

comment on function public.mark_lesson_held(uuid) is
  'Set held; fix topic/plan_item/work_type from plan for regular planned (D7).';

-- Kind rules: do NOT silently clear other_teacher_name (that would hide CHECK violations).
-- extra_topic_required only when inserting extra or changing kind to extra.
create or replace function public.enforce_lesson_kind_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.kind is distinct from new.kind
     and (old.kind = 'substitution' or new.kind = 'substitution')
  then
    raise exception 'kind_not_switchable: substitution cannot change kind'
      using errcode = 'P0001';
  end if;

  if new.kind = 'extra'
     and (new.topic is null or btrim(new.topic) = '')
     and (
       tg_op = 'INSERT'
       or old.kind is distinct from 'extra'
     )
  then
    raise exception 'extra_topic_required: extra lesson must have a typed topic'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists lessons_enforce_kind_rules on public.lessons;
create trigger lessons_enforce_kind_rules
  before insert or update of kind, topic, status, other_teacher_name on public.lessons
  for each row execute function public.enforce_lesson_kind_rules();

revoke all on function public.enforce_lesson_kind_rules() from public, anon, authenticated;

create or replace function public.add_substitution_lesson(
  p_class_id uuid,
  p_subject_id uuid,
  p_date date,
  p_slot smallint,
  p_topic text,
  p_other_teacher_name text,
  p_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_journal uuid;
  v_lid uuid;
  v_name text := nullif(btrim(coalesce(p_other_teacher_name, '')), '');
begin
  if v_uid is null then
    raise exception 'journal_not_allowed: not authenticated';
  end if;
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'add_substitution_lesson: other_teacher_name required (1–120 chars)';
  end if;
  if p_slot is null or p_slot < 1 or p_slot > 10 then
    raise exception 'add_substitution_lesson: slot must be 1–10';
  end if;

  select j.id into v_journal
  from public.journals j
  where j.class_id = p_class_id
    and j.subject_id = p_subject_id
    and j.teacher_id = v_uid
  limit 1;

  if v_journal is null then
    begin
      insert into public.journals (class_id, subject_id, teacher_id)
      values (p_class_id, p_subject_id, v_uid)
      returning id into v_journal;
    exception
      when insufficient_privilege then
        raise exception 'journal_not_allowed: cannot create journal for class/subject';
      when others then
        if sqlerrm ilike '%policy%' or sqlstate = '42501' then
          raise exception 'journal_not_allowed: cannot create journal for class/subject';
        end if;
        raise;
    end;
  end if;

  insert into public.lessons (
    journal_id, lesson_date, lesson_number, status, kind, topic, other_teacher_name, note
  ) values (
    v_journal, p_date, p_slot, 'planned', 'substitution',
    nullif(btrim(coalesce(p_topic, '')), ''),
    v_name,
    nullif(btrim(coalesce(p_note, '')), '')
  )
  returning id into v_lid;

  return v_lid;
end;
$$;

revoke all on function public.add_substitution_lesson(uuid, uuid, date, smallint, text, text, text) from public, anon;
grant execute on function public.add_substitution_lesson(uuid, uuid, date, smallint, text, text, text) to authenticated;

comment on function public.add_substitution_lesson(uuid, uuid, date, smallint, text, text, text) is
  'D6: insert substitution lesson in caller journal (create journal if allowed). Unnumbered.';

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
      note = case when p_note is null then note else nullif(btrim(p_note), '') end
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
    note = case when p_note is null then note else nullif(btrim(p_note), '') end
  where id = p_lesson_id;
end;
$$;

revoke all on function public.set_lesson_replaced(uuid, text, text) from public, anon;
grant execute on function public.set_lesson_replaced(uuid, text, text) to authenticated;

comment on function public.set_lesson_replaced(uuid, text, text) is
  'D6: mark regular lesson replaced; optional colleague name. Idempotent name/note update.';
