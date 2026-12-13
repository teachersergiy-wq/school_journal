# T-094 Handoff (REWORK round 4)

PROJECT: school_journal  
BRANCH: `grok/T-094`  
PR: #36

## CHANGED (r4 поверх r3)
- `supabase/migrations/20261213010100_held_rule.sql` — `lesson_time_passed`: кінець доби без дзвінка = `time '23:59:59'` (без `.999`).
- `supabase/tests/t073_plan.sql` — insert `kind='substitution'` з `other_teacher_name = '[ДЕМО] sub-teacher'`.
- `supabase/tests/t092_numbering.sql` — окремий insert substitution з `other_teacher_name = '[ДЕМО] T-092 sub-teacher'` (CHECK T-094).
- `t091_absent.sql` — substitution/replaced inserts немає; змін не було.

## CHANGED (r3, лишається)
- Три міграції `20261213010000` / `10050` / `10100` (D6+D7+D8, reports, held rule).
- `t094_replacements.sql` — ізольована секція D7, boundary `p_now`, no-bell, grants, held topic.
- `t073_plan.sql` — D7 (extra не їсть план) + D8 (typed wins, still counts).

## D8 (2026-12-13)
- Звичайний запланований урок без `plan_item_id` завжди займає пункт плану.
- `effective_topic` = btrim(введений текст), якщо не порожній; інакше тема плану.
- Те саме після extra→regular.
- Extra ніколи не займає пункти (D7).
- `mark_lesson_held` / `try_hold_lesson` заповнюють topic з плану лише коли введений порожній.

## get_lessons_replaced — тема
- Замінені уроки не в counting; звіт: `coalesce(plan effective_topic якщо є, stored topic)` — зазвичай stored (часто порожній).

## set_lesson_replaced на held з plan_item_id
- Статус → replaced; тригер T-073 (clear_plan_on_unhold) звільняє `plan_item_id`, пункт плану знову вільний. Перевіряється assert у t094.

## VERIFIED
- **NOT RUN** Grok проти live DB `jhvlgjjpwtxpxmshdqza` (немає SQL executor з цього агента).
- Claude: dry-run міграцій `20261213010000` → `10050` → `10100`, потім t094 + t073 + t092 + t091 в **одній** транзакції з **ROLLBACK**.

## TODO
Claude ACCEPTED → сигнал власника → apply. Grok на live не застосовує.

## FILES
- `supabase/migrations/20261213010000_replacements_held_rule.sql`
- `supabase/migrations/20261213010050_reports_and_columns.sql`
- `supabase/migrations/20261213010100_held_rule.sql`
- `supabase/tests/t094_replacements.sql`
- `supabase/tests/t073_plan.sql`
- `supabase/tests/t092_numbering.sql`
- `docs/T-094_HANDOFF.md`
