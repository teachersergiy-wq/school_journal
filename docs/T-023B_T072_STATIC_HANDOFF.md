# T-023B / t072 static update

PROJECT: school_journal  
BRANCH: `grok/T-023B-t072-static`

## CHANGED
- `supabase/tests/t072_lessons.sql` — aligned with post T-078 / T-094 API:
  - `generate_lessons` selects `created, skipped_exists, skipped_calendar, removed, kept_with_data`
  - replaced fixture includes `other_teacher_name` (T-094 CHECK)
  - whole script in `begin…rollback`
  - softer demo held / records asserts for NEW DB
  - schedule calls tolerate extra columns (T-078/T-097)
- `docs/T-023B_T072_STATIC_HANDOFF.md`

## VERIFIED
**NOT RUN** against live `jhvlgjjpwtxpxmshdqza` (no SQL executor). Static packaging only.

## TODO
- Claude or owner: run `t072_lessons.sql` + `t094_replacements.sql` + `rls_checks.sql` in rolled-back transactions on NEW DB for full T-023B report.
- Fill `docs/RLS_TEST_REPORT.md` with live results after run.

## FILES
- `supabase/tests/t072_lessons.sql`
- `docs/T-023B_T072_STATIC_HANDOFF.md`
