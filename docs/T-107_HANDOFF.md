# T-107 handoff

PROJECT: school_journal

CHANGED: Resolve lesson work types from the lesson first and its sequence plan item second. Show the effective type in lists, grids and the lesson window. Explain inheritance beside the editor.

VERIFIED: 190 tests passed. npm run check, npm run build and npm run check:subpath passed. Tests cover inheritance, explicit overrides, null grid rows, mock and Supabase mapping.

DECISIONS: Keep inherited values out of lesson writes. Clearing the own type restores the plan type. No database schema changes.

TODO: Review PR and verify CI before merging.

FILES: src/data/lesson-work-type.js, src/data.js, src/data/supabase-repository.js, src/data/journal-grid-model.js, src/data/lesson-status-model.js, src/main.js, test/, service-worker.js, CHANGELOG.md.
