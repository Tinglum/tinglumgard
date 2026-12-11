import type { Metadata } from 'next'

import { HouseScreen, type HouseData } from '@/components/todotwo/house/house-screen'
import { requireTodoTwoUser } from '@/lib/todotwo/auth'
import { getAnnouncements } from '@/lib/todotwo/notifications/queries'
import {
  getDaysOffSchedule,
  getGroceryList,
  getRosterForDate,
  getStays,
  getToday,
  getTaskProblems,
  getUpcoming,
  type TaskRow,
} from '@/lib/todotwo/queries'
import { TODOTWO_BASE } from '@/lib/todotwo/routes'
import { addFarmDays, farmToday } from '@/lib/todotwo/time'
import { farmWeek } from '@/lib/todotwo/domain/weekly-projects'
import { isOutstanding } from '@/lib/todotwo/domain/task-status'
import { getFarmWeather } from '@/lib/todotwo/weather'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'House screen' }

/** One failing panel must never blank the kitchen wall. */
/**
 * The everyday areas people own, in the order the kitchen wants them. A daily
 * task lands in the first area whose keyword its title contains; anything
 * that matches none goes under General.
 */
const AREAS: { label: string; keys: string[] }[] = [
  { label: 'Goats and rabbits', keys: ['goat', 'rabbit'] },
  { label: 'Poultry + pigs', keys: ['chicken', 'duck', 'pig'] },
  { label: 'Breakfast', keys: ['breakfast'] },
  { label: 'Dinner', keys: ['dinner'] },
  { label: 'Kitchen', keys: ['kitchen'] },
  { label: 'Liam', keys: ['liam'] },
  { label: 'General', keys: ['general'] },
  { label: 'Bathrooms', keys: ['bathroom', 'toilet'] },
]

const firstName = (a: TaskRow['assignee']) =>
  a ? a.preferredName?.trim() || a.fullName.split(' ')[0] : null

async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise
  } catch {
    return fallback
  }
}

/**
 * The house screen: a shared, always-on farm board for the kitchen tablet.
 *
 * Lives outside the (app) group so it renders full screen with no app shell,
 * but still requires a signed-in session: everything it shows is read through
 * the same RLS-bound client as the rest of TodoTwo. Whoever signed the tablet
 * in is the identity behind any tap made here.
 */
export default async function HouseScreenPage() {
  const principal = await requireTodoTwoUser(`${TODOTWO_BASE}/house`)
  const today = farmToday()

  const [todayData, roster, upcoming, groceries, announcements, daysOff, stays, weather] = await Promise.all([
    safe(getToday(principal.person.id, today), null),
    safe(getRosterForDate(today), []),
    safe(getUpcoming(7, today), null),
    safe(getGroceryList(), { project: null, tasks: [], suggestions: [] }),
    safe(getAnnouncements(principal.person.id), []),
    safe(getDaysOffSchedule(7, today), []),
    safe(getStays(14), { current: [], upcoming: [] }),
    getFarmWeather(),
  ])

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
  const nameOf = (s: { full_name: string; preferred_name: string | null }) =>
    s.preferred_name?.trim() || s.full_name.split(' ')[0]
  const soon = addFarmDays(today, 7)

  // Only this week's recurring occurrences count towards weekly progress.
  const week = farmWeek(today)
  const taskSummary = (t: TaskRow): HouseData['weekly'][number] => ({
    id: t.id, title: t.title, status: t.status,
    who: firstName(t.assignee), whoId: t.assignee?.id ?? null, dueDate: t.due_date,
    dueAt: t.due_at, seriesId: t.series_id, plannedWeek: t.planned_week,
    isDaily: !!t.series_id && !!todayData?.dailySeriesIds.includes(t.series_id), requiresFeedCheck: t.requires_feed_check,
  })
  const weekly = (todayData?.weeklyTasks ?? [])
    .filter((t) => t.status !== 'cancelled' && t.due_date && t.due_date >= week.start && t.due_date <= week.end)
    .map(taskSummary)
  const upForGrabs = (todayData?.projects ?? []).filter((t) => isOutstanding(t.status)).map(taskSummary)

  // Match the task name, rather than any room mentioned in its instructions.
  const areas = AREAS.map((a) => ({ label: a.label, tasks: [] as HouseData['areas'][number]['tasks'] }))
  for (const entry of roster) {
    for (const task of entry.tasks) {
      if (task.status === 'cancelled') continue
      const title = task.title.toLowerCase()
      const index = AREAS.findIndex((a) => a.keys.some((k) => title.startsWith(k)))
      let area = index === -1 ? areas.find((a) => a.label === 'Other tasks') : areas[index]
      if (!area) { area = { label: 'Other tasks', tasks: [] }; areas.push(area) }
      area.tasks.push({
        id: task.id,
        title: task.title,
        status: task.status,
        dueAt: task.dueAt,
        dueDate: today, seriesId: task.seriesId,
        isDaily: !!task.seriesId && (!todayData || todayData.dailySeriesIds.includes(task.seriesId)),
        requiresFeedCheck: task.requiresFeedCheck,
        who: entry.personId ? entry.personName : null,
        whoId: entry.personId,
      })
    }
  }

  const data: HouseData = {
    today,
    currentPersonId: principal.person.id,
    canManageTasks: principal.isAdmin || principal.roles.includes('coordinator'),
    farmProjectId: todayData?.farmProjectId ?? null,
    people: (todayData?.farmPeople ?? []).map((p) => ({ id: p.id, name: p.preferredName || p.fullName })),
    weekly,
    upForGrabs,
    areas,
    upcoming: (upcoming ?? []).slice(0, 3).map((group) => ({
      date: group.date,
      tasks: group.tasks.map(taskSummary),
      more: Math.max(0, group.tasks.length - 6),
    })),
    groceries: groceries.tasks.map((t) => ({ id: t.id, title: t.title, claimed: !!t.assignee })),
    grocerySuggestions: groceries.suggestions.slice(0, 60),
    notices: announcements
      .filter((a) => a.publishedAt && new Date(a.publishedAt).getTime() >= weekAgo)
      .slice(0, 3)
      .map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        urgency: a.urgency,
        author: a.authorName,
        publishedAt: a.publishedAt as string,
      })),
    daysOff: daysOff.map((d) => {
      // A rota break is not a promise of a day off: check actual assignments.
      const hasTasks = d.date === today
        ? roster.some((entry) => entry.personId === d.off?.id && entry.tasks.some((task) => task.status !== 'cancelled'))
        : upcoming?.find((group) => group.date === d.date)?.tasks.some((task) => task.assignee?.id === d.off?.id)
      return { date: d.date, name: d.off && hasTasks === false ? d.off.name : null }
    }),
    arrivals: stays.upcoming
      .filter((s) => s.arrival_date >= today && s.arrival_date <= soon)
      .map((s) => ({ name: nameOf(s), date: s.arrival_date, personId: s.person_id })),
    departures: stays.current
      .filter((s) => s.departure_date && s.departure_date <= soon)
      .map((s) => ({ name: nameOf(s), date: s.departure_date as string, personId: s.person_id })),
    weather,
  }

  const allTasks = [...data.weekly, ...data.upForGrabs, ...data.areas.flatMap((area) => area.tasks), ...data.upcoming.flatMap((day) => day.tasks)]
  const blockedIds = Array.from(new Set(allTasks.filter((task) => task.status === 'blocked').map((task) => task.id)))
  const problems = await safe(getTaskProblems(blockedIds), {})
  for (const task of allTasks) if (problems[task.id]) task.problem = problems[task.id]
  return <HouseScreen data={data} />
}
