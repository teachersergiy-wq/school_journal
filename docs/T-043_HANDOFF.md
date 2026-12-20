# T-043 Handoff

## PROJECT
school_journal — free backup/export (Supabase Free has no daily backups)

## CHANGED
- `.github/workflows/backup.yml` — weekly + manual `pg_dump --schema=public` → gzip → Actions artifact (90 days)
- `docs/BACKUP.md` — setup, download, restore steps; security notes
- Supersedes draft `docs/T-043_BACKUP_EXPORT.md` on `grok/T-023-docs` (manual dump only)

## DECISIONS
1. **Approach A (Actions + artifact)**, not ops SQL JSON snapshot: full plain SQL restore path; no new `anon`/authenticated dump RPC; matches keep-alive style (scheduled Action + secret/vars).
2. **Secret `SJ_BACKUP_DB_URL`** — owner adds once (direct Postgres URI, SSL). Required for the workflow to run.
3. **Weekly Monday 04:17 UTC** — adequate for DATA_CONTRACT §7 volumes; `workflow_dispatch` for holidays.
4. **`--schema=public` only** — never `auth.users`.
5. **Artifact on public repo** — OK while data are synthetic; before real pupils, tighten storage (private repo or encryption) — noted in BACKUP.md, not implemented here.

## VERIFIED
- Workflow file and docs reviewed statically.
- **NOT RUN** end-to-end: secret not present in this agent environment; owner must add `SJ_BACKUP_DB_URL` and trigger **Run workflow** once. Claude should check the first Actions run (green, artifact present, no secret leakage in logs).

## TODO
- Owner: set `SJ_BACKUP_DB_URL`, run workflow once, download artifact smoke-check.
- Claude: review diff + first successful run → ACCEPTED / REWORK.
- Later: private/encrypted retention when real student data exists.

## FILES
- `.github/workflows/backup.yml`
- `docs/BACKUP.md`
- `docs/T-043_HANDOFF.md`
