# T-073 Handoff (REWORK grant)

PROJECT: school_journal

CHANGED:
- `private.plan_assignments`: after `revoke all … from public, anon, authenticated` added
  `grant execute on function private.plan_assignments(uuid, uuid) to authenticated;`
  (needed so SECURITY INVOKER callers under `authenticated` can resolve the helper)

VERIFIED:
- `t073_plan.sql` on live `jhvlgjjpwtxpxmshdqza`: **NOT RUN** — Grok has no Supabase SQL / service-role access in this environment.
- Claude must dry-run: migration → seed (if needed) → `t073_plan.sql` in a rolled-back transaction.

TODO:
Claude ACCEPTED after dry-run → owner signal → apply.
