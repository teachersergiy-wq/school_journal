# T-109 Handoff — database (lesson_work_type from plan on day/week schedule)

PROJECT: school_journal  
BRANCH: `grok/T-109`  
DB (target): `jhvlgjjpwtxpxmshdqza`

## CHANGED
- `supabase/migrations/20261227180000_t109_lesson_work_type_from_plan.sql`
  - `get_day_schedule(date, uuid)` / `get_week_schedule(date, uuid)`: **same signatures, columns, grants**.
  - `lesson_work_type` = `coalesce(lessons.work_type, plan_assignments.item_work_type)`.
  - Plan assignment is the same lateral `private.plan_assignments` path already used for `effective_topic`.
  - Both branches: effective schedule rows and orphan (outside-schedule) lessons.
  - Rule matches `src/data/lesson-work-type.js` (`own ?? plan`).
- `supabase/tests/t109_lesson_work_type_from_plan.sql` — synthetic checks in `begin…rollback`.
- `docs/T-109_HANDOFF.md`

## VERIFIED
- Static review against T-097 body of `get_day_schedule` and `private.plan_assignments` (`item_work_type`).
- **SQL tests packaged only** — Grok has no live SQL executor. Owner/Claude: run `t109_lesson_work_type_from_plan.sql` in a rolled-back transaction after apply.
- Advisors: no new tables/policies; function remains `security invoker`; EXECUTE matrix unchanged (`authenticated` only).

## DECISIONS
- No schema / RLS / signature changes.
- Inheritance only in the schedule RPC output; does not write `lessons.work_type`.

## TODO
1. Claude review of this PR.
2. Owner signal → apply migration on `jhvlgjjpwtxpxmshdqza` after ACCEPTED.
3. Run `supabase/tests/t109_lesson_work_type_from_plan.sql` (begin…rollback).
4. Claude: align one line on `lesson_work_type` in `DATA_CONTRACT.md` during review.
5. **Do not merge without owner «зливай».**

## FILES
- `supabase/migrations/20261227180000_t109_lesson_work_type_from_plan.sql`
- `supabase/tests/t109_lesson_work_type_from_plan.sql`
- `docs/T-109_HANDOFF.md`
