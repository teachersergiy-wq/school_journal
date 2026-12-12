-- T-092: Automatic continuous lesson numbering (D5)
-- Whole school year; only status in (planned, held) AND kind = regular.
-- Single source of truth: public.v_lesson_numbers.
-- Do not apply until Claude ACCEPTED + owner signal.

-- A. Single source of truth for continuous numbers
create or replace view public.v_lesson_numbers
with (security_invoker = true)
as
select
  l.id as lesson_id,
  l.journal_id,
  case
    when l.status in ('planned', 'held') and l.kind = 'regular' then
      (
        sum(
          case
            when l.status in ('planned', 'held') and l.kind = 'regular' then 1
            else 0
          end
        ) over (
          partition by l.journal_id
          order by l.lesson_date, l.lesson_number
          rows between unbounded preceding and current row
        )
      )::integer
    else null
  end as continuous_number
from public.lessons l;

comment on view public.v_lesson_numbers is
  'D5 continuous number (№N): whole journal year; only regular planned/held. NULL for extra/substitution/cancelled/replaced.';

revoke all on table public.v_lesson_numbers from public, anon;
grant select on public.v_lesson_numbers to authenticated;

-- B. get_journal_sequence: whole-year numbers; p_term_id filters rows (NULL = whole year)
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
  with term_bounds as (
    select t.id as term_id, t.starts_on, t.ends_on
    from public.terms t
    where p_term_id is not null and t.id = p_term_id
  ),
  base as (
    select
      l.id,
      l.journal_id,
      l.lesson_date,
      l.lesson_number,
      l.topic,
      l.status,
      l.kind,
      l.work_type,
      n.continuous_number
    from public.lessons l
    join public.v_lesson_numbers n on n.lesson_id = l.id
    where l.journal_id = p_journal_id
      and (
        p_term_id is null
        or exists (
          select 1 from term_bounds tb
          where l.lesson_date between tb.starts_on and tb.ends_on
        )
      )
  ),
  -- Plan assignments are term-scoped (T-073). One call when filtering by term;
  -- when whole year, one call per distinct term that has lessons in the result.
  pa as (
    select a.*
    from (
      select distinct
        case
          when p_term_id is not null then p_term_id
          else (
            select t.id
            from public.terms t
            where b.lesson_date between t.starts_on and t.ends_on
            order by t.starts_on
            limit 1
          )
        end as term_id
      from base b
    ) terms
    cross join lateral private.plan_assignments(p_journal_id, terms.term_id) a
    where terms.term_id is not null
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
  left join lateral (
    select t.id as term_id
    from public.terms t
    where b.lesson_date between t.starts_on and t.ends_on
    order by t.starts_on
    limit 1
  ) lt on true
  left join public.bell_slots bs
    on bs.term_id = lt.term_id and bs.slot_number = b.lesson_number
  left join pa on pa.lesson_id = b.id
  order by b.lesson_date, b.lesson_number;
$$;

revoke all on function public.get_journal_sequence(uuid, uuid) from public, anon;
grant execute on function public.get_journal_sequence(uuid, uuid) to authenticated;

comment on function public.get_journal_sequence(uuid, uuid) is
  'Journal sequence; continuous_number from v_lesson_numbers (whole year, regular planned/held only). p_term_id filters rows; NULL = whole year.';

-- C. get_day_schedule / get_week_schedule: numbers from v_lesson_numbers (whole journal)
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
  -- Lessons that day + continuous number from single-source view (whole year, not term-scoped)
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
      n.continuous_number
    from public.lessons l
    join public.v_lesson_numbers n on n.lesson_id = l.id
    join day_info di on l.lesson_date = di.d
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
  left join les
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
  'Day schedule; continuous_number from v_lesson_numbers (whole year, regular planned/held). Plan once per journal via lateral.';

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
  'Seven days; continuous_number and effective_topic from get_day_schedule.';

-- D. v_lesson_window: append lesson_continuous_number + lesson_kind (join once per lesson)
create or replace view public.v_lesson_window
with (security_invoker = true)
as
select
  l.id                         as lesson_id,
  l.journal_id,
  l.lesson_date,
  l.lesson_number,
  l.topic,
  s.id                         as student_id,
  s.full_name,
  s.is_active,
  lr.id                        as record_id,
  lr.is_absent,
  lr.homework,
  lr.has_notebook,
  lr.has_textbook,
  lr.not_taking_notes,
  lr.board_refused,
  lr.late_minutes,
  coalesce(
    (select array_agg(bm.code order by bm.code)
     from public.lesson_record_behavior lrb
     join public.behavior_marks bm on bm.id = lrb.mark_id
     where lrb.record_id = lr.id),
    '{}'
  )                            as behavior_codes,
  coalesce(
    (select array_agg(le.reason order by le.created_at)
     from public.lesson_exits le
     where le.record_id = lr.id),
    '{}'
  )                            as exit_reasons,
  coalesce(
    (select json_agg(json_build_object(
              'id', a.id,
              'value', a.value,
              'kind', a.kind,
              'in_journal', a.in_journal
            ) order by a.kind, a.created_at)
     from public.assessments a
     where a.lesson_id = l.id and a.student_id = s.id),
    '[]'::json
  )                            as assessments,
  ja.id                        as journal_assessment_id,
  ja.value                     as journal_value,
  ja.kind                      as journal_kind,
  l.status                     as lesson_status,
  l.work_type                  as lesson_work_type,
  l.kind                       as lesson_kind,
  n.continuous_number          as lesson_continuous_number
from public.lessons l
join public.journals j on j.id = l.journal_id
join public.students s on s.class_id = j.class_id and s.is_active = true
left join public.lesson_records lr
  on lr.lesson_id = l.id and lr.student_id = s.id
left join public.assessments ja
  on ja.lesson_id = l.id and ja.student_id = s.id and ja.in_journal
left join public.v_lesson_numbers n on n.lesson_id = l.id;

comment on view public.v_lesson_window is
  'Lesson window + status/work_type/kind + continuous_number (D5 via v_lesson_numbers). RLS via security_invoker.';

revoke all on table public.v_lesson_window from anon, public;
grant select on public.v_lesson_window to authenticated;
