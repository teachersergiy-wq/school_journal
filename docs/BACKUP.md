# Backup and restore — school_journal (T-043)

## Why
Supabase **Free** has no automatic daily backups. After the 2026-12-06 loss of the old project, recovery was schema + demo only. This mechanism exports **public** schema and data on a schedule so a repeat is not a total data loss.

Schema truth remains `supabase/migrations/` in git. This dump is for **data** (and a full public schema snapshot for emergency restore).

## Chosen approach
**GitHub Actions + `pg_dump` → Actions artifact (90 days).**

| Choice | Reason |
|---|---|
| Actions artifact, not a private backup repo | No extra repo to maintain; free storage ~90 days; enough for weekly dumps at current volume |
| `pg_dump --schema=public` | Includes all app tables; **excludes** `auth.users` (passwords/keys never in this backup) |
| Secret `SJ_BACKUP_DB_URL` | Privileged DB URI never in code, Hub, or logs |
| Weekly (Monday 04:17 UTC) + `workflow_dispatch` | Class ~30 pupils, few dozen schedule rows per term (DATA_CONTRACT §7); weekly is enough; manual run before holidays |

**Not chosen:** SQL function in `ops` returning a JSON snapshot via Data API — would need careful grants (cannot be `anon` once real pupil data exists) and is awkward for full schema restore. Keep-alive stays the only `anon`-callable ops RPC.

Draft notes from `grok/T-023-docs` (`docs/T-043_BACKUP_EXPORT.md`) are superseded by this file + `.github/workflows/backup.yml`.

## Owner setup (once)

1. Supabase Dashboard → **Project Settings → Database → Connection string → URI**.
2. Use the **direct** connection (`db.<project-ref>.supabase.co`, port **5432**), not the transaction pooler, for dumps.
3. Ensure the URI includes SSL (typically `?sslmode=require`).
4. GitHub repo **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: `SJ_BACKUP_DB_URL`
   - Value: the URI (user `postgres` or `postgres.<ref>`, database `postgres`)
5. **Actions → Database backup (public schema) → Run workflow** once to verify.
6. Confirm an artifact `school-journal-public-backup` appears on the run (download is a `.sql.gz`).

Do **not** paste the URI into issues, Hub markdown, or chat.

## What is in the dump
- Schema `public` only: tables, views, functions, sequences, types that live there.
- Data in those tables (demo students today; later real lists).
- **Not** included: `auth.*`, Storage, Realtime, vault secrets.

## Download a backup
1. GitHub → **Actions** → workflow **Database backup (public schema)**.
2. Open a successful run → **Artifacts** → `school-journal-public-backup`.
3. Download and gunzip: `gunzip school_journal_public_YYYYMMDDThhmmssZ.sql.gz`.

## Restore (manual, human in the loop)

**Never** restore blindly over production without a dry run.

### A. New empty Free project (disaster recovery)
1. Create a new Supabase Free project.
2. Apply migrations from this repo in order (`supabase/migrations/` or SQL Editor), **or** restore schema from the dump if migrations are unavailable.
3. Restore data (or full public dump):
   ```bash
   gunzip -c school_journal_public_….sql.gz \
     | psql "$NEW_PROJECT_DB_URL"
   ```
4. Re-create the **owner** Auth user via Dashboard invite (as after the 2026-12-06 incident). Do not insert into `auth.users` by SQL.
5. Point the app (`SJ_SUPABASE_URL` / anon key / Pages vars) at the new project.
6. Re-add `SJ_BACKUP_DB_URL` for the new project.

### B. Local Postgres dry run
```bash
createdb sj_restore_test
gunzip -c school_journal_public_….sql.gz | psql sj_restore_test
# spot-check: \dt public.*  and row counts
dropdb sj_restore_test
```

### C. Partial table repair on live
Prefer a targeted `COPY`/`INSERT` from a dump opened offline. Full `psql` restore over a live project with existing Auth is risky; use only with a clear plan and a prior dump.

## Security
- No new `anon` grants.
- Dump artifacts are visible to anyone with **read access to Actions artifacts** on this public repo. While data are synthetic `[ДЕМО]`, that is acceptable; **before real pupil data**, either:
  - make the repository private, or
  - switch artifact upload to a **private** repo / encrypted external store (follow-up task).
- Workflow does not print the connection string or dump body.

## Cadence
| Trigger | When |
|---|---|
| Schedule | Monday 04:17 UTC |
| Manual | Actions → Run workflow (before long breaks) |

Retention: **90 days** per artifact (GitHub default for this setup).
