/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HouseTaskActions, type HouseTask } from '@/components/todotwo/house/house-task-actions'
const { rpc, update } = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/todotwo/db-browser', () => ({ getTodoTwoBrowserClient: () => ({ rpc, from: () => ({ update }) }) }))
const task: HouseTask = { id: 'weekly', title: 'Clean workshop', status: 'assigned', dueDate: '2026-12-10', seriesId: 'series', who: 'Alex', whoId: 'alex' }
const saved = vi.fn()
function mount(overrides: Partial<HouseTask> = {}) {
  return render(<HouseTaskActions task={{ ...task, ...overrides }} today="2026-12-10" people={[{ id: 'alex', name: 'Alex' }, { id: 'bob', name: 'Bob' }]} currentPersonId="admin" canManage onSaved={saved} onClose={() => {}} />)
}
beforeEach(() => { saved.mockClear(); rpc.mockResolvedValue({ error: null }) })
afterEach(cleanup)
it('moves just the selected recurring occurrence to the same weekday next week', async () => {
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Move to next week' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('reschedule_occurrence', { p_task_id: 'weekly', p_new_date: '2026-12-17' }))
  expect(saved).toHaveBeenCalledWith('Moved to 2026-12-17', undefined)
})
it('changes week while retaining the weekday', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Change week'), { target: { value: '2026-12-28' } })
  fireEvent.submit(screen.getByLabelText('Change week').closest('form')!)
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('reschedule_occurrence', { p_task_id: 'weekly', p_new_date: '2026-12-31' }))
})
it('sets a new date in this week', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('New date this week'), { target: { value: '2026-12-12' } })
  fireEvent.submit(screen.getByLabelText('New date this week').closest('form')!)
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('reschedule_occurrence', { p_task_id: 'weekly', p_new_date: '2026-12-12' }))
})
it('assigns the chosen person', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Who is doing it?'), { target: { value: 'bob' } })
  fireEvent.submit(screen.getByLabelText('Who is doing it?').closest('form')!)
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('assign_task', { p_task_id: 'weekly', p_person_id: 'bob' }))
})
it('asks the group with the note without assigning the task', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Help request (optional note)'), { target: { value: ' Need a hand ' } })
  fireEvent.submit(screen.getByLabelText('Help request (optional note)').closest('form')!)
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('ask_for_help', { p_task_id: 'weekly', p_note: 'Need a hand' }))
  expect(rpc).not.toHaveBeenCalledWith('assign_task', expect.anything())
})
it('reports a rejected action without closing the panel', async () => {
  rpc.mockResolvedValue({ error: { message: 'Not allowed' } })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Move to next week' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed')
  expect(saved).not.toHaveBeenCalled()
})
it('keeps daily routines on their day while allowing reassignment and help', () => {
  mount({ isDaily: true })
  expect(screen.getByRole('button', { name: 'Move to next week' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Assign' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Ask for help with this task' })).toBeEnabled()
})
it('requires the feed answer before completing', async () => {
  mount({ requiresFeedCheck: true })
  fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }))
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('complete_task', { p_task_id: 'weekly', p_has_enough_food: true }))
})
it('clears the old time when rescheduling a one-off task', async () => {
  const single = vi.fn().mockResolvedValue({ error: null })
  update.mockReturnValue({ eq: () => ({ select: () => ({ single }) }) })
  mount({ seriesId: null })
  fireEvent.click(screen.getByRole('button', { name: 'Move to next week' }))
  await waitFor(() => expect(update).toHaveBeenCalledWith({ due_date: '2026-12-17', due_at: null, planned_week: '2026-12-14' }))
  expect(single).toHaveBeenCalled()
})


it('claims an unassigned task for the selected person on the staff tablet', async () => {
  mount({ who: null, whoId: null })
  expect(screen.getByRole('button', { name: "I'll do it" })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Who will do it?'), { target: { value: 'bob' } })
  fireEvent.click(screen.getByRole('button', { name: "I'll do it" }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('claim_task_for', { p_task_id: 'weekly', p_person_id: 'bob' }))
})
it('claims only the caller for an ordinary member', async () => {
  render(<HouseTaskActions task={{ ...task, who: null, whoId: null }} today="2026-12-10" people={[]} currentPersonId="alex" canManage={false} onSaved={saved} onClose={() => {}} />)
  expect(screen.queryByLabelText('Who will do it?')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: "I'll do it" }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('claim_task', { p_task_id: 'weekly' }))
})
it('records a problem with details and blocks the task', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Problem type'), { target: { value: 'broken_equipment' } })
  fireEvent.change(screen.getByLabelText('What is wrong?'), { target: { value: ' The wheelbarrow tyre is flat ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Report problem and block task' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('set_task_problem', { p_task_id: 'weekly', p_reason: 'broken_equipment', p_details: 'The wheelbarrow tyre is flat' }))
})
it('shows the saved problem and can resume the task', async () => {
  mount({ status: 'blocked', problem: '[Problem: missing_supplies] No feed buckets' })
  expect(screen.getByText(/No feed buckets/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Problem resolved, resume task' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('set_task_problem', { p_task_id: 'weekly', p_reason: null, p_details: null }))
})
