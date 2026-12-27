# Data contract — T-105 decisions (supplement to `DATA_CONTRACT.md` section 14)

> Перенесено до v1.5 (ACCEPTED 2026-12-27).

Owner's answers, 2026-12-27. **Where this file differs from section 14 or 4.21–4.23, this file wins.**

## Closed questions of 14.6
1. «Пропуски» counts the «н» of that semester only. Computed by the application, not stored.
2. N = 0 (the student missed every lesson of the topic): the calculated cells are empty.
3. Fixed formulas (14.3) first; the formula editor comes later. **Not in this stage:** table `grade_formulas` (4.23), enum `grade_formula_metric`, their rights and section 14.4.
4. The first topic of the year starts with the first lesson of the journal; a topic crossing the semester boundary runs from the previous control work.

## Correction: inherited work type (Claude)
A control work often has `lessons.work_type` NULL and takes the type from the lesson plan (T-107, T-109). Therefore:
- no `CHECK` `lessons_control_weight_requires_control` on `lessons.control_weight`; only `control_weight > 0`;
- no trigger on `topic_marks` that requires `lessons.work_type = 'control'`;
- the application finds the control works by the effective work type (the same as in the journal grid) and writes `topic_marks` and `control_weight` only for them.

## Database scope for this stage (Grok)
- `lessons.control_weight numeric(3,1) NULL`, `> 0`;
- table `topic_marks` (4.21, without the work-type trigger);
- table `summary_marks` (4.22);
- RLS as in section 5 (a teacher sees and changes only rows of their own journals; owner all; `anon` nothing);
- no new RPC; a rolled-back SQL test.

Manual values: grey = calculated, black bold = the teacher's; deleting the teacher's value returns the calculated one; scale 1–12.
