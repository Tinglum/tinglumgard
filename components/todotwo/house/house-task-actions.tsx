'use client'

import * as React from 'react'
import { getTodoTwoBrowserClient } from '@/lib/todotwo/db-browser'
import { addFarmDays, farmDaysBetween } from '@/lib/todotwo/time'
import { farmWeek } from '@/lib/todotwo/domain/weekly-projects'
import { canUntick, isFinished } from '@/lib/todotwo/domain/task-status'
import { taskNeedsFenceReading } from '@/lib/todotwo/domain/fence'
import { FenceReadingDialog } from '@/components/todotwo/tasks/fence-reading-dialog'

export interface HouseTask {
  id: string
  title: string
  status: string
  who: string | null
  whoId: string | null
  dueDate?: string | null
  dueAt?: string | null
  seriesId?: string | null
  plannedWeek?: string | null
  isDaily?: boolean
  problem?: string | null
  requiresFeedCheck?: boolean
}

export function HouseTaskActions({ task, today, people, canManage, currentPersonId, onSaved, onClose }: {
  task: HouseTask
  today: string
  people: { id: string; name: string }[]
  canManage: boolean
  currentPersonId: string
  onSaved: (message: string, done?: boolean) => void
  onClose: () => void
}) {
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [date, setDate] = React.useState(task.dueDate ?? today)
  const [weekDate, setWeekDate] = React.useState(task.plannedWeek ?? task.dueDate ?? today)
  const [person, setPerson] = React.useState(task.whoId ?? '')
  const [note, setNote] = React.useState('')
  const [claimant, setClaimant] = React.useState(canManage ? '' : currentPersonId)
  const [problemReason, setProblemReason] = React.useState('missing_supplies')
  const [problemDetails, setProblemDetails] = React.useState('')
  const [feed, setFeed] = React.useState(false)
  const [fence, setFence] = React.useState(false)
  const week = farmWeek(today)
  const done = isFinished(task.status)
  const canAct = canManage || task.whoId === currentPersonId
  const canMove = canAct && !done && !task.isDaily
  const field = 'min-w-0 min-h-[44px] w-full rounded-xl border border-[var(--h-rule-strong)] bg-[var(--h-bg)] px-3 text-base text-[var(--h-ink)]'
  const button = 'house-btn bg-[var(--h-soft)] disabled:opacity-50'

  async function run(operation: () => PromiseLike<{ error: { message: string } | null }>, message: string, completed?: boolean) {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      const result = await operation()
      if (result.error) throw new Error(result.error.message)
      onSaved(message, completed)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save. Please try again.')
    } finally {
      setPending(false)
    }
  }

  function complete(hasEnoughFood: boolean | null = null) {
    void run(() => getTodoTwoBrowserClient().rpc(done ? 'uncomplete_task' : 'complete_task',
      done ? { p_task_id: task.id } : { p_task_id: task.id, p_has_enough_food: hasEnoughFood }),
      done ? 'Task reopened' : 'Task completed', !done)
  }

  function move(newDate: string) {
    if (!newDate || !canMove) return
    void run(() => {
      const db = getTodoTwoBrowserClient()
      return task.seriesId
        ? db.rpc('reschedule_occurrence', { p_task_id: task.id, p_new_date: newDate })
        : db.from('tasks').update({ due_date: newDate, due_at: null, planned_week: farmWeek(newDate).start }).eq('id', task.id).select('id').single()
    }, `Moved to ${newDate}`)
  }

  function dateInWeek(weekStarting: string) {
    const original = task.dueDate ?? today
    return addFarmDays(farmWeek(weekStarting).start, farmDaysBetween(farmWeek(original).start, original))
  }

  return (
    <div className="house-card max-h-[90svh] w-full max-w-2xl overflow-y-auto p-6" aria-busy={pending}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div><h2 className="text-2xl font-semibold">{task.title}</h2><p className="mt-1 text-[var(--h-ink-2)]">{task.who ?? 'Unassigned'}{task.dueDate ? ` · ${task.dueDate}` : ''}</p></div>
        <button type="button" className={button} disabled={pending} onClick={onClose}>Close</button>
      </div>
      <div className="grid gap-4">
        {!task.whoId && !done && <form className="grid gap-2 rounded-xl border border-[var(--h-rule)] p-4" onSubmit={(event) => {
          event.preventDefault()
          if (!claimant) return
          void run(() => canManage ? getTodoTwoBrowserClient().rpc('claim_task_for', { p_task_id: task.id, p_person_id: claimant })
            : getTodoTwoBrowserClient().rpc('claim_task', { p_task_id: task.id }), 'Task claimed')
        }}>
          {canManage && <label className="grid gap-1 text-sm">Who will do it?<select required className={field} value={claimant} disabled={pending} onChange={(event) => setClaimant(event.target.value)}><option value="">Choose your name</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
          <button type="submit" className="house-btn bg-[var(--h-action)] text-white disabled:opacity-50" disabled={pending || !claimant}>I'll do it</button>
        </form>}
        {task.status === 'blocked' && <section className="rounded-xl bg-[var(--h-warn-soft)] p-4">
          <h3 className="font-semibold text-[var(--h-warn)]">Task blocked</h3><p className="mt-1 whitespace-pre-wrap text-sm">{task.problem ?? 'A problem has been reported on this task.'}</p>
          <button type="button" className={button + ' mt-3'} disabled={pending || !canAct} onClick={() => void run(() => getTodoTwoBrowserClient().rpc('set_task_problem', { p_task_id: task.id, p_reason: null, p_details: null }), 'Problem resolved')}>Problem resolved, resume task</button>
        </section>}
        {feed ? (
          <div className="rounded-xl bg-[var(--h-soft)] p-4">
            <p className="mb-3 font-semibold">Enough feed for the next two days?</p>
            <div className="flex gap-2"><button className={button} disabled={pending} onClick={() => complete(true)}>Yes</button><button className={button} disabled={pending} onClick={() => complete(false)}>No</button><button className={button} disabled={pending} onClick={() => setFeed(false)}>Cancel</button></div>
          </div>
        ) : (
          <button type="button" className="house-btn bg-[var(--h-action)] text-white disabled:opacity-50" disabled={pending || !canAct || (done && !canUntick(task.status))}
            onClick={() => { if (!done && task.requiresFeedCheck) setFeed(true); else if (!done && taskNeedsFenceReading(task.title)) setFence(true); else complete() }}>
            {done ? 'Reopen task' : 'Mark as done'}
          </button>
        )}
        <fieldset disabled={pending || !canMove} className="grid gap-3 rounded-xl border border-[var(--h-rule)] p-4 disabled:opacity-60">
          <legend className="px-1 font-semibold">Change schedule</legend>
          {task.isDaily && <p className="text-sm text-[var(--h-ink-2)]">Daily routines stay on their day. You can reassign them or ask for help.</p>}
          <button type="button" className={button} onClick={() => move(dateInWeek(addFarmDays(week.start, 7)))}>Move to next week</button>
          <form className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2" onSubmit={(event) => { event.preventDefault(); move(dateInWeek(weekDate)) }}>
            <label className="grid gap-1 text-sm">Change week<input required type="date" className={field} value={weekDate} onChange={(event) => setWeekDate(event.target.value)} /></label>
            <button type="submit" className={button + ' whitespace-nowrap'}>Move week</button>
          </form>
          <form className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2" onSubmit={(event) => { event.preventDefault(); move(date) }}>
            <label className="grid gap-1 text-sm">New date this week<input required type="date" className={field} min={week.start} max={week.end} value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <button type="submit" className={button + ' whitespace-nowrap'}>Set date</button>
          </form>
        </fieldset>
        <form className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(() => getTodoTwoBrowserClient().rpc('assign_task', { p_task_id: task.id, p_person_id: person || null }), 'Assignment updated') }}>
          <label className="grid gap-1 text-sm">Who is doing it?<select className={field} value={person} disabled={pending || !canManage || done} onChange={(event) => setPerson(event.target.value)}>
            <option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          <button type="submit" className={button + ' whitespace-nowrap'} disabled={pending || !canManage || done}>Assign</button>
        </form>
        <form className="grid gap-2 border-t border-[var(--h-rule)] pt-4" onSubmit={(event) => { event.preventDefault(); void run(() => getTodoTwoBrowserClient().rpc('ask_for_help', { p_task_id: task.id, p_note: note.trim() || null }), 'Help requested from the team') }}>
          <label className="grid gap-1 text-sm">Help request (optional note)<input className={field} value={note} maxLength={1000} disabled={pending || !canAct || done} onChange={(event) => setNote(event.target.value)} /></label>
          <button type="submit" className={button} disabled={pending || !canAct || done}>Ask for help with this task</button>
          <p className="text-sm text-[var(--h-ink-2)]">The task stays with its current owner until someone takes it.</p>
        </form>
        {!done && <form className="grid gap-2 border-t border-[var(--h-rule)] pt-4" onSubmit={(event) => {
          event.preventDefault()
          if (!problemDetails.trim()) return
          void run(() => getTodoTwoBrowserClient().rpc('set_task_problem', { p_task_id: task.id, p_reason: problemReason, p_details: problemDetails.trim() }), 'Problem reported. Task marked blocked.')
        }}>
          <h3 className="font-semibold">Report a problem</h3>
          <label className="grid gap-1 text-sm">Problem type<select className={field} disabled={pending || !canAct} value={problemReason} onChange={(event) => setProblemReason(event.target.value)}><option value="missing_supplies">Missing supplies</option><option value="broken_equipment">Broken equipment</option><option value="other">Other issue</option></select></label>
          <label className="grid gap-1 text-sm">What is wrong?<textarea required maxLength={2000} rows={3} className={field + ' py-2'} disabled={pending || !canAct} value={problemDetails} onChange={(event) => setProblemDetails(event.target.value)} /></label>
          <button type="submit" className={button} disabled={pending || !canAct}>Report problem and block task</button>
        </form>}
        {error && <p role="alert" className="text-[var(--h-danger)]">{error}</p>}
      </div>
      {fence && <FenceReadingDialog taskId={task.id} onCancel={() => setFence(false)} onSaved={() => { setFence(false); complete() }} />}
    </div>
  )
}
