-- Keep the campaign snapshot on the order, including after payment and OAuth.
alter table public.orders add column campaign_attribution jsonb;
alter table public.orders add constraint orders_campaign_attribution_valid check (
  campaign_attribution is null or (
    jsonb_typeof(campaign_attribution) = 'object'
    and campaign_attribution ? 'utm_source'
    and jsonb_typeof(campaign_attribution->'utm_source') = 'string'
    and campaign_attribution->>'utm_source' ~ '^[a-z0-9][a-z0-9_.-]{0,79}$'
    and campaign_attribution ? 'captured_at'
    and jsonb_typeof(campaign_attribution->'captured_at') = 'string'
  )
);
comment on column public.orders.campaign_attribution is
  'Last tagged campaign within 30 days at checkout. Analytics only; does not grant referral rewards. Older orders stay unattributed.';
create index orders_campaign_source_idx on public.orders ((campaign_attribution->>'utm_source'))
  where campaign_attribution is not null;
