import { afterEach, expect, it, vi } from 'vitest'
import type { HouseData } from '@/components/todotwo/house/house-screen'
const { reads } = vi.hoisted(() => ({ reads: {
  getTaskProblems: vi.fn().mockResolvedValue({}), getToday: vi.fn(), getRosterForDate: vi.fn(), getUpcoming: vi.fn(), getGroceryList: vi.fn(), getDaysOffSchedule: vi.fn(), getStays: vi.fn(),
} }))
vi.mock('@/lib/todotwo/queries', () => reads)
vi.mock('@/lib/todotwo/auth', () => ({ requireTodoTwoUser: async () => ({ person: { id: 'me' }, isAdmin: true, roles: ['farm_admin'] }) }))
vi.mock('@/lib/todotwo/notifications/queries', () => ({ getAnnouncements: async () => [] }))
vi.mock('@/lib/todotwo/weather', () => ({ getFarmWeather: async () => null }))
import HouseScreenPage from '@/app/todotwo/house/page'
afterEach(() => vi.useRealTimers())
it('counts only this week recurring work, includes today scheduled jobs, and checks task-free claims', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
  const task = { id: 'weekly', title: 'Kitchen cleaning', status: 'assigned', due_date: '2026-12-10', assignee: { id: 'me', fullName: 'Alex' } }
  reads.getToday.mockResolvedValue({ dailySeriesIds: [], farmPeople: [], weeklyTasks: [task, { ...task, id: 'old', due_date: '2026-12-04' }, { ...task, id: 'cancelled', status: 'cancelled' }], projects: [{ ...task, id: 'project' }, { ...task, id: 'done', status: 'completed' }] })
  reads.getRosterForDate.mockResolvedValue([{ personId: 'me', personName: 'Alex', tasks: [{ ...task, dueAt: null }, { ...task, id: 'floor', title: 'Wash the living room, kitchen and hallways', dueAt: null }] }])
  reads.getUpcoming.mockResolvedValue([{ date: '2026-12-11', tasks: [], more: 0 }])
  reads.getGroceryList.mockResolvedValue({ tasks: [], suggestions: [] })
  reads.getDaysOffSchedule.mockResolvedValue([{ date: '2026-12-10', off: { id: 'me', name: 'Alex' } }, { date: '2026-12-11', off: { id: 'me', name: 'Alex' } }])
  reads.getStays.mockResolvedValue({ current: [], upcoming: [{ full_name: 'Charlotte', arrival_date: '2026-10-23' }] })
  const page = await HouseScreenPage()
  const data: HouseData = page.props.data
  expect(data.weekly.map((t) => t.id)).toEqual(['weekly'])
  expect(data.upForGrabs.map((t) => t.id)).toEqual(['project'])
  expect(data.areas.flatMap((a) => a.tasks).map((t) => t.id)).toEqual(['weekly', 'floor'])
  expect(data.areas.find((area) => area.label === 'Kitchen')?.tasks.map((task) => task.id)).toEqual(['weekly'])
  expect(data.areas.find((area) => area.label === 'Other tasks')?.tasks.map((task) => task.id)).toEqual(['floor'])
  expect(data.daysOff).toEqual([{ date: '2026-12-10', name: null }, { date: '2026-12-11', name: 'Alex' }])
  expect(data.arrivals).toEqual([])
})
