# T-092 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261212090000_lesson_numbering.sql`
  - View `public.v_lesson_numbers` (security_invoker): single source of truth for continuous_number (D5). Counts only `status in ('planned','held') and kind = 'regular'`, ordered by `(lesson_date, lesson_number)`, partitioned by `journal_id`, across the whole school year. All other lessons get NULL.
  - `get_journal_sequence(p_journal_id, p_term_id)`: numbers from `v_lesson_numbers`; `p_term_id` filters returned rows only (NULL = whole year). Columns and grants kept. Plan join still term-scoped via `private.plan_assignments`.
  - `get_day_schedule` / `get_week_schedule`: `continuous_number` from `v_lesson_numbers` (whole journal, not term window). Plan still once per journal present that day via lateral.
  - `v_lesson_window`: appended `lesson_kind` and `lesson_continuous_number` (join to `v_lesson_numbers` once per lesson, not per student row). Existing columns kept; security_invoker + grants restored.
- `supabase/tests/t092_numbering.sql` — chronological order, insert/move/delete renumber, same-day slots, extra/sub/cancel/replace NULL + no shift, cross-surface equality, whole-year continuation, NULL term filter, anon denied, acceptance 3/2/5 lessons-per-week (48/57 → 49..105).
- `docs/T-092_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live `jhvlgjjpwtxpxmshdqza` (Grok has no Supabase SQL access). Claude must dry-run: migration → `t092_numbering.sql` in a rolled-back transaction → regression suite (`security.sql`, `in_journal.sql`, `t070_dictionaries.sql`, `t071_schedule.sql`, `t072_lessons.sql`, `t073_plan.sql`, `t091_absent.sql`).

DECISIONS:
- D5 numbering rule implemented once in `v_lesson_numbers` and reused by sequence, day/week schedule, and window view so the rule cannot drift.
- Whole-year count does not require a new school-year column on journals: all lessons of a journal participate; `p_term_id` only filters the result set. Journal's class already carries `school_year` if needed later.
- Performance: day schedule joins `v_lesson_numbers` for that calendar day only; plan_assignments still once per journal that day (lateral), not per row. Window joins numbers once per lesson before the student fan-out.
- Plan-topic logic (`effective_topic`, `save_lesson_plan`, `mark_lesson_held`, `private.plan_assignments`) is **unchanged**. Same ordering `(lesson_date, lesson_number)` is used by plan counting and by numbering; T-094 can rely on that when changing extra ↔ regular plan behaviour (D7).
- `get_journal_sequence` signature unchanged (uuid, uuid); NULL second argument is valid and returns the whole year.
- Regression note for prior tests: `t072` / `t073` continuous_number checks that assumed “any planned/held counts” or term-only windows remain valid for regular lessons; extra lessons no longer receive a number (D5). Tests that asserted absolute numbers inside a term with existing demo data already used relative comparisons in T-073. No test file edits in this PR beyond the new `t092_numbering.sql`; if Claude’s dry-run shows a hard absolute assertion failing because an extra was counted, list it and adjust under REWORK.

TODO:
Claude ACCEPTED after dry-run → owner signal → apply migration → run `t092_numbering.sql` + regression suite. Then T-094 / T-078 rebase on this migration.

FILES:
- `supabase/migrations/20261212090000_lesson_numbering.sql`
- `supabase/tests/t092_numbering.sql`
- `docs/T-092_HANDOFF.md`
