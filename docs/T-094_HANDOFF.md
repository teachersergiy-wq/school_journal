# T-094 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261212210000_replacements_held_rule.sql`
  - A: `lessons.other_teacher_name` + length/context/substitution-required checks; trim trigger
  - B: `add_substitution_lesson` (security invoker; creates journal when RLS allows, else `journal_not_allowed`)
  - C: `set_lesson_replaced` (`lesson_not_replaceable` for non-regular)
  - D: `get_substitutions_made`, `get_lessons_replaced`; `private.bell_times_for_date`
  - E: `other_teacher_name` / `lesson_other_teacher_name` on sequence, day/week schedule, `v_lesson_window`
  - F: `private.school_now`, `private.lesson_has_marks`, `private.lesson_time_passed`, `private.try_hold_lesson`, `sync_held_lessons`; triggers on assessments + lesson_records
  - I (D7): `private.plan_assignments` and `mark_lesson_held` — only `kind = regular` consumes plan topics; `enforce_lesson_kind_rules` (`extra_topic_required`, `kind_not_switchable`)
- `supabase/tests/t094_replacements.sql`
- `docs/T-094_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live `jhvlgjjpwtxpxmshdqza` (no service-role SQL from Grok). Claude: dry-run migration + `t094_replacements.sql` (+ regression t092/t073/t091) in a rolled-back transaction.

DECISIONS:
- Live pre-check: migration aborts if any `kind = substitution` row already exists (expected zero on demo).
- Journal create in `add_substitution_lesson`: security invoker only; owner succeeds via `journals_write_owner`; teacher gets `journal_not_allowed` (no SECURITY DEFINER).
- D7 plan change is local: `kind in ('regular','extra')` → `kind = 'regular'` in `plan_assignments` counting/other and in `mark_lesson_held` plan pull.
- Held lesson keeps fixed topic/plan_item (same fix path as `mark_lesson_held`); later plan shifts do not rewrite held rows.
- No cron; app calls `sync_held_lessons` on list/grid/home.
- Clock: `Europe/Kyiv` only via `private.school_now()`; tests can pass explicit `p_now` into `private.lesson_time_passed`.

TODO:
Claude ACCEPTED → owner signal → apply → run tests.

FILES:
- `supabase/migrations/20261212210000_replacements_held_rule.sql`
- `supabase/tests/t094_replacements.sql`
- `docs/T-094_HANDOFF.md`
