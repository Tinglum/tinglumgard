-- Integration check. All synthetic orders, credits and status changes roll back.
begin;
do $$
declare
  owner public.orders%rowtype;
  owner_code public.referral_codes%rowtype;
  friend_id uuid;
  mini_id uuid;
  result jsonb;
  expected_credit numeric;
  expected_remaining numeric;
  i integer;
begin
  select id into strict mini_id from public.mangalitsa_box_presets where slug='minikasse';
  for owner in select * from public.orders where order_number in ('TL9477B','TLA5297') loop
    if owner.bonus_friend_slots <> 1 then raise exception 'Expected one farm bonus'; end if;
    select * into strict owner_code from public.referral_codes where order_id=owner.id and is_active;
    expected_credit := round(owner.box_price_nok * 0.1) * 4;
    expected_remaining := owner.remainder_amount - expected_credit;
    for i in 0..4 loop
      friend_id := gen_random_uuid();
      insert into public.orders select (jsonb_populate_record(null::public.orders,
        to_jsonb(owner) || jsonb_build_object('id',friend_id,'order_number','QA-'||friend_id,
          'customer_email',friend_id||'@example.invalid','customer_phone','9900000'||i,
          'status','deposit_paid','vipps_deposit_order_id',null,'vipps_remainder_order_id',null,
          'mangalitsa_preset_id',case when i=0 then mini_id else owner.mangalitsa_preset_id end,
          'bonus_friend_slots',0,'referral_credit_applied_nok',0))).*;
      insert into public.payments(order_id,payment_type,amount_nok,status,idempotency_key)
        values(friend_id,'deposit',1000,'completed','QA-'||friend_id);
      insert into public.referrals(referral_code_id,referrer_phone,referee_phone,referee_email,
        order_id,order_number,discount_amount_nok,credit_amount_nok,created_at)
        values(owner_code.id,owner_code.owner_phone,'9900000'||i,friend_id||'@example.invalid',
          friend_id,'QA-'||friend_id,0,0,now()+i*interval '1 second');
      if i=0 then
        result := public.redeem_paid_pig_referrals(owner.id);
        if (result->>'new_credit')::numeric <> 0 then raise exception 'Mini box earned credit'; end if;
      end if;
    end loop;
    result := public.redeem_paid_pig_referrals(owner.id);
    if (result->>'new_credit')::numeric <> expected_credit
      or (result->>'remainder_amount')::numeric <> expected_remaining then
      raise exception 'Four full boxes did not cover the box balance: %',result;
    end if;
    result := public.redeem_paid_pig_referrals(owner.id);
    if (result->>'new_credit')::numeric <> 0 then raise exception 'Duplicate credit on retry'; end if;
  end loop;
end $$;
rollback;
