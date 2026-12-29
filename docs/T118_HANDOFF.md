# T-118 handoff — lesson delete guard and restore

**Branch:** `grok/T-118`  
**Migration:** `supabase/migrations/20261229140000_t118_lesson_delete_guard_restore.sql`  
**Tests:** `supabase/tests/t118_lesson_delete_restore.sql`  
**Contract:** `DATA_CONTRACT.md` §15 (full file must include v1.5 body + §15)  
**Do not apply / merge** until Claude review and owner «зливай».

## Fixes after review
1. Test: no uncaught DELETE of held lesson (demote to planned first).
2. Removed «slot occupied» check from `restore_lesson` and from tests (unique index on journal/date/number).
3. Contract text is §15 of `DATA_CONTRACT.md` (no separate delta file).

## What changed

1. **Trigger** `lessons_forbid_delete_held_or_marked` — blocks held / marks / topic_marks (`lesson_delete_forbidden`).
2. **`generate_lessons_core`** — `topic_marks` counts as data.
3. **`restore_lesson`** — cancelled/replaced → planned (+ auto-held); held bare → planned; held with marks → `lesson_restore_forbidden`.

## Verify
```sql
\i supabase/tests/t118_lesson_delete_restore.sql
```
