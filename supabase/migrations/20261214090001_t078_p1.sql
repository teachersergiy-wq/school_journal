-- T-078: Day overrides, shortened bells, effective schedule, generate_lessons + preview
-- Rebases on T-094 (20261213010100). Do not apply until Claude ACCEPTED + owner signal.
-- Defaults from card: calendar_days win over overrides; O-1 not extended to overrides.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'override_state') then
    create type public.override_state as enum ('normal', 'cancelled', 'replaced');
  end if;
end $$;

create table if not exists public.day_overrides (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id),
  day date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint day_overrides_teacher_day unique (teacher_id, day)
);

comment on table public.day_overrides is
  'T-078 / contract 4.19: one-day replacement of the permanent schedule for a teacher.';

create index if not exists day_overrides_teacher_id_idx on public.day_overrides (teacher_id);
create index if not exists day_overrides_day_idx on public.day_overrides (day);

drop trigger if exists day_overrides_updated_at on public.day_overrides;
create trigger day_overrides_updated_at
  before update on public.day_overrides
  for each row execute function public.set_updated_at();

create table if not exists public.day_override_entries (
  id uuid primary key default gen_random_uuid(),
  override_id uuid not null references public.day_overrides (id) on delete cascade,
  slot_number smallint not null,
  journal_id uuid not null references public.journals (id),
  room text,
  state public.override_state not null default 'normal',
  note text,
  other_teacher_name text,
  constraint day_override_entries_slot_range check (slot_number between 1 and 10),
  constraint day_override_entries_override_slot unique (override_id, slot_number),
  constraint day_override_entries_other_name_len check (
    other_teacher_name is null
    or char_length(btrim(other_teacher_name)) between 1 and 120
  ),
  constraint day_override_entries_other_name_ctx check (
    other_teacher_name is null
    or state = 'replaced'
  )
);

comment on table public.day_override_entries is
  'T-078 / contract 4.19: one slot on a replacement day (normal|cancelled|replaced).';

create index if not exists day_override_entries_override_id_idx
  on public.day_override_entries (override_id);
create index if not exists day_override_entries_journal_id_idx
  on public.day_override_entries (journal_id);

create or replace function public.enforce_override_entry_teacher_match()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_override_teacher uuid;
  v_journal_teacher uuid;
begin
  select o.teacher_id into v_override_teacher
  from public.day_overrides o where o.id = new.override_id;
  if v_override_teacher is null then
    raise exception 'day_override_entries: override % not found', new.override_id;
  end if;
  select j.teacher_id into v_journal_teacher
  from public.journals j where j.id = new.journal_id;
  if v_journal_teacher is null then
    raise exception 'day_override_entries: journal % not found', new.journal_id;
  end if;
  if v_override_teacher is distinct from v_journal_teacher then
    raise exception
      'day_override_entries: journal must belong to the override teacher';
  end if;
  if new.other_teacher_name is not null then
    new.other_teacher_name := nullif(btrim(new.other_teacher_name), '');
  end if;
  return new;
end;
$$;

drop trigger if exists day_override_entries_teacher_match on public.day_override_entries;
create trigger day_override_entries_teacher_match
  before insert or update of override_id, journal_id, other_teacher_name
  on public.day_override_entries
  for each row execute function public.enforce_override_entry_teacher_match();

revoke all on function public.enforce_override_entry_teacher_match() from public, anon, authenticated;

alter table public.day_overrides enable row level security;
revoke all on table public.day_overrides from public, anon;
grant select, insert, update, delete on table public.day_overrides to authenticated;

drop policy if exists day_overrides_select on public.day_overrides;
create policy day_overrides_select on public.day_overrides
  for select to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select private.is_owner())
  );

drop policy if exists day_overrides_insert on public.day_overrides;
create policy day_overrides_insert on public.day_overrides
  for insert to authenticated
  with check (
    (teacher_id = (select auth.uid()))
    or (select private.is_owner())
  );

drop policy if exists day_overrides_update on public.day_overrides;
create policy day_overrides_update on public.day_overrides
  for update to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select private.is_owner())
  )
  with check (
    (teacher_id = (select auth.uid()))
    or (select private.is_owner())
  );

drop policy if exists day_overrides_delete on public.day_overrides;
create policy day_overrides_delete on public.day_overrides
  for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select private.is_owner())
  );

alter table public.day_override_entries enable row level security;
revoke all on table public.day_override_entries from public, anon;
grant select, insert, update, delete on table public.day_override_entries to authenticated;

drop policy if exists day_override_entries_select on public.day_override_entries;
create policy day_override_entries_select on public.day_override_entries
  for select to authenticated
  using (
    exists (
      select 1 from public.day_overrides o
      where o.id = override_id
        and (o.teacher_id = (select auth.uid()) or (select private.is_owner()))
    )
  );

drop policy if exists day_override_entries_insert on public.day_override_entries;
create policy day_override_entries_insert on public.day_override_entries
  for insert to authenticated
  with check (
    exists (
      select 1 from public.day_overrides o
      where o.id = override_id
        and (o.teacher_id = (select auth.uid()) or (select private.is_owner()))
    )
  );

drop policy if exists day_override_entries_update on public.day_override_entries;
create policy day_override_entries_update on public.day_override_entries
  for update to authenticated
  using (
    exists (
      select 1 from public.day_overrides o
      where o.id = override_id
        and (o.teacher_id = (select auth.uid()) or (select private.is_owner()))
    )
  )
  with check (
    exists (
      select 1 from public.day_overrides o
      where o.id = override_id
        and (o.teacher_id = (select auth.uid()) or (select private.is_owner()))
    )
  );

drop policy if exists day_override_entries_delete on public.day_override_entries;
create policy day_override_entries_delete on public.day_override_entries
  for delete to authenticated
  using (
    exists (
      select 1 from public.day_overrides o
      where o.id = override_id
        and (o.teacher_id = (select auth.uid()) or (select private.is_owner()))
    )
  );

create table if not exists public.bell_day_exceptions (
  day date primary key,
  name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.bell_day_exceptions is
  'T-078 / contract 4.20: shortened (or otherwise exceptional) bell schedule for one date.';

drop trigger if exists bell_day_exceptions_updated_at on public.bell_day_exceptions;
create trigger bell_day_exceptions_updated_at
  before update on public.bell_day_exceptions
  for each row execute function public.set_updated_at();

create table if not exists public.bell_day_exception_slots (
  day date not null references public.bell_day_exceptions (day) on delete cascade,
  slot_number smallint not null,
  starts_at time not null,
  ends_at time not null,
  primary key (day, slot_number),
  constraint bell_day_exception_slots_slot_range check (slot_number between 1 and 10),
  constraint bell_day_exception_slots_times check (ends_at > starts_at)
);

comment on table public.bell_day_exception_slots is
  'T-078 / contract 4.20: slot times for a bell exception day.';

create index if not exists bell_day_exception_slots_day_idx
  on public.bell_day_exception_slots (day);

alter table public.bell_day_exceptions enable row level security;
revoke all on table public.bell_day_exceptions from public, anon;
grant select on table public.bell_day_exceptions to authenticated;
grant insert, update, delete on table public.bell_day_exceptions to authenticated;

drop policy if exists bell_day_exceptions_select on public.bell_day_exceptions;
create policy bell_day_exceptions_select on public.bell_day_exceptions
  for select to authenticated using (true);

drop policy if exists bell_day_exceptions_write on public.bell_day_exceptions;
create policy bell_day_exceptions_write on public.bell_day_exceptions
  for all to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

alter table public.bell_day_exception_slots enable row level security;
revoke all on table public.bell_day_exception_slots from public, anon;
grant select on table public.bell_day_exception_slots to authenticated;
grant insert, update, delete on table public.bell_day_exception_slots to authenticated;

drop policy if exists bell_day_exception_slots_select on public.bell_day_exception_slots;
create policy bell_day_exception_slots_select on public.bell_day_exception_slots
  for select to authenticated using (true);

drop policy if exists bell_day_exception_slots_write on public.bell_day_exception_slots;
create policy bell_day_exception_slots_write on public.bell_day_exception_slots
  for all to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));
