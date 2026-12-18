# T-078 Handoff

## PROJECT
school_journal — T-078 (day exceptions: replacement day + shortened bells)

## CHANGED
- Tables: `day_overrides`, `day_override_entries`, `bell_day_exceptions`, `bell_day_exception_slots`
- Enum: `override_state`
- Column **`lessons.status_from_override boolean NOT NULL DEFAULT false`** (technical; for DATA_CONTRACT)
- Trigger `lessons_clear_status_from_override`: any manual `UPDATE` of `status` clears the flag; skipped when GUC `app.sj_generate_lessons=1` (set by `generate_lessons_core`)
- Effective helpers; schedule functions; `generate_lessons` / preview; `get_bell_schedule`; `copy_standard_day`
- `set_lesson_replaced` clears `status_from_override`
- Migrations `90001`…`90005`

## DECISIONS
1. Calendar wins over override.
2. O-1 not extended to overrides.
3. **`status_from_override` (REWORK 3–4 / card H + E):**
   - `generate_lessons` sets `true` when it writes `cancelled`/`replaced` from a day_override entry.
   - Restores to `planned` and clears the flag only for those rows when override is deleted, the slot leaves the effective day, or the override entry becomes `normal`.
   - **Manual** `cancelled`/`replaced` (`status_from_override=false`, incl. `set_lesson_replaced` and direct `UPDATE`) are **never** changed by generate under any override state (REWORK 4).
   - Any manual change of `lessons.status` clears the flag via trigger (GUC bypass for generate).
4. **E.3 records/assessments:** if a lesson has any `lesson_records` or `assessments` row, `generate_lessons` does **not** change its status; counted in `kept_with_data` (preview same path).
5. **E.1 / E.3 for topic/plan_item_id (Claude):** status from override **is applied**; topic and `plan_item_id` are **not erased**. Deletion of bare planned still treats topic/plan_item as data (E.3/E.4). Code unchanged on this point (REWORK 4 §4).
6. REWORK 5–6: GUC cleared before return; colleague name aligned on override-sourced replaced; override-sourced cancelled/replaced with topic/plan_item kept as planned + counted when slot leaves expected.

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
