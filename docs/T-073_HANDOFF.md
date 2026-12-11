# T-073 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261211090000_lesson_plan.sql`
  - table `lesson_plan_items` + RLS (owner / journal teacher)
  - `lessons.plan_item_id` (unique when not null)
  - trigger `clear_plan_on_unhold`: leaving `status = held` frees `plan_item_id`; clears `topic` only if it still equals the plan item topic (§10.4 / decision 12)
  - `private.plan_assignments(journal, term)` — computed free-item assignment for planned regular/extra without manual topic
  - `get_journal_sequence` extended with `effective_topic`, `plan_item_id`, `plan_position`
  - `get_day_schedule` / `get_week_schedule` extended with `effective_topic`
  - `mark_lesson_held(lesson_id)` — fixes topic / plan_item / work_type from plan
  - `save_lesson_plan(journal, term, items jsonb)` — full replace; `plan_item_in_use` if fixed item omitted
- `supabase/tests/t073_plan.sql` — mapping, shift, continuous shrink, held stability, work_type copy, unhold, save reorder/insert/delete, anon, no-profile, day schedule, generate_lessons
- `docs/T-073_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live `jhvlgjjpwtxpxmshdqza` (Grok has no Supabase SQL / service-role access). Claude must dry-run: migration → seed if needed → `t073_plan.sql` inside a rolled-back transaction.

DECISIONS:
- Contract §10.4 wins over card wording “будь-який урок”: only a **held** lesson occupies a plan item. Implemented by (1) `mark_lesson_held` writing `plan_item_id`, (2) `clear_plan_on_unhold` clearing it when status leaves `held` (cancelled / replaced / planned), (3) `used` CTE in `plan_assignments` treating any non-null `plan_item_id` as occupied (after the trigger, that is held-only in normal flow).
- Topic on unhold: clear **only** when `lessons.topic` equals the linked `lesson_plan_items.topic`; a teacher-edited topic is kept.
- Schedule cost: `get_day_schedule` calls `private.plan_assignments` **once per journal present that day** via `journals_today` + `cross join lateral`, not once per schedule row. Week reuses day. Sequence calls it once per (journal, term).
- `private.plan_assignments` is SECURITY INVOKER; `GRANT EXECUTE … TO authenticated` after `REVOKE ALL` so public RPCs under the caller role can resolve it. Trigger function `clear_plan_on_unhold` has EXECUTE revoked from public/anon/authenticated (fire-only).
- `save_lesson_plan` uses temporary position bump (+100000) to avoid unique (journal, term, position) collisions while reordering.

TODO:
Claude ACCEPTED after dry-run → owner signal → apply → run `t073_plan.sql` → next card.

FILES:
- `supabase/migrations/20261211090000_lesson_plan.sql`
- `supabase/tests/t073_plan.sql`
- `docs/T-073_HANDOFF.md`
