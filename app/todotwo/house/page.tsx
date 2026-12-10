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
  getUpcoming,
  type TaskRow,
} from '@/lib/todotwo/queries'
import { TODOTWO_BASE } from '@/lib/todotwo/routes'
import { addFarmDays, farmToday } from '@/lib/todotwo/time'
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
  { label: 'Chickens, ducks and pigs', keys: ['chicken', 'duck', 'pig'] },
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
    safe(getUpcoming(3, today), []),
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

  // This week's shared jobs: weekly series plus the farm project list.
  const weeklyRows = todayData ? [...todayData.weeklyTasks, ...todayData.projects] : []
  const weeklyIds = new Set(weeklyRows.map((t) => t.id))
  const weekly = weeklyRows
    .filter((t) => t.status !== 'cancelled')
    .map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      who: firstName(t.assignee),
      whoId: t.assignee?.id ?? null,
      dueDate: t.due_date,
    }))

  // Today's daily jobs, bucketed into the everyday areas.
  const areas = AREAS.map((a) => ({ label: a.label, tasks: [] as HouseData['areas'][number]['tasks'] }))
  for (const entry of roster) {
    for (const task of entry.tasks) {
      if (weeklyIds.has(task.id) || task.status === 'cancelled') continue
      const title = task.title.toLowerCase()
      const index = AREAS.findIndex((a) => a.keys.some((k) => title.includes(k)))
      areas[index === -1 ? AREAS.findIndex((a) => a.label === 'General') : index].tasks.push({
        id: task.id,
        title: task.title,
        status: task.status,
        dueAt: task.dueAt,
        who: entry.personId ? entry.personName : null,
        whoId: entry.personId,
      })
    }
  }

  const data: HouseData = {
    today,
    weekly,
    areas,
    upcoming: upcoming.map((group) => ({
      date: group.date,
      tasks: group.tasks.slice(0, 6).map((t) => ({
        id: t.id,
        title: t.title,
        who: t.assignee ? t.assignee.preferredName?.trim() || t.assignee.fullName.split(' ')[0] : null,
      })),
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
    daysOff: daysOff.map((d) => ({ date: d.date, name: d.off?.name ?? null })),
    arrivals: stays.upcoming
      .filter((s) => s.arrival_date <= soon)
      .map((s) => ({ name: nameOf(s), date: s.arrival_date })),
    departures: stays.current
      .filter((s) => s.departure_date && s.departure_date <= soon)
      .map((s) => ({ name: nameOf(s), date: s.departure_date as string })),
    weather,
  }

  return <HouseScreen data={data} />
}
