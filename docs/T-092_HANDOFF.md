# T-092 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261212090000_lesson_numbering.sql`
  - view `v_lesson_numbers` (single source of truth): continuous_number only for `kind = regular` and `status in (planned, held)`, ordered by `(lesson_date, lesson_number)` over the whole journal (all terms)
  - `get_journal_sequence`: numbers from the view; `p_term_id` filters rows only (NULL = whole year); plan columns unchanged
  - `get_day_schedule` / `get_week_schedule`: continuous_number from the same view (whole year, regular only)
  - `v_lesson_window`: added `lesson_kind`, `lesson_continuous_number` (joined once per lesson, not per student)
- `supabase/tests/t092_numbering.sql`
  - chronological order, insert-earlier renumber, date move, same-day slots, delete gap
  - extra / substitution / cancelled / replaced → NULL, no shift
  - same number in sequence / v_lesson_numbers / v_lesson_window / day / week
  - **G.8 fix (REWORK):** day/week checks place the lesson on a real `schedule_entries` weekday+slot for the demo journal (discover existing se, or temporary se); previous version used slot 9 on Thu/Fri which the schedule never emits
  - whole-year continuation across terms; p_term_id filter
  - anon denied
  - acceptance G.11: 3/w → 48 then 49..105; 2/w and 5/w independent from 1
- `docs/T-092_HANDOFF.md`

VERIFIED:
Static packaging. Previous Claude dry-run: chronology + acceptance G.11 PASS; G.8 day/week FAIL due to test/schedule mismatch (not numbering logic). **This revision addresses that.** Claude should re-run migration + `t092_numbering.sql` in a rolled-back transaction on the live DB.

DECISIONS:
- D5: number only regular planned/held; whole school year; each journal independent.
- Single source: `v_lesson_numbers`. Day/week join it by lesson_id after matching schedule_entries → lessons.
- Plan-topic logic (T-073 / D7) untouched.
- Performance: numbering is a window over lessons of one journal; day schedule joins the view once per matched lesson row (no per-student recompute).

TODO:
Claude dry-run again → ACCEPTED → owner signal → apply → run tests.

FILES:
- `supabase/migrations/20261212090000_lesson_numbering.sql`
- `supabase/tests/t092_numbering.sql`
- `docs/T-092_HANDOFF.md`
