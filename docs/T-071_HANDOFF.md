# T-071 Handoff — schedule_entries (REWORK)

PROJECT: school_journal

CHANGED (REWORK on Claude review):
- `get_day_schedule`: requires a term covering the date; **0 rows** outside term (no NULL times); inner join bells
- `enforce_schedule_class_slot_unique`: **SECURITY DEFINER** + `search_path=''` (cross-teacher O-1)
- single `create extension if not exists btree_gist` (errors not swallowed)
- `t071_schedule.sql`: O-1 two journals; times; week; off-day; outside term; non-owner 0 rows; teacher-mismatch exact message

VERIFIED: static only; not applied to live by Grok.

OWNER DECISIONS OPEN (from Claude):
- (a) O-1 forbids two subjects same class same slot (subgroups?) — confirm
- (b) should get_day_schedule filter by auth.uid() for owner?

TODO: Claude re-check → ACCEPTED → merge → apply on jhvlgjjpwtxpxmshdqza.
