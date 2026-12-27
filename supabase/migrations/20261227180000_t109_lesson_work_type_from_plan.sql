-- T-109: get_day_schedule / get_week_schedule — lesson_work_type inherits from plan item.
-- Rule matches src/data/lesson-work-type.js: own work_type wins, else plan item work_type.
-- Assignment of plan items is the same as for effective_topic (private.plan_assignments).
-- Signature, columns, grants, RLS unchanged. Forward-only.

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
  effective_topic text,
  lesson_other_teacher_name text,
  override_entry_id uuid,
  override_state public.override_state,
  override_note text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with day_info as (
    select
      p_day as d,
      exists (select 1 from public.calendar_days c where c.day = p_day) as is_off
  ),
  term_for_day as (
    select t.id as term_id
    from public.terms t
    join day_info di on di.d between t.starts_on and t.ends_on
    order by t.starts_on
    limit 1
  ),
  bells as (
    select eb.slot_number, eb.starts_at, eb.ends_at
    from private.effective_bells(p_day) eb
  ),
  eff as (
    select * from private.effective_schedule_entries(p_day, p_teacher_id)
  ),
  les as (
    select
      l.id as lesson_id,
      l.journal_id,
      l.lesson_date,
      l.lesson_number,
      l.status,
      l.kind,
      l.work_type,
      l.topic,
      l.other_teacher_name,
      n.continuous_number
    from public.lessons l
    left join public.v_lesson_numbers n on n.lesson_id = l.id
    where l.lesson_date = p_day
  ),
  -- Schedule rows: still subject to calendar_days empty (contract 10.1).
  -- Outside a covering term, effective_schedule_entries is already empty.
  schedule_rows as (
    select
      e.slot_number,
      b.starts_at,
      b.ends_at,
      e.schedule_entry_id,
      e.journal_id,
      j.class_id,
      c.grade as class_grade,
      c.letter as class_letter,
      j.subject_id,
      s.name as subject_name,
      e.teacher_id,
      e.room,
      les.lesson_id,
      les.status as lesson_status,
      les.kind as lesson_kind,
      coalesce(les.work_type, pa.item_work_type) as lesson_work_type,
      les.continuous_number,
      les.topic as lesson_topic,
      pa.effective_topic,
      coalesce(les.other_teacher_name, e.other_teacher_name) as lesson_other_teacher_name,
      e.override_entry_id,
      e.override_state,
      e.override_note
    from day_info di
    join eff e on true
    join public.journals j on j.id = e.journal_id
    join public.classes c on c.id = j.class_id
    join public.subjects s on s.id = j.subject_id
    left join bells b on b.slot_number = e.slot_number
    left join les
      on les.journal_id = e.journal_id
     and les.lesson_number = e.slot_number
    left join lateral (
      select a.effective_topic, a.item_work_type
      from term_for_day td
      cross join lateral private.plan_assignments(e.journal_id, td.term_id) a
      where a.lesson_id = les.lesson_id
      limit 1
    ) pa on true
    where not di.is_off
  ),
  -- Lessons of the date with no matching effective schedule row (same journal + slot).
  orphan_rows as (
    select
      l.lesson_number as slot_number,
      b.starts_at,
      b.ends_at,
      null::uuid as schedule_entry_id,
      l.journal_id,
      j.class_id,
      c.grade as class_grade,
      c.letter as class_letter,
      j.subject_id,
      s.name as subject_name,
      j.teacher_id,
      null::text as room,
      l.lesson_id,
      l.status as lesson_status,
      l.kind as lesson_kind,
      coalesce(
        l.work_type,
        (
          select a.item_work_type
          from term_for_day td
          cross join lateral private.plan_assignments(l.journal_id, td.term_id) a
          where a.lesson_id = l.lesson_id
          limit 1
        )
      ) as lesson_work_type,
      l.continuous_number,
      l.topic as lesson_topic,
      coalesce(
        (
          select a.effective_topic
          from term_for_day td
          cross join lateral private.plan_assignments(l.journal_id, td.term_id) a
          where a.lesson_id = l.lesson_id
          limit 1
        ),
        nullif(btrim(coalesce(l.topic, '')), '')
      ) as effective_topic,
      l.other_teacher_name as lesson_other_teacher_name,
      null::uuid as override_entry_id,
      null::public.override_state as override_state,
      null::text as override_note
    from les l
    join public.journals j on j.id = l.journal_id
    join public.classes c on c.id = j.class_id
    join public.subjects s on s.id = j.subject_id
    left join bells b on b.slot_number = l.lesson_number
    where (p_teacher_id is null or j.teacher_id = p_teacher_id)
      and not exists (
        select 1 from eff e
        where e.journal_id = l.journal_id
          and e.slot_number = l.lesson_number
      )
  )
  select * from schedule_rows
  union all
  select * from orphan_rows
  order by 1, 5;
$$;

revoke all on function public.get_day_schedule(date, uuid) from public, anon;
grant execute on function public.get_day_schedule(date, uuid) to authenticated;

comment on function public.get_day_schedule(date, uuid) is
  'T-109: lesson_work_type = lessons.work_type else plan item work_type (plan_assignments); else T-097 behaviour.';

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
  effective_topic text,
  lesson_other_teacher_name text,
  override_entry_id uuid,
  override_state public.override_state,
  override_note text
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
    d.effective_topic,
    d.lesson_other_teacher_name,
    d.override_entry_id,
    d.override_state,
    d.override_note
  from generate_series(0, 6) as gs(i)
  cross join lateral public.get_day_schedule((p_week_start + gs.i)::date, p_teacher_id) d
  order by 1, d.slot_number, d.journal_id;
$$;

revoke all on function public.get_week_schedule(date, uuid) from public, anon;
grant execute on function public.get_week_schedule(date, uuid) to authenticated;

comment on function public.get_week_schedule(date, uuid) is
  'T-109: seven days via get_day_schedule (lesson_work_type inherits from plan when unset on lesson).';
