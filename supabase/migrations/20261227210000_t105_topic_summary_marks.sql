-- T-105: lessons.control_weight, topic_marks, summary_marks (DATA_CONTRACT v1.5 §§4.6, 4.21–4.22, 14).
-- Scope: docs/DATA_CONTRACT_T-105.md. No work_type CHECK/trigger on control (effective type is app-side).
-- No new RPC. Forward-only. Do not apply to live until Claude ACCEPTED + owner signal.

-- A. lessons.control_weight
alter table public.lessons
  add column if not exists control_weight numeric(3, 1);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'lessons_control_weight_positive'
      and conrelid = 'public.lessons'::regclass
  ) then
    alter table public.lessons
      add constraint lessons_control_weight_positive
      check (control_weight is null or control_weight > 0);
  end if;
end $$;

comment on column public.lessons.control_weight is
  'T-105 §14: weight W of this control lesson in topic «сер.»; NULL → app default 1.5. App writes only for effective control.';

-- B. topic_marks (manual overrides for topic columns + makeup)
create table if not exists public.topic_marks (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  manual_topic_grade smallint,
  manual_notebook_grade smallint,
  manual_behavior_grade smallint,
  manual_homework_grade smallint,
  makeup_grade smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint topic_marks_lesson_student_unique unique (lesson_id, student_id),
  constraint topic_marks_manual_topic_grade_range
    check (manual_topic_grade is null or manual_topic_grade between 1 and 12),
  constraint topic_marks_manual_notebook_grade_range
    check (manual_notebook_grade is null or manual_notebook_grade between 1 and 12),
  constraint topic_marks_manual_behavior_grade_range
    check (manual_behavior_grade is null or manual_behavior_grade between 1 and 12),
  constraint topic_marks_manual_homework_grade_range
    check (manual_homework_grade is null or manual_homework_grade between 1 and 12),
  constraint topic_marks_makeup_grade_range
    check (makeup_grade is null or makeup_grade between 1 and 12)
);

create index if not exists topic_marks_lesson_id_idx on public.topic_marks (lesson_id);
create index if not exists topic_marks_student_id_idx on public.topic_marks (student_id);

drop trigger if exists topic_marks_updated_at on public.topic_marks;
create trigger topic_marks_updated_at
  before update on public.topic_marks
  for each row execute function public.set_updated_at();

alter table public.topic_marks enable row level security;
revoke all on table public.topic_marks from public, anon, authenticated;
grant select, insert, update, delete on table public.topic_marks to authenticated;

drop policy if exists topic_marks_select on public.topic_marks;
create policy topic_marks_select on public.topic_marks
  for select to authenticated
  using (
    (select private.is_owner())
    or exists (
      select 1
      from public.lessons l
      where l.id = topic_marks.lesson_id
        and (select private.is_journal_teacher(l.journal_id))
    )
  );

drop policy if exists topic_marks_insert on public.topic_marks;
create policy topic_marks_insert on public.topic_marks
  for insert to authenticated
  with check (
    (select private.is_owner())
    or exists (
      select 1
      from public.lessons l
      where l.id = topic_marks.lesson_id
        and (select private.is_journal_teacher(l.journal_id))
    )
  );

drop policy if exists topic_marks_update on public.topic_marks;
create policy topic_marks_update on public.topic_marks
  for update to authenticated
  using (
    (select private.is_owner())
    or exists (
      select 1
      from public.lessons l
      where l.id = topic_marks.lesson_id
        and (select private.is_journal_teacher(l.journal_id))
    )
  )
  with check (
    (select private.is_owner())
    or exists (
      select 1
      from public.lessons l
      where l.id = topic_marks.lesson_id
        and (select private.is_journal_teacher(l.journal_id))
    )
  );

drop policy if exists topic_marks_delete on public.topic_marks;
create policy topic_marks_delete on public.topic_marks
  for delete to authenticated
  using (
    (select private.is_owner())
    or exists (
      select 1
      from public.lessons l
      where l.id = topic_marks.lesson_id
        and (select private.is_journal_teacher(l.journal_id))
    )
  );

comment on table public.topic_marks is
  'T-105 §4.21: manual topic column overrides + makeup_grade for a control lesson × student. App enforces effective control.';

-- C. summary_marks (semester / year manual marks)
create table if not exists public.summary_marks (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid not null references public.journals (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  term_id uuid references public.terms (id) on delete cascade,
  school_year smallint,
  value smallint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint summary_marks_scope_xor
    check (
      (term_id is not null and school_year is null)
      or (term_id is null and school_year is not null)
    ),
  constraint summary_marks_value_range
    check (value between 1 and 12)
);

create unique index if not exists summary_marks_journal_student_term_uidx
  on public.summary_marks (journal_id, student_id, term_id)
  where term_id is not null;

create unique index if not exists summary_marks_journal_student_year_uidx
  on public.summary_marks (journal_id, student_id, school_year)
  where school_year is not null;

create index if not exists summary_marks_journal_id_idx on public.summary_marks (journal_id);
create index if not exists summary_marks_student_id_idx on public.summary_marks (student_id);

drop trigger if exists summary_marks_updated_at on public.summary_marks;
create trigger summary_marks_updated_at
  before update on public.summary_marks
  for each row execute function public.set_updated_at();

alter table public.summary_marks enable row level security;
revoke all on table public.summary_marks from public, anon, authenticated;
grant select, insert, update, delete on table public.summary_marks to authenticated;

drop policy if exists summary_marks_select on public.summary_marks;
create policy summary_marks_select on public.summary_marks
  for select to authenticated
  using (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

drop policy if exists summary_marks_insert on public.summary_marks;
create policy summary_marks_insert on public.summary_marks
  for insert to authenticated
  with check (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

drop policy if exists summary_marks_update on public.summary_marks;
create policy summary_marks_update on public.summary_marks
  for update to authenticated
  using (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  )
  with check (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

drop policy if exists summary_marks_delete on public.summary_marks;
create policy summary_marks_delete on public.summary_marks
  for delete to authenticated
  using (
    (select private.is_owner())
    or (select private.is_journal_teacher(journal_id))
  );

comment on table public.summary_marks is
  'T-105 §4.22: manual I/II semester and year marks; exactly one of term_id / school_year.';
