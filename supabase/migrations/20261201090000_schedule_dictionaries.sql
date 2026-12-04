-- T-070: schedule dictionaries — terms, bell_slots, calendar_days
-- DATA_CONTRACT v1.2 §§4.12–4.14. Do not apply until ACCEPTED + merge (Claude applies).

-- Enum: non-working day kinds (v1.2: holiday | break | other)
do $$
begin
  if not exists (select 1 from pg_type where typname = 'calendar_day_kind') then
    create type public.calendar_day_kind as enum ('holiday', 'break', 'other');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4.12 terms (semesters)
-- ---------------------------------------------------------------------------
create table if not exists public.terms (
  id uuid primary key default gen_random_uuid(),
  school_year smallint not null,
  number smallint not null,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint terms_number_range check (number between 1 and 2),
  constraint terms_dates_ordered check (ends_on >= starts_on),
  constraint terms_year_number_unique unique (school_year, number)
);

comment on table public.terms is
  'School terms/semesters (v1.2 §4.12). Non-overlapping date ranges.';

alter table public.terms drop constraint if exists terms_no_overlap;
alter table public.terms
  add constraint terms_no_overlap
  exclude using gist (
    daterange(starts_on, ends_on, '[]') with &&
  );

drop trigger if exists terms_updated_at on public.terms;
create trigger terms_updated_at
  before update on public.terms
  for each row execute function public.set_updated_at();

alter table public.terms enable row level security;

revoke all on table public.terms from public, anon;
grant select on table public.terms to authenticated;
grant insert, update, delete on table public.terms to authenticated;

drop policy if exists terms_select_authenticated on public.terms;
create policy terms_select_authenticated
  on public.terms for select to authenticated
  using (true);

drop policy if exists terms_write_owner on public.terms;
create policy terms_write_owner
  on public.terms for all to authenticated
  using (private.current_app_role() = 'owner')
  with check (private.current_app_role() = 'owner');

-- ---------------------------------------------------------------------------
-- 4.13 bell_slots
-- ---------------------------------------------------------------------------
create table if not exists public.bell_slots (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.terms (id) on delete cascade,
  slot_number smallint not null,
  starts_at time not null,
  ends_at time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bell_slots_number_range check (slot_number between 1 and 10),
  constraint bell_slots_time_ordered check (ends_at > starts_at),
  constraint bell_slots_term_slot_unique unique (term_id, slot_number)
);

comment on table public.bell_slots is
  'Bell schedule for a term (v1.2 §4.13). One schedule per term; slot = lessons.lesson_number.';

create index if not exists bell_slots_term_id_idx on public.bell_slots (term_id);

drop trigger if exists bell_slots_updated_at on public.bell_slots;
create trigger bell_slots_updated_at
  before update on public.bell_slots
  for each row execute function public.set_updated_at();

alter table public.bell_slots enable row level security;

revoke all on table public.bell_slots from public, anon;
grant select on table public.bell_slots to authenticated;
grant insert, update, delete on table public.bell_slots to authenticated;

drop policy if exists bell_slots_select_authenticated on public.bell_slots;
create policy bell_slots_select_authenticated
  on public.bell_slots for select to authenticated
  using (true);

drop policy if exists bell_slots_write_owner on public.bell_slots;
create policy bell_slots_write_owner
  on public.bell_slots for all to authenticated
  using (private.current_app_role() = 'owner')
  with check (private.current_app_role() = 'owner');

-- ---------------------------------------------------------------------------
-- 4.14 calendar_days (day is PK per contract)
-- ---------------------------------------------------------------------------
create table if not exists public.calendar_days (
  day date primary key,
  kind public.calendar_day_kind not null default 'other',
  name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.calendar_days is
  'Non-working days (v1.2 §4.14). generate_lessons skips these dates.';

drop trigger if exists calendar_days_updated_at on public.calendar_days;
create trigger calendar_days_updated_at
  before update on public.calendar_days
  for each row execute function public.set_updated_at();

alter table public.calendar_days enable row level security;

revoke all on table public.calendar_days from public, anon;
grant select on table public.calendar_days to authenticated;
grant insert, update, delete on table public.calendar_days to authenticated;

drop policy if exists calendar_days_select_authenticated on public.calendar_days;
create policy calendar_days_select_authenticated
  on public.calendar_days for select to authenticated
  using (true);

drop policy if exists calendar_days_write_owner on public.calendar_days;
create policy calendar_days_write_owner
  on public.calendar_days for all to authenticated
  using (private.current_app_role() = 'owner')
  with check (private.current_app_role() = 'owner');
