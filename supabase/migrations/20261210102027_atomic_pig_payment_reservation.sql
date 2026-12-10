-- Keep a reservation and its marker together, including on webhook retries.
create or replace function public.reserve_paid_pig_box(p_order_id uuid, p_box_kg numeric)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_inventory_id uuid;
begin
  select * into strict v_order from public.orders where id = p_order_id for update;
  if v_order.status <> 'draft' or v_order.inventory_deducted then
    return;
  end if;
  if p_box_kg is null or p_box_kg <= 0 or p_box_kg = 'NaN'::numeric then
    raise exception 'Invalid box weight';
  end if;
  if not exists (select 1 from public.payments where order_id = p_order_id
                 and payment_type = 'deposit' and status = 'completed') then
    raise exception 'Completed deposit required';
  end if;
  select id into strict v_inventory_id from public.inventory where active for update;
  update public.inventory set kg_remaining = kg_remaining - p_box_kg
    where id = v_inventory_id and kg_remaining >= p_box_kg;
  if not found then
    raise exception 'Insufficient pig inventory';
  end if;
  update public.orders set inventory_deducted = true, inventory_deduction_kg = p_box_kg
    where id = p_order_id;
end;
$$;

revoke all on function public.reserve_paid_pig_box(uuid, numeric) from public, anon, authenticated;
grant execute on function public.reserve_paid_pig_box(uuid, numeric) to service_role;
