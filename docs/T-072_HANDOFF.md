# T-072 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261210090000_lesson_status_generation.sql`
  - enums lesson_status, lesson_kind, work_type
  - lessons.status/kind/work_type/note; existing → held
  - generate_lessons(term_id)
  - get_journal_sequence(journal_id, term_id)
  - get_day_schedule / get_week_schedule extended with lesson_* + continuous_number
  - v_lesson_window appends lesson_status, lesson_work_type
- `supabase/tests/t072_lessons.sql`
- `docs/T-072_HANDOFF.md`

VERIFIED:
Static packaging only. **NOT RUN** on live `jhvlgjjpwtxpxmshdqza` (Grok has no Supabase SQL access).

DECISIONS:
- Past dates still generated as planned (card default).
- plan_item_id deferred to T-073.
- day_overrides / bell exceptions deferred to T-078 (comment in generate_lessons).

TODO:
Claude ACCEPTED → owner signal → apply → run t072_lessons.sql → T-073.

FILES: listed under CHANGED.
