-- T-102 part 1: set_weekly_schedule (DATA_CONTRACT §13.2)
-- Replace the current teacher's weekly schedule on [p_from, p_to] in one transaction.
-- Does not touch lessons.
-- REWORK: in-period tails via jsonb (no temp table; no DELETE without WHERE).

create or replace function public.set_weekly_schedule(
  p_from date,
  p_to date,
  p_entries jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inserted integer := 0;
  r record;
  v_old_to date;
  e jsonb;
  v_weekday smallint;
  v_slot smallint;
  v_journal uuid;
  v_room text;
  v_j_teacher uuid;
  v_tails jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'set_weekly_schedule: authentication required';
  end if;

  if p_from is null or p_to is null then
    raise exception 'set_weekly_schedule: p_from and p_to are required';
  end if;

  if p_to < p_from then
    raise exception 'set_weekly_schedule: p_to must be >= p_from';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception 'set_weekly_schedule: p_entries must be a JSON array';
  end if;

  -- 1–2. Entries started before p_from that are still active on/after p_from:
  -- close at p_from - 1; keep a tail after p_to when the original lasted longer.
  for r in
    select se.id, se.journal_id, se.weekday, se.slot_number, se.room,
           se.valid_from, se.valid_to
    from public.schedule_entries se
    where se.teacher_id = v_uid
      and se.valid_from < p_from
      and (se.valid_to is null or se.valid_to >= p_from)
    order by se.id
  loop
    v_old_to := r.valid_to;

    update public.schedule_entries
    set valid_to = p_from - 1
    where id = r.id;

    if v_old_to is null or v_old_to > p_to then
      insert into public.schedule_entries (
        teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
      ) values (
        v_uid, r.journal_id, r.weekday, r.slot_number, r.room,
        p_to + 1, v_old_to
      );
    end if;
  end loop;

  -- 2b. Entries that start inside the period and last past p_to: remember tails in jsonb.
  -- (Cannot hold original + tail at once under the teacher exclusion constraint.)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'journal_id', se.journal_id,
        'weekday', se.weekday,
        'slot_number', se.slot_number,
        'room', se.room,
        'valid_to', se.valid_to
      )
      order by se.id
    ),
    '[]'::jsonb
  )
  into v_tails
  from public.schedule_entries se
  where se.teacher_id = v_uid
    and se.valid_from >= p_from
    and se.valid_from <= p_to
    and (se.valid_to is null or se.valid_to > p_to);

  -- 3. Delete rows that start inside the period (including those that had tails).
  delete from public.schedule_entries se
  where se.teacher_id = v_uid
    and se.valid_from >= p_from
    and se.valid_from <= p_to;

  insert into public.schedule_entries (
    teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
  )
  select
    v_uid,
    x.journal_id,
    x.weekday,
    x.slot_number,
    x.room,
    p_to + 1,
    x.valid_to
  from jsonb_to_recordset(v_tails) as x(
    journal_id uuid,
    weekday smallint,
    slot_number smallint,
    room text,
    valid_to date
  );

  -- 4. Insert the new grid for [p_from, p_to].
  for e in select * from jsonb_array_elements(p_entries)
  loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'set_weekly_schedule: each entry must be a JSON object';
    end if;

    v_weekday := (e->>'weekday')::smallint;
    v_slot := (e->>'slot_number')::smallint;
    v_journal := (e->>'journal_id')::uuid;
    v_room := nullif(trim(e->>'room'), '');

    if v_weekday is null or v_slot is null or v_journal is null then
      raise exception
        'set_weekly_schedule: weekday, slot_number and journal_id are required';
    end if;

    if v_weekday < 1 or v_weekday > 7 then
      raise exception 'set_weekly_schedule: weekday must be 1..7, got %', v_weekday;
    end if;

    if v_slot < 1 or v_slot > 10 then
      raise exception 'set_weekly_schedule: slot_number must be 1..10, got %', v_slot;
    end if;

    select j.teacher_id into v_j_teacher
    from public.journals j
    where j.id = v_journal;

    if v_j_teacher is null then
      raise exception 'set_weekly_schedule: journal % not found or not visible', v_journal;
    end if;

    if v_j_teacher is distinct from v_uid then
      raise exception
        'set_weekly_schedule: journal % belongs to another teacher', v_journal;
    end if;

    insert into public.schedule_entries (
      teacher_id, journal_id, weekday, slot_number, room, valid_from, valid_to
    ) values (
      v_uid, v_journal, v_weekday, v_slot, v_room, p_from, p_to
    );

    v_inserted := v_inserted + 1;
  end loop;

  -- 5. Teacher exclusion (23P01) and class O-1 (23505) abort the whole statement.
  return v_inserted;
end;
$$;

revoke all on function public.set_weekly_schedule(date, date, jsonb) from public, anon;
grant execute on function public.set_weekly_schedule(date, date, jsonb) to authenticated;

comment on function public.set_weekly_schedule(date, date, jsonb) is
  'T-102 / DATA_CONTRACT §13.2: replace current teacher schedule on [p_from,p_to]; close prior rows, keep tails after p_to, insert p_entries; lessons untouched.';
