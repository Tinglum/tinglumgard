-- Claim for a named person on a shared staff tablet, without overwriting an owner.
create or replace function todotwo.claim_task_for(p_task_id uuid, p_person_id uuid)
returns void language plpgsql security invoker
set search_path = todotwo, public, pg_temp
as $$
declare v_actor uuid := todotwo.current_person_id(); v_task todotwo.tasks;
begin
  if v_actor is null then raise exception 'Not signed in' using errcode='insufficient_privilege'; end if;
  if p_person_id = v_actor then perform todotwo.claim_task(p_task_id); return; end if;
  if not todotwo.is_staff() then raise exception 'Only staff may choose another person' using errcode='insufficient_privilege'; end if;
  select * into v_task from todotwo.tasks where id=p_task_id and deleted_at is null for update;
  if v_task.id is null then raise exception 'Task not found'; end if;
  if v_task.status in ('completed','verified','awaiting_verification','cancelled') then raise exception 'That task is already finished'; end if;
  if not exists(select 1 from todotwo.people where id=p_person_id and deleted_at is null and is_active) then raise exception 'Choose an active person'; end if;
  if exists(select 1 from todotwo.task_assignments where task_id=p_task_id and unassigned_at is null and role='assignee') then raise exception 'Someone already has that task'; end if;
  insert into todotwo.task_assignments(task_id,person_id,assigned_by_person_id,role) values(p_task_id,p_person_id,v_actor,'assignee');
  update todotwo.tasks set status='assigned' where id=p_task_id and status in ('unassigned','draft');
end;
$$;
revoke all on function todotwo.claim_task_for(uuid,uuid) from public,anon;
grant execute on function todotwo.claim_task_for(uuid,uuid) to authenticated;

-- Progress writes cannot use table UPDATE RLS (which is staff-only).
-- This narrow function allows only the holder or staff to change status and
-- append a report. It cannot edit dates, titles, assignments or other tasks.
create or replace function todotwo.set_task_problem(p_task_id uuid, p_reason text default null, p_details text default null)
returns void language plpgsql security definer
set search_path = todotwo, public, pg_temp
as $$
declare v_actor uuid := todotwo.current_person_id(); v_task todotwo.tasks; v_status todotwo.task_status; v_body text;
begin
  if v_actor is null then raise exception 'Not signed in' using errcode='insufficient_privilege'; end if;
  select * into v_task from todotwo.tasks where id=p_task_id and deleted_at is null for update;
  if v_task.id is null then raise exception 'Task not found'; end if;
  if not (todotwo.is_staff() or exists(select 1 from todotwo.task_assignments where task_id=p_task_id and person_id=v_actor and unassigned_at is null and role='assignee')) then
    raise exception 'Only the task owner or staff may report or resolve a problem' using errcode='insufficient_privilege';
  end if;
  if v_task.status in ('completed','verified','awaiting_verification','cancelled') then raise exception 'That task is already finished'; end if;
  if p_reason is null then
    if v_task.status <> 'blocked' then raise exception 'This task has no open problem'; end if;
    v_status := case when exists(select 1 from todotwo.task_assignments where task_id=p_task_id and unassigned_at is null and role='assignee') then 'assigned'::todotwo.task_status else 'unassigned'::todotwo.task_status end;
    v_body := '[Problem resolved]';
  else
    if p_reason not in ('missing_supplies','broken_equipment','other') then raise exception 'Choose a valid problem type'; end if;
    if p_details is null or length(trim(p_details))=0 or length(p_details)>2000 then raise exception 'Describe the problem (1 to 2000 characters)'; end if;
    v_status := 'blocked';
    v_body := '[Problem: ' || p_reason || '] ' || trim(p_details);
  end if;
  insert into todotwo.task_comments(task_id,person_id,body) values(p_task_id,v_actor,v_body);
  update todotwo.tasks set status=v_status where id=p_task_id;
end;
$$;
revoke all on function todotwo.set_task_problem(uuid,text,text) from public,anon;
grant execute on function todotwo.set_task_problem(uuid,text,text) to authenticated;

-- ROLLBACK:
-- drop function todotwo.claim_task_for(uuid,uuid);
-- drop function todotwo.set_task_problem(uuid,text,text);
-- Existing comments and task statuses are intentionally retained.
