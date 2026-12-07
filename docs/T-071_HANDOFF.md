# T-071 Handoff — schedule_entries and day/week resolvers

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261208090000_schedule_entries.sql`
  - table `schedule_entries` (§4.15)
  - GiST exclusion: no overlap for (teacher_id, weekday, slot_number, validity)
  - triggers: teacher_id = journals.teacher_id; O-1 class+weekday+slot uniqueness
  - RLS: own rows or owner
  - `get_day_schedule(date)`, `get_week_schedule(date)` (security invoker; no day_overrides yet)
- `supabase/tests/t071_schedule.sql`
- `docs/T-071_HANDOFF.md`

VERIFIED:
Static only. **Not applied** to live `jhvlgjjpwtxpxmshdqza` by Grok.

DECISIONS:
- day_overrides / bell exceptions deferred to T-078; resolvers use permanent schedule + calendar_days + term bells.
- O-1 enforced by trigger (no extra class_id column).
- btree_gist required for exclusion constraint.

TODO:
Claude review → ACCEPTED → merge → apply → seed schedule rows if desired → t071_schedule.sql → then T-072.

FILES: listed under CHANGED.
