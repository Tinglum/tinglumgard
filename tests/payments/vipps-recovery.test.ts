import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({
  payment: {} as any,
  order: {} as any,
  lookupError: null as any,
  updates: [] as any[],
  rpc: vi.fn(),
  confirmation: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({ supabaseAdmin: {
  rpc: state.rpc,
  from: (table: string) => {
    let update: any
    let draftOnly = false
    const result = () => {
      if (update) {
        state.updates.push({ table, update })
        if (table === 'orders') Object.assign(state.order, update)
        return { data: [{ id: 'payment' }], error: null }
      }
      if (table === 'payments') return { data: state.payment, error: null }
      if (table === 'orders') return {
        data: draftOnly && state.order.status !== 'draft' ? null : { ...state.order },
        error: draftOnly ? state.lookupError : null,
      }
      return { data: null, error: null }
    }
    const q: any = {
      select: () => q,
      eq: (key: string, value: unknown) => { if (key === 'status' && value === 'draft') draftOnly = true; return q },
      update: (value: any) => { update = value; return q },
      maybeSingle: async () => result(),
      single: async () => result(),
      then: (resolve: any) => Promise.resolve(result()).then(resolve),
    }
    return q
  },
} }))
vi.mock('@/lib/orders/notifications', () => ({ sendPigDepositConfirmationEmails: state.confirmation }))
vi.mock('@/lib/email/dispatch', () => ({ dispatchEmail: vi.fn().mockResolvedValue({ success: true }) }))
vi.mock('@/lib/email/render', () => ({ renderManagedTemplate: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/email/lifecycle', () => ({ reconcileEggPaymentDependentFlowInstances: vi.fn() }))
vi.mock('@/lib/eggs/order-confirmation', () => ({ finalizeConfirmedEggOrder: vi.fn() }))
vi.mock('@/lib/eggs/notifications', () => ({ getEggDepositStatus: vi.fn(), sendEggDepositConfirmationEmail: vi.fn() }))
vi.mock('@/lib/chickens/notifications', () => ({ sendChickenDepositConfirmationEmails: vi.fn() }))
vi.mock('@/lib/notifications/inventory-overallocation', () => ({ notifyInventoryOverallocation: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/vipps/api-client', () => ({ vippsClient: {} }))
vi.mock('@/lib/logger', () => ({ logError: vi.fn(), logInfo: vi.fn(), logWarning: vi.fn() }))

import { POST } from '@/app/api/webhooks/vipps/route'

function callback() {
  return POST(new NextRequest('https://example.com/api/webhooks/vipps', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vipps-callback-auth-token': 'test-token' },
    body: JSON.stringify({ sessionId: 'session', sessionState: 'PaymentSuccessful', paymentDetails: { state: 'AUTHORIZED' } }),
  }))
}

beforeEach(() => {
  vi.clearAllMocks()
  state.lookupError = null
  state.updates = []
  state.payment = { id: 'payment', order_id: 'order', status: 'completed', payment_type: 'deposit', vipps_callback_token: 'test-token' }
  state.order = { id: 'order', order_number: 'TL9477B', status: 'draft', deposit_amount: 1550, total_amount: 2790, remainder_amount: 1240,
    mangalitsa_preset: { target_weight_kg: 10 }, customer_email: 'customer@example.com' }
  state.rpc.mockResolvedValue({ error: null })
  state.confirmation.mockResolvedValue({ ok: true, customerSent: true })
})

it('recovers a completed deposit, reserves 10 kg and preserves the unpaid remainder', async () => {
  expect((await callback()).status).toBe(200)
  expect(state.rpc).toHaveBeenCalledWith('reserve_paid_pig_box', { p_order_id: 'order', p_box_kg: 10 })
  expect(state.order.status).toBe('deposit_paid')
  expect(state.updates.some(u => u.table === 'payments')).toBe(false)
  expect(state.confirmation).toHaveBeenCalledOnce()
  expect(await (await callback()).json()).toMatchObject({ duplicate: true })
  expect(state.rpc).toHaveBeenCalledOnce()
  expect(state.confirmation).toHaveBeenCalledOnce()
})

it('keeps normal pending deposit processing working', async () => {
  state.payment.status = 'pending'
  expect((await callback()).status).toBe(200)
  expect(state.updates).toContainEqual({ table: 'payments', update: expect.objectContaining({ status: 'completed' }) })
  expect(state.order.status).toBe('deposit_paid')
})

it('marks a deposit covering the full order as fully paid', async () => {
  state.order.remainder_amount = 0
  expect((await callback()).status).toBe(200)
  expect(state.order.status).toBe('fully_paid')
})

it.each(['deposit_paid', 'fully_paid', 'cancelled'])('does not replay a completed payment on a %s order', async status => {
  state.order.status = status
  expect(await (await callback()).json()).toMatchObject({ duplicate: true })
  expect(state.rpc).not.toHaveBeenCalled()
  expect(state.confirmation).not.toHaveBeenCalled()
})

it('returns an error for a failed recovery lookup so Vipps can retry', async () => {
  state.lookupError = new Error('Database unavailable')
  expect((await callback()).status).toBe(500)
  expect(state.rpc).not.toHaveBeenCalled()
})

it('does not replay completed remainder payments', async () => {
  state.payment.payment_type = 'remainder'
  expect(await (await callback()).json()).toMatchObject({ duplicate: true })
  expect(state.rpc).not.toHaveBeenCalled()
})
