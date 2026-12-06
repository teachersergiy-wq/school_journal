-- Close anon/PUBLIC EXECUTE on private helpers (default PUBLIC grant).
-- anon still has no USAGE on schema private, but contract requires revoke all from public, anon.
-- Idempotent. Do not apply until Claude ACCEPTED (live: jhvlgjjpwtxpxmshdqza).

revoke all on all functions in schema private from public, anon;

-- RLS policies call these as authenticated; keep EXECUTE for authenticated only.
grant execute on function private.current_app_role() to authenticated;
grant execute on function private.is_owner() to authenticated;
grant execute on function private.is_journal_teacher(uuid) to authenticated;
grant execute on function private.is_class_teacher(uuid) to authenticated;

-- Future functions in private: no EXECUTE for public/anon by default
alter default privileges in schema private
  revoke execute on functions from public, anon;
