## 2027-01-02 — T-129: average calculation breakdowns

- Clicking each average («сер.», semester, annual and annual thematic) opens an accessible dialog with the student, column, contributing grades, weights and calculated result.
- The breakdown is returned by the same topic and summary calculation functions used by the journal; no duplicate formula implementation or database/schema changes.
- The topic-average dialog retains make-up grade and control-weight editing below the breakdown. Empty averages explain the applicable reason; dialogs support Escape, focus return and scrolling.
- Added regression coverage for all four average breakdowns, missing grades, absence and make-up. Bumped the app-shell cache.

## 2027-01-02 — T-130: complete offline app shell

- Rebuilt `SHELL_FILES` from every local JavaScript entry point and recursively imported module reachable from `index.html`, plus all linked stylesheets and the existing app-shell resources.
- Added an automated test that discovers local JS imports and CSS `@import` dependencies, checks every reachable asset is cached, and verifies every listed shell path exists without maintaining a duplicate file list in the test.
- Bumped the app-shell cache version to `school-journal-shell-v20270102-t130-offline-complete`.

## 2027-01-02 — T-127 REWORK: footer average typography

- Force the semester and topic average headings in `tfoot`, including their buttons, to use the same footer font size as every other footer cell: 7px through 1023px and 9px from 1024px.
- Keep table headers and body values unchanged; bump the app-shell service-worker cache.

## 2027-01-01 — T-128 lesson-window homework

- Added a separate teacher-assigned «Домашнє завдання» text field to the lesson window, outside the student record dialog; it uses the existing `lessons.homework_text` column and `saveLessonHomework` repository method (500-character limit), with no schema changes.
- Empty fields receive the «Опрацювати §, виконати впр.» starter text on focus with the caret after `§`; focus itself does not persist anything. The lesson-window draft participates in unsaved-change detection and survives student-record re-renders; save errors retain the typed text.
- The Supabase lesson-window loader now returns `homeworkText`, matching the lesson list and demo repository. Added responsive styles, regression tests and a service-worker cache bump.

## 2027-01-01 — T-127 term labels, absence borders and footer typography

- Shortened the semester average column labels to «сер. І с-тр» and «сер. ІІ с-тр»; generated headers, cell accessibility labels and summary-dialog titles use the same source labels.
- Reduced all journal footer text, including «Номер уроку» and lesson numbers, to 7px through 1023px and 9px from 1024px.
- Narrowed only the desktop absence button by 1px so the table cell's right border remains visible; lesson column widths and row geometry are unchanged.
- Added regression coverage for labels, accessible output, CSV export compatibility, footer font sizes and absent-cell geometry. Bumped the app-shell service-worker cache.

## 2027-01-01 — T-126 grade font sizing

- Increased only editable thematic, semester and annual grade values by 10%: 15.4px through 1023px and 19.8px from 1024px.
- Kept regular lesson grade font sizes, cell dimensions, padding and line-height unchanged; average columns and unrelated summary values are excluded.
- Added CSS regression tests for both responsive sizes and selector exclusions; bumped the app-shell service-worker cache.

## 2027-01-01 — T-124 planned sequence header

- Removed the misplaced sticky offset from the planned-lesson table header so it remains in normal document flow above the first lesson.
- Kept the mobile card layout unchanged; added CSS regression checks for header positioning and contained horizontal scrolling.
- Bumped the app-shell service-worker cache version.

## 2027-01-01 — T-125 REWORK

- Average display truncation now uses a small floating-point tolerance before `Math.trunc`.
- Summary edit dialog displays only the manual value in the input and the calculated grade as a placeholder; unchanged saves skip persistence.
- Annual lesson loading is covered by the summary error boundary, so a failed fetch does not prevent the journal grid from rendering.
- Added regression tests for truncation edge cases, manual-vs-calculated input, and no-op summary writes.

## 2027-01-01 — T-125 semester and annual summary columns (D19)

- Added weighted semester averages, the annual semester average, and the simple annual thematic average with the D19 missing-topic rules.
- Calculated topic averages now retain full precision; the visible «сер.» value is truncated to two decimals and «Тема» is rounded once from the exact value.
- Semester II loads both semesters' thematic and manual semester marks for the same school year. Calculated semester/year values remain derived and are never persisted to `summary_marks`; clearing a manual value restores its calculated default.
- Added matching mock and Supabase summary behavior, theme-aware summary surfaces, regression tests, and a service-worker cache version bump. No database schema changes.

## 2027-01-01 — T-123 lessons list, homework and status (D18)

- Show only the selected semester's lessons, in chronological order; open the list at the oldest planned lesson (or the last lesson if none are planned).
- Rebuild the lesson rows with continuous number, day/month, topic and inline editable teacher homework text; preserve typed homework on save errors.
- Highlight the first lesson that has not yet ended, using its bell-slot end time; keep scrolling inside the lesson list only.
- Keep the lesson action menu with open/edit/delete protections; add confirmed planned ↔ held status changes with future-date and marks guards.
- Add matching mock repository support for homework text and the future-hold rule; no database schema changes.
## 2027-01-01 — T-122 lessons header and add-lesson dialog (D18)

- Unify the journal header across tabs with class, subject and shared semester context; remove duplicate journal heading rows.
- Keep the lessons actions in one row and move the add-lesson form into a modal with the existing fields, validation and cancel action; remove the duplicate add-substitution shortcut from Lessons.
- Restore quick-save queue waiting, failed-save blocking, loading lock and error feedback on the shared grid semester selector.
- Use one shared planned-list semester selector with “Увесь навчальний рік”; reset preview, result and pagination when it changes.
- Remove the duplicate topbar title, keep all three lesson actions in one mobile row, and explicitly hide the inactive substitution-teacher field.

## 2026-12-31 — T-120 control grade in the topic average (D17)

- Treat the journal cell on an effective control lesson as the control grade regardless of assessment kind; exclude it from ordinary lesson grades.
- Prefer the journal cell over another control assessment; retain control-assessment fallback for an empty cell and existing make-up/absence behavior.
- Add formula and mock-repository regression tests; document D17 in DATA_CONTRACT §14.3.

## 2026-12-30 — T-119 lesson safety and restore

- Hide deletion for held lessons or lessons with records, assessments, or topic marks; offer cancellation instead.
- Map the database delete guard error to clear Ukrainian feedback and add confirmed restore via `restore_lesson` for cancelled, replaced, and unmarked held lessons.
- Keep inactive lessons available from the planned lesson list, lesson dates, and journal week; align the mock repository with Supabase behavior.
- Tighten sequence navigation spacing on 360px screens.

## 2026-12-28 — T-113 shared journal grid

- Use the semester grid on phones and desktops, including topic and semester/year columns.
- Align the first planned lesson at the right edge on entry or semester change, and restore scrolling on return.
- Move semester and export controls into the journal heading. Hide quick entry on phones pending T-114.
- Apply topic and semester styling on phones and show a lessons link when no semesters exist.

## 2026-12-27 — T-105 quick-entry refresh

- Reload topic and semester summaries when the quick-entry queue becomes idle, preserving the grid position, focus and entry mode.

## 2026-12-27 — T-105 semester and year columns

- Added desktop semester attendance and manual semester/year grades. Semester/year averages remain empty until formulas are provided.
- Added summary mark storage and matching mock behavior. Mobile and CSV remain unchanged.

## 2026-12-27 — T-105 topic columns

- Added collapsible desktop topic columns after effective control lessons, with fixed formulas across semester boundaries.
- Added manual grades, make-up grades and control weights, with matching mock storage and save-error handling.
- Updated the app-shell cache and added formula, range and repository tests. Mobile layout and CSV remain unchanged.

## 2026-12-27 — T-111 journal list and desktop grid

- Replaced class and subject selection with a two-column list of individual journals, sorted by numeric grade, class letter, and Ukrainian subject name; each card opens its journal grid directly.
- Added a «Уроки і план» action above the grid that opens the existing lesson screen, preserving its plan and replacement tools and a predictable back path.
- Increased desktop journal grid dimensions and typography by 50% while leaving mobile sizing unchanged; retained sticky student names and date headers.
- Darkened grid lines in the light theme only; dark and colour themes are unchanged.
- Added focused sorting, navigation, desktop sizing, and theme regression tests.

## 2026-12-27 — T-110 start screen and week view

- Simplified the top navigation and Today screen; added a dynamic setup-progress badge and a one-tap theme cycle.
- Simplified Today and Week schedule cards, including work-type colours and accessible work-type labels.
- Added a Week destination to the phone bottom navigation so the view remains reachable on mobile.
- Stacked lesson start/end times on Today cards to prevent overlap with the class and subject title at narrow widths.
- Added regression tests for mobile Week navigation and stacked schedule times.

## 2026-12-27 — T-106 quick journal entry

- Added a desktop quick-entry switch with keyboard navigation, ordered saves, and cell-level error recovery.
- Quick entry changes the journal selection or absence while preserving other lesson marks. Future lessons are not editable.

## 2026-12-26 — T-104 compact desktop journal

- Display a full semester in a compact desktop journal grid with sticky student names and keyboard-accessible lesson actions.
- Restore wizard focus, hide supplementary button labels visually, and constrain class setup on narrow screens.

## 2026-12-27 — T-103 setup wizard
- Added a semester setup checklist and a reminder on Today, with links to the existing settings, journal, plan, and generation screens.
- Read readiness from the selected school year and semester, including shared bells, active students, weekly schedules, topics, and generation preview.
- Added mock support for configured semesters and tests for readiness and wizard navigation.

## 2026-12-26 — T-100 class and journal setup
- Added class creation and editing, student add/rename/deactivation, and a duplicate-aware student import preview with confirmation and one batch request.
- Added subject and journal creation with duplicate-friendly validation in the mock and Supabase repositories.
- Added responsive setup forms and validation/import tests; no database schema changes.
- Guarded class, student, import, subject, and journal submissions against repeat taps; kept CSV text in state across previews.
- Added UTF-8 decoding with Windows-1251 fallback and visible subject-save/load-error messages on the journals screen.
- Added tests for repeated-submit guards, CSV decoding, import text retention, and journal setup messages.

## 2026-12-26 — T-098 desktop interface (rework)
- Added a keyboard-accessible desktop top navigation for today, week, journals, lesson plans and replacements.
- Added desktop width and card-layout styles for today's schedule and the seven-day week grid; mobile breakpoints are unchanged.
- Fixed CSP-safe week-grid positioning without changing CSP; added aligned slot rows, row numbers, and noninteractive gap placeholders in week/day views.
- Added a hint when «План уроків» is opened before choosing a journal.
- Fixed desktop week columns and single-column «Сьогодні» order; widened phone lesson-time column.
- Empty weekdays keep «Канікули або уроків немає»; Saturday and Sunday render only when they have a lesson, with mobile tabs following visible days.
- Added tests for CSP-safe markup, aligned rows, empty-day states, weekend visibility, and day windows. CI and build are pending for this round.

## 2026-12-25 — T-077 lesson-plan editor
- Added a per-journal, per-term lesson-plan editor with topic editing, add/delete, move up/down, and work-type selection.
- Added numbered multiline paste parsing, preview, and append-to-end without replacing existing topics.
- Save the complete ordered plan through the existing `save_lesson_plan` RPC; surface the fixed-item rule and preserve mock parity.
- Added tests for paste parsing, ordered saves, used plan items, and Supabase RPC mapping.

# Changelog — school_journal

## 2026-12-11 — T-064 REWORK
- Roll back a failed journal-radio selection and disable dialog controls while the request is pending.
- Separate a successful write from a failed screen refresh; prevent duplicate submissions after the write has succeeded.
- Restore dialog focus after DOM refresh and derive the grid cell from the refreshed lesson window, without a separate cell request.
- Add focused tests for journal-choice rollback/busy state and save-once behaviour after refresh failure.


## 2026-11-22 — T-060 journal navigation
- Added the signed-in home stub and class → subject → journal navigation flow for mock and Supabase repositories.
- Added persistent home and level-by-level back controls plus navigation-state tests.
- Exposed class and subject identifiers in journal records so the selected pair resolves the corresponding journal.

## 2026-11-23 — T-062 touch target
- Increased the «Журнал» button touch target to at least 44 pixels and removed the empty `:root{}` rule.

## 2026-11-22 — T-062 lesson-to-journal link
- Added a «Журнал» action to the lesson window that returns to the lesson dates for the same journal and focuses the lesson's date.

## 2026-11-23 — T-063 touch target
- Increased the manual lesson form fields to 44-pixel touch targets.

## 2026-11-22 — T-063 manual lesson creation
- Added a date, lesson number (1–10), and topic form to the journal's lesson dates.
- Added RLS-protected lesson insertion with a Ukrainian duplicate lesson message; mock lessons update immediately and remain date-sorted.

## 2026-11-23 — T-032 contract and editor follow-up
- Unified assessment create, update, and delete repository calls around object parameters; added a shared mock/Supabase contract test that also checks record save.
- Preserved unsaved fields and scroll anchoring across student-window refreshes, and allowed repeated exit reasons as the data contract has no unique constraint on them.
- Kept the confirmed absence/assessment exclusion in the application.

## 2026-11-22 — T-032 editable lesson window
- Added lesson-record editing through the existing `save_lesson_record` RPC and direct assessment insert, update, and delete calls.
- Added Ukrainian feedback for board-assessment/refusal conflicts and dependency-free fetch-mock coverage.

## T-030 — GitHub Pages subpath, PNG icons, and continuous integration
- Added a dependency-free subpath check that builds the app, serves it from a temporary `/school_journal/` directory, verifies response status and media types, and rejects root-relative asset URLs.
- Added standard, maskable, and Apple touch PNG icons generated with Node.js built-in modules; kept the existing SVG icon and all earlier changelog entries.
- Added GitHub Actions checks for pull requests and pushes to `main`, pinned to verified action commit hashes.

## T-030 — PWA skeleton (mock data)
- Added a mobile-first Ukrainian sign-in, journals, lesson dates and read-only lesson-window flow.
- Added fictional 8-А students, two subjects, lesson examples and lesson characteristics from DATA_CONTRACT.
- Added an in-memory repository and explicit Supabase integration stub; no database calls or credentials.
- Added static PWA manifest and app-shell-only service worker (no offline data writes).
- Relative asset paths for GitHub Pages project sites (e.g. `/school_journal/`).
- Added zero-dependency Node build/dev/preview/check scripts and stack documentation.

## 2026-11-01 — T-020 (Grok)
- Added `supabase/` folder with core schema migration.
- Enums: app_role, hw_status, exit_reason, assessment_kind.
- Tables: profiles, classes, students, subjects, journals, lessons, behavior_marks, lesson_records, lesson_record_behavior, lesson_exits, assessments.
- RLS policies for owner / teacher (own journals only).
- Helper functions: current_app_role, is_journal_teacher, is_class_teacher.
- RPC: save_lesson_record (upsert record + behavior + exits).
- Synthetic seed (behavior marks, subjects, one class, 10 fictional students).
- No secrets, no real student data.
- 2026-12-02 — T-081: Replaced `DATA_CONTRACT.md` with the owner-approved v1.2 content byte-for-byte (SHA-256: `e32eb32c21a69a72fd5e0402fe5541db59de5cb09db9ca955d38010b4aa6259a`).

## 2026-12-02 — T-061 class journal grid
- Added a student-by-lesson journal grid with month navigation, selected journal marks, absent markers, highlighted independent/control columns, and lesson-window navigation.
- Added mock/Supabase `getJournalGrid` support with 1000-row pagination and expanded synthetic fixtures.
## 2026-12-27 — T-107 work types from the lesson plan

- Show the effective work type in journal grids, lesson lists, and lesson windows.
- Keep inherited plan types separate from the lesson's own type when editing.

## 2026-12-27 — T-108 settings and themes

- Centralized setup links and account actions in settings.
- Added persistent light, dark and color themes with a palette proposal for owner review.


## 2026-12-28 — T-115 held lessons in topic calculations

- Count only held lessons attended by the student in topic calculations. Future lessons do not contribute grades.
- Synchronize held statuses before loading journal inputs. Manual topic values remain available.

## 2026-12-28 — T-114 touch quick entry

- Added a phone quick-entry panel for grades, absence and clearing, with automatic movement down the lesson column.
- Reused the desktop save queue, error indicators and future-lesson restrictions. Made topic headers vertical on phones.
## 2026-12-29 — T-116 journal tabs

- Add journal tabs and a shared semester selection.
- Keep journal week navigation independent and preserve the return path from lessons.

## 2026-12-29 — T-116 review fixes

- Show lesson status, kind and topic in the journal schedule and open lessons through the schedule workflow.
- Select the lesson’s semester when opening its journal and ignore stale week responses.

## 2026-12-29 — T-117 sequence navigation

- Add previous and next controls for lessons and student dialogs.
- Wait for writes and confirm discarded drafts before switching.

## T-123 review fixes
- Preserve the lesson-list scroll position across homework-save re-renders within the same semester.
- Contain the screen-reader-only label inside the scroll region and tune the viewport height to prevent page-level overflow.
- Reload substitutions through the selected-semester lesson-list loader so rows remain filtered and oldest-first.

### T-129 REWORK
- Format all weights and calculation sums in average breakdown dialogs to at most two decimals with a decimal comma; preserve the D19 calculation.
- Restore the term/year average button font size to the original cell scale without shrinking the cell.
- Explain the all-lessons-absent case even when a makeup grade is present; add rendered-output regression coverage for five thematic grades.

- T-129 follow-up: keep the semester breakdown reason `null` when valid grades produce an average; show the no-data fallback only when the selected semester is absent. Add coverage for all three non-empty average breakdowns.
