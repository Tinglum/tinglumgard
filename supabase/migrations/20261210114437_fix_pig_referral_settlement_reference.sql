-- Fix the legacy concatenation typo reached when referral credit settles a box.
do $$
begin
  execute replace(
    pg_get_functiondef('public.redeem_paid_pig_referrals(uuid)'::regprocedure),
    $old$'REF-'+target.id::text$old$,
    $new$'REF-'||target.id::text$new$
  );
end $$;
