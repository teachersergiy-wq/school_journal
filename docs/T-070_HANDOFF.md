# T-070 Handoff — schedule dictionaries (v1.2 aligned)

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261201090000_schedule_dictionaries.sql`
  - enum `calendar_day_kind` = `holiday` | `break` | `other` (v1.2, not vacation)
  - `terms`: `school_year`, `number` (1–2), `name`, `starts_on`, `ends_on`; unique `(school_year, number)`; gist non-overlap
  - `bell_slots`: unique `(term_id, slot_number)`, `ends_at > starts_at`, slots 1–10
  - `calendar_days`: **PK = day**, columns `kind`, `name` (not note)
  - RLS: SELECT authenticated; write owner; REVOKE public/anon
- `supabase/seed_demo.sql` — term number=1 `[ДЕМО] I семестр`, 7 bells, 3 calendar days
- `supabase/seed_demo_cleanup.sql`
- `supabase/tests/t070_dictionaries.sql`
- `docs/T-070_HANDOFF.md`

VERIFIED:
Static packaging only. **Not applied to live** by Grok.

DECISIONS:
Aligned with attached/owner-approved DATA_CONTRACT v1.2 §§4.12–4.14.
Codex T-081 PR #16 lands the same contract text in-repo; no schema edits from Codex.

TODO:
1. Claude ACCEPTED → merge → apply → seed_demo + tests
2. Unlock T-071 only after apply

FILES: listed under CHANGED.
