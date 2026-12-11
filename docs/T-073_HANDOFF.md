# T-073 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261211090000_lesson_plan.sql`
  - `lesson_plan_items` + RLS
  - `lessons.plan_item_id` (+ partial unique)
  - `private.plan_assignments` (topic shift rules §10.4)
  - `get_journal_sequence` + effective_topic, plan_item_id, plan_position
  - `get_day_schedule` / `get_week_schedule` + effective_topic
  - `mark_lesson_held`, `save_lesson_plan`
- `supabase/tests/t073_plan.sql`
- `docs/T-073_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live `jhvlgjjpwtxpxmshdqza`.

DECISIONS / notes:
- Unused plan item `work_type` may change after generation (card default: yes).
- Performance: `plan_assignments` once per journal present on the day (lateral), not per schedule row subquery.
- `save_lesson_plan` keeps the contract shape (ordered jsonb array); two-step renumber avoids unique clashes.

TODO:
Claude ACCEPTED → owner signal → apply → t073_plan.sql → T-091 / T-078.

FILES: listed under CHANGED.
