import { afterEach, expect, it, vi } from 'vitest'
const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/todotwo/db', () => ({ getTodoTwoClient: () => ({ from }) }))
import { getStays } from '@/lib/todotwo/queries'
afterEach(() => vi.useRealTimers())
it('derives stay status from dates so an old Friday cannot become a new arrival', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
  const stays = [
    { id: 'charlotte', person_id: 'charlotte', arrival_date: '2026-10-23', departure_date: null, status: 'upcoming' },
    { id: 'future', person_id: 'future', arrival_date: '2026-12-11', departure_date: null, status: 'upcoming' },
    { id: 'past', person_id: 'past', arrival_date: '2026-10-01', departure_date: '2026-12-01', status: 'current' },
  ]
  from.mockImplementation((table) => {
    const result = table === 'stays' ? stays : stays.map((s) => ({ id: s.person_id, full_name: s.person_id, preferred_name: null }))
    const builder: Record<string, unknown> = {}
    for (const method of ['select', 'in', 'order']) builder[method] = () => builder
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: result, error: null }).then(resolve)
    return builder
  })
  const result = await getStays(14)
  expect(result.current.map((s) => s.id)).toEqual(['charlotte'])
  expect(result.upcoming.map((s) => s.id)).toEqual(['future'])
})
