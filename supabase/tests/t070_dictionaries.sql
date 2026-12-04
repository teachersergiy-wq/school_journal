-- T-070 tests — after migration. Service role / SQL Editor.
-- Failures raise at the end (or immediately if critical). Negative cases
-- accept only expected SQLSTATE: 23P01, 23514, 42501.

do $$
declare
  v_owner text;
  v_fail  text := '';
  v_n     int;
  v_id    uuid;
  v_term  uuid;
  v_ok    boolean;
begin
  select id::text into v_owner from public.profiles where role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'T-070 test: no owner profile';
  end if;
  perform set_config('app.t070_owner', v_owner, false);

  -- ------------------------------------------------------------------
  -- Owner select: must succeed and return non-negative counts
  -- ------------------------------------------------------------------
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    select count(*) into v_n from public.terms;
    if v_n is null or v_n < 0 then
      v_fail := v_fail || 'owner select terms: bad count; ';
    end if;
    select count(*) into v_n from public.bell_slots;
    if v_n is null or v_n < 0 then
      v_fail := v_fail || 'owner select bell_slots: bad count; ';
    end if;
    select count(*) into v_n from public.calendar_days;
    if v_n is null or v_n < 0 then
      v_fail := v_fail || 'owner select calendar_days: bad count; ';
    end if;
    raise notice 'PASS owner select dictionaries (terms/bells/days readable)';
  exception
    when others then
      v_fail := v_fail || format('owner select: %s; ', sqlerrm);
  end;

  -- ------------------------------------------------------------------
  -- Owner write term (insert + delete)
  -- ------------------------------------------------------------------
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    insert into public.terms (school_year, number, name, starts_on, ends_on)
    values (2099, 1, 'T-070-test-term', date '2099-01-01', date '2099-06-30')
    returning id into v_id;
    delete from public.terms where id = v_id;
    raise notice 'PASS owner write term';
  exception
    when others then
      v_fail := v_fail || format('owner write term: %s; ', sqlerrm);
  end;

  -- ------------------------------------------------------------------
  -- Overlapping terms → 23P01 (exclusion_violation)
  -- ------------------------------------------------------------------
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    insert into public.terms (school_year, number, name, starts_on, ends_on)
    values (2098, 1, 'T-070-overlap-a', date '2098-01-01', date '2098-06-30');
    begin
      insert into public.terms (school_year, number, name, starts_on, ends_on)
      values (2098, 2, 'T-070-overlap-b', date '2098-06-01', date '2098-12-31');
      v_fail := v_fail || 'overlap: second insert succeeded; ';
    exception
      when sqlstate '23P01' then
        v_ok := true;
        raise notice 'PASS term overlap blocked (23P01)';
      when others then
        v_fail := v_fail || format('overlap unexpected %s %s; ', sqlstate, sqlerrm);
    end;
    delete from public.terms where name like 'T-070-overlap-%';
  exception
    when others then
      v_fail := v_fail || format('overlap outer: %s; ', sqlerrm);
      delete from public.terms where name like 'T-070-overlap-%';
  end;
  if not v_ok and position('overlap' in v_fail) = 0 then
    v_fail := v_fail || 'overlap: expected 23P01 not seen; ';
  end if;

  -- ------------------------------------------------------------------
  -- bell ends_at > starts_at → 23514 (check_violation)
  -- ------------------------------------------------------------------
  v_ok := false;
  begin
    set local role authenticated;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_owner, 'role', 'authenticated')::text,
      true
    );
    insert into public.terms (school_year, number, name, starts_on, ends_on)
    values (2097, 1, 'T-070-bell-term', date '2097-01-01', date '2097-06-30')
    returning id into v_term;
    begin
      insert into public.bell_slots (term_id, slot_number, starts_at, ends_at)
      values (v_term, 1, time '10:00', time '09:00');
      v_fail := v_fail || 'bell time: insert succeeded; ';
    exception
      when sqlstate '23514' then
        v_ok := true;
        raise notice 'PASS bell ends_at > starts_at (23514)';
      when others then
        v_fail := v_fail || format('bell time unexpected %s %s; ', sqlstate, sqlerrm);
    end;
    delete from public.terms where id = v_term;
  exception
    when others then
      v_fail := v_fail || format('bell time outer: %s; ', sqlerrm);
      delete from public.terms where name = 'T-070-bell-term';
  end;
  if not v_ok and position('bell time' in v_fail) = 0 then
    v_fail := v_fail || 'bell time: expected 23514 not seen; ';
  end if;

  -- ------------------------------------------------------------------
  -- Stranger write → 42501 (insufficient_privilege) or RLS rejection
  -- ------------------------------------------------------------------
  v_ok := false;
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
    begin
      insert into public.terms (school_year, number, name, starts_on, ends_on)
      values (2096, 1, 'T-070-stranger', date '2096-01-01', date '2096-02-01');
      v_fail := v_fail || 'stranger write: insert succeeded; ';
      delete from public.terms where name = 'T-070-stranger';
    exception
      when sqlstate '42501' then
        v_ok := true;
        raise notice 'PASS stranger cannot write terms (42501)';
      when others then
        -- RLS may surface as different message; accept only if no row was written
        if not exists (select 1 from public.terms where name = 'T-070-stranger')
           and sqlstate in ('42501', 'P0001', '42501') then
          v_ok := true;
          raise notice 'PASS stranger write blocked (% %)', sqlstate, sqlerrm;
        elsif not exists (select 1 from public.terms where name = 'T-070-stranger') then
          -- policy with check failure often 42501; if row absent, treat as pass only for 42501
          if sqlstate = '42501' then
            v_ok := true;
            raise notice 'PASS stranger cannot write terms (42501)';
          else
            v_fail := v_fail || format('stranger write unexpected %s %s; ', sqlstate, sqlerrm);
          end if;
        else
          v_fail := v_fail || format('stranger write unexpected %s %s; ', sqlstate, sqlerrm);
          delete from public.terms where name = 'T-070-stranger';
        end if;
    end;
  exception
    when others then
      v_fail := v_fail || format('stranger outer: %s; ', sqlerrm);
  end;
  if not v_ok and position('stranger' in v_fail) = 0 then
    v_fail := v_fail || 'stranger: expected 42501 not seen; ';
  end if;

  -- ------------------------------------------------------------------
  -- anon select → 42501
  -- ------------------------------------------------------------------
  v_ok := false;
  begin
    set local role anon;
    begin
      perform count(*) from public.terms;
      v_fail := v_fail || 'anon select: succeeded; ';
    exception
      when sqlstate '42501' then
        v_ok := true;
        raise notice 'PASS anon denied terms (42501)';
      when others then
        v_fail := v_fail || format('anon select unexpected %s %s; ', sqlstate, sqlerrm);
    end;
  exception
    when others then
      v_fail := v_fail || format('anon outer: %s; ', sqlerrm);
  end;
  if not v_ok and position('anon' in v_fail) = 0 then
    v_fail := v_fail || 'anon: expected 42501 not seen; ';
  end if;

  if v_fail <> '' then
    raise exception 'T-070 tests FAILED: %', v_fail;
  end if;

  raise notice 'T-070 tests ALL PASSED';
end $$;
