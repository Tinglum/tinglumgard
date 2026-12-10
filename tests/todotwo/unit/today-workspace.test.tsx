/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { TodayWorkspace } from '@/components/todotwo/tasks/today-workspace'
import type { TaskRow } from '@/lib/todotwo/queries'

const { rpc, refresh } = vi.hoisted(() => ({ rpc: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/todotwo/db-browser', () => ({ getTodoTwoBrowserClient: () => ({ rpc }) }))
vi.mock('@/components/todotwo/tasks/project-form', () => ({ ProjectForm: () => null }))
vi.mock('@/components/todotwo/tasks/ask-for-help', () => ({ AskForHelp: () => null }))
vi.mock('@/components/todotwo/tasks/open-help-requests', () => ({ OpenHelpRequests: () => null }))
const person = { id: 'me', fullName: 'Test Farmer', preferredName: null, photoUrl: null }
const task: TaskRow = {
  id: 'weekly', title: 'Clean tools', status: 'assigned', assignee: person,
  due_date: '2026-12-11', due_at: null, description: null, priority: 2,
  all_day: true, project_id: null, section_id: null, series_id: null,
  parent_task_id: null, estimated_minutes: null, is_overridden: false, requires_feed_check: false,
}
const props: ComponentProps<typeof TodayWorkspace> = {
  today: '2026-12-10', dateHeading: 'Thursday', greeting: 'Hello', farmHour: 12,
  currentPerson: person, canManageProjects: false, initialBarnNote: null,
  initialOverdue: [], initialMine: [], initialUnclaimed: [], initialDoneToday: [],
  initialEveryoneToday: [], initialEveryoneYesterday: [], initialWeeklyTasks: [task],
  initialProjects: [], initialHelpRequests: [], dailySeriesIds: [], olderOpenCount: 0,
}
beforeEach(() => rpc.mockResolvedValue({ error: null }))
afterEach(cleanup)

it('completes weekly work from home, and undo keeps future work out of My Day', async () => {
  render(<TodayWorkspace {...props} />)
  fireEvent.click(screen.getByRole('tab', { name: /This Week/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Complete "Clean tools"' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('complete_task', { p_task_id: 'weekly', p_has_enough_food: null }))
  expect(screen.queryByRole('button', { name: 'Complete "Clean tools"' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /My Day/ }))
  fireEvent.click(screen.getByRole('button', { name: /Completed today/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Mark "Clean tools" as not done' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('uncomplete_task', { p_task_id: 'weekly' }))
  expect(screen.queryByRole('button', { name: 'Complete "Clean tools"' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /This Week/ }))
  expect(screen.getByRole('button', { name: 'Complete "Clean tools"' })).toBeVisible()
})

it('offers completion for your tasks in Farm Team', async () => {
  const todayTask = { ...task, due_date: props.today }
  render(<TodayWorkspace {...props} initialMine={[todayTask]} initialEveryoneToday={[todayTask]} />)
  fireEvent.click(screen.getByRole('tab', { name: /Farm Team/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Complete "Clean tools"' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('complete_task', expect.anything()))
  expect(screen.getByRole('button', { name: 'Mark "Clean tools" as not done' })).toBeVisible()
})


it('keeps the two animal rounds together even when incoming tasks are mixed', () => {
  const animals = ['Pigs (Morning)', 'Goats (Morning)', 'Chickens + Ducks (Morning)', 'Rabbits (Morning)']
    .map((title) => ({ ...task, id: title, title, due_date: props.today, assignee: null }))
  render(<TodayWorkspace {...props} initialUnclaimed={animals} />)
  const goats = screen.getByRole('region', { name: 'Goats + Rabbits' })
  const poultry = screen.getByRole('region', { name: 'Chickens + Ducks + Pigs' })
  expect(within(goats).getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Goats (Morning)', 'Rabbits (Morning)',
  ])
  expect(within(poultry).getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Chickens + Ducks (Morning)', 'Pigs (Morning)',
  ])
  expect(within(goats).getAllByRole('button', { name: 'Take it' })).toHaveLength(2)
  expect(within(poultry).getAllByRole('button', { name: 'Take it' })).toHaveLength(2)
})
