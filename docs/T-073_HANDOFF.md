# T-073 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261211090000_lesson_plan.sql`
  - table `lesson_plan_items` + RLS (owner / journal teacher)
  - `lessons.plan_item_id` (unique when not null)
  - trigger `clear_plan_on_unhold`: leaving `held` frees `plan_item_id`; clears `topic` and `work_type` only when they still equal the plan item values (§10.4)
  - `private.plan_assignments(journal, term)`
  - `get_journal_sequence` + `effective_topic` / `plan_item_id` / `plan_position`
  - `get_day_schedule` / `get_week_schedule` + `effective_topic` (once per journal/day via lateral)
  - `mark_lesson_held`, `save_lesson_plan`
- `supabase/tests/t073_plan.sql`
  - relative continuous_number check after replaced
  - all synthetic dates inside demo term (≤ 2026-12-24)
  - real `get_day_schedule` assert on Tuesday slot 3
  - unhold clears matching `work_type`
- `docs/T-073_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live `jhvlgjjpwtxpxmshdqza` (Grok has no Supabase SQL / service-role access). Claude must dry-run: migration → seed if needed → `t073_plan.sql` in a rolled-back transaction.

DECISIONS:
- Contract §10.4: only a **held** lesson occupies a plan item. `clear_plan_on_unhold` also clears `work_type` when it still matches the plan item, so a cancelled lesson is not left marked as control/independent from a copied plan value.
- Continuous-number tests compare **relative** to pre-replace values (demo term already has earlier lessons).
- Schedule cost: `plan_assignments` once per journal present that day, not per row.
- `private.plan_assignments`: REVOKE ALL then GRANT EXECUTE to authenticated for invoker RPCs. Trigger function not client-callable.

TODO:
Claude ACCEPTED after dry-run → owner signal → apply → run `t073_plan.sql`.

FILES:
- `supabase/migrations/20261211090000_lesson_plan.sql`
- `supabase/tests/t073_plan.sql`
- `docs/T-073_HANDOFF.md`
