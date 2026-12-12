# T-094 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261212210000_replacements_held_rule.sql` — A `other_teacher_name`; D7 plan (`regular` only); kind rules; `add_substitution_lesson`; `set_lesson_replaced`
- `supabase/migrations/20261212210050_reports_and_columns.sql` — reports; columns on sequence / day / week / `v_lesson_window`
- `supabase/migrations/20261212210100_held_rule.sql` — auto-held (`school_now`, marks, `sync_held_lessons`, triggers)
- `supabase/tests/t094_replacements.sql`
- `docs/T-094_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live DB. Claude: dry-run all three migrations in order + `t094_replacements.sql` (+ regression t092/t073/t091) in a rolled-back transaction.

DECISIONS:
- Pre-check aborts if any `substitution` row exists (expected 0 on demo).
- Journal create: security invoker; `journal_not_allowed` if RLS denies (no SECURITY DEFINER).
- D7: only `kind = regular` consumes plan topics; extra keeps hand-typed topic.
- Held keeps fixed topic/plan_item; no cron; app calls `sync_held_lessons`.
- Clock: `Europe/Kyiv` via `private.school_now()` only.

TODO:
Claude ACCEPTED → owner signal → apply → run tests.

FILES:
- `supabase/migrations/20261212210000_replacements_held_rule.sql`
- `supabase/migrations/20261212210050_reports_and_columns.sql`
- `supabase/migrations/20261212210100_held_rule.sql`
- `supabase/tests/t094_replacements.sql`
- `docs/T-094_HANDOFF.md`
