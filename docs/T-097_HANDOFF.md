# T-097 Handoff — database (lessons outside schedule)

PROJECT: school_journal  
BRANCH: `grok/T-097`  
DB (target, not applied): `jhvlgjjpwtxpxmshdqza`

## CHANGED
- `supabase/migrations/20261225090000_t097_lessons_outside_schedule.sql`
  - `get_day_schedule(date, uuid)` / `get_week_schedule(date, uuid)`: same signatures and grants.
  - Keeps effective schedule rows (calendar_days still empties **schedule** rows only).
  - **UNION ALL** lessons of the date with no matching effective entry (`journal_id` + `slot_number = lesson_number`).
  - Orphan row markers: `schedule_entry_id`, `room`, `override_entry_id`, `override_state`, `override_note` = NULL.
  - Bells from `private.effective_bells`; times NULL if no bell for that number.
  - Any status; weekends / calendar / outside term; `p_teacher_id` filters `journals.teacher_id`.
  - `effective_topic`: plan assignment when in term, else stored topic (D8 / contract).
  - Order: `slot_number`, then `journal_id`.
- `supabase/tests/t097_outside_schedule.sql` — synthetic checks in `begin…rollback`.
- `docs/T-097_HANDOFF.md`

## Contract
`docs/DATA_CONTRACT_T-097.md` (merged PR #46). No change to RLS / EXECUTE matrix.

## VERIFIED
- **NOT RUN** against live DB (Grok has no SQL executor). Tests packaged only.
- Static review against T-078 `get_day_schedule` (90003) + contract checklist.

## TODO
1. Claude review of this PR.
2. Owner signal → apply migration on NEW DB only after ACCEPTED.
3. Claude or owner: run `t097_outside_schedule.sql` in a rolled-back transaction.
4. Application part (ChatGPT/Codex): mark «Поза розкладом» on Today / week view.

## FILES
- `supabase/migrations/20261225090000_t097_lessons_outside_schedule.sql`
- `supabase/tests/t097_outside_schedule.sql`
- `docs/T-097_HANDOFF.md`
