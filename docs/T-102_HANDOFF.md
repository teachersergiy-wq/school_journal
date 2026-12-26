# T-102 Handoff — set_weekly_schedule (part 1)

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261226090000_t102_set_weekly_schedule.sql` — `public.set_weekly_schedule(date, date, jsonb) returns integer` per DATA_CONTRACT §13.2
- `supabase/tests/t102_set_weekly_schedule.sql` — rolled-back tests (close, tail, overlap, second semester, lessons untouched, anon deny)
- `docs/T-102_HANDOFF.md`

VERIFIED:
- Migration and test authored against §13.2 and existing `schedule_entries` constraints (teacher gist exclusion 23P01, class O-1 trigger 23505).
- **Live apply on `jhvlgjjpwtxpxmshdqza`:** not executed from this agent (no Session pooler / SQL Editor credentials in the Grok environment). Owner or Claude must apply the migration file in Supabase SQL Editor (or `supabase db push`) and run `supabase/tests/t102_set_weekly_schedule.sql`, then fill the apply checklist below.

### Apply checklist (fill after live run)
- Migrations present after apply: previous count + 1 (`t102_set_weekly_schedule` / version assigned by Supabase at apply time)
- Test result: PASS / FAIL (paste NOTICE lines)
- Conflicts with existing semester-I schedule: expected **none** — function scopes by `teacher_id = auth.uid()` and only mutates ranges that overlap `[p_from, p_to]`; demo `2026-09-01..2026-12-24` is left alone when tests use `2090-*` windows

DECISIONS: none (follows §13.2 and D11 order only)

TODO:
1. Owner/Claude: apply migration on `jhvlgjjpwtxpxmshdqza`
2. Owner/Claude: run `supabase/tests/t102_set_weekly_schedule.sql` as service role / SQL Editor, confirm ALL PASSED
3. Part 2 (ChatGPT/Codex): UI grid + readiness check once part 1 is applied
4. Optional: mark DATA_CONTRACT §13.2 from ЗАПЛАНОВАНО to реалізовано after ACCEPTED

FILES:
- `supabase/migrations/20261226090000_t102_set_weekly_schedule.sql`
- `supabase/tests/t102_set_weekly_schedule.sql`
- `docs/T-102_HANDOFF.md`
