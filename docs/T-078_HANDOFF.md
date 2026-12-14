# T-078 Handoff

## PROJECT
school_journal — T-078 (day exceptions: replacement day + shortened bells)

## CHANGED
- Tables: `day_overrides`, `day_override_entries`, `bell_day_exceptions`, `bell_day_exception_slots`
- Enum: `override_state` (`normal` | `cancelled` | `replaced`)
- Private helpers: `effective_bells`, `effective_schedule_entries`; `bell_times_for_date` now uses effective bells (held rule + replacement reports pick up exceptions)
- `get_day_schedule` / `get_week_schedule`: effective day; new columns `override_entry_id`, `override_state`, `override_note`
- `generate_lessons`: builds from effective schedule; return adds `removed`, `kept_with_data`
- New: `generate_lessons_preview`, `get_bell_schedule`, `copy_standard_day`
- Migrations: `20261214090001`…`90005` (split for upload; apply in order)
- REWORK (PR #41): `#variable_conflict use_column` in `generate_lessons_core`; `truncate` temp tables (safeupdate); handoff lists authenticated execute of generate/preview

## DECISIONS (defaults from card, no owner ask)
1. **Calendar wins:** a date in `calendar_days` yields no schedule rows even if a `day_override` exists.
2. **O-1 not extended to overrides** in this task (only journal-belongs-to-teacher inside one override). Gap reported for Claude/T-096.
3. **`get_journal_sequence` unchanged** — reads lessons; `generate_lessons` writes correct statuses/names.
4. After deleting an override the app should call `generate_lessons` (default yes).
5. Helpers live in `private` (no EXECUTE for `anon`); public wrappers are invoker + pinned `search_path`.

## VERIFIED
**NOT RUN** on live DB from this agent (no SQL executor). Claude dry-run required:
- Apply `20261214090001` → `90005` in one ROLLBACK transaction
- Run `t078_exceptions.sql`
- Under role **authenticated** (JWT owner): call `generate_lessons(term_id)` and `generate_lessons_preview(term_id)` — both must succeed (EXECUTE granted; invoker path)
- Regression: `t071`, `t072`, `t073`, `t091`, `t092`, `t094` (and security/in_journal if feasible)

## TODO
- Claude dry-run + verdict
- Owner signal before live apply
- Optional: extend O-1 across teachers’ overrides (deferred)

## FILES
- `supabase/migrations/20261214090001_t078_p1.sql` … `90005_t078_p5.sql`
- `supabase/tests/t078_exceptions.sql`
- `docs/T-078_HANDOFF.md`
