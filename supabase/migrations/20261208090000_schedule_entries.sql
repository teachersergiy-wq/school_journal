-- T-071: schedule_entries + get_day_schedule / get_week_schedule
-- DATA_CONTRACT v1.2/v1.3 §4.15, §6.7–8, §10.1 (without day_overrides — T-078).
-- Do not apply until Claude ACCEPTED + merge.

-- Must live in extensions (not public): installing into public grants EXECUTE to PUBLIC
-- and breaks security.sql §11 (anon only ops.keepalive).
create extension if not exists btree_gist with schema extensions;

create table if not exists public.schedule_entries (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id),
  journal_id uuid not null references public.journals (id) on delete cascade,
  weekday smallint not null,
  slot_number smallint not null,
  room text,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schedule_entries_weekday_range check (weekday between 1 and 7),
  constraint schedule_entries_slot_range check (slot_number between 1 and 10),
  constraint schedule_entries_dates_ordered check (valid_to is null or valid_to >= valid_from)
);

comment on table public.schedule_entries is
  'Permanent weekly schedule with validity dates (v1.2 §4.15).';

alter table public.schedule_entries drop constraint if exists schedule_entries_no_overlap;
alter table public.schedule_entries
  add constraint schedule_entries_no_overlap
  exclude using gist (
    teacher_id with =,
    weekday with =,
    slot_number with =,
    daterange(valid_from, coalesce(valid_to, 'infinity'::date), '[]') with &&
  );

create index if not exists schedule_entries_teacher_id_idx on public.schedule_entries (teacher_id);
create index if not exists schedule_entries_journal_id_idx on public.schedule_entries (journal_id);
create index if not exists schedule_entries_weekday_slot_idx on public.schedule_entries (weekday, slot_number);

drop trigger if exists schedule_entries_updated_at on public.schedule_entries;
create trigger schedule_entries_updated_at
  before update on public.schedule_entries
  for each row execute function public.set_updated_at();

create or replace function public.enforce_schedule_teacher_match()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tid uuid;
begin
  select j.teacher_id into v_tid from public.journals j where j.id = new.journal_id;
  if v_tid is null then
    raise exception 'schedule_entries: journal % not found', new.journal_id;
  end if;
  if new.teacher_id is distinct from v_tid then
    raise exception 'schedule_entries.teacher_id must equal journals.teacher_id';
  end if;
  return new;
end;
$$;

drop trigger if exists schedule_entries_teacher_match on public.schedule_entries;
create trigger schedule_entries_teacher_match
  before insert or update of teacher_id, journal_id on public.schedule_entries
  for each row execute function public.enforce_schedule_teacher_match();

revoke all on function public.enforce_schedule_teacher_match() from public, anon, authenticated;

create or replace function public.enforce_schedule_class_slot_unique()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class uuid;
  v_conflict int;
begin
  select j.class_id into v_class from public.journals j where j.id = new.journal_id;
  if v_class is null then
    raise exception 'schedule_entries: journal % not found', new.journal_id;
  end if;

  -- Serialize concurrent inserts for the same class+weekday+slot so two
  -- transactions cannot both pass the count-check before either commits.
  perform pg_advisory_xact_lock(
    hashtextextended(v_class::text || ':' || new.weekday::text || ':' || new.slot_number::text, 0)
  );

  select count(*) into v_conflict
  from public.schedule_entries se
  join public.journals j on j.id = se.journal_id
  where j.class_id = v_class
    and se.weekday = new.weekday
    and se.slot_number = new.slot_number
    and se.id is distinct from new.id
    and daterange(se.valid_from, coalesce(se.valid_to, 'infinity'::date), '[]')
        && daterange(new.valid_from, coalesce(new.valid_to, 'infinity'::date), '[]');

  if v_conflict > 0 then
    raise exception
      'schedule_entries O-1: class already has another subject in weekday % slot % overlapping validity',
      new.weekday, new.slot_number
      using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists schedule_entries_class_slot on public.schedule_entries;
create trigger schedule_entries_class_slot
  before insert or update of journal_id, weekday, slot_number, valid_from, valid_to
  on public.schedule_entries
  for each row execute function public.enforce_schedule_class_slot_unique();

revoke all on function public.enforce_schedule_class_slot_unique() from public, anon, authenticated;

alter table public.schedule_entries enable row level security;

revoke all on table public.schedule_entries from public, anon;
grant select, insert, update, delete on table public.schedule_entries to authenticated;

drop policy if exists schedule_entries_select on public.schedule_entries;
create policy schedule_entries_select on public.schedule_entries
  for select to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select private.is_owner())
  );

drop policy if exists schedule_entries_insert on public.schedule_entries;
create policy schedule_entries_insert on public.schedule_entries
  for insert to authenticated
  with check (
    (teacher_id = (select auth.uid()) and (select private.is_journal_teacher(journal_id)))
    or (select private.is_owner())
  );

drop policy if exists schedule_entries_update on public.schedule_entries;
create policy schedule_entries_update on public.schedule_entries
  for update to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select private.is_owner())
  )
  with check (
    (teacher_id = (select auth.uid()) and (select private.is_journal_teacher(journal_id)))
    or (select private.is_owner())
  );

drop policy if exists schedule_entries_delete on public.schedule_entries;
create policy schedule_entries_delete on public.schedule_entries
  for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select private.is_owner())
  );

-- Drop any one-arg overloads from earlier drafts of this migration.
drop function if exists public.get_day_schedule(date);
drop function if exists public.get_week_schedule(date);

-- p_teacher_id null → all rows visible via RLS; not null → that teacher only.
-- Slot without bell: left join → NULL starts_at/ends_at (owner decision c).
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
  room text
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
    select t.id as term_id
    from public.terms t
    join day_info di on di.d between t.starts_on and t.ends_on
    order by t.starts_on
    limit 1
  ),
  bells as (
    select bs.slot_number, bs.starts_at, bs.ends_at
    from public.bell_slots bs
    join term_for_day td on td.term_id = bs.term_id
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
    se.room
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
  where not di.is_off
  order by se.slot_number;
$$;

revoke all on function public.get_day_schedule(date, uuid) from public, anon;
grant execute on function public.get_day_schedule(date, uuid) to authenticated;

comment on function public.get_day_schedule(date, uuid) is
  'Day schedule: requires covering term; empty on calendar_days; optional teacher filter; no bell → NULL times; no day_overrides yet.';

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
  room text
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
    d.room
  from generate_series(0, 6) as gs(i)
  cross join lateral public.get_day_schedule((p_week_start + gs.i)::date, p_teacher_id) d
  order by 1, d.slot_number;
$$;

revoke all on function public.get_week_schedule(date, uuid) from public, anon;
grant execute on function public.get_week_schedule(date, uuid) to authenticated;

comment on function public.get_week_schedule(date, uuid) is
  'Seven calendar days from p_week_start; optional teacher filter passed to get_day_schedule.';
