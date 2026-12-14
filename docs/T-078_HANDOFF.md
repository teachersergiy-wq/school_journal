# T-078 Handoff

## PROJECT
school_journal — T-078 (day exceptions: replacement day + shortened bells)

## CHANGED
- Tables: `day_overrides`, `day_override_entries`, `bell_day_exceptions`, `bell_day_exception_slots`
- Enum: `override_state` (`normal` | `cancelled` | `replaced`)
- Private helpers: `effective_bells`, `effective_schedule_entries`; `bell_times_for_date` uses effective bells
- `get_day_schedule` / `get_week_schedule`: effective day + override columns
- `generate_lessons` / preview from effective schedule (`removed`, `kept_with_data`)
- `get_bell_schedule`, `copy_standard_day`
- Migrations: `20261214090001`…`90005`
- REWORK 1: `#variable_conflict use_column`; `truncate` temps
- REWORK 2: `bell_times_for_date(..., 1::smallint)` in test; status align **only** when effective row is from `day_override` (`from_override`); manual cancelled/replaced not rewritten to planned

## DECISIONS
1. Calendar wins over override.
2. O-1 not extended to overrides.
3. `get_journal_sequence` unchanged.
4. After deleting an override the app should call `generate_lessons`.
5. **Status rewrite (REWORK 2 / card E.1, E.3):** `generate_lessons` auto-sets planned/cancelled/replaced **only while a day_override is active** for that teacher/day. Manual `cancelled`/`replaced` on a standard day are not changed. After override delete there is **no** automatic cancelled→planned without a provenance column (card does not require reverse transition; E.1 only describes applying override states). Former override-derived cancelled/replaced remain until the teacher changes them; they stay visible as history (4.19).

## VERIFIED
**NOT RUN** by Grok. Claude dry-run checklist:
- Apply `90001`→`90005` in ROLLBACK
- `t078_exceptions.sql` (includes smallint cast + manual vs override status cases)
- authenticated: `generate_lessons` + `generate_lessons_preview`
- Regressions: t071–t073, t091, t092, t094

## TODO
- Claude dry-run + verdict
- Owner signal before live apply

## FILES
- `supabase/migrations/20261214090001_t078_p1.sql` … `90005_t078_p5.sql`
- `supabase/tests/t078_exceptions.sql`
- `docs/T-078_HANDOFF.md`
