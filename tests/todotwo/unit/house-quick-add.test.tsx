/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HouseQuickAdd } from '@/components/todotwo/house/house-quick-add'
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/todotwo/db-browser', () => ({ getTodoTwoBrowserClient: () => ({ rpc }) }))
const saved = vi.fn()
beforeEach(() => { rpc.mockResolvedValue({ error: null }); saved.mockClear() })
afterEach(cleanup)
function mount(staff = true) {
  render(<HouseQuickAdd today="2026-12-11" people={[{ id: 'alex', name: 'Alex' }]} currentPersonId="alex" canManage={staff} projectId="farm" onSaved={saved} onClose={() => {}} />)
  fireEvent.change(screen.getByLabelText('Task title'), { target: { value: ' Repair gate ' } })
}
it('creates a shared task with the selected owner and date', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Assigned to'), { target: { value: 'alex' } })
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('create_task', { p_title: 'Repair gate', p_description: null, p_project_id: 'farm', p_section_id: null, p_due_date: '2026-12-12', p_assignee_person_id: 'alex' }))
  expect(saved).toHaveBeenCalledTimes(1)
})
it('can create an undated up-for-grabs task', async () => {
  mount()
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('create_task', expect.objectContaining({ p_due_date: null, p_assignee_person_id: null })))
})
it('keeps an ordinary member on the self-assigned creation path', async () => {
  mount(false)
  expect(screen.queryByLabelText('Assigned to')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('report_task', { p_title: 'Repair gate', p_description: null, p_due_date: '2026-12-11' }))
})
it('keeps the entered task after a failed save', async () => {
  rpc.mockResolvedValue({ error: { message: 'Connection lost' } })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection lost')
  expect(screen.getByLabelText('Task title')).toHaveValue(' Repair gate ')
  expect(saved).not.toHaveBeenCalled()
})
