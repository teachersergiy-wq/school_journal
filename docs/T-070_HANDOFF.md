# T-070 Handoff — schedule dictionaries (v1.2 aligned)

PROJECT: school_journal

CHANGED (REWORK commit on PR #18):
- `supabase/tests/t070_dictionaries.sql` — expected SQLSTATE only (23P01, 23514, 42501); failures collected and **raised**; owner select asserts readable counts
- `supabase/seed_demo.sql` — no overwrite of non-demo term 2026/1 or calendar rows; holiday **2026-10-01**; removed `to_regprocedure` guards around set/clear_journal_mark
- `docs/T-070_HANDOFF.md` — this update
- **Migration `20261201090000_schedule_dictionaries.sql` unchanged (ACCEPTED)**

VERIFIED:
Static packaging only. **Not applied to live** by Grok. Tests not executed against a database in this environment.

DECISIONS:
REWORK fixes only; schema from ACCEPTED migration stands.

TODO:
Claude re-check → ACCEPTED → merge → apply migration → seed_demo → t070_dictionaries.sql
T-071 blocked until T-070 merged, applied, verified.

FILES:
- supabase/tests/t070_dictionaries.sql
- supabase/seed_demo.sql
- docs/T-070_HANDOFF.md
(migration not modified)
