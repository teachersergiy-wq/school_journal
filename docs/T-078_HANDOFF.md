# T-078 Handoff

## PROJECT
school_journal — T-078 (day exceptions: replacement day + shortened bells)

## CHANGED
- Tables: `day_overrides`, `day_override_entries`, `bell_day_exceptions`, `bell_day_exception_slots`
- Enum: `override_state`
- Column **`lessons.status_from_override boolean NOT NULL DEFAULT false`** (technical; for DATA_CONTRACT)
- Effective helpers; schedule functions; `generate_lessons` / preview; `get_bell_schedule`; `copy_standard_day`
- `set_lesson_replaced` clears `status_from_override`
- Migrations `90001`…`90005`

## DECISIONS
1. Calendar wins over override.
2. O-1 not extended to overrides.
3. **`status_from_override` (REWORK 3 / card H + E):**
   - `generate_lessons` sets `true` when it writes `cancelled`/`replaced` from a day_override entry.
   - Restores to `planned` and clears the flag only for those rows when override is deleted, the slot leaves the effective day, or the override entry becomes `normal`.
   - Manual status (incl. `set_lesson_replaced`) sets the flag `false` and is never overwritten by a `normal` override entry or a standard day.
4. **E.3 records/assessments:** if a lesson has any `lesson_records` or `assessments` row, `generate_lessons` does **not** change its status; it is counted in `kept_with_data` (preview same path). Deletion of bare `planned` still treats topic/plan_item_id as data (E.3/E.4).
5. **E.1 vs E.3 for topic/plan_item_id (status change):** card E.1 wants override states applied; E.3 says a lesson with data is never silently changed and lists topic/plan_item_id as data. This task blocks status change only on **records/assessments** (explicit REWORK 3). Whether topic/plan_item_id should also block **status** updates (not only deletion) is **unresolved** — not guessed; Claude/owner to decide for DATA_CONTRACT.

## VERIFIED
**NOT RUN** by Grok. Claude dry-run: `90001`–`90005` + `t078_exceptions.sql` + authenticated generate/preview + regressions in ROLLBACK.

## TODO
- Claude dry-run + verdict
- Owner signal before live apply
- DATA_CONTRACT: document `status_from_override`

## FILES
- `supabase/migrations/20261214090001_t078_p1.sql` … `90005_t078_p5.sql`
- `supabase/tests/t078_exceptions.sql`
- `docs/T-078_HANDOFF.md`
