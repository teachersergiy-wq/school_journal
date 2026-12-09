# Handoff — revoke private function EXECUTE from public/anon

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261206120000_revoke_private_fn_execute.sql`
- `supabase/tests/security.sql` — summary query (check_id | result | details)
- `docs/T-023C_HANDOFF.md`

VERIFIED:
Static only. **Not applied** to live (`jhvlgjjpwtxpxmshdqza`) by Grok.

DECISIONS:
- REVOKE ALL on all functions in schema private from public, anon
- Re-GRANT EXECUTE to authenticated on the four RLS helpers
- ALTER DEFAULT PRIVILEGES in private revoke EXECUTE from public, anon

TODO:
Claude ACCEPTED → merge → apply on jhvlgjjpwtxpxmshdqza → re-run security.sql → signal S12 / T-071

FILES: listed under CHANGED.

## STATUS (07.12.2026, Claude)
Applied on live `jhvlgjjpwtxpxmshdqza` on 06.12.2026; `supabase/tests/security.sql` item 13: 9/9 pass. Merged in PR #20.
