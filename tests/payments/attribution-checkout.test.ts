import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { PIG_ATTRIBUTION_COOKIE } from '@/lib/pig-attribution'

const state = vi.hoisted(() => ({ inserted: null as any, setCookie: vi.fn(), authorizationUrl: vi.fn().mockReturnValue('https://example.com/vipps') }))
vi.mock('@/lib/supabase/server', () => ({ supabaseAdmin: { from: (table: string) => {
  const response = () => table === 'orders' ? { data: null, error: new Error('Stop after capturing insert') }
    : { data: table === 'mangalitsa_box_presets' ? { id: 'preset', slug: 'familieboks', target_weight_kg: 10, price_nok: 3050 }
      : table === 'inventory' ? { kg_remaining: 500 } : null, error: null }
  const q: any = { select: () => q, eq: () => q, order: () => q, limit: () => q,
    insert: (value: unknown) => { state.inserted = value; return q },
    single: async () => response(), maybeSingle: async () => response() }
  return q
} } }))
vi.mock('@/lib/config/pricing', () => ({ getPricingConfig: vi.fn().mockResolvedValue({ delivery_fee_pickup_e6: 400, delivery_fee_trondheim: 200, fresh_delivery_fee: 0 }) }))
vi.mock('@/lib/auth/order-access', () => ({ createOrderAccessToken: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logError: vi.fn() }))
vi.mock('@/lib/vipps/api-client', () => ({ vippsClient: { getAuthorizationUrl: state.authorizationUrl } }))
vi.mock('next/headers', () => ({ cookies: async () => ({ set: state.setCookie }) }))

import { POST as checkout } from '@/app/api/checkout/route'
import { POST as login } from '@/app/api/auth/vipps/login/route'

beforeEach(() => { state.inserted = null; vi.clearAllMocks() })
const attribution = () => ({ utm_source: 'fb_torunn', captured_at: new Date().toISOString() })
const details = () => ({ mangalitsaPresetId: 'preset', ribbeChoice: 'butchers_choice', deliveryType: 'pickup_farm', freshDelivery: false })

it('snapshots the source in the Vipps OAuth pending order', async () => {
  const campaignAttribution = attribution()
  const response = await login(new NextRequest('https://example.com/api/auth/vipps/login', {
    method: 'POST', body: JSON.stringify({ orderDetails: { ...details(), campaignAttribution } }),
  }))
  expect(response.status).toBe(200)
  const encodedState = state.authorizationUrl.mock.calls[0][0]
  expect(JSON.parse(Buffer.from(encodedState, 'base64').toString()).pendingOrder.campaignAttribution).toEqual(campaignAttribution)
})

it('writes the forwarded Vipps snapshot to the order without an attribution cookie', async () => {
  const campaignAttribution = attribution()
  await checkout(new NextRequest('https://example.com/api/checkout', {
    method: 'POST', body: JSON.stringify({ ...details(), campaignAttribution }),
  }))
  expect(state.inserted).toMatchObject({ campaign_attribution: campaignAttribution, total_amount: 3050 })
  expect(state.inserted.referral_code_used).toBeNull()
  expect(state.inserted.referral_discount_amount).toBe(0)
})

it('uses the cookie for direct checkout and does not fabricate a source for old/direct orders', async () => {
  const campaignAttribution = attribution()
  await checkout(new NextRequest('https://example.com/api/checkout', {
    method: 'POST', headers: { cookie: `${PIG_ATTRIBUTION_COOKIE}=${encodeURIComponent(JSON.stringify(campaignAttribution))}` },
    body: JSON.stringify(details()),
  }))
  expect(state.inserted.campaign_attribution).toEqual(campaignAttribution)
  await checkout(new NextRequest('https://example.com/api/checkout', { method: 'POST', body: JSON.stringify(details()) }))
  expect(state.inserted.campaign_attribution).toBeNull()
})
