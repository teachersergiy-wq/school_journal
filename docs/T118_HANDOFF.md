# T-118 handoff — lesson delete guard and restore

**Branch:** `grok/T-118`  
**Migration:** `supabase/migrations/20261229140000_t118_lesson_delete_guard_restore.sql`  
**Tests:** `supabase/tests/t118_lesson_delete_restore.sql`  
**Do not apply / merge** until Claude review and owner «зливай».

## What changed

1. **Trigger** `lessons_forbid_delete_held_or_marked` (`BEFORE DELETE` on `public.lessons`):
   - Blocks if `status = 'held'`, or `private.lesson_has_marks(id)`, or any `topic_marks` row.
   - Exception text always contains stable code `lesson_delete_forbidden`.

2. **`private.generate_lessons_core`**: every «has data / has marks» check now also treats `topic_marks` as data, so generation will not try to `DELETE` those lessons (and will not hit the new guard).

3. **RPC** `public.restore_lesson(p_lesson_id uuid) → lesson_status`:
   - `cancelled` / `replaced` → `planned`, clears `other_teacher_name` and `status_from_override`; then if marks/`topic_marks` exist and lesson time has passed, calls `private.try_hold_lesson` (may return `held`).
   - `held` without marks and without `topic_marks` → `planned`.
   - `held` with marks/`topic_marks` → `lesson_restore_forbidden`.
   - Another lesson already occupying the same journal/date/slot → `lesson_restore_forbidden` (no change).
   - Grants: `authenticated` only (same pattern as other lesson RPCs).

## Cascade / app risk (item 5)

- `topic_marks.lesson_id` and related child tables use `ON DELETE CASCADE` from `lessons`. The new trigger stops the parent delete when data exists, so cascades from a direct lesson delete are blocked for protected rows.
- **Journal / class delete:** if the app or a script deletes a `journals` or `classes` row, FK cascades may still reach `lessons` and fire the trigger. That is intentional: do **not** weaken the guard. Prefer deactivating entities or deleting only empty planned lessons. Handoff for app (T-119): surface `lesson_delete_forbidden` / `lesson_restore_forbidden` in the UI.

## DATA_CONTRACT

Documented in PR body and `DATA_CONTRACT.md` delta on this branch (deletion rules, `restore_lesson`, error codes). Full contract version bump is for Claude if needed.

## Verify after apply (rolled-back)

```sql
-- after migration on a copy or with transaction
\i supabase/tests/t118_lesson_delete_restore.sql
```
