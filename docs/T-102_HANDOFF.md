# T-102 Handoff — set_weekly_schedule (part 1)

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261226090000_t102_set_weekly_schedule.sql` — `public.set_weekly_schedule(date, date, jsonb) returns integer` per DATA_CONTRACT §13.2
- `supabase/tests/t102_set_weekly_schedule.sql` — rolled-back tests (close, pre-period tail, **in-period tail**, overlap, second semester, lessons untouched, anon deny)
- `docs/T-102_HANDOFF.md`

REWORK (2026-12-26):
- Removed temp table `t102_tails` and `DELETE` without a real filter target for safeupdate.
- In-period tails stored in `v_tails jsonb`, then `DELETE … WHERE teacher_id / valid_from range`, then `INSERT … SELECT … FROM jsonb_to_recordset(v_tails)`.
- Test adds row that starts inside `[p_from, p_to]` and ends after `p_to`; asserts tail at `p_to + 1`.

VERIFIED:
- Code review against §13.2 and T-071 constraints (23P01 / O-1 23505): static only.
- **SQL test: не запускався** — немає NOTICE з live SQL Editor / service role. До появи NOTICE у цьому файлі тест **не** вважається пройденим.
- **Live apply on `jhvlgjjpwtxpxmshdqza`:** not executed from Grok (no DB credentials).

### Apply checklist (fill after live run)
- Migrations after apply: previous count + 1 (`t102_set_weekly_schedule`; version = Supabase apply timestamp)
- Test result: **не запускався** → after run paste NOTICE lines here
- Conflicts with existing semester-I schedule: expected **none** when using `2090-*` windows; function only mutates current teacher's rows overlapping `[p_from, p_to]`

DECISIONS: none

TODO:
1. Owner/Claude: apply migration on `jhvlgjjpwtxpxmshdqza`
2. Owner/Claude: run `supabase/tests/t102_set_weekly_schedule.sql`, paste NOTICE into VERIFIED
3. Part 2 (ChatGPT/Codex) after part 1 ACCEPTED + applied
4. Optional: mark DATA_CONTRACT §13.2 реалізовано after ACCEPTED

FILES:
- `supabase/migrations/20261226090000_t102_set_weekly_schedule.sql`
- `supabase/tests/t102_set_weekly_schedule.sql`
- `docs/T-102_HANDOFF.md`
