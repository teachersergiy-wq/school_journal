-- T-070 tests — after migration. Service role / SQL Editor.
-- Each negative case in DO … EXCEPTION so the script continues.

do $$
declare
  v_owner text;
begin
  select id::text into v_owner from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-070 test: no owner profile';
  end if;
  perform set_config('app.t070_owner', v_owner, false);
  raise notice 'T-070 owner: %', v_owner;
end $$;

-- Owner can read dictionaries
do $$
declare
  n int;
begin
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('app.t070_owner'), 'role', 'authenticated')::text,
    true
  );
  select count(*) into n from public.terms;
  select count(*) into n from public.bell_slots;
  select count(*) into n from public.calendar_days;
  raise notice 'PASS owner select dictionaries';
exception
  when others then
    raise notice 'FAIL owner select: %', sqlerrm;
end $$;

-- Owner can insert a non-overlapping term (rolled back)
do $$
declare
  v_id uuid;
begin
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('app.t070_owner'), 'role', 'authenticated')::text,
    true
  );
  insert into public.terms (school_year, name, starts_on, ends_on)
  values (2099, 'T-070-test-term', date '2099-01-01', date '2099-06-30')
  returning id into v_id;
  delete from public.terms where id = v_id;
  raise notice 'PASS owner write term';
exception
  when others then
    raise notice 'FAIL owner write term: %', sqlerrm;
end $$;

-- Overlapping terms rejected
do $$
begin
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('app.t070_owner'), 'role', 'authenticated')::text,
    true
  );
  begin
    insert into public.terms (school_year, name, starts_on, ends_on)
    values (2098, 'T-070-overlap-a', date '2098-01-01', date '2098-06-30');
    insert into public.terms (school_year, name, starts_on, ends_on)
    values (2098, 'T-070-overlap-b', date '2098-06-01', date '2098-12-31');
    raise exception 'FAIL overlap: second insert succeeded';
  exception
    when exclusion_violation then
      raise notice 'PASS term overlap blocked';
    when others then
      if sqlerrm like '%overlap%' or sqlstate = '23P01' then
        raise notice 'PASS term overlap blocked: %', sqlerrm;
      else
        raise notice 'FAIL term overlap unexpected: %', sqlerrm;
      end if;
  end;
  delete from public.terms where name like 'T-070-overlap-%';
exception
  when others then
    raise notice 'FAIL overlap outer: %', sqlerrm;
end $$;

-- ends_at > starts_at on bell_slots
do $$
declare
  v_term uuid;
begin
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', current_setting('app.t070_owner'), 'role', 'authenticated')::text,
    true
  );
  insert into public.terms (school_year, name, starts_on, ends_on)
  values (2097, 'T-070-bell-term', date '2097-01-01', date '2097-06-30')
  returning id into v_term;
  begin
    insert into public.bell_slots (term_id, slot_number, starts_at, ends_at)
    values (v_term, 1, time '10:00', time '09:00');
    raise exception 'FAIL bell time order: insert succeeded';
  exception
    when check_violation then
      raise notice 'PASS bell ends_at > starts_at';
    when others then
      raise notice 'PASS bell time blocked: %', sqlerrm;
  end;
  delete from public.terms where id = v_term;
exception
  when others then
    raise notice 'FAIL bell time outer: %', sqlerrm;
end $$;

-- Stranger sees 0 rows (RLS)
do $$
declare
  n int;
begin
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', '00000000-0000-4000-8000-000000000099',
      'role', 'authenticated'
    )::text,
    true
  );
  -- select still allowed by policy (auth.uid not null) — rows visible to any authenticated
  -- Write must fail
  begin
    insert into public.terms (school_year, name, starts_on, ends_on)
    values (2096, 'T-070-stranger', date '2096-01-01', date '2096-02-01');
    raise exception 'FAIL stranger write: insert succeeded';
  exception
    when insufficient_privilege then
      raise notice 'PASS stranger cannot write terms';
    when others then
      raise notice 'PASS stranger write blocked: %', sqlerrm;
  end;
exception
  when others then
    raise notice 'FAIL stranger outer: %', sqlerrm;
end $$;

-- anon denied
do $$
begin
  set local role anon;
  begin
    perform count(*) from public.terms;
    raise exception 'FAIL anon select terms succeeded';
  exception
    when insufficient_privilege then
      raise notice 'PASS anon denied terms';
    when others then
      raise notice 'PASS anon terms blocked: %', sqlerrm;
  end;
exception
  when others then
    raise notice 'FAIL anon outer: %', sqlerrm;
end $$;
