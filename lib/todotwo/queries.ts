import { deriveStayStatus } from '@/lib/todotwo/domain/stays'
import { getTodoTwoClient } from '@/lib/todotwo/db'
import { farmWeek, weeklyProjectSeries } from '@/lib/todotwo/domain/weekly-projects'
import { addFarmDays, farmToday, farmDayStart, formatFarm, type FarmDate } from '@/lib/todotwo/time'
import {
  awayDatesByPerson,
  dayOffSchedule,
  rotaParticipants,
  type DayOffEntry,
} from '@/lib/todotwo/domain/days-off'
import type { StayWindow } from '@/lib/todotwo/domain/assignment-inputs'

/**
 * Server-side reads for the task views.
 *
 * Everything goes through todotwo.tasks_resolved rather than todotwo.tasks, so
 * an occurrence with no title of its own shows the series text. Reading the
 * base table directly would show blanks for every generated routine.
 */

export interface TaskAssignee {
  id: string
  fullName: string
  preferredName: string | null
  photoUrl: string | null
}

export interface TaskRow {
  id: string
  title: string
  description: string | null
  status: string
  priority: number
  due_date: string | null
  planned_week?: string | null
  due_date_certainty?: 'definite' | 'approximate'
  created_by_person_id?: string | null
  completed_at?: string | null
  due_at: string | null
  all_day: boolean
  project_id: string | null
  section_id: string | null
  series_id: string | null
  parent_task_id: string | null
  estimated_minutes: number | null
  is_overridden: boolean
  requires_feed_check: boolean
  /** The task's current assignee, when one exists. Attached separately from
   * tasks_resolved (assignment lives in task_assignments), see
   * attachCurrentAssignees below. Undefined until attached; null once
   * attached with no current assignee. */
  assignee?: TaskAssignee | null
}

/**
 * Batch-attaches each task's current assignee (task_assignments row with
 * unassigned_at is null) to the given rows, mutating in place and returning
 * the same array for convenience. Two round trips regardless of list size,
 * same shape as taskIdsAssignedTo below.
 */
type RosterRow = {
  id: string
  full_name: string
  preferred_name: string | null
  photo_url: string | null
  is_active?: boolean
}

async function attachCurrentAssignees<T extends TaskRow>(
  db: ReturnType<typeof getTodoTwoClient>,
  rows: T[],
  prefetchedPeople?: RosterRow[] | null
): Promise<T[]> {
  if (rows.length === 0) return rows

  const taskIds = rows.map((r) => r.id)
  const assignmentsQuery = db
    .from('task_assignments')
    .select('task_id, person_id')
    .in('task_id', taskIds)
    // 'supervisor' rows are oversight, not ownership. Only an 'assignee' row
    // means somebody actually has the task.
    .eq('role', 'assignee')
    .is('unassigned_at', null)

  const [{ data: assignmentRows, error: assignmentsError }, peopleResult] = await Promise.all([
    assignmentsQuery,
    prefetchedPeople
      ? Promise.resolve({ data: prefetchedPeople, error: null })
      : db.from('people_roster').select('id, full_name, preferred_name, photo_url'),
  ])

  if (assignmentsError) {
    throw new Error(`Could not load assignments: ${assignmentsError.message}`)
  }

  const personIdByTask = new Map(
    ((assignmentRows ?? []) as { task_id: string; person_id: string }[]).map((r) => [
      r.task_id,
      r.person_id,
    ])
  )

  if (personIdByTask.size === 0) {
    for (const row of rows) row.assignee = null
    return rows
  }

  if (peopleResult.error) throw new Error(`Could not load assignees: ${peopleResult.error.message}`)

  const personById = new Map(
    ((peopleResult.data ?? []) as RosterRow[]).map((p) => [
      p.id,
      { id: p.id, fullName: p.full_name, preferredName: p.preferred_name, photoUrl: p.photo_url },
    ])
  )

  for (const row of rows) {
    const personId = personIdByTask.get(row.id)
    row.assignee = personId ? (personById.get(personId) ?? null) : null
  }

  return rows
}

export interface TaskGroup {
  date: FarmDate
  tasks: TaskRow[]
}

const SELECT =
  'id, title, description, status, priority, due_date, planned_week, due_date_certainty, created_by_person_id, completed_at, due_at, all_day, project_id, section_id, series_id, parent_task_id, estimated_minutes, is_overridden, requires_feed_check'

const OPEN_STATUSES = ['draft', 'unassigned', 'assigned', 'accepted', 'in_progress', 'blocked', 'not_completed']

/**
 * How far back the home screen looks for overdue work. Long enough that a job
 * missed over a busy fortnight still surfaces; short enough that the query
 * does not grow without bound as years of daily routines accumulate.
 */
const OVERDUE_WINDOW_DAYS = 30

function sortTasks(tasks: TaskRow[]): TaskRow[] {
  return [...tasks].sort((a, b) => {
    // Timed work first, in clock order; then untimed, by priority.
    if (a.due_at && b.due_at) return a.due_at.localeCompare(b.due_at)
    if (a.due_at) return -1
    if (b.due_at) return 1
    if (a.priority !== b.priority) return a.priority - b.priority
    return a.title.localeCompare(b.title)
  })
}

/**
 * The signed-in person's daily chores, plus a separate Monday–Sunday plan
 * for weekly routines and larger farm tasks. Claimed work also appears in
 * today's list on its due day (or immediately if it has no planned date).
 *
 * Deliberately not the whole farm's day. Everybody can read every task by
 * design, but a Workawayer opening the app needs to see what they are doing —
 * and what still needs someone — not twenty-odd rows belonging to other people.
 *
 * `personId` is passed in rather than resolved here, matching getFavoriteViews
 * and the rest of this module: the query layer takes an identity, the page
 * decides whose.
 */
export async function getToday(
  personId: string,
  today: FarmDate = farmToday()
): Promise<{
  overdue: TaskRow[]
  mine: TaskRow[]
  unclaimed: TaskRow[]
  weeklyTasks: TaskRow[]
  projects: TaskRow[]
  farmProjectId: string | null
  doneToday: TaskRow[]
  /**
   * Everything due today that somebody holds — the whole farm, not just the
   * reader. Costs nothing extra: these rows are already fetched and already
   * assignee-hydrated for the lists above, and were being thrown away.
   */
  everyoneToday: TaskRow[]
  /** Still-open work older than the window above. Counted, not listed. */
  olderOpenCount: number
  /** Series IDs that repeat daily, computed from the already-fetched task_series query. */
  dailySeriesIds: string[]
  /** Farm roster already fetched alongside tasks — zero extra round trip. */
  farmPeople: TaskAssignee[]
  /** Every task that was due yesterday, any status, with its responsible person. */
  everyoneYesterday: TaskRow[]
}> {
  const db = getTodoTwoClient()
  const floor = addFarmDays(today, -OVERDUE_WINDOW_DAYS)
  const week = farmWeek(today)

  // Bounded date windows rather than one unbounded query. Fetch people_roster
  // in the first parallel wave so attachCurrentAssignees does not pay a second
  // roster round trip, and derive dailySeriesIds from recurringResult directly.
  const yesterday = addFarmDays(today, -1)
  const [
    openResult,
    doneResult,
    staleResult,
    recurringResult,
    projectResult,
    rosterResult,
    yesterdayResult,
  ] = await Promise.all([
      db
        .from('tasks_resolved')
        .select(SELECT)
        .is('parent_task_id', null)
        .gte('due_date', floor)
        .lte('due_date', week.end)
        .in('status', OPEN_STATUSES),
      db
        .from('tasks_resolved')
        .select(SELECT)
        .is('parent_task_id', null)
        .gte('due_date', week.start)
        .lte('due_date', week.end)
        .not('status', 'in', `(${OPEN_STATUSES.join(',')})`),
      db
        .from('tasks_resolved')
        .select('id', { count: 'exact', head: true })
        .is('parent_task_id', null)
        .lt('due_date', floor)
        .in('status', OPEN_STATUSES),
      db.from('task_series').select('id, rrule').eq('is_active', true).is('deleted_at', null),
      db.from('projects').select('id').eq('slug', 'tinglum-farm-tasks').maybeSingle(),
      db.from('people_roster').select('id, full_name, preferred_name, photo_url, is_active'),
      // Yesterday's full picture (done, open, cancelled) for "who did what yesterday".
      db
        .from('tasks_resolved')
        .select(SELECT)
        .is('parent_task_id', null)
        .eq('due_date', yesterday),
    ])

  const error =
    openResult.error ?? doneResult.error ?? recurringResult.error ?? projectResult.error
  if (error) throw new Error(`Could not load today: ${error.message}`)
  const farmProjectId = projectResult.data?.id
  const projectTasks = farmProjectId
    ? await db
        .from('tasks_resolved')
        .select(SELECT)
        .eq('project_id', farmProjectId)
        .is('parent_task_id', null)
        .is('series_id', null)
        .or(
          `status.in.(${OPEN_STATUSES.join(',')}),completed_at.gte.${farmDayStart(week.start).toISOString()}`
        )
    : { data: [], error: null }
  if (projectTasks.error) {
    throw new Error(`Could not load farm projects: ${projectTasks.error.message}`)
  }

  const mainById = new Map(
    [
      ...((openResult.data ?? []) as unknown as TaskRow[]),
      ...((doneResult.data ?? []) as unknown as TaskRow[]),
      ...((projectTasks.data ?? []) as unknown as TaskRow[]),
    ].map((task) => [task.id, task])
  )
  // Yesterday rows share objects with the main lists where they overlap, so a
  // single assignee lookup covers both without an extra round trip.
  const yesterdayRowsRaw = (
    yesterdayResult.error ? [] : ((yesterdayResult.data ?? []) as unknown as TaskRow[])
  ).map((task) => mainById.get(task.id) ?? task)
  const yesterdayOnly = yesterdayRowsRaw.filter((task) => !mainById.has(task.id))

  const hydrated = await attachCurrentAssignees(
    db,
    [...Array.from(mainById.values()), ...yesterdayOnly],
    rosterResult.error ? null : ((rosterResult.data ?? []) as RosterRow[])
  )
  const rows = hydrated.filter((task) => mainById.has(task.id))
  const everyoneYesterday = sortTasks(
    yesterdayRowsRaw.filter((task) => task.status !== 'cancelled')
  )

  const recurringRows = (recurringResult.data ?? []) as { id: string; rrule: string }[]
  const dailySeriesIds = recurringRows
    .filter((row) => /FREQ=DAILY/i.test(row.rrule))
    .map((row) => row.id)

  const isOpen = (t: TaskRow) => OPEN_STATUSES.includes(t.status)
  const isMine = (t: TaskRow) => t.assignee?.id === personId
  const weeklyIds = weeklyProjectSeries(recurringRows)
  const isWeekly = (task: TaskRow) => Boolean(task.series_id && weeklyIds.has(task.series_id))
  const isProject = (task: TaskRow) =>
    Boolean(!task.series_id && farmProjectId && task.project_id === farmProjectId)
  const dueToday = (t: TaskRow) =>
    t.due_date === today ||
    (!t.due_date && isProject(t) && (!t.planned_week || t.planned_week <= week.start))
  const dailyRows = rows.filter(
    (task) => (!isWeekly(task) && !isProject(task)) || Boolean(task.assignee)
  )

  const farmPeople: TaskAssignee[] = ((rosterResult.data ?? []) as RosterRow[])
    .filter((person) => person.is_active !== false)
    .map((p) => ({
      id: p.id,
      fullName: p.full_name,
      preferredName: p.preferred_name,
      photoUrl: p.photo_url,
    }))
    .sort((a, b) => (a.preferredName || a.fullName).localeCompare(b.preferredName || b.fullName))

  return {
    weeklyTasks: sortTasks(rows.filter(isWeekly)),
    projects: sortTasks(rows.filter(isProject)),
    farmProjectId: farmProjectId ?? null,
    overdue: sortTasks(
      dailyRows.filter((t) => t.due_date && t.due_date < today && isOpen(t) && isMine(t))
    ),
    mine: sortTasks(dailyRows.filter((t) => dueToday(t) && isOpen(t) && isMine(t))),
    unclaimed: sortTasks(dailyRows.filter((t) => dueToday(t) && isOpen(t) && !t.assignee)),
    doneToday: sortTasks(
      dailyRows.filter(
        (t) =>
          !isOpen(t) &&
          isMine(t) &&
          (t.completed_at ? formatFarm(new Date(t.completed_at), 'yyyy-MM-dd') === today : dueToday(t))
      )
    ),
    everyoneToday: sortTasks(dailyRows.filter((t) => dueToday(t) && Boolean(t.assignee))),
    olderOpenCount: staleResult.count ?? 0,
    dailySeriesIds,
    farmPeople,
    everyoneYesterday,
  }
}

export interface BarnNote {
  id: string
  title: string
  body: string
  urgency: 'info' | 'important' | 'urgent'
  publishedAt: string
  authorName: string | null
}

/**
 * Latest active published announcement from the last 48 hours that the user
 * hasn't acknowledged yet — surfaced as a compact "Barn Note" banner on Today.
 */
export async function getActiveBarnNote(personId: string): Promise<BarnNote | null> {
  const db = getTodoTwoClient()
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()

  const { data, error } = await db
    .from('announcements')
    .select(
      'id, title, body, urgency, published_at, people:author_person_id (full_name, preferred_name)'
    )
    .is('deleted_at', null)
    .not('published_at', 'is', null)
    .gte('published_at', cutoff)
    .order('published_at', { ascending: false })
    .limit(5)

  if (error || !data || data.length === 0) return null

  const rows = data as unknown as {
    id: string
    title: string
    body: string
    urgency: 'info' | 'important' | 'urgent'
    published_at: string
    people: { full_name: string; preferred_name: string | null } | null
  }[]

  const { data: acks } = await db
    .from('announcement_acknowledgements')
    .select('announcement_id')
    .eq('person_id', personId)
    .in(
      'announcement_id',
      rows.map((r) => r.id)
    )

  const acked = new Set(((acks ?? []) as { announcement_id: string }[]).map((a) => a.announcement_id))
  const firstUnread = rows.find((r) => !acked.has(r.id))
  if (!firstUnread) return null

  return {
    id: firstUnread.id,
    title: firstUnread.title,
    body: firstUnread.body,
    urgency: firstUnread.urgency,
    publishedAt: firstUnread.published_at,
    authorName: firstUnread.people
      ? firstUnread.people.preferred_name?.trim() || firstUnread.people.full_name
      : null,
  }
}

/** The shared Grocery List. Open items stay until somebody checks them off. */
export async function getGroceryList(): Promise<{
  project: ProjectSummary | null
  tasks: TaskRow[]
  suggestions: string[]
}> {
  const db = getTodoTwoClient()
  const { data: project, error: projectError } = await db
    .from('projects')
    .select('id, name, slug')
    .eq('slug', 'grocery-list')
    .is('deleted_at', null)
    .maybeSingle()
  if (projectError) throw new Error(`Could not load grocery list: ${projectError.message}`)
  if (!project) return { project: null, tasks: [], suggestions: [] }
  const [openResult, historyResult] = await Promise.all([
    db
      .from('tasks_resolved')
      .select(SELECT)
      .eq('project_id', project.id)
      .is('parent_task_id', null)
      .in('status', OPEN_STATUSES)
      .order('created_at'),
    db
      .from('tasks')
      .select('title, created_at')
      .eq('project_id', project.id)
      .is('parent_task_id', null)
      .is('deleted_at', null)
      .not('title', 'is', null)
      .order('created_at', { ascending: false })
      .limit(250),
  ])
  if (openResult.error) throw new Error(`Could not load groceries: ${openResult.error.message}`)
  if (historyResult.error) throw new Error(`Could not load grocery history: ${historyResult.error.message}`)
  const tasks = await attachCurrentAssignees(db, (openResult.data ?? []) as unknown as TaskRow[])
  const seen = new Set<string>()
  const suggestions: string[] = []
  for (const row of (historyResult.data ?? []) as { title: string | null }[]) {
    const title = row.title?.trim()
    const key = title?.toLocaleLowerCase()
    if (!title || !key || seen.has(key)) continue
    seen.add(key)
    suggestions.push(title)
  }
  return { project: { ...project, openCount: tasks.length }, tasks, suggestions }
}

/** The next `days` days, one group per day, empty days included. */
export async function getUpcoming(
  days = 7,
  today: FarmDate = farmToday()
): Promise<TaskGroup[]> {
  const db = getTodoTwoClient()
  const from = addFarmDays(today, 1)
  const to = addFarmDays(today, days)

  const { data, error } = await db
    .from('tasks_resolved')
    .select(SELECT)
    .is('parent_task_id', null)
    .gte('due_date', from)
    .lte('due_date', to)
    .in('status', OPEN_STATUSES)

  if (error) throw new Error(`Could not load upcoming: ${error.message}`)

  const rows = await attachCurrentAssignees(db, (data ?? []) as unknown as TaskRow[])
  const groups: TaskGroup[] = []

  for (let offset = 1; offset <= days; offset += 1) {
    const date = addFarmDays(today, offset)
    groups.push({ date, tasks: sortTasks(rows.filter((t) => t.due_date === date)) })
  }

  return groups
}

export interface ProjectSummary {
  id: string
  name: string
  slug: string
  openCount: number
}

export async function getProjects(): Promise<ProjectSummary[]> {
  const db = getTodoTwoClient()

  const { data: projects, error } = await db
    .from('projects')
    .select('id, name, slug')
    .eq('is_archived', false)
    .order('name')

  if (error) throw new Error(`Could not load projects: ${error.message}`)

  const { data: counts } = await db
    .from('tasks_resolved')
    .select('project_id, status')
    .in('status', OPEN_STATUSES)

  const byProject = new Map<string, number>()
  for (const row of (counts ?? []) as { project_id: string | null }[]) {
    if (!row.project_id) continue
    byProject.set(row.project_id, (byProject.get(row.project_id) ?? 0) + 1)
  }

  return ((projects ?? []) as { id: string; name: string; slug: string }[]).map((p) => ({
    ...p,
    openCount: byProject.get(p.id) ?? 0,
  }))
}

export interface ProjectRow {
  id: string
  name: string
  slug: string
  startDate: string | null
  dueDate: string | null
}

/** One project by id, for a project-scoped page's header. */
export async function getProject(id: string): Promise<ProjectRow | null> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('projects')
    .select('id, name, slug, start_date, due_date')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) throw new Error(`Could not load project: ${error.message}`)
  if (!data) return null

  const row = data as { id: string; name: string; slug: string; start_date: string | null; due_date: string | null }
  return { id: row.id, name: row.name, slug: row.slug, startDate: row.start_date, dueDate: row.due_date }
}

export interface TaskStep {
  id: string
  title: string
  description: string | null
  done: boolean
  /** Series template step, versus a child task of a one-off. */
  kind: 'series-step' | 'subtask'
}

export interface TaskDetail {
  task: TaskRow
  steps: TaskStep[]
  seriesRule: string | null
  projectName: string | null
}

/**
 * One task with everything needed to work it.
 *
 * The steps come from two different places depending on what the task is: a
 * generated occurrence borrows its steps from the series template, while a
 * one-off owns its subtasks outright. Completion differs to match — a template
 * step is ticked per occurrence in task_step_completions, a subtask carries its
 * own status.
 */
export async function getTaskDetail(id: string): Promise<TaskDetail | null> {
  const db = getTodoTwoClient()

  const { data: taskRow, error } = await db
    .from('tasks_resolved')
    .select(SELECT)
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(`Could not load task: ${error.message}`)
  if (!taskRow) return null

  const task = taskRow as unknown as TaskRow

  let projectName: string | null = null
  if (task.project_id) {
    const { data: project } = await db
      .from('projects')
      .select('name')
      .eq('id', task.project_id)
      .maybeSingle()
    projectName = (project?.name as string | undefined) ?? null
  }

  if (task.series_id) {
    const [{ data: stepRows }, { data: doneRows }, { data: series }] = await Promise.all([
      db
        .from('task_series_steps')
        .select('id, title, description')
        .eq('series_id', task.series_id)
        .is('deleted_at', null)
        .order('sort_order'),
      db.from('task_step_completions').select('series_step_id').eq('task_id', task.id),
      db.from('task_series').select('rrule').eq('id', task.series_id).maybeSingle(),
    ])

    const done = new Set(
      ((doneRows ?? []) as { series_step_id: string }[]).map((r) => r.series_step_id)
    )

    return {
      task,
      projectName,
      seriesRule: (series?.rrule as string | undefined) ?? null,
      steps: ((stepRows ?? []) as { id: string; title: string; description: string | null }[]).map(
        (s) => ({ ...s, done: done.has(s.id), kind: 'series-step' as const })
      ),
    }
  }

  const { data: children } = await db
    .from('tasks_resolved')
    .select('id, title, description, status')
    .eq('parent_task_id', task.id)
    .order('sort_order')

  return {
    task,
    projectName,
    seriesRule: null,
    steps: ((children ?? []) as { id: string; title: string; description: string | null; status: string }[]).map(
      (c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        done: c.status === 'completed' || c.status === 'verified',
        kind: 'subtask' as const,
      })
    ),
  }
}

export interface AssignmentHistoryEntry {
  personId: string
  fullName: string
  preferredName: string | null
  occurrenceDate: string
}

/**
 * The last `limit` distinct people who completed an occurrence of a series,
 * most recent first — "who did this last time" for a human deciding who to
 * ask next, and a fact the AI assignment parser could reference later.
 *
 * Reads task_assignments (every assignment ever made, including superseded
 * ones marked unassigned_at) joined to completed occurrences of the series,
 * then to people for display names. Distinct by person: someone who did a
 * routine three times in the history window shows up once, at their most
 * recent occurrence.
 */
export async function getAssignmentHistoryForSeries(
  seriesId: string,
  limit = 5
): Promise<AssignmentHistoryEntry[]> {
  const db = getTodoTwoClient()

  const { data: completedTasks, error: tasksError } = await db
    .from('tasks')
    .select('id, occurrence_date')
    .eq('series_id', seriesId)
    .eq('status', 'completed')
    .not('occurrence_date', 'is', null)
    .order('occurrence_date', { ascending: false })

  if (tasksError) throw new Error(`Could not load series history: ${tasksError.message}`)

  const tasks = (completedTasks ?? []) as { id: string; occurrence_date: string }[]
  if (tasks.length === 0) return []

  const dateByTaskId = new Map(tasks.map((t) => [t.id, t.occurrence_date]))
  const taskIds = tasks.map((t) => t.id)

  const { data: assignmentRows, error: assignmentsError } = await db
    .from('task_assignments')
    .select('task_id, person_id')
    .in('task_id', taskIds)

  if (assignmentsError) throw new Error(`Could not load assignment history: ${assignmentsError.message}`)

  // One entry per completed occurrence, in occurrence-date order — an
  // occurrence with a hand-cleared assignment simply has no assignee to show.
  const byOccurrence = new Map<string, string>() // task_id -> person_id, most recent assignment wins
  for (const row of (assignmentRows ?? []) as { task_id: string; person_id: string }[]) {
    // Later rows in the array are not guaranteed later in time, but any
    // assignee at all is enough to attribute "who did this" for a completed
    // task; ties are rare (reassignment on a completed task is not a normal
    // flow) and picking the last one seen is acceptable here.
    byOccurrence.set(row.task_id, row.person_id)
  }

  const seenPeople = new Set<string>()
  const orderedPersonIds: string[] = []
  const occurrenceDateByPerson = new Map<string, string>()

  for (const task of tasks) {
    const personId = byOccurrence.get(task.id)
    if (!personId || seenPeople.has(personId)) continue
    seenPeople.add(personId)
    orderedPersonIds.push(personId)
    occurrenceDateByPerson.set(personId, dateByTaskId.get(task.id)!)
    if (orderedPersonIds.length >= limit) break
  }

  if (orderedPersonIds.length === 0) return []

  const { data: people, error: peopleError } = await db
    .from('people')
    .select('id, full_name, preferred_name')
    .in('id', orderedPersonIds)

  if (peopleError) throw new Error(`Could not load people for history: ${peopleError.message}`)

  const personById = new Map(
    ((people ?? []) as { id: string; full_name: string; preferred_name: string | null }[]).map((p) => [p.id, p])
  )

  return orderedPersonIds.map((personId) => {
    const person = personById.get(personId)
    return {
      personId,
      fullName: person?.full_name ?? 'Unknown',
      preferredName: person?.preferred_name ?? null,
      occurrenceDate: occurrenceDateByPerson.get(personId)!,
    }
  })
}

export interface PersonRow {
  id: string
  full_name: string
  preferred_name: string | null
  email: string | null
  auth_user_id: string | null
  /** Their first day. Anchors the onboarding ramp; null means no ramp. */
  farm_start_date: string | null
  leave_date: string | null
  roles: string[]
}

/** Everyone currently on the farm, with their roles. */
export async function getPeople(): Promise<PersonRow[]> {
  const db = getTodoTwoClient()

  const { data: people, error } = await db
    .from('people')
    .select('id, full_name, preferred_name, email, auth_user_id, farm_start_date, leave_date')
    .is('deleted_at', null)
    .eq('is_active', true)
    .order('full_name')

  if (error) throw new Error(`Could not load people: ${error.message}`)

  const { data: roleRows } = await db
    .from('role_assignments')
    .select('person_id, role')
    .is('revoked_at', null)

  const byPerson = new Map<string, string[]>()
  for (const row of (roleRows ?? []) as { person_id: string; role: string }[]) {
    const list = byPerson.get(row.person_id)
    if (list) list.push(row.role)
    else byPerson.set(row.person_id, [row.role])
  }

  return ((people ?? []) as unknown as Omit<PersonRow, 'roles'>[]).map((person) => ({
    ...person,
    roles: byPerson.get(person.id) ?? [],
  }))
}

/**
 * Who is off on each of the next `days` days, under the headcount rotation.
 *
 * Every member sees the same farm-wide schedule because whether *you* are off
 * depends on how many *others* can work. The cross-person inputs RLS would
 * hide (farm start dates, approved time-off dates) come through
 * rota_days_off_inputs(), which returns dates only.
 */
export async function getDaysOffSchedule(days = 14, from: FarmDate = farmToday()): Promise<DayOffEntry[]> {
  // rota_days_off_inputs refuses windows over a month (so it cannot become a
  // bulk export). The rotation is a function of the date, so a longer window
  // is simply read in month-sized pieces and joined.
  const CHUNK = 31
  if (days > CHUNK) {
    const [head, tail] = await Promise.all([
      getDaysOffSchedule(CHUNK, from),
      getDaysOffSchedule(days - CHUNK, addFarmDays(from, CHUNK)),
    ])
    return [...head, ...tail]
  }
  const db = getTodoTwoClient()
  const to = addFarmDays(from, days - 1)
  const [peopleResult, inputsResult, rulesResult, staysResult] = await Promise.all([
    db.from('people_roster').select('id, full_name, preferred_name').eq('is_active', true),
    db.rpc('rota_days_off_inputs', { p_from: from, p_to: to }),
    db.from('assignment_rules').select('payload').eq('kind', 'unavailable_weekday').eq('enabled', true),
    db
      .from('stays')
      .select('id, person_id, arrival_date, arrival_certainty, departure_date, departure_certainty, status')
      .lte('arrival_date', to),
  ])
  if (peopleResult.error) throw new Error(`Could not load days off: ${peopleResult.error.message}`)
  if (inputsResult.error) throw new Error(`Could not load days-off inputs: ${inputsResult.error.message}`)
  if (rulesResult.error) throw new Error(`Could not load days-off rules: ${rulesResult.error.message}`)
  if (staysResult.error) throw new Error(`Could not load stays: ${staysResult.error.message}`)

  const inputs = new Map(
    ((inputsResult.data ?? []) as { person_id: string; farm_start_date: string | null; leave_date: string | null; time_off: { start: string; end: string }[] }[])
      .map((row) => [row.person_id, row])
  )
  // Same test as the cron: a seven-day weekday rule means "not on the rota".
  const nonparticipants = new Set(
    ((rulesResult.data ?? []) as { payload: { personId?: string; weekdays?: string[] } }[])
      .filter((row) => row.payload.personId && row.payload.weekdays?.length === 7)
      .map((row) => row.payload.personId as string)
  )
  const people = ((peopleResult.data ?? []) as { id: string; full_name: string; preferred_name: string | null }[])
    // A person the function did not return is deleted or inactive for rota purposes.
    .filter((p) => inputs.has(p.id))
  const timeOff = people.flatMap((p) => inputs.get(p.id)!.time_off.map((range) => ({
    personId: p.id, startDate: range.start, endDate: range.end,
  })))
  const stays = ((staysResult.data ?? []) as Record<string, string | null>[]).map((r) => ({
    id: r.id as string,
    personId: r.person_id as string,
    arrivalDate: r.arrival_date as string,
    arrivalCertainty: r.arrival_certainty as StayWindow['arrivalCertainty'],
    departureDate: r.departure_date,
    departureCertainty: r.departure_certainty as StayWindow['departureCertainty'],
    status: r.status as string,
  }))
  const away = awayDatesByPerson(timeOff, stays, { from, to }, people.map((p) => p.id))

  const participants = rotaParticipants(
    people.map((p) => ({
      id: p.id,
      name: p.preferred_name || p.full_name,
      farmStartDate: inputs.get(p.id)!.farm_start_date,
      leaveDate: inputs.get(p.id)!.leave_date,
      nonparticipant: nonparticipants.has(p.id),
      awayDates: away.get(p.id) ?? [],
    })),
    from,
    days
  )
  return dayOffSchedule(participants, from, days)
}

/**
 * The task's currently-assigned person, or null. RLS lets any assignee read
 * their own assignment row (todotwo.is_task_assignee), so this resolves for
 * whoever is actually holding the task.
 */
export async function getCurrentAssignee(taskId: string): Promise<string | null> {
  const db = getTodoTwoClient()

  const { data } = await db
    .from('task_assignments')
    .select('person_id')
    .eq('task_id', taskId)
    .is('unassigned_at', null)
    .order('assigned_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  return (data?.person_id as string | undefined) ?? null
}

/** Same as getCurrentAssignee, but hydrated with display name and photo for
 * the task detail page rather than just the id. */
export async function getCurrentAssigneePerson(taskId: string): Promise<TaskAssignee | null> {
  const db = getTodoTwoClient()
  const personId = await getCurrentAssignee(taskId)
  if (!personId) return null

  // See attachCurrentAssignees: the roster view, so a Workawayer looking at a
  // task somebody else holds sees who has it rather than a blank.
  const { data, error } = await db
    .from('people_roster')
    .select('id, full_name, preferred_name, photo_url')
    .eq('id', personId)
    .maybeSingle()

  if (error || !data) return null

  return {
    id: data.id as string,
    fullName: data.full_name as string,
    preferredName: (data.preferred_name as string | null) ?? null,
    photoUrl: (data.photo_url as string | null) ?? null,
  }
}

export interface RoutineStep {
  id: string
  title: string
  description: string | null
}

export interface SeriesRow {
  id: string
  title: string
  description: string | null
  rrule: string
  project_id: string | null
  /** The project this routine belongs to — animals, housekeeping, farm week.
   *  It is what the Routines page groups its tabs by, so it travels with the
   *  row rather than being looked up again in the page. */
  projectName: string | null
  /** The steps themselves, so the routine can be edited in place rather than
   *  only counted. Ordered by sort_order. */
  steps: RoutineStep[]
  stepCount: number
  upcomingCount: number
  rota: { id: string; name: string }[]
  requiresFeedCheck: boolean
}

/** Every recurring routine, with its rota and how much is queued. */
export async function getSeries(): Promise<SeriesRow[]> {
  const db = getTodoTwoClient()

  const { data: rows, error } = await db
    .from('task_series')
    .select('id, title, description, rrule, project_id, requires_feed_check')
    .eq('is_active', true)
    .is('deleted_at', null)
    .order('title')

  if (error) throw new Error(`Could not load routines: ${error.message}`)

  const series = (
    (rows ?? []) as unknown as (Omit<
      SeriesRow,
      'stepCount' | 'upcomingCount' | 'rota' | 'requiresFeedCheck' | 'projectName' | 'steps'
    > & { requires_feed_check: boolean })[]
  ).map(({ requires_feed_check, ...rest }) => ({
    ...rest,
    requiresFeedCheck: requires_feed_check,
  }))

  const [{ data: steps }, { data: occurrences }, { data: rotaRows }, { data: people }] =
    await Promise.all([
      db
        .from('task_series_steps')
        .select('series_id, id, title, description, sort_order')
        .is('deleted_at', null)
        .order('sort_order'),
      db.from('tasks').select('series_id, status').not('series_id', 'is', null).is('deleted_at', null),
      db.from('series_rota').select('series_id, person_id, position').order('position'),
      db.from('people').select('id, full_name, preferred_name').is('deleted_at', null),
    ])

  const { data: projectRows } = await db.from('projects').select('id, name').is('deleted_at', null)
  const projectName = new Map(
    ((projectRows ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name])
  )

  const nameOf = new Map<string, string>()
  for (const p of (people ?? []) as { id: string; full_name: string; preferred_name: string | null }[]) {
    nameOf.set(p.id, p.preferred_name || p.full_name)
  }

  const stepsBySeries = new Map<string, RoutineStep[]>()
  for (const s of (steps ?? []) as {
    series_id: string
    id: string
    title: string
    description: string | null
  }[]) {
    const entry = { id: s.id, title: s.title, description: s.description }
    const list = stepsBySeries.get(s.series_id)
    if (list) list.push(entry)
    else stepsBySeries.set(s.series_id, [entry])
  }

  const openCounts = new Map<string, number>()
  for (const t of (occurrences ?? []) as { series_id: string; status: string }[]) {
    if (['completed', 'verified', 'cancelled'].includes(t.status)) continue
    openCounts.set(t.series_id, (openCounts.get(t.series_id) ?? 0) + 1)
  }

  const rotas = new Map<string, { id: string; name: string }[]>()
  for (const r of (rotaRows ?? []) as { series_id: string; person_id: string }[]) {
    const entry = { id: r.person_id, name: nameOf.get(r.person_id) ?? 'Unknown' }
    const list = rotas.get(r.series_id)
    if (list) list.push(entry)
    else rotas.set(r.series_id, [entry])
  }

  return series.map((s) => {
    const ownSteps = stepsBySeries.get(s.id) ?? []
    return {
      ...s,
      projectName: s.project_id ? (projectName.get(s.project_id) ?? null) : null,
      steps: ownSteps,
      stepCount: ownSteps.length,
      upcomingCount: openCounts.get(s.id) ?? 0,
      rota: rotas.get(s.id) ?? [],
    }
  })
}

export interface StayRow {
  id: string
  person_id: string
  full_name: string
  preferred_name: string | null
  arrival_date: string
  arrival_certainty: string
  departure_date: string | null
  departure_certainty: string | null
  status: string
}

/**
 * Current stays plus arrivals in the next `days` days, each with the person's
 * name attached. Used by the stays overview and by the add-stay picker.
 */
export async function getStays(days = 30): Promise<{ current: StayRow[]; upcoming: StayRow[] }> {
  const db = getTodoTwoClient()

  const { data: stays, error } = await db
    .from('stays')
    .select(
      'id, person_id, arrival_date, arrival_certainty, departure_date, departure_certainty, status'
    )
    .in('status', ['current', 'upcoming'])
    .order('arrival_date')

  if (error) throw new Error(`Could not load stays: ${error.message}`)

  const rows = (stays ?? []) as unknown as Omit<StayRow, 'full_name' | 'preferred_name'>[]
  if (rows.length === 0) return { current: [], upcoming: [] }

  const personIds = Array.from(new Set(rows.map((r) => r.person_id)))
  const { data: people } = await db
    .from('people')
    .select('id, full_name, preferred_name')
    .in('id', personIds)

  const nameOf = new Map<string, { full_name: string; preferred_name: string | null }>()
  for (const p of (people ?? []) as { id: string; full_name: string; preferred_name: string | null }[]) {
    nameOf.set(p.id, p)
  }

  const today = farmToday()
  const withNames: StayRow[] = rows.map((r) => ({
    ...r,
    status: deriveStayStatus({ arrivalDate: r.arrival_date, departureDate: r.departure_date }, today, r.status === 'current' ? 'current' : 'upcoming'),
    full_name: nameOf.get(r.person_id)?.full_name ?? 'Unknown',
    preferred_name: nameOf.get(r.person_id)?.preferred_name ?? null,
  }))

  // Farm-local, not UTC: between midnight and 02:00 Norwegian time the UTC
  // date is still yesterday, which quietly shortened this window by a day.
  const cutoffDate = addFarmDays(today, days)

  return {
    current: withNames.filter((s) => s.status === 'current'),
    upcoming: withNames.filter((s) => s.status === 'upcoming' && s.arrival_date <= cutoffDate),
  }
}

export interface AccommodationRow {
  id: string
  name: string
  kind: string
  capacity: number
  location_id: string | null
}

/** Every active accommodation unit, for pickers and the occupancy page. */
export async function getAccommodations(): Promise<AccommodationRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('accommodations')
    .select('id, name, kind, capacity, location_id')
    .is('deleted_at', null)
    .eq('is_active', true)
    .order('name')

  if (error) throw new Error(`Could not load accommodations: ${error.message}`)

  return (data ?? []) as unknown as AccommodationRow[]
}

export interface OccupancyRow {
  assignment_id: string
  accommodation_id: string
  accommodation_name: string
  accommodation_kind: string
  location_id: string | null
  stay_id: string
  stay_status: string
  person_id: string
  full_name: string
  preferred_name: string | null
  start_date: string
  end_date: string | null
  arrival_date: string
  arrival_certainty: string
  departure_date: string | null
  departure_certainty: string | null
}

/**
 * Who is where, right now and coming up, from `todotwo.occupancy_resolved`.
 * That view already carries the person and accommodation names and filters to
 * current/upcoming stays, so this is a straight read.
 */
export async function getOccupancy(): Promise<OccupancyRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('occupancy_resolved')
    .select(
      'assignment_id, accommodation_id, accommodation_name, accommodation_kind, location_id, stay_id, stay_status, person_id, full_name, preferred_name, start_date, end_date, arrival_date, arrival_certainty, departure_date, departure_certainty'
    )
    .order('start_date')

  if (error) throw new Error(`Could not load occupancy: ${error.message}`)

  return (data ?? []) as unknown as OccupancyRow[]
}

/** One accommodation's existing bookings, for the double-booking pre-check. */
export async function getAssignmentsForAccommodation(
  accommodationId: string
): Promise<{ id: string; start_date: string; end_date: string | null }[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('accommodation_assignments')
    .select('id, start_date, end_date')
    .eq('accommodation_id', accommodationId)
    .order('start_date')

  if (error) throw new Error(`Could not load assignments: ${error.message}`)

  return (data ?? []) as unknown as { id: string; start_date: string; end_date: string | null }[]
}

// ---------------------------------------------------------------------------
// Phase 4 — availability, time off & skills
// ---------------------------------------------------------------------------

export interface TimeOffRequestRow {
  id: string
  person_id: string
  full_name: string
  preferred_name: string | null
  start_date: FarmDate
  end_date: FarmDate
  kind: string
  reason: string | null
  status: string
  requested_at: string
  decided_by_person_id: string | null
  decided_at: string | null
  decision_note: string | null
}

const TIME_OFF_SELECT =
  'id, person_id, start_date, end_date, kind, reason, status, requested_at, decided_by_person_id, decided_at, decision_note, people:person_id (full_name, preferred_name)'

interface TimeOffJoinRow {
  id: string
  person_id: string
  start_date: string
  end_date: string
  kind: string
  reason: string | null
  status: string
  requested_at: string
  decided_by_person_id: string | null
  decided_at: string | null
  decision_note: string | null
  people:
    | { full_name: string; preferred_name: string | null }
    | { full_name: string; preferred_name: string | null }[]
    | null
}

function flattenTimeOff(row: TimeOffJoinRow): TimeOffRequestRow {
  const person = Array.isArray(row.people) ? row.people[0] : row.people
  return {
    id: row.id,
    person_id: row.person_id,
    full_name: person?.full_name ?? 'Unknown',
    preferred_name: person?.preferred_name ?? null,
    start_date: row.start_date,
    end_date: row.end_date,
    kind: row.kind,
    reason: row.reason,
    status: row.status,
    requested_at: row.requested_at,
    decided_by_person_id: row.decided_by_person_id,
    decided_at: row.decided_at,
    decision_note: row.decision_note,
  }
}

/**
 * A single person's own time-off requests, most recent first. RLS limits this
 * to the caller's own rows unless they hold a staff role.
 */
export async function getTimeOffRequestsForPerson(personId: string): Promise<TimeOffRequestRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('time_off_requests')
    .select(TIME_OFF_SELECT)
    .eq('person_id', personId)
    .order('requested_at', { ascending: false })

  if (error) throw new Error(`Could not load time-off requests: ${error.message}`)

  return ((data ?? []) as unknown as TimeOffJoinRow[]).map(flattenTimeOff)
}

/** Every pending time-off request, oldest first. Staff-only via RLS. */
export async function getPendingTimeOffRequests(): Promise<TimeOffRequestRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('time_off_requests')
    .select(TIME_OFF_SELECT)
    .eq('status', 'pending')
    .order('requested_at', { ascending: true })

  if (error) throw new Error(`Could not load pending time-off requests: ${error.message}`)

  return ((data ?? []) as unknown as TimeOffJoinRow[]).map(flattenTimeOff)
}

export interface UnavailabilityRow {
  id: string
  start_date: FarmDate
  end_date: FarmDate
  kind: string
}

/**
 * Integration point for the assignment engine (owned separately — see
 * docs/todotwo/AVAILABILITY.md for the contract). Returns every APPROVED
 * time-off row for one person whose date range overlaps [from, to],
 * inclusive. An approved row here is a HARD CONSTRAINT: the person must not be
 * assigned any task whose date falls within [start_date, end_date] of a
 * returned row.
 *
 * Uses the same `todotwo` RLS client as everything else in this file — the
 * assignment engine runs as a signed-in staff member (coordinator/admin), who
 * can see every person's approved time off under RLS, never the service-role
 * client (R2 forbids that in a request path).
 */
export async function getApprovedUnavailability(
  personId: string,
  range: { from: FarmDate; to: FarmDate }
): Promise<UnavailabilityRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('time_off_requests')
    .select('id, start_date, end_date, kind')
    .eq('person_id', personId)
    .eq('status', 'approved')
    .lte('start_date', range.to)
    .gte('end_date', range.from)
    .order('start_date', { ascending: true })

  if (error) throw new Error(`Could not load approved unavailability: ${error.message}`)

  return (data ?? []) as unknown as UnavailabilityRow[]
}

/**
 * Same integration point as getApprovedUnavailability, but for every person
 * at once, keyed by person_id. For a scheduler generating a whole day or week
 * rather than checking one person at a time.
 */
export async function getUnavailabilityForDateRange(range: {
  from: FarmDate
  to: FarmDate
}): Promise<Map<string, UnavailabilityRow[]>> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('time_off_requests')
    .select('id, person_id, start_date, end_date, kind')
    .eq('status', 'approved')
    .lte('start_date', range.to)
    .gte('end_date', range.from)
    .order('start_date', { ascending: true })

  if (error) throw new Error(`Could not load unavailability: ${error.message}`)

  const byPerson = new Map<string, UnavailabilityRow[]>()
  for (const row of (data ?? []) as unknown as (UnavailabilityRow & { person_id: string })[]) {
    const entry = { id: row.id, start_date: row.start_date, end_date: row.end_date, kind: row.kind }
    const list = byPerson.get(row.person_id)
    if (list) list.push(entry)
    else byPerson.set(row.person_id, [entry])
  }
  return byPerson
}

export interface SkillRow {
  id: string
  name: string
  slug: string
  description: string | null
  category: string
}

/** The skill catalogue, grouped by category in seed order. */
export async function getSkills(): Promise<SkillRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('skills')
    .select('id, name, slug, description, category')
    .is('deleted_at', null)
    .order('sort_order')

  if (error) throw new Error(`Could not load skills: ${error.message}`)

  return (data ?? []) as unknown as SkillRow[]
}

export interface PersonSkillRow {
  id: string
  person_id: string
  skill_id: string
  claimed_level: string | null
  admin_verified_level: string | null
  trainer_person_id: string | null
  trained_at: string | null
  expires_at: string | null
  notes: string | null
  authorized_unsupervised: boolean
}

const PERSON_SKILL_SELECT =
  'id, person_id, skill_id, claimed_level, admin_verified_level, trainer_person_id, trained_at, expires_at, notes, authorized_unsupervised'

/**
 * One person's skill claims and verifications. RLS limits this to the
 * caller's own rows unless they hold a staff role.
 */
export async function getPersonSkills(personId: string): Promise<PersonSkillRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('person_skills')
    .select(PERSON_SKILL_SELECT)
    .eq('person_id', personId)

  if (error) throw new Error(`Could not load person skills: ${error.message}`)

  return (data ?? []) as unknown as PersonSkillRow[]
}

/** Every person_skills row, for the staff verification view. Staff-only via RLS. */
export async function getAllPersonSkills(): Promise<PersonSkillRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db.from('person_skills').select(PERSON_SKILL_SELECT)

  if (error) throw new Error(`Could not load all person skills: ${error.message}`)

  return (data ?? []) as unknown as PersonSkillRow[]
}


// ---------------------------------------------------------------------------
// Favorites — six built-in, computed views
//
// These are deliberately NOT rows in todotwo.saved_views. That table exists
// for future user-customizable views, but these six are fixed, apply to every
// person with zero setup, and need no per-person seeding or migration when a
// new person joins. Computing them here also means a definition change is a
// code change, not a data migration across everyone's saved_views rows.
// ---------------------------------------------------------------------------

export type FavoriteViewKey =
  | 'overdue'
  | 'assigned-today'
  | 'assigned-tomorrow'
  | 'unassigned-next-7'
  | 'assigned-next-7'
  | 'farm-wide'

export interface FavoriteView {
  key: FavoriteViewKey
  label: string
  count: number
}

async function taskIdsAssignedTo(db: ReturnType<typeof getTodoTwoClient>, personId: string): Promise<Set<string>> {
  const { data, error } = await db
    .from('task_assignments')
    .select('task_id')
    .eq('person_id', personId)
    .is('unassigned_at', null)

  if (error) throw new Error(`Could not load assignments: ${error.message}`)
  return new Set(((data ?? []) as { task_id: string }[]).map((r) => r.task_id))
}

/**
 * The six built-in Favorites views for the signed-in person. `isStaff` gates
 * the one farm-wide view — matching how the rest of the app reserves
 * everyone's-work visibility to staff (see getAllPersonSkills above, and the
 * people/routines pages) — the other five are personal and available to
 * anyone signed in.
 */
export async function getFavoriteViews(
  personId: string,
  isStaff: boolean,
  today: FarmDate = farmToday()
): Promise<FavoriteView[]> {
  const db = getTodoTwoClient()
  const in7 = addFarmDays(today, 7)
  const in4 = addFarmDays(today, 4)
  const tomorrow = addFarmDays(today, 1)

  const [windowResult, overdueResult, mine, farmWideResult] = await Promise.all([
    db
      .from('tasks_resolved')
      .select('id, status, due_date')
      .is('parent_task_id', null)
      .gte('due_date', today)
      .lte('due_date', in7)
      .in('status', OPEN_STATUSES),
    db
      .from('tasks_resolved')
      .select('id', { count: 'exact', head: true })
      .is('parent_task_id', null)
      .lt('due_date', today)
      .in('status', OPEN_STATUSES),
    taskIdsAssignedTo(db, personId),
    isStaff
      ? db
          .from('tasks_resolved')
          .select('id', { count: 'exact', head: true })
          .is('parent_task_id', null)
          .in('status', ['assigned', 'accepted', 'in_progress'])
      : Promise.resolve({ count: 0, error: null }),
  ])

  const error = windowResult.error ?? overdueResult.error ?? farmWideResult.error
  if (error) throw new Error(`Could not load favorites: ${error.message}`)
  const rows = (windowResult.data ?? []) as { id: string; status: string; due_date: string | null }[]

  const assignedToday = rows.filter((t) => t.due_date === today && mine.has(t.id))
  const assignedTomorrow = rows.filter((t) => t.due_date === tomorrow && mine.has(t.id))
  const next7 = rows.filter((t) => t.due_date && t.due_date > today && t.due_date <= in7)
  const unassignedNext4 = next7.filter(
    (t) => t.due_date && t.due_date <= in4 && t.status === 'unassigned'
  )
  const assignedNext7 = next7.filter((t) => mine.has(t.id))

  const views: FavoriteView[] = [
    { key: 'overdue', label: 'Overdue Tasks', count: overdueResult.count ?? 0 },
    { key: 'assigned-today', label: 'Assigned tasks due today', count: assignedToday.length },
    { key: 'assigned-tomorrow', label: 'Assigned tasks due tomorrow', count: assignedTomorrow.length },
    { key: 'unassigned-next-7', label: 'Unassigned tasks due next 4 days', count: unassignedNext4.length },
    { key: 'assigned-next-7', label: 'Assigned tasks due next 7 days', count: assignedNext7.length },
  ]

  if (isStaff) {
    views.push({ key: 'farm-wide', label: "Tinglum Farm's assignments", count: farmWideResult.count ?? 0 })
  }

  return views
}

/** The task list for one Favorites view — backs /favorites/[key]. */
export async function getFavoriteViewTasks(
  key: FavoriteViewKey,
  personId: string,
  isStaff: boolean,
  today: FarmDate = farmToday()
): Promise<TaskRow[]> {
  const db = getTodoTwoClient()
  const in7 = addFarmDays(today, 7)
  const in4 = addFarmDays(today, 4)
  const tomorrow = addFarmDays(today, 1)

  if (key === 'farm-wide' && !isStaff) {
    throw new Error('Only staff may view farm-wide assignments')
  }

  let query = db
    .from('tasks_resolved')
    .select(SELECT)
    .is('parent_task_id', null)

  // Scope in Postgres before hydrating assignees. Loading every open task and
  // filtering here eventually made the task-id lookup too large for PostgREST,
  // which broke both the farm-wide and upcoming-unassigned Favorites pages.
  switch (key) {
    case 'overdue':
      query = query.lt('due_date', today).in('status', OPEN_STATUSES)
      break
    case 'assigned-today':
      query = query.eq('due_date', today).in('status', OPEN_STATUSES)
      break
    case 'assigned-tomorrow':
      query = query.eq('due_date', tomorrow).in('status', OPEN_STATUSES)
      break
    case 'unassigned-next-7':
      query = query.gt('due_date', today).lte('due_date', in4).eq('status', 'unassigned')
      break
    case 'assigned-next-7':
      query = query.gt('due_date', today).lte('due_date', in7).in('status', OPEN_STATUSES)
      break
    case 'farm-wide':
      query = query.in('status', ['assigned', 'accepted', 'in_progress'])
      break
  }

  const { data, error } = await query

  if (error) throw new Error(`Could not load favorites: ${error.message}`)
  const rows = await attachCurrentAssignees(db, (data ?? []) as unknown as TaskRow[])

  switch (key) {
    case 'overdue':
      return sortTasks(rows.filter((t) => t.due_date && t.due_date < today))
    case 'assigned-today': {
      const mine = await taskIdsAssignedTo(db, personId)
      return sortTasks(rows.filter((t) => t.due_date === today && mine.has(t.id)))
    }
    case 'assigned-tomorrow': {
      const mine = await taskIdsAssignedTo(db, personId)
      return sortTasks(rows.filter((t) => t.due_date === tomorrow && mine.has(t.id)))
    }
    case 'unassigned-next-7':
      return sortTasks(
        rows.filter((t) => t.due_date && t.due_date > today && t.due_date <= in4 && t.status === 'unassigned')
      )
    case 'assigned-next-7': {
      const mine = await taskIdsAssignedTo(db, personId)
      return sortTasks(
        rows.filter((t) => t.due_date && t.due_date > today && t.due_date <= in7 && mine.has(t.id))
      )
    }
    case 'farm-wide':
      return sortTasks(rows.filter((t) => t.status === 'assigned' || t.status === 'accepted' || t.status === 'in_progress'))
    default:
      return []
  }
}

export interface RosterTask {
  id: string
  title: string
  status: string
  dueAt: string | null
  seriesId?: string | null
  requiresFeedCheck?: boolean
}

export interface RosterEntry {
  personId: string | null
  personName: string | null
  photoUrl: string | null
  tasks: RosterTask[]
}

/**
 * Who is doing what on a given day, grouped by assignee.
 *
 * Distinct from getToday/getUpcoming (one person's own work) and from the
 * farm-wide Favorites view (a flat list): this groups every task due on the
 * date by who is currently assigned to it, one entry per person plus a
 * trailing "Unassigned" entry. Open and completed tasks both show — the point
 * is "who is on what today", not just what's left to do.
 */
export async function getRosterForDate(date: string): Promise<RosterEntry[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('tasks_resolved')
    .select(SELECT)
    .is('parent_task_id', null)
    .eq('due_date', date)

  if (error) throw new Error(`Could not load roster: ${error.message}`)

  const rows = await attachCurrentAssignees(db, (data ?? []) as unknown as TaskRow[])
  const sorted = sortTasks(rows)

  const byPerson = new Map<string, RosterEntry>()
  const unassigned: RosterTask[] = []

  for (const task of sorted) {
    const rosterTask: RosterTask = {
      id: task.id,
      title: task.title,
      status: task.status,
      dueAt: task.due_at,
      seriesId: task.series_id,
      requiresFeedCheck: task.requires_feed_check,
    }

    if (!task.assignee) {
      unassigned.push(rosterTask)
      continue
    }

    const existing = byPerson.get(task.assignee.id)
    if (existing) {
      existing.tasks.push(rosterTask)
    } else {
      byPerson.set(task.assignee.id, {
        personId: task.assignee.id,
        personName: task.assignee.preferredName?.trim() || task.assignee.fullName,
        photoUrl: task.assignee.photoUrl,
        tasks: [rosterTask],
      })
    }
  }

  const entries = Array.from(byPerson.values()).sort((a, b) =>
    (a.personName ?? '').localeCompare(b.personName ?? '')
  )

  entries.push({ personId: null, personName: 'Unassigned', photoUrl: null, tasks: unassigned })

  return entries
}

// ---------------------------------------------------------------------------
// Task handoff requests
// ---------------------------------------------------------------------------

export type HandoffDirection = 'offer' | 'ramp_transfer'

export interface HandoffRequestRow {
  id: string
  task_id: string
  task_title: string
  direction: HandoffDirection
  /**
   * The other party on the request — whoever is NOT the person this row was
   * fetched for. For a pending decision (getPendingHandoffRequestsFor) that
   * is the person who would gain/lose the task depending on direction; for
   * an outstanding offer the caller made (getPendingOffersMadeBy) it is
   * always the recipient being asked to accept.
   */
  counterparty_person_id: string
  counterparty_full_name: string
  counterparty_preferred_name: string | null
  requested_at: string
}

async function hydrateHandoffRows(
  db: ReturnType<typeof getTodoTwoClient>,
  rows: {
    id: string
    task_id: string
    direction: HandoffDirection
    counterparty_person_id: string
    requested_at: string
  }[]
): Promise<HandoffRequestRow[]> {
  if (rows.length === 0) return []

  const taskIds = Array.from(new Set(rows.map((r) => r.task_id)))
  const personIds = Array.from(new Set(rows.map((r) => r.counterparty_person_id)))

  const [{ data: tasks }, { data: people }] = await Promise.all([
    db.from('tasks_resolved').select('id, title').in('id', taskIds),
    db.from('people').select('id, full_name, preferred_name').in('id', personIds),
  ])

  const titleOf = new Map(((tasks ?? []) as { id: string; title: string }[]).map((t) => [t.id, t.title]))
  const personOf = new Map(
    ((people ?? []) as { id: string; full_name: string; preferred_name: string | null }[]).map((p) => [p.id, p])
  )

  return rows.map((r) => ({
    id: r.id,
    task_id: r.task_id,
    task_title: titleOf.get(r.task_id) ?? 'Untitled task',
    direction: r.direction,
    counterparty_person_id: r.counterparty_person_id,
    counterparty_full_name: personOf.get(r.counterparty_person_id)?.full_name ?? 'Someone',
    counterparty_preferred_name: personOf.get(r.counterparty_person_id)?.preferred_name ?? null,
    requested_at: r.requested_at,
  }))
}

/**
 * Pending handoff requests this person must decide: ramp_transfer requests
 * where they are the current holder (from_person_id), and voluntary offers
 * addressed to them (to_person_id, direction = 'offer').
 */
export async function getPendingHandoffRequestsFor(personId: string): Promise<HandoffRequestRow[]> {
  const db = getTodoTwoClient()

  const [{ data: asHolder, error: holderError }, { data: asRecipient, error: recipientError }] =
    await Promise.all([
      db
        .from('task_handoff_requests')
        .select('id, task_id, to_person_id, requested_at, direction')
        .eq('from_person_id', personId)
        .eq('status', 'pending')
        .eq('direction', 'ramp_transfer'),
      db
        .from('task_handoff_requests')
        .select('id, task_id, from_person_id, requested_at, direction')
        .eq('to_person_id', personId)
        .eq('status', 'pending')
        .eq('direction', 'offer'),
    ])

  if (holderError) throw new Error(`Could not load handoff requests: ${holderError.message}`)
  if (recipientError) throw new Error(`Could not load handoff requests: ${recipientError.message}`)

  const rows = [
    ...(
      (asHolder ?? []) as {
        id: string
        task_id: string
        to_person_id: string
        requested_at: string
        direction: HandoffDirection
      }[]
    ).map((r) => ({
      id: r.id,
      task_id: r.task_id,
      direction: r.direction,
      counterparty_person_id: r.to_person_id,
      requested_at: r.requested_at,
    })),
    ...(
      (asRecipient ?? []) as {
        id: string
        task_id: string
        from_person_id: string
        requested_at: string
        direction: HandoffDirection
      }[]
    ).map((r) => ({
      id: r.id,
      task_id: r.task_id,
      direction: r.direction,
      counterparty_person_id: r.from_person_id,
      requested_at: r.requested_at,
    })),
  ].sort((a, b) => a.requested_at.localeCompare(b.requested_at))

  return hydrateHandoffRows(db, rows)
}

/** Voluntary offers this person made that are still awaiting the recipient's decision. */
export async function getPendingOffersMadeBy(personId: string): Promise<HandoffRequestRow[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('task_handoff_requests')
    .select('id, task_id, to_person_id, requested_at, direction')
    .eq('from_person_id', personId)
    .eq('status', 'pending')
    .eq('direction', 'offer')
    .order('requested_at')

  if (error) throw new Error(`Could not load offered swaps: ${error.message}`)

  const rows = (
    (data ?? []) as {
      id: string
      task_id: string
      to_person_id: string
      requested_at: string
      direction: HandoffDirection
    }[]
  ).map((r) => ({
    id: r.id,
    task_id: r.task_id,
    direction: r.direction,
    counterparty_person_id: r.to_person_id,
    requested_at: r.requested_at,
  }))

  return hydrateHandoffRows(db, rows)
}

// ---------------------------------------------------------------------------
// Task templates — reusable title/description + checklist bundles, applied
// on demand via todotwo.apply_task_template(). See
// supabase/migrations/20260908095200_todotwo_task_templates.sql.
// ---------------------------------------------------------------------------

export interface TaskTemplateStep {
  id: string
  title: string
  sort_order: number
}

export interface TaskTemplateRow {
  id: string
  name: string
  description: string | null
  default_project_id: string | null
  steps: TaskTemplateStep[]
}

export async function getTaskTemplates(): Promise<TaskTemplateRow[]> {
  const db = getTodoTwoClient()

  const { data: templates, error } = await db
    .from('task_templates')
    .select('id, name, description, default_project_id')
    .is('deleted_at', null)
    .order('name')

  if (error) throw new Error(`Could not load templates: ${error.message}`)

  const templateIds = (templates ?? []).map((t) => t.id as string)

  const { data: steps } =
    templateIds.length > 0
      ? await db
          .from('task_template_steps')
          .select('id, template_id, title, sort_order')
          .in('template_id', templateIds)
          .order('sort_order')
      : { data: [] as { id: string; template_id: string; title: string; sort_order: number }[] }

  const stepsByTemplate = new Map<string, TaskTemplateStep[]>()
  for (const step of (steps ?? []) as { id: string; template_id: string; title: string; sort_order: number }[]) {
    const list = stepsByTemplate.get(step.template_id) ?? []
    list.push({ id: step.id, title: step.title, sort_order: step.sort_order })
    stepsByTemplate.set(step.template_id, list)
  }

  return ((templates ?? []) as {
    id: string
    name: string
    description: string | null
    default_project_id: string | null
  }[]).map((t) => ({
    ...t,
    steps: stepsByTemplate.get(t.id) ?? [],
  }))
}

export interface ProjectTimelineTask {
  id: string
  title: string
  status: string
  dueDate: string | null
  assigneeName: string | null
}

export interface ProjectTimelineDependency {
  taskId: string
  dependsOnTaskId: string
}

export interface ProjectTimeline {
  from: string
  to: string
  tasks: ProjectTimelineTask[]
  dependencies: ProjectTimelineDependency[]
}

/**
 * A project's tasks within [from, to] (inclusive, farm-local dates), plus the
 * dependency edges that run between them.
 *
 * Reads tasks_resolved so a routine occurrence shows its series title rather
 * than a blank, but a project used for a multi-day effort has no series_id on
 * its tasks in practice, so occurrence_date is not consulted here — due_date
 * is the axis. Dependencies are filtered to both ends being in the returned
 * task set: an edge to a task outside the window would have nothing to draw.
 */
export async function getProjectTimeline(
  projectId: string,
  from: string,
  to: string
): Promise<ProjectTimeline> {
  const db = getTodoTwoClient()

  const { data: taskRows, error } = await db
    .from('tasks_resolved')
    .select('id, title, status, due_date')
    .eq('project_id', projectId)
    .is('parent_task_id', null)
    .gte('due_date', from)
    .lte('due_date', to)
    .order('due_date')

  if (error) throw new Error(`Could not load project timeline: ${error.message}`)

  const tasks = (taskRows ?? []) as { id: string; title: string; status: string; due_date: string | null }[]
  const taskIds = tasks.map((t) => t.id)

  if (taskIds.length === 0) {
    return { from, to, tasks: [], dependencies: [] }
  }

  const [{ data: assignmentRows }, { data: dependencyRows }] = await Promise.all([
    db
      .from('task_assignments')
      .select('task_id, person_id')
      .in('task_id', taskIds)
      .is('unassigned_at', null),
    db
      .from('task_dependencies')
      .select('task_id, depends_on_task_id')
      .in('task_id', taskIds)
      .in('depends_on_task_id', taskIds),
  ])

  const personIdByTask = new Map<string, string>()
  for (const row of (assignmentRows ?? []) as { task_id: string; person_id: string }[]) {
    // A task can carry more than one active assignee; the timeline only has
    // room for one name, so the first one seen is shown.
    if (!personIdByTask.has(row.task_id)) personIdByTask.set(row.task_id, row.person_id)
  }

  const personIds = Array.from(new Set(personIdByTask.values()))
  const nameByPerson = new Map<string, string>()
  if (personIds.length > 0) {
    const { data: people } = await db
      .from('people')
      .select('id, full_name, preferred_name')
      .in('id', personIds)

    for (const p of (people ?? []) as { id: string; full_name: string; preferred_name: string | null }[]) {
      nameByPerson.set(p.id, p.preferred_name || p.full_name)
    }
  }

  return {
    from,
    to,
    tasks: tasks.map((t) => {
      const personId = personIdByTask.get(t.id)
      return {
        id: t.id,
        title: t.title,
        status: t.status,
        dueDate: t.due_date,
        assigneeName: personId ? nameByPerson.get(personId) ?? null : null,
      }
    }),
    dependencies: ((dependencyRows ?? []) as { task_id: string; depends_on_task_id: string }[]).map(
      (d) => ({ taskId: d.task_id, dependsOnTaskId: d.depends_on_task_id })
    ),
  }
}

export interface SectionOption {
  id: string
  project_id: string
  name: string
}

/** Sections for every non-archived project, for the "apply a template" picker. */
export async function getSections(): Promise<SectionOption[]> {
  const db = getTodoTwoClient()

  const { data, error } = await db
    .from('sections')
    .select('id, project_id, name')
    .is('deleted_at', null)
    .order('name')

  if (error) throw new Error(`Could not load sections: ${error.message}`)

  return (data ?? []) as SectionOption[]
}

/** Most recent problem report for each blocked task, through the caller's RLS. */
export async function getTaskProblems(taskIds: string[]): Promise<Record<string, string>> {
  if (!taskIds.length) return {}
  const { data, error } = await getTodoTwoClient().from('task_comments')
    .select('task_id, body').in('task_id', taskIds).like('body', '[Problem:%')
    .is('deleted_at', null).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(`Could not load task problems: ${error.message}`)
  const problems: Record<string, string> = {}
  for (const row of data ?? []) if (!problems[row.task_id]) problems[row.task_id] = row.body.replace('[Problem: missing_supplies]', 'Missing supplies:').replace('[Problem: broken_equipment]', 'Broken equipment:').replace('[Problem: other]', 'Other issue:')
  return problems
}
