# T-071 Handoff (REWORK4)

PROJECT: school_journal

CHANGED:
1. `get_day_schedule(p_day date, p_teacher_id uuid default null)`
   `get_week_schedule(p_week_start date, p_teacher_id uuid default null)`
   — null = all rows allowed by RLS; set = filter that teacher; non-owner + other id → 0 rows.
   One-arg overloads dropped.
2. Left join on bells: no bell → NULL `starts_at`/`ends_at` (owner decision c).
3. Tests: no-bell expects 1 row + NULL times; slot-3 times; teacher filter cases.
4. O-1 unchanged (no subgroups). Advisory lock retained.

VERIFIED:
- migration / seed / t071 / cleanup / security.sql §11 on `jhvlgjjpwtxpxmshdqza`: **NOT RUN** (Grok has no Supabase SQL access)
- Static review of SQL only

DECISIONS applied (owner 2026-12-08):
(a) O-1 stays (b) optional teacher filter (c) show no-bell with empty times

TODO: Claude dry-run → ACCEPTED → merge → apply
