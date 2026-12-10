-- T-072: lesson status/kind/work_type, generate_lessons, get_journal_sequence,
-- extend get_day/week_schedule and v_lesson_window.
-- DATA_CONTRACT v1.3 §§4.6, 6, 10.2–10.3. No plan_item_id (T-073).
-- Do not apply until Claude ACCEPTED + owner signal.

-- ---------------------------------------------------------------------------
-- A. Enums + lessons columns
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'lesson_status') then
    create type public.lesson_status as enum ('planned', 'held', 'cancelled', 'replaced');
  end if;
  if not exists (select 1 from pg_type where typname = 'lesson_kind') then
    create type public.lesson_kind as enum ('regular', 'extra', 'substitution');
  end if;
  if not exists (select 1 from pg_type where typname = 'work_type') then
    create type public.work_type as enum ('independent', 'control');
  end if;
end $$;

alter table public.lessons
  add column if not exists status public.lesson_status not null default 'planned',
  add column if not exists kind public.lesson_kind not null default 'regular',
  add column if not exists work_type public.work_type,
  add column if not exists note text;

-- Existing lessons (pre-status) are treated as held
update public.lessons
set status = 'held'
where status = 'planned'
  and (
    exists (select 1 from public.lesson_records lr where lr.lesson_id = lessons.id)
    or exists (select 1 from public.assessments a where a.lesson_id = lessons.id)
    or topic is not null
  );

-- Demo / any remaining rows without activity still marked held if they predated this migration:
-- card: "Existing lessons become held."
update public.lessons set status = 'held' where status = 'planned';

comment on column public.lessons.status is 'planned|held|cancelled|replaced';
comment on column public.lessons.kind is 'regular|extra|substitution';
comment on column public.lessons.work_type is 'independent|control or null = ordinary';
comment on column public.lessons.note is 'Optional note (e.g. who substituted)';

-- ---------------------------------------------------------------------------
-- B. generate_lessons(p_term_id)
-- ---------------------------------------------------------------------------
create or replace function public.generate_lessons(p_term_id uuid)
returns table (
  created integer,
  skipped_exists integer,
  skipped_calendar integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_starts date;
  v_ends date;
  v_created int := 0;
  v_exists int := 0;
  v_cal int := 0;
  r record;
  v_d date;
begin
  select t.starts_on, t.ends_on into v_starts, v_ends
  from public.terms t where t.id = p_term_id;
  if v_starts is null then
    raise exception 'generate_lessons: term % not found or not visible', p_term_id;
  end if;

  -- T-078 will plug day_overrides / bell_day_exceptions here for effective schedule.
  for r in
    select se.journal_id, se.weekday, se.slot_number, se.valid_from, se.valid_to
    from public.schedule_entries se
    -- RLS: teacher sees own journals' entries; owner sees all
  loop
    v_d := v_starts;
    while v_d <= v_ends loop
      if extract(isodow from v_d)::int = r.weekday
         and r.valid_from <= v_d
         and (r.valid_to is null or r.valid_to >= v_d)
      then
        if exists (select 1 from public.calendar_days c where c.day = v_d) then
          v_cal := v_cal + 1;
        elsif exists (
          select 1 from public.lessons l
          where l.journal_id = r.journal_id
            and l.lesson_date = v_d
            and l.lesson_number = r.slot_number
        ) then
          v_exists := v_exists + 1;
        else
          insert into public.lessons (
            journal_id, lesson_date, lesson_number, status, kind
          ) values (
            r.journal_id, v_d, r.slot_number, 'planned', 'regular'
          );
          v_created := v_created + 1;
        end if;
      end if;
      v_d := v_d + 1;
    end loop;
  end loop;

  created := v_created;
  skipped_exists := v_exists;
  skipped_calendar := v_cal;
  return next;
end;
$$;

revoke all on function public.generate_lessons(uuid) from public, anon;
grant execute on function public.generate_lessons(uuid) to authenticated;

comment on function public.generate_lessons(uuid) is
  'Idempotent: create planned regular lessons from schedule_entries for a term; skip calendar_days and existing rows.';

-- ---------------------------------------------------------------------------
-- C. get_journal_sequence
-- ---------------------------------------------------------------------------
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
  work_type public.work_type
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
  lessons_in_term as (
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
          row_number() over (
            partition by case when l.status in ('planned', 'held') then 1 else 0 end
            order by l.lesson_date, l.lesson_number
          )
        else null
      end as cont_raw
    from public.lessons l
    join term t on l.lesson_date between t.starts_on and t.ends_on
    where l.journal_id = p_journal_id
  ),
  numbered as (
    select
      lit.*,
      case
        when lit.status in ('planned', 'held') then
          (row_number() over (
            order by lit.lesson_date, lit.lesson_number
          ))::integer
        else null
      end as continuous_number
    from lessons_in_term lit
    where lit.status in ('planned', 'held')
    union all
    select lit.*, null::integer as continuous_number
    from lessons_in_term lit
    where lit.status not in ('planned', 'held')
  )
  select
    n.continuous_number,
    n.id as lesson_id,
    n.lesson_date,
    n.lesson_number as slot_number,
    bs.starts_at,
    n.topic,
    n.status,
    n.kind,
    n.work_type
  from numbered n
  left join term t on true
  left join public.bell_slots bs
    on bs.term_id = t.term_id and bs.slot_number = n.lesson_number
  order by n.lesson_date, n.lesson_number;
$$;

-- Fix continuous number: only rank planned/held, cancelled/replaced get NULL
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
  work_type public.work_type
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
  )
  select
    case when b.status in ('planned', 'held') then b.continuous_number else null end,
    b.id,
    b.lesson_date,
    b.lesson_number,
    bs.starts_at,
    b.topic,
    b.status,
    b.kind,
    b.work_type
  from base b
  left join term t on true
  left join public.bell_slots bs
    on bs.term_id = t.term_id and bs.slot_number = b.lesson_number
  order by b.lesson_date, b.lesson_number;
$$;

revoke all on function public.get_journal_sequence(uuid, uuid) from public, anon;
grant execute on function public.get_journal_sequence(uuid, uuid) to authenticated;

comment on function public.get_journal_sequence(uuid, uuid) is
  'Journal lessons in a term with continuous number (planned/held only; cancelled/replaced NULL).';

-- ---------------------------------------------------------------------------
-- D. Extend get_day_schedule / get_week_schedule
-- ---------------------------------------------------------------------------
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
  lesson_topic text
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
    case when les.status in ('planned', 'held') then les.continuous_number else null end,
    les.topic as lesson_topic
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
  where not di.is_off
  order by se.slot_number;
$$;

revoke all on function public.get_day_schedule(date, uuid) from public, anon;
grant execute on function public.get_day_schedule(date, uuid) to authenticated;

comment on function public.get_day_schedule(date, uuid) is
  'Day schedule + optional lesson fields and continuous number; no bell → NULL times.';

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
  lesson_topic text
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
    d.lesson_topic
  from generate_series(0, 6) as gs(i)
  cross join lateral public.get_day_schedule((p_week_start + gs.i)::date, p_teacher_id) d
  order by 1, d.slot_number;
$$;

revoke all on function public.get_week_schedule(date, uuid) from public, anon;
grant execute on function public.get_week_schedule(date, uuid) to authenticated;

comment on function public.get_week_schedule(date, uuid) is
  'Seven days from p_week_start; passes teacher filter and lesson columns from get_day_schedule.';

-- ---------------------------------------------------------------------------
-- E. v_lesson_window: append status, work_type
-- ---------------------------------------------------------------------------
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
  l.work_type                  as lesson_work_type
from public.lessons l
join public.journals j on j.id = l.journal_id
join public.students s on s.class_id = j.class_id and s.is_active = true
left join public.lesson_records lr
  on lr.lesson_id = l.id and lr.student_id = s.id
left join public.assessments ja
  on ja.lesson_id = l.id and ja.student_id = s.id and ja.in_journal;

comment on view public.v_lesson_window is
  'Lesson window + journal cell + lesson status/work_type. RLS via security_invoker.';

revoke all on table public.v_lesson_window from anon, public;
grant select on public.v_lesson_window to authenticated;
