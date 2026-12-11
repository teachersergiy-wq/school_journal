-- T-091: refuse absent + assessments on the same (lesson, student).
-- DATA_CONTRACT §1.14, §11 O-3 (a). Modelled on enforce_board_exclusivity.
-- Do not apply until Claude ACCEPTED + owner signal.

-- Pre-check: abort if live data already violates (do not auto-fix).
do $$
declare
  v_n int;
begin
  select count(*) into v_n
  from public.lesson_records lr
  where lr.is_absent
    and exists (
      select 1 from public.assessments a
      where a.lesson_id = lr.lesson_id and a.student_id = lr.student_id
    );
  if v_n > 0 then
    raise exception
      'absent_with_assessments: migration blocked, % existing (lesson, student) pair(s) violate the rule',
      v_n;
  end if;
end $$;

create or replace function public.enforce_absent_without_assessments()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lesson uuid;
  v_student uuid;
  v_conflict boolean;
begin
  if tg_table_name = 'lesson_records' then
    if new.is_absent is not true then
      return new;
    end if;
    v_lesson := new.lesson_id;
    v_student := new.student_id;

    perform pg_advisory_xact_lock(
      hashtextextended(v_lesson::text || ':' || v_student::text, 0)
    );

    select exists (
      select 1 from public.assessments a
      where a.lesson_id = v_lesson and a.student_id = v_student
    ) into v_conflict;

    if v_conflict then
      raise exception
        'absent_with_assessments: cannot mark student absent while assessments exist for this lesson'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if tg_table_name = 'assessments' then
    v_lesson := new.lesson_id;
    v_student := new.student_id;

    perform pg_advisory_xact_lock(
      hashtextextended(v_lesson::text || ':' || v_student::text, 0)
    );

    select exists (
      select 1 from public.lesson_records lr
      where lr.lesson_id = v_lesson
        and lr.student_id = v_student
        and lr.is_absent
    ) into v_conflict;

    if v_conflict then
      raise exception
        'absent_with_assessments: cannot add assessment for an absent student on this lesson'
        using errcode = '23514';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists lesson_records_absent_without_assessments on public.lesson_records;
create trigger lesson_records_absent_without_assessments
  before insert or update of is_absent, lesson_id, student_id
  on public.lesson_records
  for each row execute function public.enforce_absent_without_assessments();

drop trigger if exists assessments_absent_without_assessments on public.assessments;
create trigger assessments_absent_without_assessments
  before insert or update of lesson_id, student_id
  on public.assessments
  for each row execute function public.enforce_absent_without_assessments();

revoke all on function public.enforce_absent_without_assessments() from public, anon, authenticated;

comment on function public.enforce_absent_without_assessments() is
  'O-3: absent XOR assessments for the same (lesson, student). SQLSTATE 23514; message prefix absent_with_assessments.';
