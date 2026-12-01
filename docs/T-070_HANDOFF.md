# T-070 Handoff — schedule dictionaries

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261201090000_schedule_dictionaries.sql`
  - enum `calendar_day_kind` (`holiday`, `vacation`, `other`)
  - `terms` with gist exclusion (non-overlapping ranges)
  - `bell_slots` (unique term+slot, ends_at > starts_at, slots 1–10)
  - `calendar_days` (unique day)
  - RLS: SELECT authenticated; write owner; REVOKE from public/anon
- `supabase/seed_demo.sql` — demo term `[ДЕМО] I семестр`, 7 bells, 3 calendar days
- `supabase/seed_demo_cleanup.sql` — removes `[ДЕМО]%` terms/bells/calendar notes
- `supabase/tests/t070_dictionaries.sql`
- `docs/T-070_HANDOFF.md`

VERIFIED:
Static packaging only. **Not applied to live** by Grok. No local Postgres run.

DECISIONS / NOTES:
- Contract text: repo still shows v1.1; task refers to Owner-approved v1.2 (O-1…O-5). Field shapes follow task + ACCEPTED schedule design review. If Codex lands `DATA_CONTRACT.md` v1.2 with different names, reconcile in a follow-up.
- Term overlap uses `EXCLUDE USING gist (daterange …)`. Requires extension `btree_gist` only for some types; plain `daterange` gist exclusion works on stock Postgres without btree_gist. If live apply fails, enable `btree_gist` or report to Claude.
- Read policy is all authenticated (any logged-in user can read school calendars); write is owner-only.

TODO:
1. Claude ACCEPTED → merge → apply migration → run seed_demo + tests
2. Then unlock T-071

FILES: listed under CHANGED.
