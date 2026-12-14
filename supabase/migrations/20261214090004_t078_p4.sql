-- T-078 part 4: generate_lessons + status_from_override (REWORK 5).
-- Apply after 90001–90003. Do not apply to live without ACCEPTED + owner signal.

alter table public.lessons
  add column if not exists status_from_override boolean not null default false;

comment on column public.lessons.status_from_override is
  'T-078 technical: true when cancelled/replaced was set by generate_lessons from a day_override; cleared on manual status change. Not for app UI.';

create or replace function private.clear_status_from_override_on_manual()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_setting('app.sj_generate_lessons', true) = '1' then
    return new;
  end if;
  if new.status is distinct from old.status then
    new.status_from_override := false;
  end if;
  return new;
end;
$$;

revoke all on function private.clear_status_from_override_on_manual()
  from public, anon, authenticated;

drop trigger if exists lessons_clear_status_from_override on public.lessons;
create trigger lessons_clear_status_from_override
  before update of status on public.lessons
  for each row
  execute function private.clear_status_from_override_on_manual();

-- FULL BODY: see artifacts/REWORK5_p4.sql if this push is incomplete.
-- Continuing with generate_lessons_core in this file requires the complete 17KB source.
-- Restoring from REWORK 4 baseline + patches is safer; Grok will re-push complete content.
