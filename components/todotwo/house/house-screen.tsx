'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  Check,
  Coffee,
  LayoutGrid,
  Megaphone,
  Plane,
  Plus,
  ShoppingBasket,
  Wind,
} from 'lucide-react'

import { getTodoTwoBrowserClient } from '@/lib/todotwo/db-browser'
import type { FarmWeather } from '@/lib/todotwo/weather'
import { TODOTWO_BASE } from '@/lib/todotwo/routes'
import { HouseDialog } from '@/components/todotwo/house/house-dialog'
import { HouseQuickAdd } from '@/components/todotwo/house/house-quick-add'
import { HouseTaskActions, type HouseTask } from '@/components/todotwo/house/house-task-actions'
import { HOUSE_BYPASS_KEY } from '@/components/todotwo/house/house-mode'

export interface HouseData {
  today: string
  currentPersonId: string
  canManageTasks: boolean
  farmProjectId?: string | null
  people: { id: string; name: string }[]
  weekly: HouseTask[]
  upForGrabs: HouseData['weekly']
  areas: {
    label: string
    tasks: HouseTask[]
  }[]
  upcoming: { date: string; tasks: HouseTask[]; more: number }[]
  groceries: { id: string; title: string; claimed: boolean }[]
  grocerySuggestions: string[]
  notices: {
    id: string
    title: string
    body: string
    urgency: 'info' | 'important' | 'urgent'
    author: string | null
    publishedAt: string
  }[]
  daysOff: { date: string; name: string | null }[]
  arrivals: { name: string; date: string; personId?: string }[]
  departures: { name: string; date: string; personId?: string }[]
  weather: FarmWeather | null
}

const TZ = 'Europe/Oslo'
const REFRESH_MS = 60_000
const DONE = new Set(['completed', 'awaiting_verification', 'verified'])

const AVATAR_COLORS = ['#b45309', '#0f766e', '#4338ca', '#be123c', '#166534', '#a16207', '#1d4ed8', '#9d174d']
function colorFor(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

function weatherIcon(symbol: string): string {
  const s = symbol.replace(/_(day|night|polartwilight)$/, '')
  if (s.includes('thunder')) return '⛈️'
  if (s.includes('snow')) return '🌨️'
  if (s.includes('sleet')) return '🌨️'
  if (s.includes('rain')) return s.includes('showers') ? '🌦️' : '🌧️'
  if (s === 'fog') return '🌫️'
  if (s === 'clearsky') return symbol.endsWith('night') ? '🌙' : '☀️'
  if (s === 'fair') return '🌤️'
  if (s === 'partlycloudy') return '⛅'
  return '☁️'
}

function farmParts(now: Date) {
  const get = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...opts }).format(now)
  return {
    time: get({ hour: '2-digit', minute: '2-digit', hour12: false }),
    weekday: get({ weekday: 'long' }),
    date: get({ day: 'numeric', month: 'long' }),
    hour: Number(get({ hour: '2-digit', hour12: false })),
  }
}

function isoWeek(dateStr: string) {
  const d = new Date(`${dateStr}T12:00:00Z`)
  const day = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - day + 3)
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  return 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7)
}

function dayLabel(dateStr: string, today: string) {
  if (dateStr === today) return 'Today'
  const d = new Date(`${dateStr}T12:00:00Z`)
  const t = new Date(`${today}T12:00:00Z`)
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000)
  if (diff === 1) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(d)
}

function timeOf(iso: string | null) {
  if (!iso) return null
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(iso))
}

function greeting(hour: number) {
  if (hour < 5) return 'Good night'
  if (hour < 11) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

type Pending = HouseTask

export function HouseScreen({ data }: { data: HouseData }) {
  const router = useRouter()
  const [now, setNow] = React.useState<Date | null>(null)
  const [selectedArea, setSelectedArea] = React.useState<HouseData['areas'][number] | null>(null)
  const [confirm, setConfirm] = React.useState<Pending | null>(null)
  const [newTaskTitle, setNewTaskTitle] = React.useState<string | null>(null)
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({})
  const [toast, setToast] = React.useState<string | null>(null)

  const interacting = React.useRef(false)
  interacting.current = !!confirm || !!selectedArea || newTaskTitle !== null
  const canRefresh = () => navigator.onLine && document.visibilityState === 'visible'
    && !interacting.current && !document.activeElement?.matches('input, textarea, select')

  // Clock tick, auto refresh, and a screen wake lock so the wall never sleeps.
  React.useEffect(() => {
    setNow(new Date())
    const tick = setInterval(() => setNow(new Date()), 15_000)
    const refresh = setInterval(() => { if (canRefresh()) router.refresh() }, REFRESH_MS)
    // Restart the long-running tablet page periodically to release browser resources.
    const reload = setInterval(() => { if (canRefresh()) window.location.reload() }, 30 * 60_000)
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const grab = () => {
      if (lock) return
      nav.wakeLock?.request('screen').then((l) => {
        lock = l
        ;(l as unknown as EventTarget).addEventListener?.('release', () => { lock = null })
      }).catch(() => undefined)
    }
    grab()
    const onVisible = () => { if (document.visibilityState === 'visible') { grab(); if (canRefresh()) router.refresh() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(tick)
      clearInterval(refresh)
      clearInterval(reload)
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => undefined)
    }
  }, [router])

  // Fresh server data supersedes optimistic taps.
  React.useEffect(() => setOverrides({}), [data])

  React.useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  // Server and tablet clocks differ, so the clock renders only after mount.
  const parts = now ? farmParts(now) : { time: '--:--', weekday: '', date: '', hour: 12 }
  const night = parts.hour >= 22 || parts.hour < 6
  const isDone = (task: { id: string; status: string }) => overrides[task.id] ?? DONE.has(task.status)

  const weeklyDone = data.weekly.filter(isDone).length
  const weeklyFree = data.weekly.filter((t) => !isDone(t) && !t.who).length
  const weeklyTaken = data.weekly.length - weeklyDone - weeklyFree
  // Unassigned first (they need someone), then in progress, then done.
  const rank = (t: HouseData['weekly'][number]) => (isDone(t) ? 2 : t.who ? 1 : 0)
  const weeklySorted = [...data.weekly].sort((a, b) => rank(a) - rank(b))
  const dailyAll = data.areas.flatMap((a) => a.tasks)
  const dailyDone = dailyAll.filter(isDone).length
  const dailyUnassigned = dailyAll.filter((task) => !isDone(task) && !task.whoId).length
  const offToday = data.daysOff.find((d) => d.date === data.today)?.name ?? null
  const urgent = data.notices.find((n) => n.urgency !== 'info')

  function openTask(task: HouseTask) {
    const override = overrides[task.id]
    setConfirm({ ...task, status: override === undefined ? task.status : override ? 'completed' : 'assigned' })
  }

  function navigate(path: string) {
    sessionStorage.setItem(HOUSE_BYPASS_KEY, '1')
    router.push(path)
  }
  function exitToApp() { navigate(TODOTWO_BASE) }
  function addTask(title = '') { setSelectedArea(null); setNewTaskTitle(title) }
  const allTasks = Array.from(new Map([...data.weekly, ...data.upForGrabs, ...dailyAll, ...data.upcoming.flatMap((day) => day.tasks)].map((task) => [task.id, task])).values())
  const blockedTasks = allTasks.filter((task) => task.status === 'blocked' && !isDone(task))

  return (
    <div
      className={`house-screen fixed inset-0 flex flex-col gap-4 overflow-hidden p-5 [@media(max-height:780px)]:gap-3 [@media(max-height:780px)]:p-3 transition-colors duration-700 ${
        night ? 'house-night' : ''
      }`}
    >
      {/* Header */}
      <header className="house-header flex shrink-0 items-stretch gap-4">
        <button type="button" onClick={() => navigate(`${TODOTWO_BASE}/roster?date=${data.today}`)} aria-label="Open today's roster"
          className="house-card flex shrink-0 flex-col justify-center px-5 py-3 text-left xl:px-6 xl:py-4">
          <span className="text-[48px] xl:text-[64px] [@media(max-height:780px)]:xl:text-[52px] font-semibold leading-none tracking-tight tabular-nums">{parts.time}</span>
          <span className="mt-2 text-base xl:text-xl capitalize text-[var(--h-ink-2)]">{parts.weekday} {parts.date} · week {isoWeek(data.today)}</span>
        </button>

        <div className="house-card flex min-w-0 flex-1 flex-col justify-center px-5 py-3 xl:px-6 xl:py-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" className="text-left text-[22px] xl:text-[28px] [@media(max-height:780px)]:xl:text-[22px] font-semibold leading-tight" onClick={() => navigate(`${TODOTWO_BASE}/people`)}>{greeting(parts.hour)}, everyone 👋</button>
            {offToday && (
              <button type="button" onClick={() => navigate(`${TODOTWO_BASE}/roster?date=${data.today}`)} className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--h-soft)] px-3 py-1 text-base text-[var(--h-ink-2)]">
                <Coffee className="h-4 w-4" aria-hidden /> {offToday}: no scheduled tasks today
              </button>
            )}
          </div>
          <button type="button" aria-label="Open weekly progress" onClick={() => setSelectedArea({ label: 'Weekly routines', tasks: data.weekly })} className="mt-2 flex min-h-[44px] items-center gap-4 text-left text-lg text-[var(--h-ink-2)]">
            <span className="shrink-0">
              <strong className="text-[var(--h-ink)]">{weeklyDone}</strong> of {data.weekly.length} recurring weekly jobs done
            </span>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-[var(--h-track)]">
              <div
                className="h-full rounded-full bg-[var(--h-accent)] transition-all duration-700"
                style={{ width: `${data.weekly.length ? (weeklyDone / data.weekly.length) * 100 : 0}%` }}
              />
            </div>
          </button>
          {blockedTasks.length > 0 && <button type="button" className="min-h-[44px] text-left text-sm font-semibold text-[var(--h-warn)]" onClick={() => setSelectedArea({ label: 'Blocked tasks', tasks: blockedTasks })}>{blockedTasks.length} blocked · View problems</button>}
        </div>

        <div className="house-controls flex shrink-0 flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => addTask()} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--h-action)] px-4 text-sm font-semibold text-white"><Plus className="h-4 w-4" aria-hidden /> Add task</button>
          <button type="button" onClick={exitToApp} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--h-card)] px-4 text-sm font-semibold text-[var(--h-ink)]">
            <LayoutGrid className="h-4 w-4" aria-hidden /> Back to main app <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          </div>
        {data.weather && <div className="house-card px-4 py-3">
          <a href="https://www.yr.no/en/forecast/daily-table/64.25,11.22" target="_blank" rel="noreferrer" aria-label="Open weather forecast on Yr.no" className="flex items-center gap-3">
            <span className="text-[48px] leading-none">{weatherIcon(data.weather.now.symbol)}</span>
            <span><span className="block text-[38px] font-semibold leading-none">{data.weather.now.temp}°</span><span className="mt-1 block text-sm text-[var(--h-ink-3)]">{data.weather.todayMin}° / {data.weather.todayMax}° · <Wind className="inline h-3.5 w-3.5" aria-hidden /> {data.weather.now.wind} m/s</span></span>
            {data.weather.tomorrow && <span className="hidden border-l border-[var(--h-rule)] pl-3 text-sm xl:block">Tomorrow<br />{weatherIcon(data.weather.tomorrow.symbol)} {data.weather.tomorrow.min}° / {data.weather.tomorrow.max}°</span>}
          </a>
          <div className="mt-2 flex gap-2 text-[11px] text-[var(--h-ink-3)]"><a href="https://www.met.no/" target="_blank" rel="noreferrer" className="underline">MET Norway</a><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline">CC BY 4.0</a><a href="https://www.yr.no/en/forecast/daily-table/64.25,11.22" target="_blank" rel="noreferrer" className="underline">Open on Yr.no</a></div>
        </div>}
        </div>
      </header>

      {urgent && (
        <button type="button" onClick={() => navigate(`${TODOTWO_BASE}/announcements`)}
          className={`flex shrink-0 items-start gap-3 text-left rounded-2xl px-6 py-4 [@media(max-height:780px)]:py-2.5 text-lg ${
            urgent.urgency === 'urgent' ? 'bg-[var(--h-danger-soft)] text-[var(--h-danger)]' : 'bg-[var(--h-warn-soft)] text-[var(--h-warn)]'
          }`}
        >
          <Megaphone className="mt-1 h-6 w-6 shrink-0" aria-hidden />
          <div>
            <strong>{urgent.title}</strong>
            <span className="ml-2 opacity-90">{urgent.body}</span>
          </div>
        </button>
      )}

      {/* Body */}
      <div className="house-body grid min-h-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_330px] gap-4">
        {/* This week: the shared jobs that matter most */}
        <div className="house-week flex min-h-0 flex-col gap-3">
        <section className="house-card flex min-h-0 flex-1 flex-col p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold"><button type="button" onClick={() => setSelectedArea({ label: 'Weekly routines', tasks: data.weekly })}>Weekly routines</button></h2>
            <span className="ml-auto flex flex-wrap gap-1.5 text-sm xl:text-[15px]">
              <button type="button" onClick={() => setSelectedArea({ label: 'Completed weekly tasks', tasks: data.weekly.filter(isDone) })} className="min-h-[44px] whitespace-nowrap rounded-full bg-[var(--h-done-bg)] px-3 py-1 font-medium text-[var(--h-accent)]">
                ✓ {weeklyDone} done
              </button>
              <button type="button" onClick={() => setSelectedArea({ label: 'Weekly tasks in progress', tasks: data.weekly.filter((task) => !isDone(task) && !!task.whoId) })} className="min-h-[44px] whitespace-nowrap rounded-full bg-[var(--h-soft)] px-3 py-1">{weeklyTaken} in progress</button>
              <button type="button" onClick={() => setSelectedArea({ label: 'Unassigned weekly tasks', tasks: data.weekly.filter((task) => !isDone(task) && !task.whoId) })}
                className={`min-h-[44px] whitespace-nowrap rounded-full px-3 py-1 font-medium ${
                  weeklyFree > 0 ? 'bg-[var(--h-warn-soft)] text-[var(--h-warn)]' : 'bg-[var(--h-soft)]'
                }`}
              >
                {weeklyFree} unassigned
              </button>
            </span>
          </div>
          {data.weekly.length === 0 ? (
            <button type="button" onClick={() => navigate(`${TODOTWO_BASE}/routines`)} className="p-6 text-center text-xl text-[var(--h-ink-2)]">No recurring tasks this week. View routines</button>
          ) : (
            <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
              {weeklySorted.map((task) => {
                const done = isDone(task)
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => openTask(task)}
                      className={`flex min-h-[50px] [@media(max-height:780px)]:min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 [@media(max-height:780px)]:py-1 text-left text-[17px] transition active:scale-[0.99] ${
                        done ? 'bg-[var(--h-done-bg)] text-[var(--h-ink-3)]' : 'bg-[var(--h-soft)] hover:bg-[var(--h-soft-hover)]'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                          done ? 'border-[var(--h-accent)] bg-[var(--h-action)] text-white' : 'border-[var(--h-rule-strong)]'
                        }`}
                      >
                        {done && <Check className="h-4 w-4" aria-hidden />}
                      </span>
                      <span className={`min-w-0 flex-1 ${done ? 'line-through' : ''}`}>{task.title}{task.status === 'blocked' && <span className="ml-2 text-xs font-semibold text-[var(--h-warn)]">Blocked</span>}</span>
                      {task.who ? (
                        <span className="flex shrink-0 items-center gap-2 text-[15px] font-medium">
                          {task.who}
                          <Initial id={task.whoId ?? task.who} name={task.who} />
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border-2 border-dashed border-[var(--h-warn)] px-3 py-0.5 text-sm font-medium text-[var(--h-warn)]">
                          Unassigned
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        <section className="house-card flex max-h-[28%] min-h-[100px] shrink-0 flex-col p-3" aria-label="Up for grabs">
          <h2 className="house-h2 mb-2"><button type="button" onClick={() => setSelectedArea({ label: 'Up for grabs', tasks: data.upForGrabs })}>Up for grabs</button> <span className="text-sm font-normal text-[var(--h-ink-3)]">Any time · {data.upForGrabs.length} open</span></h2>
          <ul className="min-h-0 overflow-y-auto">
            {data.upForGrabs.map((task) => (
              <li key={task.id}>
                <button type="button" onClick={() => openTask(task)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 border-t border-[var(--h-rule)] py-2 text-left text-sm">
                  <span className="min-w-0 truncate">{task.title}</span>
                  <span className="flex shrink-0 items-center gap-2">{task.who ?? 'Open'}{task.who && <Initial id={task.whoId ?? task.who} name={task.who} />}</span>
                </button>
              </li>
            ))}
          </ul>
          {data.upForGrabs.length === 0 && <button type="button" onClick={() => addTask()} className="min-h-[44px] text-left text-sm text-[var(--h-ink-3)]">No open jobs to pick up. Add a task</button>}
        </section>
        </div>

        {/* Everyday areas */}
        <section className="house-daily house-card flex min-h-0 flex-col p-4">
          <div className="mb-3 flex items-baseline gap-2">
            <h2 className="text-2xl font-semibold"><button type="button" onClick={() => setSelectedArea({ label: 'Today', tasks: dailyAll })}>Today</button></h2>
            <button type="button" onClick={() => setSelectedArea({ label: 'Unassigned today', tasks: dailyAll.filter((task) => !isDone(task) && !task.whoId) })} className="ml-auto min-h-[44px] text-right text-[13px] leading-tight text-[var(--h-ink-3)]">{dailyDone}/{dailyAll.length} done · {dailyUnassigned} unassigned</button>
          </div>
          <ul aria-label="Today's tasks" className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-1.5" style={{ gridTemplateRows: `repeat(${Math.max(1, data.areas.length)}, minmax(0, 1fr))` }}>
            {data.areas.map((area) => {
              const people = Array.from(new Map(area.tasks.filter((t) => t.who).map((t) => [t.whoId, t.who as string])).entries())
              const allDone = area.tasks.length > 0 && area.tasks.every(isDone)
              const open = area.tasks.filter((t) => !isDone(t))
              const next = open[0] ?? area.tasks[0]
              return (
                <li key={area.label} className="min-h-0">
                  <button
                    type="button"
                    aria-label={`${area.label}, ${area.tasks.length} tasks`}
                    onClick={() => setSelectedArea(area)}
                    className={`flex h-full min-h-0 w-full items-center gap-2 rounded-xl px-3 py-1 text-left transition active:scale-[0.99] ${
                      allDone ? 'bg-[var(--h-done-bg)]' : 'bg-[var(--h-soft)] hover:bg-[var(--h-soft-hover)]'
                    } disabled:opacity-50`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold leading-tight">{area.label}{area.tasks.some((task) => task.status === 'blocked') ? ' · Blocked' : ''}</span>
                      <span className="block truncate text-sm text-[var(--h-ink-3)]">
                        {area.tasks.length === 0
                          ? 'Nothing today'
                          : allDone
                            ? 'All done ✓'
                            : `${area.tasks.length - open.length} of ${area.tasks.length} done${next ? ` · next: ${next.title}` : ''}`}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {people.length === 0 && area.tasks.length > 0 && (
                        <span className="rounded-full border-2 border-dashed border-[var(--h-warn)] px-2.5 py-0.5 text-sm font-medium text-[var(--h-warn)]">
                          Nobody
                        </span>
                      )}
                      {people.slice(0, 2).map(([id, name]) => (
                        <span key={id ?? name} className="flex items-center gap-1.5 text-[15px] font-medium">
                          <span className="max-w-[85px] truncate">{name.split(' ')[0]}</span>
                          <Initial id={id ?? name} name={name} />
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        {/* Side column */}
        <aside className="house-sidebar flex min-h-0 flex-col gap-4 overflow-y-auto overflow-x-hidden pb-2">
          {data.notices.length > 0 && (
            <div className="house-card p-4">
              <h2 className="house-h2 mb-2 flex items-center gap-2">
                <Megaphone className="h-5 w-5" aria-hidden /><button type="button" onClick={() => navigate(`${TODOTWO_BASE}/announcements`)}>Noticeboard</button>
              </h2>
              <ul className="flex flex-col gap-3">
                {data.notices.map((n) => (
                  <li key={n.id}><button type="button" className="w-full text-left" onClick={() => navigate(`${TODOTWO_BASE}/announcements`)}>
                    <div className="font-semibold">{n.title}</div>
                    <div className="line-clamp-3 text-[15px] text-[var(--h-ink-2)]">{n.body}</div>
                    {n.author && <div className="mt-0.5 text-sm text-[var(--h-ink-3)]">{n.author}</div>}
                  </button></li>
                ))}
              </ul>
            </div>
          )}

          <div className="house-card p-4">
            <h2 className="house-h2 mb-2"><button type="button" onClick={() => navigate(`${TODOTWO_BASE}/upcoming`)}>Coming up</button></h2>
            <div className="flex flex-col gap-3">
              {data.upcoming.map((group) => (
                <div key={group.date}>
                  <button type="button" onClick={() => setSelectedArea({ label: dayLabel(group.date, data.today), tasks: group.tasks })} className="min-h-[44px] text-sm font-semibold uppercase tracking-wide text-[var(--h-ink-3)]">{dayLabel(group.date, data.today)}</button>
                  {group.tasks.length === 0 ? (
                    <button type="button" onClick={() => navigate(`${TODOTWO_BASE}/roster?date=${group.date}`)} className="min-h-[44px] text-[15px] text-[var(--h-ink-3)]">Nothing planned. Open roster</button>
                  ) : (
                    <ul className="text-[15px]">
                      {group.tasks.slice(0, 6).map((t) => (
                        <li key={t.id}>
                          <button type="button" className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left" onClick={() => openTask(t)}>
                            <span className="truncate">{t.title}</span>
                            <span className="shrink-0 text-[var(--h-ink-3)]">{t.who ?? 'open'}</span>
                          </button>
                        </li>
                      ))}
                      {group.more > 0 && <li><button type="button" className="min-h-[44px] text-[var(--h-ink-3)]" onClick={() => setSelectedArea({ label: dayLabel(group.date, data.today), tasks: group.tasks })}>+ {group.more} more</button></li>}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>


          <div className="house-card p-4">
            <h2 className="house-h2 mb-2 flex items-center gap-2">
              <Coffee className="h-5 w-5" aria-hidden /><button type="button" onClick={() => navigate(`${TODOTWO_BASE}/availability`)}>No scheduled tasks</button>
            </h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-[15px]">
              {data.daysOff.map((d) => (
                <li key={d.date}><button type="button" onClick={() => navigate(`${TODOTWO_BASE}/roster?date=${d.date}`)} className={`flex min-h-[44px] w-full items-center justify-between gap-2 ${d.date === data.today ? 'font-semibold' : ''}`}>
                  <span className="text-[var(--h-ink-3)]">{new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d.date}T12:00:00Z`))}</span>
                  <span>{d.name ?? '·'}</span>
                </button></li>
              ))}
            </ul>
          </div>

          {(data.arrivals.length > 0 || data.departures.length > 0) && (
            <div className="house-card p-4">
              <h2 className="house-h2 mb-2 flex items-center gap-2">
                <Plane className="h-5 w-5" aria-hidden /><button type="button" onClick={() => navigate(`${TODOTWO_BASE}/stays`)}>Comings &amp; goings</button>
              </h2>
              <ul className="flex flex-col gap-1 text-[15px]">
                {data.arrivals.map((a) => (
                  <li key={`a-${a.name}-${a.date}`}><button type="button" className="min-h-[44px] text-left" onClick={() => navigate(a.personId ? `${TODOTWO_BASE}/people/${a.personId}` : `${TODOTWO_BASE}/stays`)}>
                    👋 <strong>{a.name}</strong> arrives {new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${a.date}T12:00:00Z`))}
                  </button></li>
                ))}
                {data.departures.map((d) => (
                  <li key={`d-${d.name}-${d.date}`}><button type="button" className="min-h-[44px] text-left" onClick={() => navigate(d.personId ? `${TODOTWO_BASE}/people/${d.personId}` : `${TODOTWO_BASE}/stays`)}>
                    🧳 <strong>{d.name}</strong> leaves {new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d.date}T12:00:00Z`))}
                  </button></li>
                ))}
              </ul>
            </div>
          )}


          <details className="house-card shrink-0 p-3">
            <summary className="cursor-pointer text-sm font-medium">Shopping list · {data.groceries.length} items</summary>
            <div className="mt-3"><GroceryPanel items={data.groceries} suggestions={data.grocerySuggestions} onToast={setToast} /></div>
          </details>

        </aside>
      </div>

      {selectedArea && <HouseDialog label={selectedArea.label} onClose={() => setSelectedArea(null)}>
        <div className="house-card max-h-[85svh] overflow-y-auto p-6">
          <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-2xl font-semibold">{selectedArea.label}</h2><button type="button" className="house-btn bg-[var(--h-soft)]" onClick={() => setSelectedArea(null)}>Close</button></div>
          {selectedArea.tasks.length === 0 && <p className="mb-3 text-[var(--h-ink-2)]">No tasks in this list.</p>}
          <ul className="grid gap-2">{selectedArea.tasks.map((task) => <li key={task.id}>
            <button type="button" className="house-btn w-full justify-between bg-[var(--h-soft)] text-left" onClick={() => { setSelectedArea(null); openTask(task) }}>
              <span>{isDone(task) ? '✓ ' : ''}{task.title}{task.status === 'blocked' ? ' · Blocked' : ''}</span><span className="text-sm text-[var(--h-ink-3)]">{task.who ?? 'Unassigned'}</span>
            </button></li>)}</ul>
          <button type="button" className="house-btn mt-4 w-full bg-[var(--h-action)] text-white" onClick={() => addTask()}>Add task</button>
        </div>
      </HouseDialog>}
      {confirm && <HouseDialog label="Task options" onClose={() => setConfirm(null)}>
        <HouseTaskActions key={confirm.id} task={confirm} today={data.today} people={data.people}
          canManage={data.canManageTasks} currentPersonId={data.currentPersonId} onClose={() => setConfirm(null)}
          onSaved={(message, done) => { if (done !== undefined) setOverrides((previous) => ({ ...previous, [confirm.id]: done })); setConfirm(null); setToast(message); router.refresh() }} />
      </HouseDialog>}
      {newTaskTitle !== null && <HouseDialog label="Add task" onClose={() => setNewTaskTitle(null)}>
        <HouseQuickAdd today={data.today} people={data.people} currentPersonId={data.currentPersonId} canManage={data.canManageTasks}
          projectId={data.farmProjectId} initialTitle={newTaskTitle} onClose={() => setNewTaskTitle(null)}
          onSaved={() => { setNewTaskTitle(null); setToast('Task added'); router.refresh() }} />
      </HouseDialog>}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--h-ink)] px-6 py-3 text-lg text-[var(--h-bg)] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}

function Initial({ id, name }: { id: string; name: string }) {
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
      style={{ background: colorFor(id) }}
      aria-hidden
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

function GroceryPanel({
  items: initial,
  suggestions,
  onToast,
}: {
  items: HouseData['groceries']
  suggestions: string[]
  onToast: (msg: string) => void
}) {
  const router = useRouter()
  const [items, setItems] = React.useState(initial)
  const [title, setTitle] = React.useState('')
  React.useEffect(() => setItems(initial), [initial])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const clean = title.trim()
    if (!clean) return
    setTitle('')
    setItems((prev) => [...prev, { id: `temp-${Date.now()}`, title: clean, claimed: false }])
    const response = await fetch('/api/farm/groceries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: clean }),
    }).catch(() => null)
    if (!response?.ok) onToast(`Couldn't add "${clean}"`)
    router.refresh()
  }

  async function check(item: HouseData['groceries'][number]) {
    if (item.id.startsWith('temp-')) return
    setItems((prev) => prev.filter((i) => i.id !== item.id))
    const db = getTodoTwoBrowserClient()
    if (!item.claimed) {
      const { error } = await db.rpc('claim_task', { p_task_id: item.id })
      if (error && !/already has/i.test(error.message)) {
        setItems((prev) => [...prev, item])
        onToast(`Couldn't tick off "${item.title}"`)
        return
      }
    }
    const { error } = await db.rpc('complete_task', { p_task_id: item.id, p_actual_minutes: null, p_has_enough_food: null })
    if (error) {
      setItems((prev) => [...prev, item])
      onToast(`Couldn't tick off "${item.title}"`)
      return
    }
    onToast(`Got it: ${item.title} ✓`)
    router.refresh()
  }

  return (
    <div className="house-card p-4">
      <h2 className="house-h2 mb-2 flex items-center gap-2">
        <ShoppingBasket className="h-5 w-5" aria-hidden /> Shopping list
        <span className="ml-auto text-sm font-normal text-[var(--h-ink-3)]">{items.length} items</span>
      </h2>
      <form onSubmit={add} className="mb-3 flex gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          list="house-grocery-history"
          autoComplete="off"
          placeholder="We need…"
          className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-[var(--h-rule-strong)] bg-[var(--h-bg)] px-4 text-lg text-[var(--h-ink)] placeholder:text-[var(--h-ink-3)] focus:border-[var(--h-accent)] focus:outline-none"
        />
        <datalist id="house-grocery-history">
          {suggestions.map((s) => (
            <option key={s.toLocaleLowerCase()} value={s} />
          ))}
        </datalist>
        <button type="submit" disabled={!title.trim()} aria-label="Add to shopping list" className="house-btn w-14 shrink-0 bg-[var(--h-action)] px-0 text-white disabled:opacity-40">
          <Plus className="h-6 w-6" aria-hidden />
        </button>
      </form>
      {items.length === 0 ? (
        <div className="text-[15px] text-[var(--h-ink-3)]">Nothing on the list. Add what runs out.</div>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => check(item)}
                className="flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--h-soft)] px-4 text-[16px] hover:bg-[var(--h-soft-hover)] active:scale-95"
              >
                <span className="h-4 w-4 rounded-full border-2 border-[var(--h-rule-strong)]" /> {item.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

