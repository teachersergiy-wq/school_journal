-- T-070: schedule dictionaries — terms, bell_slots, calendar_days
-- Orient: Owner-approved DATA_CONTRACT v1.2 (O-1…O-5) + SCHEDULE_DESIGN_REVIEW.
-- Do not apply until ACCEPTED + merge (Claude applies).

-- Enum: non-working day kinds
do $$
begin
  if not exists (select 1 from pg_type where typname = 'calendar_day_kind') then
    create type public.calendar_day_kind as enum ('holiday', 'vacation', 'other');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- terms (semesters)
-- ---------------------------------------------------------------------------
create table if not exists public.terms (
  id uuid primary key default gen_random_uuid(),
  school_year smallint not null,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint terms_dates_ordered check (starts_on <= ends_on),
  constraint terms_name_year_unique unique (school_year, name)
);

comment on table public.terms is
  'School terms/semesters. Non-overlapping ranges enforced by exclusion.';

-- No two terms may overlap (any school year)
alter table public.terms
  drop constraint if exists terms_no_overlap;

alter table public.terms
  add constraint terms_no_overlap
  exclude using gist (
    daterange(starts_on, ends_on, '[]') with &&
  );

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
  using (auth.uid() is not null);

drop policy if exists terms_write_owner on public.terms;
create policy terms_write_owner
  on public.terms for all to authenticated
  using (private.current_app_role() = 'owner')
  with check (private.current_app_role() = 'owner');

-- ---------------------------------------------------------------------------
-- bell_slots (one bell schedule per term; slots 1–10)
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
  'Bell schedule for a term. No per-weekday variants in v1.';

create index if not exists bell_slots_term_id_idx on public.bell_slots (term_id);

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
  using (auth.uid() is not null);

drop policy if exists bell_slots_write_owner on public.bell_slots;
create policy bell_slots_write_owner
  on public.bell_slots for all to authenticated
  using (private.current_app_role() = 'owner')
  with check (private.current_app_role() = 'owner');

-- ---------------------------------------------------------------------------
-- calendar_days (non-working days: no lessons generated)
-- ---------------------------------------------------------------------------
create table if not exists public.calendar_days (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  kind public.calendar_day_kind not null default 'other',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_days_day_unique unique (day)
);

comment on table public.calendar_days is
  'Non-working days (holidays, vacations). generate_lessons skips these dates.';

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
  using (auth.uid() is not null);

drop policy if exists calendar_days_write_owner on public.calendar_days;
create policy calendar_days_write_owner
  on public.calendar_days for all to authenticated
  using (private.current_app_role() = 'owner')
  with check (private.current_app_role() = 'owner');
