# T-071 Handoff (REWORK2)

PROJECT: school_journal

CHANGED:
- `btree_gist` via `create extension if not exists btree_gist with schema extensions`
- exclusion test uses second class (23P01 before O-1)
- O-1 DEFINER retained; tests clean helper journals/subjects
- demo schedule Tue slot 3 in `seed_demo.sql`; cleanup removes it
- `get_week_schedule` asserts >=1 row
- entries without bell omitted intentionally (times always set)

VERIFIED: static only; not applied by Grok.

OWNER OPEN: O-1 vs subgroups; owner sees all teachers via RLS.

TODO: Claude ACCEPTED → merge → apply → seed_demo → t071_schedule.sql
