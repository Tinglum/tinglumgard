/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { HouseScreen, type HouseData } from '@/components/todotwo/house/house-screen'
const { refresh, router } = vi.hoisted(() => {
  const refresh = vi.fn()
  return { refresh, router: { refresh, push: vi.fn() } }
})
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/todotwo/db-browser', () => ({ getTodoTwoBrowserClient: () => ({ rpc: vi.fn() }) }))
const data: HouseData = {
  today: '2026-12-10', currentPersonId: 'alex', canManageTasks: true, people: [{ id: 'alex', name: 'Alex' }], weekly: [], upForGrabs: [], areas: [{ label: 'Goats and rabbits', tasks: [
    { id: 'goats', title: 'Goats (Morning)', status: 'assigned', dueAt: null, who: 'Alex', whoId: 'alex' },
    { id: 'rabbits', title: 'Rabbits (Morning)', status: 'assigned', dueAt: null, who: 'Alex', whoId: 'alex' },
  ] }], upcoming: [], groceries: [], grocerySuggestions: [], notices: [], daysOff: [],
  arrivals: [], departures: [], weather: null,
}
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { cleanup(); vi.useRealTimers() })
it('lets the tablet choose either task in an animal round', () => {
  render(<HouseScreen data={data} />)
  fireEvent.click(screen.getByRole('button', { name: /Goats and rabbits/ }))
  const dialog = screen.getByRole('dialog', { name: 'Goats and rabbits' })
  expect(within(dialog).getByRole('button', { name: /Goats \(Morning\)/ })).toBeVisible()
  fireEvent.click(within(dialog).getByRole('button', { name: /Rabbits \(Morning\)/ }))
  expect(within(screen.getByRole('dialog', { name: 'Task options' })).getByText('Rabbits (Morning)')).toBeVisible()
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


it('counts recurring jobs separately and keeps shopping below the main information', () => {
  const row = { id: 'recurring', title: 'Clean workshop', status: 'completed', who: 'Alex', whoId: 'alex', dueDate: data.today }
  render(<HouseScreen data={{ ...data, weekly: [row], upForGrabs: [{ ...row, id: 'extra', title: 'Fix gate', status: 'unassigned' }] }} />)
  expect(screen.getByText(/of 1 recurring weekly jobs done/).textContent).toContain('of 1')
  expect(within(screen.getByRole('region', { name: 'Up for grabs' })).getByRole('button', { name: /Fix gate/ })).toBeVisible()
  const shopping = screen.getByText(/Shopping list ·/).closest('details')
  expect(shopping).not.toHaveAttribute('open')
  expect(screen.queryByText('Days off this week')).toBeNull()
  expect(screen.getByText('No scheduled tasks')).toBeVisible()
  const daily = screen.getByRole('list', { name: "Today's tasks" })
  expect(daily).toHaveStyle({ gridTemplateRows: 'repeat(1, minmax(0, 1fr))' })
})


it('counts only unfinished tasks without an assignee as unassigned', () => {
  const base = data.areas[0].tasks[0]
  render(<HouseScreen data={{ ...data, areas: [{ label: 'General', tasks: [
    { ...base, id: 'open', who: null, whoId: null },
    { ...base, id: 'done', status: 'completed', who: null, whoId: null },
    { ...base, id: 'assigned' },
  ] }] }} />)
  expect(screen.getByText('1/3 done · 1 unassigned')).toBeVisible()
})

it('returns to the main app from the upper-right button', () => {
  render(<HouseScreen data={data} />)
  fireEvent.click(screen.getByRole('button', { name: 'Back to main app' }))
  expect(router.push).toHaveBeenCalledWith('/todotwo')
})


it('opens empty daily areas and lets you add a task', () => {
  render(<HouseScreen data={{ ...data, areas: [{ label: 'Kitchen', tasks: [] }] }} />)
  fireEvent.click(screen.getByRole('button', { name: /Kitchen, 0 tasks/ }))
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Kitchen' })).getByRole('button', { name: 'Add task' }))
  expect(screen.getByRole('dialog', { name: 'Add task' })).toBeVisible()
  expect(screen.getByLabelText('Task title')).toBeVisible()
})
it('opens a filtered list from the unassigned count', () => {
  render(<HouseScreen data={{ ...data, areas: [{ label: 'Kitchen', tasks: [{ ...data.areas[0].tasks[0], who: null, whoId: null }] }] }} />)
  fireEvent.click(screen.getByRole('button', { name: '0/1 done · 1 unassigned' }))
  expect(screen.getByRole('dialog', { name: 'Unassigned today' })).toBeVisible()
})
it('links dates, notices, people and panels to their working app pages', () => {
  render(<HouseScreen data={{ ...data, daysOff: [{ date: '2026-12-11', name: 'Alex' }], arrivals: [{ name: 'Alex', date: '2026-12-12', personId: 'alex' }], notices: [{ id: 'n', title: 'Gate reminder', body: 'Close it', urgency: 'info', author: null, publishedAt: '2026-12-10' }] }} />)
  fireEvent.click(screen.getByRole('button', { name: "Open today's roster" }))
  expect(router.push).toHaveBeenLastCalledWith('/todotwo/roster?date=2026-12-10')
  fireEvent.click(screen.getByRole('button', { name: 'Noticeboard' }))
  expect(router.push).toHaveBeenLastCalledWith('/todotwo/announcements')
  fireEvent.click(screen.getByRole('button', { name: /Alex arrives/ }))
  expect(router.push).toHaveBeenLastCalledWith('/todotwo/people/alex')
  fireEvent.click(screen.getByRole('button', { name: 'Coming up' }))
  expect(router.push).toHaveBeenLastCalledWith('/todotwo/upcoming')
})
