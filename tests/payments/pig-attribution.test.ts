// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { normalizePigAttribution, parsePigAttributionCookie, PIG_ATTRIBUTION_COOKIE, rememberPigAttribution, readPigAttribution } from '@/lib/pig-attribution'
import { rememberPigOffer, rememberPigPickup } from '@/lib/pig-offer-client'
import { summarizePigSources } from '@/lib/orders/campaign-attribution'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
  for (const cookie of document.cookie.split(';')) document.cookie = `${cookie.split('=')[0].trim()}=; Max-Age=0; Path=/`
})
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

it('carries Christina through normal boxes, Minikasse, pickup choice and checkout', () => {
  const landing = rememberPigOffer('?rebate=Julegris26&utm_source=fb_christina&utm_medium=facebook&utm_campaign=jul')
  expect(landing.get('rebate')).toBe('JULEGRIS26')
  expect(landing.get('utm_source')).toBe('fb_christina')
  const captured = readPigAttribution()!
  vi.advanceTimersByTime(1000)
  expect(rememberPigOffer('').get('utm_source')).toBe('fb_christina')
  rememberPigPickup('farm')
  const checkout = rememberPigOffer('?preset=minikasse')
  expect(checkout.get('utm_source')).toBe('fb_christina')
  expect(checkout.get('utm_campaign')).toBe('jul')
  // Forwarding the same tags internally must not extend the attribution window.
  rememberPigOffer(checkout.toString())
  expect(readPigAttribution()?.captured_at).toBe(captured.captured_at)
  // This snapshot travels in Vipps pendingOrder and is validated at checkout.
  expect(normalizePigAttribution(JSON.parse(JSON.stringify(captured)))).toEqual(captured)
})

it('keeps the source on direct visits and replaces it on a new tagged link', () => {
  rememberPigAttribution('?utm_source=fb_christina&utm_campaign=christmas')
  expect(rememberPigAttribution('')?.utm_source).toBe('fb_christina')
  rememberPigAttribution('?utm_source=fb_torunn')
  expect(readPigAttribution()).toMatchObject({ utm_source: 'fb_torunn' })
  expect(readPigAttribution()?.utm_campaign).toBeUndefined()
})

it('expires attribution after 30 days and rejects malformed or invalid snapshots', () => {
  const snapshot = rememberPigAttribution('?utm_source=fb_christina')!
  vi.advanceTimersByTime(30 * 24 * 60 * 60 * 1000)
  expect(normalizePigAttribution(snapshot)).toBeNull()
  expect(parsePigAttributionCookie('%broken')).toBeNull()
  expect(normalizePigAttribution({ ...snapshot, utm_source: '<script>' })).toBeNull()
  expect(normalizePigAttribution({ ...snapshot, captured_at: 'not a date' })).toBeNull()
})

it('can carry attribution in the URL even when cookie writes are blocked', () => {
  vi.spyOn(document, 'cookie', 'set').mockImplementation(() => { throw new Error('Blocked') })
  expect(rememberPigOffer('?rebate=Julegris26&utm_source=fb_christina').get('utm_source')).toBe('fb_christina')
})

it('rejects expired cookies and ignores unapproved snapshot fields', () => {
  document.cookie = `${PIG_ATTRIBUTION_COOKIE}=${encodeURIComponent(JSON.stringify({ utm_source: 'fb_christina', captured_at: '2025-01-01' }))}; Path=/`
  expect(readPigAttribution()).toBeNull()
  expect(rememberPigAttribution('?utm_source=FB_CHRISTINA')).toMatchObject({ utm_source: 'fb_christina' })
  expect(normalizePigAttribution({ ...readPigAttribution(), customer_email: 'private@example.com' })).not.toHaveProperty('customer_email')
})

it('reports attributed paid orders, includes mini sales, and leaves older orders unassigned', () => {
  const base = { status: 'deposit_paid', customer_name: 'Test customer', payments: [{ payment_type: 'deposit', status: 'completed' }] }
  const orders = [
    { ...base, id: 'full', order_number: 'FULL', campaign_attribution: { utm_source: 'fb_christina' } },
    { ...base, id: 'mini', order_number: 'MINI', campaign_attribution: { utm_source: 'fb_torunn' } },
    { ...base, id: 'old', order_number: 'OLD', campaign_attribution: null },
    { ...base, id: 'draft', order_number: 'DRAFT', campaign_attribution: { utm_source: 'fb_christina' }, payments: [] },
  ]
  const report = summarizePigSources(orders, [{ metadata: { utm_source: 'fb_christina' } }])
  expect(report.shared_links.find(r => r.source === 'fb_christina')).toMatchObject({ label: 'Christina', visits: 1, orders: 2, paid: 1 })
  expect(report.shared_links.find(r => r.source === 'fb_torunn')).toMatchObject({ label: 'Torunn', visits: 0, orders: 1, paid: 1 })
  expect(report.attributed_orders).toHaveLength(3)
  expect(report.attributed_orders.some(o => o.orderNumber === 'OLD')).toBe(false)
})
