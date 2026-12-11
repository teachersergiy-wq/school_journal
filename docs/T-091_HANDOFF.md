# T-091 Handoff

PROJECT: school_journal

CHANGED:
- `supabase/migrations/20261211100000_absent_without_assessments.sql`
  - pre-check aborts if existing violations
  - `enforce_absent_without_assessments` on `lesson_records` and `assessments`
  - advisory xact lock on (lesson_id, student_id)
- `supabase/tests/t091_absent.sql`
- `docs/T-091_HANDOFF.md`

VERIFIED:
Static only. **NOT RUN** on live.

DECISIONS:
- Security model: **SECURITY INVOKER** like `enforce_board_exclusivity` (runs as the writer; RLS still applies to the checks). `REVOKE ALL … FROM public, anon, authenticated` so the function is not callable from the client.
- **SQLSTATE `23514`** (check_violation). Message prefix: **`absent_with_assessments:`**
  - absent side: `absent_with_assessments: cannot mark student absent while assessments exist for this lesson`
  - assessment side: `absent_with_assessments: cannot add assessment for an absent student on this lesson`
- App mapping: «Спершу видаліть оцінки, потім позначайте учня відсутнім.» / mirror for the assessment side.

Query to find violations before apply:
```sql
select lr.lesson_id, lr.student_id, count(a.id) as assessments
from public.lesson_records lr
join public.assessments a
  on a.lesson_id = lr.lesson_id and a.student_id = lr.student_id
where lr.is_absent
group by 1, 2;
```

TODO:
Claude: check live violations → ACCEPTED → owner signal → apply → t091_absent.sql

FILES: listed under CHANGED.
