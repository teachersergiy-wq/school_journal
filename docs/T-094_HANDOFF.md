# T-094 Handoff (REWORK round 3)

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261213010000_replacements_held_rule.sql` — column, D7/D8 plan_assignments, kind rules, substitution/replaced RPCs; mark_lesson_held keeps typed topic (D8)
- `supabase/migrations/20261213010050_reports_and_columns.sql` — reports, schedule columns, REVOKE ALL + GRANT SELECT on views
- `supabase/migrations/20261213010100_held_rule.sql` — school_now, lesson_time_passed (Kyiv wall-clock), try_hold (D8), sync, triggers
- `supabase/tests/t094_replacements.sql` — isolated D7/D8 fixture; boundary p_now; no-bell; anon/no-profile; view grants; held keeps typed topic
- `supabase/tests/t073_plan.sql` — aligned with D7 (extra no plan) and D8 (typed wins, still counts)
- `docs/T-094_HANDOFF.md`

D8 (2026-12-13):
- Regular planned without plan_item_id always counts (occupies plan position).
- effective_topic = btrim(stored topic) if non-empty, else plan topic.
- Same after extra→regular (typed text shown).
- Extra never counts (D7).
- mark_lesson_held / try_hold_lesson fill topic from plan only when stored is empty.

get_lessons_replaced topic:
- Replaced lessons are not in counting and usually have no plan assignment.
- Report uses coalesce(plan effective if any, stored topic); typically stored (often empty).

set_lesson_replaced on held with plan_item_id:
- Status becomes replaced; plan_item_id stays (item remains used). Tested in t094.

VERIFIED:
- **NOT RUN** by Grok against live DB `jhvlgjjpwtxpxmshdqza` (no executor SQL access from this agent).
- Claude: please dry-run migrations 20261213010000 → 10050 → 10100 then t094 + t073 + t092 + t091 in one ROLLBACK transaction.

Regression notes (t073):
- Step 4 previously expected extra to take T1 and shift L1→T2; under D7 extra does not consume plan (needs typed topic).
- Step 6 previously expected manual topic to leave plan_item_id null; under D8 typed text is shown but the lesson still counts, so L2 stays on T2.

t092 / t091: no assumption that typed regular topic skips counting; no change required beyond static review.

TODO:
Claude ACCEPTED → owner signal → apply. No live apply from Grok.

FILES:
- `supabase/migrations/20261213010000_replacements_held_rule.sql`
- `supabase/migrations/20261213010050_reports_and_columns.sql`
- `supabase/migrations/20261213010100_held_rule.sql`
- `supabase/tests/t094_replacements.sql`
- `supabase/tests/t073_plan.sql`
- `docs/T-094_HANDOFF.md`
