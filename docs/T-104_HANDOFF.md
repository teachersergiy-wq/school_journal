# T-104 handoff

## PROJECT
school_journal · T-104 · codex/T-104

## CHANGED
- Desktop journal displays the selected semester in a compact, horizontally scrollable table.
- Dates are vertical, continuous numbers appear in the footer, and student names stay visible while scrolling.
- Date and cell buttons open the existing lesson and student views. The lesson menu is available by right click or Shift+F10.
- Added grey absence markers and yellow work columns. The mobile journal remains unchanged.
- Restored focus on return to the setup wizard, added the missing visually hidden text style, and constrained the classes screen at narrow widths.

## VERIFIED
- `npm test` — 171 passed.
- `npm run check`, `npm run build`, `npm run check:subpath` — passed.
- Automated tests cover semester selection, future cells, table actions and wizard focus.
- Browser viewport verification at 360, 1024, 1366 and 1920 px could not be completed in the local environment.

## DECISIONS
- Desktop starts at 1024 px. Semester boundaries come from existing terms for the journal's school year.
- No database schema changes.

## TODO
- Verify the layout at the specified viewport widths and keyboard navigation in a browser during review.

## FILES
- src/main.js
- src/data/journal-grid-desktop.js
- src/journal-grid.css
- src/setup-wizard-ui.js
- src/styles.css
- service-worker.js
- test/journal-grid-desktop.test.js
- test/setup-wizard-ui.test.js

## Review 2026-12-27
- Desktop opens the semester containing today when no explicit month or lesson is supplied. During a break it retains the last started semester.
- Empty-state guidance refers to semesters, CSV defaults to the displayed semester range, and unnumbered columns have dashed edges.
- Added tests for the default semester, explicit dates, empty state and unnumbered columns.
- Local test suite: 175 passed. Build and subpath checks passed. Browser checks of this revision remain for review.
