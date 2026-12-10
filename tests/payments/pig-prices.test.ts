import { expect, it } from 'vitest'
import { pigOfferPrice, pigDepositDiscount, qualifyingPigReferrals } from '@/lib/pig-campaign'

it.each([
  ['Julespesial', 2650, 2250], ['Familieboks', 3050, 2590],
  ['Minikasse', 1450, 1230], ['BBQ', 4200, 3570], ['Premium', 4900, 4160],
])('%s has the agreed rounded discounted price', (_name, regular, discounted) => {
  const offer = pigOfferPrice(Number(regular))
  expect(offer.total).toBe(discounted)
  expect(offer.deposit + offer.remainder).toBe(discounted)
  expect(pigDepositDiscount(Number(regular) / 2, 30)).toBe(offer.discount)
  expect(offer.total % 10).toBe(0)
  expect(offer.total).toBeLessThanOrEqual(Number(regular) * 0.85)
  expect(offer.credit).toBe(0)
})

it('excludes paid mini boxes without consuming a full-box friend slot', () => {
  const referrals = ['mini', 'full'].map((id, i) => ({ id, order_id: id, referee_email: `friend${i}@example.com` }))
  const orders = referrals.map(r => ({ id: r.id, status: 'deposit_paid',
    mangalitsa_preset: { slug: r.id === 'mini' ? 'minikasse' : 'familieboks' },
    payments: [{ payment_type: 'deposit', status: 'completed' }],
  }))
  expect(qualifyingPigReferrals(referrals, orders).map(r => r.id)).toEqual(['full'])
})

it('keeps existing owners’ credit based on their original box price', () => {
  expect(pigOfferPrice(3100, 4).credit).toBe(1240)
  expect(pigOfferPrice(3700, 4).credit).toBe(1480)
})
