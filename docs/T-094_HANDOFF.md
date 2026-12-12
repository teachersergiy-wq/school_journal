# T-094 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261213010000_replacements_held_rule.sql` — A `other_teacher_name`; D7 plan (regular only, B4: counting ignores stored topic); kind rules; `add_substitution_lesson`; `set_lesson_replaced`
- `supabase/migrations/20261213010050_reports_and_columns.sql` — reports; columns on sequence / day / week / `v_lesson_window`; REVOKE ALL + GRANT SELECT on views
- `supabase/migrations/20261213010100_held_rule.sql` — auto-held (`school_now`, Kyiv wall-clock, marks, `sync_held_lessons`, triggers); grant on `try_hold_lesson`
- `supabase/tests/t094_replacements.sql` — includes B4 keep-hand-topic on extra→regular
- `docs/T-094_HANDOFF.md`

Old timestamps `20261212210000/050/100` removed (collision with live T-092 history entry `20261212210000`).

VERIFIED:
Static packaging only. **NOT RUN** on live DB. Claude: dry-run three migrations in order + `t094_replacements.sql` (+ regression t092/t073/t091) in a rolled-back transaction.

DECISIONS:
- Pre-check aborts if any `substitution` row exists (expected 0 on demo).
- Journal create: security invoker; `journal_not_allowed` if RLS denies (no SECURITY DEFINER).
- **B4 / D7 §I.1:** `plan_assignments` counting = all `status=planned AND kind=regular AND plan_item_id IS NULL` (stored topic may still hold the old hand-typed text). `effective_topic` = plan topic; hand topic stays in `lessons.topic` but is not shown while plan applies. `manual` CTE excludes those rows. On hold, regular still takes plan assignment and prefers plan topic.
- Held keeps fixed topic/plan_item; no cron; app calls `sync_held_lessons`.
- Clock: `private.school_now()` = `clock_timestamp()`; comparison is Kyiv-local wall clock vs `(date + ends_at)` local.
- `get_lessons_replaced`: replaced lessons are not numbered and usually have no plan assignment; report topic is stored (often empty).
- `set_lesson_replaced` on a held lesson with `plan_item_id` leaves the plan item used (documented; no auto-release).

REWORK fixed:
- B1 grant execute on `private.try_hold_lesson` to authenticated
- B2 Kyiv wall-clock comparison (no +2/+3 shift)
- B3 REVOKE ALL from authenticated on `v_lesson_numbers` and `v_lesson_window`, then GRANT SELECT
- B4 counting / manual as above
- B5 no silent null of `other_teacher_name`; `extra_topic_required` only on INSERT extra or kind→extra

TODO:
Claude ACCEPTED → owner signal → apply → run tests.

FILES:
- `supabase/migrations/20261213010000_replacements_held_rule.sql`
- `supabase/migrations/20261213010050_reports_and_columns.sql`
- `supabase/migrations/20261213010100_held_rule.sql`
- `supabase/tests/t094_replacements.sql`
- `docs/T-094_HANDOFF.md`
