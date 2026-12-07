# T-071 Handoff (REWORK3)

PROJECT: school_journal

CHANGED:
1. `seed_demo_cleanup.sql` — schedule delete **only** `room like '[ДЕМО]%'`; no date-range wipe; no `delete … where journal_id = v_journal`
2. `t071_schedule.sql` — documents hide-when-no-bell: temp entry slot 8, assert 0 rows from `get_day_schedule`, delete entry
3. O-1: `pg_advisory_xact_lock(hashtextextended(class:weekday:slot))` before conflict count
4. `get_week_schedule`: `generate_series(0,6)` + `p_week_start + i` (no timestamptz interval)

VERIFIED:
- Migration / seed / tests on `jhvlgjjpwtxpxmshdqza`: **NOT RUN** (Grok has no Supabase SQL access)
- security.sql §11: **NOT RUN**
- Static review of SQL only

DECISIONS (pending owner):
(a) O-1 vs subgroups (b) owner sees all teachers (c) no-bell: hide (current) vs empty time

TODO: Claude ACCEPTED → merge → apply → seed → tests (Claude)
