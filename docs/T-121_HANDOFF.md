# T-121 Handoff — homework_text + no future hold (D18)

**Branch:** `grok/T-121`  
**Status:** REVIEW (do not apply migration until Claude + owner «зливай»)

## PROJECT
school_journal / Supabase schema (Grok)

## CHANGED
1. `lessons.homework_text text null` — teacher text of homework given at the lesson; max 500 after trim; empty → null (trigger). Distinct from `lesson_records.homework` (student completion).
2. Check `lessons_homework_text_len`.
3. `private.generate_lessons_core` — non-empty `homework_text` is “data” (kept on regenerate); does not set held.
4. `public.mark_lesson_held` — if `lesson_date` > today in Europe/Kyiv → exception `lesson_hold_future`.
5. RLS: no new policies; column inherits existing authenticated policies; anon still has none.

## FILES
- `supabase/migrations/20270101120000_t121_homework_text_hold_future.sql`
- `supabase/tests/t121_homework_hold_future.sql`
- This handoff

## DATA_CONTRACT
Claude: please merge into `DATA_CONTRACT.md` (v1.7 PROPOSED):
- §4.6 column `homework_text`
- note that generate treats it as data
- `mark_lesson_held` + `lesson_hold_future`
- error code list

## VERIFIED
Static review against T-118 `generate_lessons_core` and T-094 `mark_lesson_held`.  
SQL test file ready for live run after migration (BEGIN/ROLLBACK).  
**Not applied** to project `jhvlgjjpwtxpxmshdqza`.

## DECISIONS
D18 (2027-01-01).

## TODO
- Claude review
- Owner «зливай» → apply migration → run `supabase/tests/t121_homework_hold_future.sql`
- Hub: add D18 row to DECISIONS.md / TASKS.md if still missing
