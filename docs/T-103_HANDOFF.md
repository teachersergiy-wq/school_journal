# T-103 handoff

PROJECT: school_journal — setup wizard

CHANGED:
- Added an ordered setup checklist for the selected semester and a reminder on Today.
- Steps open the existing academic settings, class, journal, weekly schedule, plan editor, and lesson generation screens.
- Added readiness checks for both semesters, non-working days, active students, journals, matching bells, weekly entries, topics, and generation preview.
- Updated mock handling for configured semesters and bell schedules.

VERIFIED:
- Local npm test: 166/166 passed. npm run check passed.
- CI run 52020883074 passed at 70e62f5: 166/166 tests, static checks, build, and Pages subpath.
- Responsive layout uses native controls and a desktop grid. Manual browser checks at 360px and 1024px remain pending.

DECISIONS:
- No schema changes. A non-working day entry indicates calendar setup because the existing data has no explicit completion flag.
- Generation is complete when every journal has existing lessons and the preview reports no additions or removals.

TODO:
- Confirm CI and manual responsive and keyboard checks.
- Claude review and owner merge decision.

FILES:
- src/data/setup-readiness.js
- src/setup-wizard-ui.js
- src/main.js
- src/data.js
- src/data/supabase-repository.js
- src/academic-settings-ui.js
- src/weekly-schedule-ui.js
- src/styles.css
- service-worker.js
- test/setup-readiness.test.js
- test/setup-wizard-ui.test.js
