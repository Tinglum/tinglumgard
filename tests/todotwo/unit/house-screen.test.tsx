/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HouseScreen, type HouseData } from '@/components/todotwo/house/house-screen'
const { refresh, router } = vi.hoisted(() => {
  const refresh = vi.fn()
  return { refresh, router: { refresh, push: vi.fn() } }
})
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/todotwo/db-browser', () => ({ getTodoTwoBrowserClient: () => ({ rpc: vi.fn() }) }))
const data: HouseData = {
  today: '2026-12-10', weekly: [], areas: [{ label: 'Goats and rabbits', tasks: [
    { id: 'goats', title: 'Goats (Morning)', status: 'assigned', dueAt: null, who: 'Alex', whoId: 'alex' },
    { id: 'rabbits', title: 'Rabbits (Morning)', status: 'assigned', dueAt: null, who: 'Alex', whoId: 'alex' },
  ] }], upcoming: [], groceries: [], grocerySuggestions: [], notices: [], daysOff: [],
  arrivals: [], departures: [], weather: null,
}
afterEach(() => { cleanup(); vi.useRealTimers() })
it('lets the tablet choose either task in an animal round', () => {
  render(<HouseScreen data={data} />)
  fireEvent.click(screen.getByRole('button', { name: /Goats and rabbits/ }))
  const dialog = screen.getByRole('dialog', { name: 'Goats and rabbits' })
  expect(within(dialog).getByRole('button', { name: /Goats \(Morning\)/ })).toBeVisible()
  fireEvent.click(within(dialog).getByRole('button', { name: /Rabbits \(Morning\)/ }))
  expect(within(screen.getByRole('dialog', { name: 'Confirm task' })).getByText('Rabbits (Morning)')).toBeVisible()
})
it('pauses automatic refresh while choosing a task', () => {
  vi.useFakeTimers()
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  render(<HouseScreen data={data} />)
  fireEvent.click(screen.getByRole('button', { name: /Goats and rabbits/ }))
  act(() => vi.advanceTimersByTime(60_000))
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  act(() => vi.advanceTimersByTime(60_000))
  expect(refresh).toHaveBeenCalledTimes(1)
})
