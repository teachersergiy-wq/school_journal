# T-105 Handoff — topic / summary marks (database)

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261227210000_t105_topic_summary_marks.sql`
  - `lessons.control_weight numeric(3,1) NULL` + CHECK `> 0` (no work_type CHECK; effective control is app-side per DATA_CONTRACT_T-105)
  - `public.topic_marks` (§4.21): unique (lesson_id, student_id); grades 1–12; makeup_grade; RLS via lessons → journal teacher / owner
  - `public.summary_marks` (§4.22): xor term_id / school_year; partial unique indexes; value 1–12; RLS via journal_id
  - grants: `revoke all … from public, anon, authenticated` then SIDU to authenticated (no TRUNCATE/TRIGGER/REFERENCES)
  - no new RPC
- `supabase/tests/t105_topic_summary_marks.sql` — structure, CHECKs, unique, anon privilege deny, owner JWT write, stranger seed-then-deny; all mutating blocks ROLLBACK
- `docs/T-105_HANDOFF.md`

REWORK (2026-12-27):
1. Final `raise notice` moved inside a `DO` block (was bare SQL → syntax error).
2. Anon block: catch `insufficient_privilege`; fail if SELECT succeeds.
3. Stranger block: insert seed rows in the same transaction, switch JWT, assert 0 rows visible and insert rejected.
4. Migration: `revoke all … from authenticated` before grant on both new tables (default TRUNCATE bypasses RLS).

REWORK 2 (2026-12-27):
1. Block (d): bare `perform set_config` → `select set_config` (PERFORM is plpgsql-only).
2. Block (e) stranger inserts: only `when insufficient_privilege` (removed `when others`, which could mask a successful insert).
3. Local/live SQL run still **not** executed from Grok (no DB credentials / wait for Claude); after ACCEPTED, paste NOTICE into VERIFIED.

CONTRACT:
- DATA_CONTRACT.md v1.5 §§4.6 (control_weight), 4.21–4.22, 5, 14
- Override file: `docs/DATA_CONTRACT_T-105.md` (no grade_formulas / 4.23 in this stage)

VERIFIED:
- Static review against contract and existing RLS helpers (`private.is_owner`, `private.is_journal_teacher`).
- **SQL test: не запускався** — немає NOTICE з live SQL Editor / service role. До появи NOTICE у цьому файлі тест **не** вважається пройденим.
- **Live apply on `jhvlgjjpwtxpxmshdqza`:** not executed from Grok (instruction: wait for Claude verdict).

### Apply checklist (fill after live run)
- Migrations after apply: previous count + 1 (`t105_topic_summary_marks`)
- Test result: **не запускався** → after run paste NOTICE lines here
- Expected NOTICE subset: `t105 structure OK`, `control_weight rejects 0`, `topic_marks unique ok`, `summary_marks xor ok`, `anon denied topic_marks`, `owner write under RLS ok`, `stranger RLS ok`, `t105 tests finished`

DECISIONS: none (followed closed Qs of §14.6 and T-105 supplement)

TODO:
1. Claude: re-review PR vs DATA_CONTRACT v1.5 + DATA_CONTRACT_T-105.md + REWORK notes
2. Owner/Claude: apply migration on `jhvlgjjpwtxpxmshdqza` only after ACCEPTED
3. Owner/Claude: run `supabase/tests/t105_topic_summary_marks.sql`, paste NOTICE into VERIFIED
4. ChatGPT/Codex: app columns (topic / semester / year / attendance) after DB ACCEPTED + applied

FILES:
- `supabase/migrations/20261227210000_t105_topic_summary_marks.sql`
- `supabase/tests/t105_topic_summary_marks.sql`
- `docs/T-105_HANDOFF.md`
