# T-106 handoff

## PROJECT
school_journal · T-106 · codex/T-106

## CHANGED
- Added desktop quick entry for journal grades and absence, with keyboard navigation and an off switch.
- Added ordered saves, error rollback, and checks for existing marks and future lessons.
- Added a focused record read for both repositories. The database schema is unchanged.

## VERIFIED
- Automated tests cover validation, mock and simulated Supabase parity, preservation of other assessments, failed saves, and keyboard navigation.
- Chrome: filled a complete five-student column using only the keyboard in a 1366 px local fixture using the production grid renderer and quick-entry controller.

## DECISIONS
- A typed grade updates the selected current assessment or selects a new current assessment. Other assessment values remain intact.
- Delete clears the journal selection or absence. It retains assessment history.
- A planned lesson today is editable after its bell starts. Missing bell times prevent quick entry.

## TODO
- Review the PR. Live Supabase writes were not exercised.

## FILES
- src/main.js
- src/quick-journal-ui.js
- src/data/quick-journal.js
- src/data/journal-grid-desktop.js
- src/data.js
- src/data/supabase-repository.js
- src/journal-grid.css
- service-worker.js
- test/quick-journal.test.js
- test/quick-journal-ui.test.js
- CHANGELOG.md
