'use client'

import * as React from 'react'
import { getTodoTwoBrowserClient } from '@/lib/todotwo/db-browser'

export function HouseQuickAdd({ today, people, currentPersonId, canManage, projectId, initialTitle = '', onSaved, onClose }: {
  today: string; people: { id: string; name: string }[]; currentPersonId: string; canManage: boolean;
  projectId?: string | null; initialTitle?: string; onSaved: () => void; onClose: () => void
}) {
  const [title, setTitle] = React.useState(initialTitle)
  const [details, setDetails] = React.useState('')
  const [date, setDate] = React.useState(today)
  const [owner, setOwner] = React.useState(canManage ? '' : currentPersonId)
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const field = 'min-h-[44px] w-full rounded-xl border border-[var(--h-rule-strong)] bg-[var(--h-bg)] px-3 text-base text-[var(--h-ink)]'
  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !title.trim()) return
    if (!date && (!canManage || !projectId)) { setError('Choose a date for this task.'); return }
    setPending(true); setError(null)
    try {
      const db = getTodoTwoBrowserClient()
      const result = canManage
        ? await db.rpc('create_task', { p_title: title.trim(), p_description: details.trim() || null, p_project_id: projectId ?? null, p_section_id: null, p_due_date: date || null, p_assignee_person_id: owner || null })
        : await db.rpc('report_task', { p_title: title.trim(), p_description: details.trim() || null, p_due_date: date })
      if (result.error) throw new Error(result.error.message)
      onSaved()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create task. Try again.') }
    finally { setPending(false) }
  }
  return <form onSubmit={create} className="house-card grid max-h-[90svh] gap-4 overflow-y-auto p-6" aria-busy={pending}>
    <div className="flex items-center justify-between gap-3"><h2 className="text-2xl font-semibold">Add task</h2><button type="button" className="house-btn bg-[var(--h-soft)]" disabled={pending} onClick={onClose}>Close</button></div>
    <fieldset disabled={pending} className="grid gap-4">
      <label className="grid gap-1 text-sm">Task title<input autoFocus required maxLength={500} className={field} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Details (optional)<textarea maxLength={4000} rows={3} className={field + ' py-2'} value={details} onChange={(event) => setDetails(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Date<input type="date" required={!canManage || !projectId} className={field} value={date} onChange={(event) => setDate(event.target.value)} /></label>
      {canManage ? <label className="grid gap-1 text-sm">Assigned to<select className={field} value={owner} onChange={(event) => setOwner(event.target.value)}><option value="">Up for grabs</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
        : <p className="text-sm text-[var(--h-ink-2)]">Assigned to you.</p>}
      <button type="submit" className="house-btn bg-[var(--h-action)] text-white">{pending ? 'Saving...' : 'Create task'}</button>
    </fieldset>
    {error && <p role="alert" className="text-[var(--h-danger)]">{error}</p>}
  </form>
}
