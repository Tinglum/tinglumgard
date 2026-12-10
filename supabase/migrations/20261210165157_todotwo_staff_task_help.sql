-- TodoTwo: staff can ask the team for help without changing the task owner.
create or replace function todotwo.ask_for_help(p_task_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = todotwo, public, pg_temp
as $$
declare
  v_person uuid := todotwo.current_person_id();
  v_status todotwo.task_status;
  v_id     uuid;
begin
  if v_person is null then
    raise exception 'You need to be signed in' using errcode = 'insufficient_privilege';
  end if;

  -- Staff may ask on behalf of the holder from the shared tablet.
  -- Other members may still ask only about their own assigned work.
  if not (todotwo.is_staff() or exists (
    select 1 from todotwo.task_assignments
     where task_id = p_task_id
       and person_id = v_person
       and unassigned_at is null
       and role = 'assignee'
  )) then
    raise exception 'That task is not yours to hand on' using errcode = 'insufficient_privilege';
  end if;

  select status into v_status from todotwo.tasks where id = p_task_id and deleted_at is null;

  if v_status is null then
    raise exception 'No such task' using errcode = 'no_data_found';
  end if;

  if v_status in ('completed', 'verified', 'cancelled') then
    raise exception 'That one is already finished' using errcode = 'check_violation';
  end if;

  insert into todotwo.task_help_requests (task_id, asked_by_person_id, note)
  values (p_task_id, v_person, nullif(trim(p_note), ''))
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    raise exception 'Somebody has already asked about that one'
      using errcode = 'unique_violation';
  end if;

  return v_id;
end;
$$;

revoke all on function todotwo.ask_for_help(uuid,text) from public,anon;
grant execute on function todotwo.ask_for_help(uuid,text) to authenticated;

-- ROLLBACK:
-- create or replace function todotwo.ask_for_help(p_task_id uuid, p_note text default null)
-- returns uuid
-- language plpgsql
-- security definer
-- set search_path = todotwo, public, pg_temp
-- as $$
-- declare
--   v_person uuid := todotwo.current_person_id();
--   v_status todotwo.task_status;
--   v_id     uuid;
-- begin
--   if v_person is null then
--     raise exception 'You need to be signed in' using errcode = 'insufficient_privilege';
--   end if;
-- 
--   -- Only about your own work. Staff may hand anybody's task around through
--   -- assign_task; this is for the person actually holding it.
--   if not exists (
--     select 1 from todotwo.task_assignments
--      where task_id = p_task_id
--        and person_id = v_person
--        and unassigned_at is null
--        and role = 'assignee'
--   ) then
--     raise exception 'That task is not yours to hand on' using errcode = 'insufficient_privilege';
--   end if;
-- 
--   select status into v_status from todotwo.tasks where id = p_task_id and deleted_at is null;
-- 
--   if v_status is null then
--     raise exception 'No such task' using errcode = 'no_data_found';
--   end if;
-- 
--   if v_status in ('completed', 'verified', 'cancelled') then
--     raise exception 'That one is already finished' using errcode = 'check_violation';
--   end if;
-- 
--   insert into todotwo.task_help_requests (task_id, asked_by_person_id, note)
--   values (p_task_id, v_person, nullif(trim(p_note), ''))
--   on conflict do nothing
--   returning id into v_id;
-- 
--   if v_id is null then
--     raise exception 'Somebody has already asked about that one'
--       using errcode = 'unique_violation';
--   end if;
-- 
--   return v_id;
-- end;
-- $$;
