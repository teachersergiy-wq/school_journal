-- T-073: lesson_plan_items, plan_item_id, topic shifting, mark_lesson_held, save_lesson_plan
-- DATA_CONTRACT v1.3 §§4.16, 10.3–10.5. Do not apply until Claude ACCEPTED + owner signal.

-- A. lesson_plan_items
create table if not exists public.lesson_plan_items (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid not null references public.journals (id) on delete cascade,
  term_id uuid not null references public.terms (id),
  position integer not null,
  topic text not null,
  work_type public.work_type,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lesson_plan_items_position_positive check (position >= 1),
  constraint lesson_plan_items_topic_nonempty check (length(btrim(topic)) > 0),
  constraint lesson_plan_items_unique_pos unique (journal_id, term_id, position)
);

create index if not exists lesson_plan_items_journal_id_idx on public.lesson_plan_items (journal_id);
create index if not exists lesson_plan_items_term_id_idx on public.lesson_plan_items (term_id);

drop trigger if exists lesson_plan_items_updated_at on public.lesson_plan_items;
create trigger lesson_plan_items_updated_at
  before update on public.lesson_plan_items
  for each row execute function public.set_updated_at();

alter table public.lesson_plan_items enable row level security;
revoke all on table public.lesson_plan_items from public, anon;
grant select, insert, update, delete on table public.lesson_plan_items to authenticated;

drop policy if exists lesson_plan_items_select on public.lesson_plan_items;
create policy lesson_plan_items_select on public.lesson_plan_items
  for select to authenticated
  using (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

drop policy if exists lesson_plan_items_insert on public.lesson_plan_items;
create policy lesson_plan_items_insert on public.lesson_plan_items
  for insert to authenticated
  with check (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

drop policy if exists lesson_plan_items_update on public.lesson_plan_items;
create policy lesson_plan_items_update on public.lesson_plan_items
  for update to authenticated
  using (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  )
  with check (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

drop policy if exists lesson_plan_items_delete on public.lesson_plan_items;
create policy lesson_plan_items_delete on public.lesson_plan_items
  for delete to authenticated
  using (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

comment on table public.lesson_plan_items is
  'Topic plan for a journal in a term; position 1..n (v1.3 §4.16).';

-- B. lessons.plan_item_id
alter table public.lessons
  add column if not exists plan_item_id uuid references public.lesson_plan_items (id) on delete set null;

create index if not exists lessons_plan_item_id_idx on public.lessons (plan_item_id);

create unique index if not exists lessons_one_plan_item
  on public.lessons (plan_item_id)
  where plan_item_id is not null;

comment on column public.lessons.plan_item_id is
  'Fixed plan item when held; at most one lesson per item. Contract §10.4: only a held lesson occupies the item.';

-- B2. Leaving held frees the plan item (decision 12 / §10.4).
-- Clear plan_item_id; clear topic / work_type only when they still match the plan item.
create or replace function public.clear_plan_on_unhold()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan_topic text;
  v_plan_work public.work_type;
begin
  if old.status = 'held'
     and new.status is distinct from 'held'
     and old.plan_item_id is not null
  then
    select i.topic, i.work_type into v_plan_topic, v_plan_work
    from public.lesson_plan_items i
    where i.id = old.plan_item_id;

    new.plan_item_id := null;

    if v_plan_topic is not null
       and new.topic is not distinct from v_plan_topic
    then
      new.topic := null;
    end if;

    -- Avoid leaving a cancelled/replaced lesson marked as control/independent
    -- solely because work_type was copied from the plan at hold time.
    if v_plan_work is not null
       and new.work_type is not distinct from v_plan_work
    then
      new.work_type := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists lessons_clear_plan_on_unhold on public.lessons;
create trigger lessons_clear_plan_on_unhold
  before update of status on public.lessons
  for each row execute function public.clear_plan_on_unhold();

revoke all on function public.clear_plan_on_unhold() from public, anon, authenticated;

comment on function public.clear_plan_on_unhold() is
  '§10.4: leaving held frees plan_item_id; clears topic/work_type only if they still equal the plan item values.';

-- Helper: computed plan assignments for journal+term (SECURITY INVOKER, private)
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
      and l.kind in ('regular', 'extra')
      and (l.topic is null or btrim(l.topic) = '')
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
        and l.kind in ('regular', 'extra')
      )
  )
  select * from assigned
  union all select * from fixed
  union all select * from manual
  union all select * from other;
$$;

revoke all on function private.plan_assignments(uuid, uuid) from public, anon, authenticated;
grant execute on function private.plan_assignments(uuid, uuid) to authenticated;

-- C+D. get_journal_sequence extended
drop function if exists public.get_journal_sequence(uuid, uuid);

create or replace function public.get_journal_sequence(
  p_journal_id uuid,
  p_term_id uuid
)
returns table (
  continuous_number integer,
  lesson_id uuid,
  lesson_date date,
  slot_number smallint,
  starts_at time,
  topic text,
  status public.lesson_status,
  kind public.lesson_kind,
  work_type public.work_type,
  effective_topic text,
  plan_item_id uuid,
  plan_position integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with term as (
    select t.starts_on, t.ends_on, t.id as term_id
    from public.terms t
    where t.id = p_term_id
  ),
  base as (
    select
      l.id,
      l.lesson_date,
      l.lesson_number,
      l.topic,
      l.status,
      l.kind,
      l.work_type,
      case
        when l.status in ('planned', 'held') then
          (sum(case when l.status in ('planned', 'held') then 1 else 0 end)
            over (
              order by l.lesson_date, l.lesson_number
              rows between unbounded preceding and current row
            ))::integer
        else null
      end as continuous_number
    from public.lessons l
    join term t on l.lesson_date between t.starts_on and t.ends_on
    where l.journal_id = p_journal_id
  ),
  pa as (
    select * from private.plan_assignments(p_journal_id, p_term_id)
  )
  select
    b.continuous_number,
    b.id,
    b.lesson_date,
    b.lesson_number,
    bs.starts_at,
    b.topic,
    b.status,
    b.kind,
    b.work_type,
    pa.effective_topic,
    pa.plan_item_id,
    pa.plan_position
  from base b
  left join term t on true
  left join public.bell_slots bs
    on bs.term_id = t.term_id and bs.slot_number = b.lesson_number
  left join pa on pa.lesson_id = b.id
  order by b.lesson_date, b.lesson_number;
$$;

revoke all on function public.get_journal_sequence(uuid, uuid) from public, anon;
grant execute on function public.get_journal_sequence(uuid, uuid) to authenticated;

comment on function public.get_journal_sequence(uuid, uuid) is
  'Journal sequence + effective_topic / plan_item from plan shift rules.';

-- E. Extend day/week schedule with effective_topic (one plan_assignments per journal/term, not per row)
drop function if exists public.get_day_schedule(date, uuid);
drop function if exists public.get_week_schedule(date, uuid);

create or replace function public.get_day_schedule(
  p_day date,
  p_teacher_id uuid default null
)
returns table (
  slot_number smallint,
  starts_at time,
  ends_at time,
  schedule_entry_id uuid,
  journal_id uuid,
  class_id uuid,
  class_grade smallint,
  class_letter text,
  subject_id uuid,
  subject_name text,
  teacher_id uuid,
  room text,
  lesson_id uuid,
  lesson_status public.lesson_status,
  lesson_kind public.lesson_kind,
  lesson_work_type public.work_type,
  continuous_number integer,
  lesson_topic text,
  effective_topic text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with day_info as (
    select
      p_day as d,
      extract(isodow from p_day)::smallint as wd,
      exists (select 1 from public.calendar_days c where c.day = p_day) as is_off
  ),
  term_for_day as (
    select t.id as term_id, t.starts_on, t.ends_on
    from public.terms t
    join day_info di on di.d between t.starts_on and t.ends_on
    order by t.starts_on
    limit 1
  ),
  bells as (
    select bs.slot_number, bs.starts_at, bs.ends_at
    from public.bell_slots bs
    join term_for_day td on td.term_id = bs.term_id
  ),
  seq as (
    select
      l.id as lesson_id,
      l.journal_id,
      l.lesson_date,
      l.lesson_number,
      l.status,
      l.kind,
      l.work_type,
      l.topic,
      case
        when l.status in ('planned', 'held') then
          (sum(case when l.status in ('planned', 'held') then 1 else 0 end)
            over (
              partition by l.journal_id
              order by l.lesson_date, l.lesson_number
              rows between unbounded preceding and current row
            ))::integer
        else null
      end as continuous_number
    from public.lessons l
    join term_for_day td on l.lesson_date between td.starts_on and td.ends_on
  ),
  journals_today as (
    select distinct se.journal_id
    from day_info di
    join public.schedule_entries se
      on se.weekday = di.wd
     and se.valid_from <= di.d
     and (se.valid_to is null or se.valid_to >= di.d)
     and (p_teacher_id is null or se.teacher_id = p_teacher_id)
  ),
  pa as (
    select a.*
    from journals_today jt
    join term_for_day td on true
    cross join lateral private.plan_assignments(jt.journal_id, td.term_id) a
  )
  select
    se.slot_number,
    b.starts_at,
    b.ends_at,
    se.id as schedule_entry_id,
    se.journal_id,
    j.class_id,
    c.grade as class_grade,
    c.letter as class_letter,
    j.subject_id,
    s.name as subject_name,
    se.teacher_id,
    se.room,
    les.lesson_id,
    les.status as lesson_status,
    les.kind as lesson_kind,
    les.work_type as lesson_work_type,
    les.continuous_number,
    les.topic as lesson_topic,
    pa.effective_topic
  from day_info di
  join term_for_day td on true
  join public.schedule_entries se
    on se.weekday = di.wd
   and se.valid_from <= di.d
   and (se.valid_to is null or se.valid_to >= di.d)
   and (p_teacher_id is null or se.teacher_id = p_teacher_id)
  join public.journals j on j.id = se.journal_id
  join public.classes c on c.id = j.class_id
  join public.subjects s on s.id = j.subject_id
  left join bells b on b.slot_number = se.slot_number
  left join seq les
    on les.journal_id = se.journal_id
   and les.lesson_date = di.d
   and les.lesson_number = se.slot_number
  left join pa on pa.lesson_id = les.lesson_id
  where not di.is_off
  order by se.slot_number;
$$;

revoke all on function public.get_day_schedule(date, uuid) from public, anon;
grant execute on function public.get_day_schedule(date, uuid) to authenticated;

comment on function public.get_day_schedule(date, uuid) is
  'Day schedule + lesson fields + effective_topic via plan_assignments once per journal.';

create or replace function public.get_week_schedule(
  p_week_start date,
  p_teacher_id uuid default null
)
returns table (
  day date,
  slot_number smallint,
  starts_at time,
  ends_at time,
  schedule_entry_id uuid,
  journal_id uuid,
  class_id uuid,
  class_grade smallint,
  class_letter text,
  subject_id uuid,
  subject_name text,
  teacher_id uuid,
  room text,
  lesson_id uuid,
  lesson_status public.lesson_status,
  lesson_kind public.lesson_kind,
  lesson_work_type public.work_type,
  continuous_number integer,
  lesson_topic text,
  effective_topic text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (p_week_start + gs.i)::date as day,
    d.slot_number,
    d.starts_at,
    d.ends_at,
    d.schedule_entry_id,
    d.journal_id,
    d.class_id,
    d.class_grade,
    d.class_letter,
    d.subject_id,
    d.subject_name,
    d.teacher_id,
    d.room,
    d.lesson_id,
    d.lesson_status,
    d.lesson_kind,
    d.lesson_work_type,
    d.continuous_number,
    d.lesson_topic,
    d.effective_topic
  from generate_series(0, 6) as gs(i)
  cross join lateral public.get_day_schedule((p_week_start + gs.i)::date, p_teacher_id) d
  order by 1, d.slot_number;
$$;

revoke all on function public.get_week_schedule(date, uuid) from public, anon;
grant execute on function public.get_week_schedule(date, uuid) to authenticated;

comment on function public.get_week_schedule(date, uuid) is
  'Seven days; includes effective_topic from get_day_schedule.';

-- F. mark_lesson_held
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
  v_manual boolean;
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

  v_manual := (v_topic is not null and btrim(v_topic) <> '');

  if v_term is not null
     and not v_manual
     and v_status = 'planned'
     and v_kind in ('regular', 'extra')
  then
    select pa.plan_item_id, pa.effective_topic, pa.item_work_type
      into v_item, v_topic, v_work
    from private.plan_assignments(v_journal, v_term) pa
    where pa.lesson_id = p_lesson_id;
  end if;

  update public.lessons l
  set
    status = 'held',
    topic = coalesce(nullif(btrim(l.topic), ''), v_topic, l.topic),
    plan_item_id = coalesce(l.plan_item_id, v_item),
    work_type = coalesce(l.work_type, v_work)
  where l.id = p_lesson_id;
end;
$$;

revoke all on function public.mark_lesson_held(uuid) from public, anon;
grant execute on function public.mark_lesson_held(uuid) to authenticated;

comment on function public.mark_lesson_held(uuid) is
  'Set held and fix topic/plan_item/work_type from computed plan when applicable.';

-- G. save_lesson_plan
create or replace function public.save_lesson_plan(
  p_journal_id uuid,
  p_term_id uuid,
  p_items jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_elem jsonb;
  v_id uuid;
  v_topic text;
  v_work text;
  v_pos int := 0;
  v_keep uuid[] := '{}';
  v_fixed uuid;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'save_lesson_plan: p_items must be a JSON array';
  end if;

  for v_fixed in
    select i.id
    from public.lesson_plan_items i
    where i.journal_id = p_journal_id
      and i.term_id = p_term_id
      and exists (
        select 1 from public.lessons l where l.plan_item_id = i.id
      )
  loop
    if not exists (
      select 1
      from jsonb_array_elements(p_items) e
      where (e->>'id')::uuid = v_fixed
    ) then
      raise exception 'plan_item_in_use: item % is fixed to a lesson and must remain in the plan', v_fixed;
    end if;
  end loop;

  update public.lesson_plan_items
  set position = position + 100000
  where journal_id = p_journal_id and term_id = p_term_id;

  for v_elem in select * from jsonb_array_elements(p_items)
  loop
    v_pos := v_pos + 1;
    v_topic := btrim(coalesce(v_elem->>'topic', ''));
    if v_topic = '' then
      raise exception 'save_lesson_plan: empty topic at position %', v_pos;
    end if;
    v_work := nullif(v_elem->>'work_type', '');
    if v_elem ? 'id' and nullif(v_elem->>'id', '') is not null then
      v_id := (v_elem->>'id')::uuid;
      update public.lesson_plan_items
      set
        position = v_pos,
        topic = v_topic,
        work_type = case
          when v_work is null then null
          else v_work::public.work_type
        end
      where id = v_id
        and journal_id = p_journal_id
        and term_id = p_term_id;
      if not found then
        raise exception 'save_lesson_plan: item % not found for this journal/term', v_id;
      end if;
      v_keep := array_append(v_keep, v_id);
    else
      insert into public.lesson_plan_items (journal_id, term_id, position, topic, work_type)
      values (
        p_journal_id,
        p_term_id,
        v_pos,
        v_topic,
        case when v_work is null then null else v_work::public.work_type end
      )
      returning id into v_id;
      v_keep := array_append(v_keep, v_id);
    end if;
  end loop;

  delete from public.lesson_plan_items i
  where i.journal_id = p_journal_id
    and i.term_id = p_term_id
    and not (i.id = any (v_keep));
end;
$$;

revoke all on function public.save_lesson_plan(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_lesson_plan(uuid, uuid, jsonb) to authenticated;

comment on function public.save_lesson_plan(uuid, uuid, jsonb) is
  'Replace plan items for journal+term; refuses to drop items fixed to lessons (plan_item_in_use).';
