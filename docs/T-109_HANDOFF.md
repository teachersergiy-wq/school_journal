# T-109 Handoff — database (lesson_work_type from plan on day/week schedule)

PROJECT: school_journal  
BRANCH: `grok/T-109`  
DB (target): `jhvlgjjpwtxpxmshdqza`  
PR: #63

## CHANGED
- `supabase/migrations/20261227180000_t109_lesson_work_type_from_plan.sql`
  - `get_day_schedule(date, uuid)` / `get_week_schedule(date, uuid)`: **same signatures, columns, grants**.
  - `lesson_work_type` = `coalesce(lessons.work_type, plan_assignments.item_work_type)`.
  - Plan assignment is the same lateral `private.plan_assignments` path already used for `effective_topic`.
  - Both branches: effective schedule rows and orphan (outside-schedule) lessons.
  - Rule matches `src/data/lesson-work-type.js` (`own ?? plan`).
- `supabase/tests/t109_lesson_work_type_from_plan.sql` — synthetic checks in `begin…rollback`.
- `docs/T-109_HANDOFF.md`

## REWORK (test)
- Previous fixture hit `23505` (unique journal/date/number) on live seed.
- Test now: searches a **free** `(journal, date, slot)` inside the demo term; else reuses an existing lesson row; else deletes the conflicting key **only inside the transaction** (rolled back).
- Orphan uses free slot 9 (or clears that key first).
- Cases: inherit from plan; own wins; clear own → plan; **neither → null**; orphan inherit; week matches day.

## VERIFIED
- Static review against T-097 body of `get_day_schedule` and `private.plan_assignments` (`item_work_type`).
- SQL test rewritten for seed-safe fixtures; **not re-run live by Grok** (no executor). Re-run after apply.
- Advisors: no new tables/policies; function remains `security invoker`; EXECUTE matrix unchanged (`authenticated` only).

## DECISIONS
- No schema / RLS / signature changes.
- Inheritance only in the schedule RPC output; does not write `lessons.work_type`.

## TODO
1. Claude re-review of PR #63 (test REWORK).
2. Owner signal → apply migration on `jhvlgjjpwtxpxmshdqza` after ACCEPTED.
3. Run `supabase/tests/t109_lesson_work_type_from_plan.sql` (begin…rollback).
4. Claude: align one line on `lesson_work_type` in `DATA_CONTRACT.md` during review.
5. **Do not merge without owner «зливай».**

## FILES
- `supabase/migrations/20261227180000_t109_lesson_work_type_from_plan.sql`
- `supabase/tests/t109_lesson_work_type_from_plan.sql`
- `docs/T-109_HANDOFF.md`
