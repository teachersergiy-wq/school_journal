# DATA_CONTRACT delta — T-118 (pending Claude merge into main contract)

Owner decision 2026-12-29: deleting held lessons or lessons with marks is **forbidden**. Database implements the guard first (this task); app follows in T-119.

## Deletion of `lessons`

`DELETE` on `public.lessons` is rejected by trigger `lessons_forbid_delete_held_or_marked` when any of:

- `status = 'held'`;
- `private.lesson_has_marks(id)` is true (assessments, non-empty lesson_records flags, behavior, exits);
- at least one row in `topic_marks` for that lesson.

Stable error substring: **`lesson_delete_forbidden`**.

Empty `planned` / `cancelled` / `replaced` lessons without marks may still be deleted (e.g. by `generate_lessons`).

Cascade from parent tables (`journals`, `classes`) can still attempt lesson deletes; the same trigger applies. Prefer not deleting journals that still have protected lessons.

## Generation

`private.generate_lessons_core` treats `topic_marks` as «data» the same way as records/assessments, so it will not attempt to delete those lessons.

## RPC `restore_lesson(p_lesson_id uuid) → lesson_status`

| Current status | Result |
|---|---|
| `cancelled` / `replaced` | → `planned`; clear `other_teacher_name`, `status_from_override`. If marks/`topic_marks` exist and lesson time has passed → may become `held` via `try_hold_lesson`. |
| `held` without marks and without `topic_marks` | → `planned` |
| `held` with marks or `topic_marks` | error **`lesson_restore_forbidden`** |
| other status | error **`lesson_restore_forbidden`** |
| slot (journal + date + number) occupied by another lesson | error **`lesson_restore_forbidden`**, no change |

Rights: `security invoker`; `EXECUTE` for `authenticated` only; `anon` denied.

## Error codes (for app)

- `lesson_delete_forbidden`
- `lesson_restore_forbidden`
