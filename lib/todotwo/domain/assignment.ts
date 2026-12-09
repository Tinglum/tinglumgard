/**
 * Turning constraints into an assignment.
 *
 * Deliberately deterministic and pure: the same inputs always produce the same
 * rota, and every choice can be explained. A language model may translate
 * "Robert does no housekeeping" into a rule, but it never decides who works
 * Tuesday — that has to be reproducible, reviewable, and defensible to the
 * person who ends up on dishes.
 */

import { addFarmDays } from '@/lib/todotwo/time'

export type Weekday = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU'

export type Constraint =
  /** "Amber is off Thursday and Friday" */
  | { kind: 'unavailable_weekday'; personId: string; weekdays: Weekday[] }
  /** "Sam is away 12–15 September" */
  | { kind: 'unavailable_dates'; personId: string; dates: string[] }
  /** "Robert does no housekeeping tasks" */
  | { kind: 'exclude_tasks'; personId: string; taskIds: string[] }
  /** "Only Anna milks the goats" */
  | { kind: 'only_people'; taskIds: string[]; personIds: string[] }
  /** "Nobody does more than three things a day" */
  | {
      kind: 'max_per_day'
      personId: string | null
      limit: number
      /** Optional per-date limits used by the automatic rota. */
      limitsByDate?: Record<string, number>
    }
  /**
   * "Whoever does the goats does the rabbits too", and by the same token
   * "morning and evening are the same person" — bundle Goats (Morning) with
   * Goats (Evening) and it falls out.
   *
   * Labels match a task's group (or its title) case-insensitively by
   * substring, so ticking "Goats" catches both its morning and evening
   * series without anyone having to name them exactly.
   */
  | { kind: 'same_person'; labels: string[] }
  /**
   * "Whoever does breakfast does not do dinner." Two sides that must land on
   * different people on any given day.
   */
  | { kind: 'different_people'; labelsA: string[]; labelsB: string[] }

export interface AssignableTask {
  id: string
  /** Farm-local date, YYYY-MM-DD. */
  date: string
  weekday: Weekday
  title: string
  /** For explanations and for matching "housekeeping tasks". */
  groupLabel: string | null
}

/**
 * Who has done a given piece of work recently, most recent first, keyed by
 * the same label the rotation is grouped under.
 *
 * Without this the solver has no memory. Balancing by total load looks like
 * rotation when everyone starts level, but the nightly round plans one fresh
 * day at a time with every load at zero, so the tie-break decides — and the
 * tie-break is alphabetical. Left alone it gives the same person dinner every
 * night, indefinitely.
 */
export type RotationHistory = Record<string, string[]>

/** Recent partners for bundled team work, most recent first. */
export type TeammateHistory = Record<string, string[]>

export interface AssignablePerson {
  id: string
  name: string
  /** Work already on their plate in this window, so balancing starts honest. */
  existingLoad?: number
}

export interface Assignment {
  taskId: string
  personId: string
  /** Why this person, in words a human can check. */
  reason: string
}

export interface Unassignable {
  taskId: string
  title: string
  date: string
  /** Why nobody could take it. */
  reason: string
}

export interface AssignmentPlan {
  assignments: Assignment[]
  unassignable: Unassignable[]
  /** Final count per person, for the fairness summary. */
  load: { personId: string; name: string; count: number }[]
  /** Constraints that bound nothing — usually a sign of a misread instruction. */
  inertConstraints: Constraint[]
}

interface Blocker {
  personId: string
  reason: string
}

/** Every reason a person cannot take a particular task. */
/**
 * Does this task belong to a named group? Substring, case-insensitive, against
 * the group label first and the title second — someone ticking "Goats" means
 * the goat work, whether the series is called "Goats (Morning)" or the task is
 * simply titled "Goats".
 */
export function taskMatchesLabel(
  // Only the two fields it actually reads, so a stored rule can be matched
  // against a task shape that has no date attached yet.
  task: { title: string; groupLabel: string | null },
  label: string
): boolean {
  const needle = label.trim().toLowerCase()
  if (!needle) return false
  return (
    (task.groupLabel ?? '').toLowerCase().includes(needle) ||
    task.title.toLowerCase().includes(needle)
  )
}

function matchesAny(task: AssignableTask, labels: string[]): boolean {
  return labels.some((label) => taskMatchesLabel(task, label))
}

function blockersFor(
  person: AssignablePerson,
  task: AssignableTask,
  constraints: Constraint[],
  assignedToday: Map<string, number>
): Blocker[] {
  const blockers: Blocker[] = []

  for (const constraint of constraints) {
    switch (constraint.kind) {
      case 'unavailable_weekday':
        if (constraint.personId === person.id && constraint.weekdays.includes(task.weekday)) {
          blockers.push({ personId: person.id, reason: `off on ${task.weekday}` })
        }
        break

      case 'unavailable_dates':
        if (constraint.personId === person.id && constraint.dates.includes(task.date)) {
          blockers.push({ personId: person.id, reason: `away on ${task.date}` })
        }
        break

      case 'exclude_tasks':
        if (constraint.personId === person.id && constraint.taskIds.includes(task.id)) {
          blockers.push({ personId: person.id, reason: `does not do ${task.groupLabel ?? task.title}` })
        }
        break

      case 'only_people':
        if (constraint.taskIds.includes(task.id) && !constraint.personIds.includes(person.id)) {
          blockers.push({ personId: person.id, reason: 'this is restricted to specific people' })
        }
        break

      case 'max_per_day': {
        if (constraint.personId !== null && constraint.personId !== person.id) break
        const key = `${person.id}:${task.date}`
        const limit = constraint.limitsByDate?.[task.date] ?? constraint.limit
        if ((assignedToday.get(key) ?? 0) >= limit) {
          blockers.push({ personId: person.id, reason: `already has ${limit} on ${task.date}` })
        }
        break
      }
    }
  }

  return blockers
}

/**
 * Builds a plan.
 *
 * Greedy, in date order, always giving the next task to the eligible person
 * carrying the least so far. Ties break on name, so the result is stable rather
 * than dependent on map ordering — two runs over the same data produce the same
 * rota, which matters when someone asks why they got Saturday again.
 */
/**
 * Work somebody already holds in the planning window.
 *
 * The solver used to start every run blind: it knew only the assignments it
 * made that night. So when released work came back round to be placed again —
 * somebody leaving, a day off moving a round — it could hand Theo Monday's
 * goats on top of Monday's dinner, because Monday's dinner had been decided
 * the night before and was invisible to it. Every day-level rule was affected:
 * separations, the daily cap, and load.
 */
export interface HeldWork {
  personId: string
  date: string
  title: string
  groupLabel: string | null
}

/**
 * A stable pseudo-random number in [0, 1) for a string. Seeded by date, job
 * and person, so the same day always plans the same way (nightly reruns do not
 * reshuffle published work) while different days get different nudges. This
 * is what stops an otherwise fair rotation settling into a fixed weekly cycle.
 */
export function seededUnit(key: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  hash ^= hash >>> 15
  hash = Math.imul(hash, 0x2c1b3c6d)
  hash ^= hash >>> 12
  return (hash >>> 0) / 4294967296
}

/** Score for one place in a job's turn order. */
const ROTATION_STEP = 1000
/** How much the date-seeded nudge can move a score. All nudges together stay far below one turn. */
const JITTER = 6
/** Same job on the same weekday as last week. */
const SAME_WEEKDAY_PENALTY = 12
/** Animal rounds and Liam count as outdoor work; meals, kitchen and the rest as indoor. */
const OUTDOOR_WORDS = ['goat', 'pig', 'rabbit', 'chicken', 'duck', 'liam']
/** Indoor jobs two days running, or outdoor jobs two days running. */
const SAME_KIND_PENALTY = 8

export function buildAssignmentPlan(
  tasks: AssignableTask[],
  people: AssignablePerson[],
  constraints: Constraint[],
  history: RotationHistory = {},
  held: HeldWork[] = [],
  teammateHistory: TeammateHistory = {}
): AssignmentPlan {
  const load = new Map<string, number>()
  const assignedToday = new Map<string, number>()

  for (const person of people) {
    load.set(person.id, person.existingLoad ?? 0)
  }

  const assignments: Assignment[] = []
  const unassignable: Unassignable[] = []
  const usedConstraints = new Set<Constraint>()

  const bundles = constraints.filter(
    (c): c is Extract<Constraint, { kind: 'same_person' }> => c.kind === 'same_person'
  )
  const separations = constraints.filter(
    (c): c is Extract<Constraint, { kind: 'different_people' }> => c.kind === 'different_people'
  )

  const isConstrainedTask = (task: AssignableTask): boolean =>
    bundles.some((b) => matchesAny(task, b.labels)) ||
    separations.some((s) => matchesAny(task, s.labelsA) || matchesAny(task, s.labelsB))

  // Within each day, place bundled and separation-constrained duties (meals,
  // livestock rounds, kitchen) before unconstrained general tasks so "General"
  // cannot consume a person's daily slot before Goats or Dinner is placed.
  const ordered = [...tasks].sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date)
    if (dateDiff !== 0) return dateDiff
    const aConstrained = isConstrainedTask(a) ? 0 : 1
    const bConstrained = isConstrainedTask(b) ? 0 : 1
    if (aConstrained !== bConstrained) return aConstrained - bConstrained
    return a.title.localeCompare(b.title)
  })

  /**
   * What this unit rotates against. Bundled work rotates as a bundle — the
   * goats-and-rabbits round is one turn, not four — and everything else
   * rotates on its own group name so "Dinner" is the same job every day
   * regardless of which occurrence row it is.
   */
  function rotationKeyFor(task: AssignableTask): string {
    const index = bundles.findIndex((bundle) => matchesAny(task, bundle.labels))
    if (index !== -1) return `bundle:${bundles[index].labels.join('+')}`
    return task.groupLabel ?? task.title
  }

  function bundleKeyFor(task: AssignableTask): string {
    const index = bundles.findIndex((bundle) => matchesAny(task, bundle.labels))
    // Bundled work is keyed per day: the same person all day, a fresh choice
    // tomorrow, which is what keeps the rota rotating.
    return index === -1 ? `task:${task.id}` : `bundle:${index}:${task.date}`
  }

  const units = new Map<string, AssignableTask[]>()
  for (const task of ordered) {
    const key = bundleKeyFor(task)
    const list = units.get(key)
    if (list) list.push(task)
    else units.set(key, [task])
  }

  // Which side of each separation rule a person is already on, per day.
  const sideHeld = new Map<string, 'A' | 'B'>()
  const sideKey = (personId: string, date: string, index: number) =>
    `${personId}:${date}:${index}`

  // Seed the day-level state with what people already hold, so tonight's
  // decisions respect yesterday's. Counted the way a new placement is: a held
  // bundle is ONE unit toward the daily cap, not four — otherwise somebody
  // holding the goats-and-rabbits round would look like they had four jobs
  // and be refused work they could perfectly well take. Each held task also
  // puts its holder on its side of every separation rule for that day.
  const heldUnits = new Map<string, Set<string>>()
  for (const item of held) {
    const shape = { title: item.title, groupLabel: item.groupLabel }
    separations.forEach((rule, index) => {
      const key = sideKey(item.personId, item.date, index)
      if (sideHeld.has(key)) return
      if (rule.labelsA.some((label) => taskMatchesLabel(shape, label))) sideHeld.set(key, 'A')
      else if (rule.labelsB.some((label) => taskMatchesLabel(shape, label))) sideHeld.set(key, 'B')
    })
    const bundleIndex = bundles.findIndex((bundle) =>
      bundle.labels.some((label) => taskMatchesLabel(shape, label))
    )
    const unit = bundleIndex === -1 ? `task:${item.groupLabel ?? item.title}` : `bundle:${bundleIndex}`
    const dayKey = `${item.personId}:${item.date}`
    const units = heldUnits.get(dayKey) ?? new Set<string>()
    units.add(unit)
    heldUnits.set(dayKey, units)
  }
  heldUnits.forEach((units, dayKey) => {
    assignedToday.set(dayKey, (assignedToday.get(dayKey) ?? 0) + units.size)
  })

  // Who already holds part of a same-person bundle on a given day. Placing the
  // rest of it anywhere else splits the job — Liam's morning with one person,
  // his evening with another — which is exactly what the bundle rule forbids.
  const bundleOwner = new Map<string, string>()
  for (const item of held) {
    const shape = { title: item.title, groupLabel: item.groupLabel }
    const bundleIndex = bundles.findIndex((bundle) =>
      bundle.labels.some((label) => taskMatchesLabel(shape, label))
    )
    if (bundleIndex !== -1) bundleOwner.set(`${bundleIndex}:${item.date}`, item.personId)
  }

  // The two large animal rounds are team work. Remember who has already been
  // selected for another large bundle that day so the second choice can vary
  // the partnership instead of letting two independent job rotations create
  // the same fixed pairs forever. Single-label bundles such as Liam are not a
  // team round and therefore do not participate.
  const teamOwnersByDate = new Map<string, string[]>()
  for (const item of held) {
    const shape = { title: item.title, groupLabel: item.groupLabel }
    const bundleIndex = bundles.findIndex((bundle) =>
      bundle.labels.some((label) => taskMatchesLabel(shape, label))
    )
    if (bundleIndex === -1 || bundles[bundleIndex].labels.length < 2) continue
    const owners = teamOwnersByDate.get(item.date) ?? []
    if (!owners.includes(item.personId)) owners.push(item.personId)
    teamOwnersByDate.set(item.date, owners)
  }

  // Chronologically sorted held items so that as the solver advances to day D,
  // any work already held on days < D is recorded in rotation history before D
  // is planned.
  const pendingHeldForHistory = [...held].sort((a, b) => a.date.localeCompare(b.date))
  let heldHistoryCursor = 0

  function recordHeldHistoryUpTo(beforeDate: string) {
    while (
      heldHistoryCursor < pendingHeldForHistory.length &&
      pendingHeldForHistory[heldHistoryCursor].date < beforeDate
    ) {
      const item = pendingHeldForHistory[heldHistoryCursor]
      heldHistoryCursor += 1
      const pseudoTask: AssignableTask = {
        id: '',
        date: item.date,
        weekday: 'MO',
        title: item.title,
        groupLabel: item.groupLabel,
      }
      const key = rotationKeyFor(pseudoTask)
      const labelKey = item.groupLabel ?? item.title
      for (const k of Array.from(new Set([key, labelKey]))) {
        if (!k) continue
        const cur = history[k] ?? []
        history[k] = [item.personId, ...cur.filter((id) => id !== item.personId)]
      }
    }
  }

  /** Rotation history for a unit, merging a bundle's member labels the first time. */
  function recentFor(group: AssignableTask[]): string[] {
    const key = rotationKeyFor(group[0])
    if (history[key] === undefined) {
      const merged: string[] = []
      for (const label of Array.from(new Set(group.map((t) => t.groupLabel ?? t.title)))) {
        for (const personId of history[label] ?? []) {
          if (!merged.includes(personId)) merged.push(personId)
        }
      }
      history[key] = merged
    }
    return history[key] ?? []
  }

  // ---------------------------------------------------------------------------
  // The day's rule-bound jobs, chosen together
  // ---------------------------------------------------------------------------
  //
  // Breakfast, dinner, both animal rounds and the kitchen are tied together by
  // the separation rules. Filled one at a time in alphabetical order, the
  // first two picks (breakfast, chickens) usually left dinner with one person
  // allowed to take it, so the rotation had nothing to choose between: with
  // five people Robbert cooked every other night and Takumi twice running.
  //
  // So for each date, every legal combination of people for those jobs is
  // tried and the one that rotates best is kept. Each job scores by how long
  // ago that person last did it; doing the same job as yesterday is nearly
  // forbidden. With a handful of people this is a few thousand combinations a
  // day. The loop below then places those choices as normal.
  const preChosen = new Map<string, string>()
  const plannedDates = new Set<string>()

  function limitFor(personId: string, date: string): number {
    let limit = Number.POSITIVE_INFINITY
    for (const c of constraints) {
      if (c.kind !== 'max_per_day') continue
      if (c.personId !== null && c.personId !== personId) continue
      limit = Math.min(limit, c.limitsByDate?.[date] ?? c.limit)
    }
    return limit
  }

  function planDay(date: string) {
    const core = Array.from(units).filter(
      ([, group]) =>
        group[0].date === date &&
        separations.some((rule) =>
          group.some((t) => matchesAny(t, rule.labelsA) || matchesAny(t, rule.labelsB))
        )
    )
    if (core.length < 2) return

    const yesterday = addFarmDays(date, -1)
    // Tomorrow too: when a day is replanned by hand, the day after may already
    // be planned, and giving somebody tomorrow's dinner tonight as well is the
    // same back-to-back turn seen from the other side.
    const tomorrow = addFarmDays(date, 1)
    const options = core.map(([unitKey, group]) => {
      const recent = recentFor(group)
      const bundleIndex = bundles.findIndex((bundle) => matchesAny(group[0], bundle.labels))
      const owner = bundleIndex === -1 ? undefined : bundleOwner.get(`${bundleIndex}:${date}`)
      const candidates = people
        .filter((person) => !owner || person.id === owner)
        .filter((person) =>
          group.every((task) => blockersFor(person, task, constraints, assignedToday).length === 0)
        )
        .map((person) => {
          const rank = recent.indexOf(person.id)
          // Longest since their last turn scores highest; never done it, highest of all.
          // Each place in the turn order is worth ROTATION_STEP, so fairness
          // always outweighs the variety nudges below; they only decide close calls.
          let score = (rank === -1 ? 60 : Math.min(rank, 50)) * ROTATION_STEP
          if (rank === 0 && heldOn(person.id, yesterday, group)) score -= 100 * ROTATION_STEP
          if (heldOn(person.id, tomorrow, group)) score -= 100 * ROTATION_STEP
          if (heldOn(person.id, addFarmDays(date, -7), group)) score -= SAME_WEEKDAY_PENALTY
          if (kindsOn.get(`${person.id}:${yesterday}`)?.has(kindOf(group))) score -= SAME_KIND_PENALTY
          score += seededUnit(`${date}|${unitKey}|${person.id}`) * JITTER
          return { id: person.id, score }
        })
        .sort((a, b) => b.score - a.score)
      return { unitKey, group, candidates }
    })

    // Fewest choices first prunes the search hardest.
    options.sort((a, b) => a.candidates.length - b.candidates.length)

    let best: { score: number; picks: string[] } | null = null
    const picks: string[] = []
    const extra = new Map<string, number>()
    const sides = new Map<string, 'A' | 'B'>()

    const sideOf = (group: AssignableTask[], rule: (typeof separations)[number]) =>
      group.some((t) => matchesAny(t, rule.labelsA))
        ? ('A' as const)
        : group.some((t) => matchesAny(t, rule.labelsB))
          ? ('B' as const)
          : null

    function search(i: number, score: number) {
      if (i === options.length) {
        if (!best || score > best.score) best = { score, picks: [...picks] }
        return
      }
      const { group, candidates } = options[i]
      for (const candidate of candidates) {
        const used = (assignedToday.get(`${candidate.id}:${date}`) ?? 0) + (extra.get(candidate.id) ?? 0)
        if (used >= limitFor(candidate.id, date)) continue
        const setKeys: string[] = []
        let ok = true
        separations.forEach((rule, index) => {
          if (!ok) return
          const side = sideOf(group, rule)
          if (!side) return
          const key = sideKey(candidate.id, date, index)
          const held = sides.get(key) ?? sideHeld.get(key)
          if (held && held !== side) ok = false
          else if (!held) {
            sides.set(key, side)
            setKeys.push(key)
          }
        })
        if (ok) {
          picks.push(candidate.id)
          extra.set(candidate.id, (extra.get(candidate.id) ?? 0) + 1)
          // Stacking several of the day's core jobs on one person is allowed
          // when nothing forbids it, but spreading them wins a tie.
          // A second whole round (morning and evening) weighs far more than a
          // second single task like the kitchen.
          const stacked = (extra.get(candidate.id) ?? 0) - 1
          const weight = (group.length > 1 ? 30 : 10) * ROTATION_STEP
          search(i + 1, score + candidate.score - stacked * weight)
          extra.set(candidate.id, (extra.get(candidate.id) ?? 0) - 1)
          picks.pop()
        }
        setKeys.forEach((key) => sides.delete(key))
      }
    }

    search(0, 0)
    const found = best as { score: number; picks: string[] } | null
    if (!found) return
    options.forEach((option, index) => preChosen.set(option.unitKey, found.picks[index]))
  }

  /** Did this person hold this same job (by rotation key) on that date? */
  function heldOn(personId: string, date: string, group: AssignableTask[]): boolean {
    const key = rotationKeyFor(group[0])
    return (
      held.some(
        (item) =>
          item.personId === personId &&
          item.date === date &&
          rotationKeyFor({ ...group[0], title: item.title, groupLabel: item.groupLabel }) === key
      ) || placedOn.get(`${personId}:${date}:${key}`) === true
    )
  }
  const placedOn = new Map<string, boolean>()

  /**
   * Indoor (meals, kitchen) or outdoor (animal rounds, Liam), by OUTDOOR_WORDS
   * or by being bundled work. Used to alternate
   * people between the two so the same few are not always cooking.
   */
  function kindOf(group: { title: string; groupLabel: string | null }[]): 'outdoor' | 'indoor' {
    return group.some(
      (task) =>
        OUTDOOR_WORDS.some((word) => taskMatchesLabel(task, word)) ||
        bundles.some((bundle) => bundle.labels.some((label) => taskMatchesLabel(task, label)))
    )
      ? 'outdoor'
      : 'indoor'
  }
  const kindsOn = new Map<string, Set<string>>()
  for (const item of held) {
    const key = `${item.personId}:${item.date}`
    const set = kindsOn.get(key) ?? new Set<string>()
    set.add(kindOf([item]))
    kindsOn.set(key, set)
  }

  for (const [unitKey, group] of Array.from(units)) {
    const date = group[0].date
    recordHeldHistoryUpTo(date)
    if (!plannedDates.has(date)) {
      plannedDates.add(date)
      planDay(date)
    }
    const eligible: AssignablePerson[] = []
    const eligibleWithoutSeparation: AssignablePerson[] = []
    const rejected: Blocker[] = []

    for (const person of people) {
      // A bundle only works if one person can take all of it.
      const blockers = group.flatMap((task) =>
        blockersFor(person, task, constraints, assignedToday)
      )
      if (blockers.length === 0) eligibleWithoutSeparation.push(person)

      // ...and if it does not put them on both sides of a separation rule.
      separations.forEach((rule, index) => {
        const wantsA = group.some((task) => matchesAny(task, rule.labelsA))
        const wantsB = group.some((task) => matchesAny(task, rule.labelsB))
        const held = sideHeld.get(sideKey(person.id, date, index))

        if (wantsA && wantsB) {
          blockers.push({
            personId: person.id,
            reason: 'these are meant to be different people',
          })
          usedConstraints.add(rule)
        } else if ((wantsA && held === 'B') || (wantsB && held === 'A')) {
          blockers.push({
            personId: person.id,
            reason: 'already on the other side of that pairing today',
          })
          usedConstraints.add(rule)
        }
      })

      if (blockers.length === 0) {
        eligible.push(person)
      } else {
        rejected.push(blockers[0])
        for (const constraint of constraints) {
          const hit = group.some(
            (task) => blockersFor(person, task, [constraint], assignedToday).length > 0
          )
          if (hit) usedConstraints.add(constraint)
        }
      }
    }

    // Pairing rules improve the rota, but must not leave essential work open
    // when fewer than four people can work. Keep every hard rule (availability,
    // skills and the daily cap), then allow one person to cover both sides.
    if (eligible.length === 0) eligible.push(...eligibleWithoutSeparation)

    if (eligible.length === 0) {
      for (const task of group) {
        unassignable.push({
          taskId: task.id,
          title: task.title,
          date: task.date,
          reason:
            rejected.length > 0
              ? `Nobody available — ${rejected.map((r) => r.reason).join('; ')}`
              : 'Nobody available',
        })
      }
      continue
    }

    // Turn-taking first, then load, then name.
    //
    // "Nobody does the same job again until everyone else has had a turn"
    // cannot come out of load balancing: somebody excluded from other work is
    // permanently the least loaded, and a single-day window starts everyone at
    // zero. So whoever did this particular job longest ago goes first, and
    // whoever has never done it goes before all of them.
    const rotationKey = rotationKeyFor(group[0])

    // History arrives keyed by group label, because that is what a caller can
    // read out of past assignments. A bundle has no such label of its own, so
    // the first time one comes up its turns are gathered from the labels it
    // contains — otherwise the goats-and-rabbits round would look like work
    // nobody had ever done, every single run.
    if (history[rotationKey] === undefined) {
      const memberLabels = Array.from(
        new Set(group.map((t) => t.groupLabel ?? t.title))
      )
      const merged: string[] = []
      for (const label of memberLabels) {
        for (const personId of history[label] ?? []) {
          if (!merged.includes(personId)) merged.push(personId)
        }
      }
      history[rotationKey] = merged
    }

    const recent = history[rotationKey] ?? []

    // One cycle is everyone but the person about to take a turn. Anybody
    // inside that window has had this job since the last time it came round
    // to them, so they stand aside — which is precisely "nobody does it again
    // until everyone else has".
    //
    // Rotation only decides WHO IS DUE. Among those who are, load still
    // chooses, so a turn does not land on somebody already carrying twice
    // what anybody else is.
    // Filter recent turns down to people who are actually eligible for this
    // task right now. Otherwise, if yesterday's Dinner cook got Breakfast or a
    // day off today (already excluded from eligible), an unfiltered slice of
    // length (eligible.length - 1) wastes its slots on people who aren't in
    // eligible anyway and lets the person who cooked Dinner 1-2 days ago get
    // Dinner again.
    const eligibleIds = new Set(eligible.map((p) => p.id))
    const recentEligible = recent.filter((id) => eligibleIds.has(id))
    const cycle = Math.max(0, eligible.length - 1)
    const hadRecentTurn = new Set(recentEligible.slice(0, cycle))
    const due = eligible.filter((p) => !hadRecentTurn.has(p.id))
    // The rest of a bundle somebody already holds part of goes to them, if the
    // rules allow it. Rotation and load do not get a say: they decide who
    // takes the job, and the job was already taken.
    const bundleIndexForGroup = bundles.findIndex((bundle) => matchesAny(group[0], bundle.labels))
    const owner =
      bundleIndexForGroup === -1 ? undefined : bundleOwner.get(`${bundleIndexForGroup}:${date}`)
    const ownerEligible = owner ? eligible.find((person) => person.id === owner) : undefined
    const isTeamBundle = bundleIndexForGroup !== -1 && bundles[bundleIndexForGroup].labels.length > 1
    const teammatesToday = isTeamBundle ? teamOwnersByDate.get(date) ?? [] : []
    const freshTeammates = eligible.filter((person) => !teammatesToday.includes(person.id))
    // Once one team round is placed, partnership variety comes before the
    // independent job queue. Otherwise four people settle into AB / CD on
    // alternating days even though each individual bundle technically rotates.
    const basePool = ownerEligible
      ? [ownerEligible]
      : teammatesToday.length > 0
        ? freshTeammates.length > 0 ? freshTeammates : eligible
        : due.length > 0
          ? due
          : eligible
    const workedAnimalsYesterday = new Set(teamOwnersByDate.get(addFarmDays(date, -1)) ?? [])
    const restedPool = basePool.filter((person) => !workedAnimalsYesterday.has(person.id))
    // With only four people, strictly forbidding consecutive animal days
    // forces the same two fixed pairs forever. At five or more there is enough
    // cover to rest yesterday's animal team without sacrificing partner mix.
    const plannedPick = preChosen.get(unitKey)
    const plannedEligible = plannedPick ? eligible.find((person) => person.id === plannedPick) : undefined
    const pool = plannedEligible
      ? [plannedEligible]
      : ownerEligible || restedPool.length === 0 || eligible.length <= 4
        ? basePool
        : restedPool

    const chosen = [...pool].sort((a, b) => {
      if (teammatesToday.length > 0) {
        const partnerRank = (personId: string) => {
          const recentPartners = teammateHistory[personId] ?? []
          const ranks = teammatesToday.map((partner) => recentPartners.indexOf(partner))
          return ranks.some((rank) => rank === -1)
            ? Number.POSITIVE_INFINITY
            : Math.max(...ranks)
        }
        const pairDiff = partnerRank(b.id) - partnerRank(a.id)
        if (pairDiff !== 0) return pairDiff
      }
      const diff = (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0)
      if (diff !== 0) return diff
      // Longest since their last turn, then name, so it is never arbitrary.
      const aSince = recent.indexOf(a.id)
      const bSince = recent.indexOf(b.id)
      const aRank = aSince === -1 ? Number.POSITIVE_INFINITY : aSince
      const bRank = bSince === -1 ? Number.POSITIVE_INFINITY : bSince
      if (aRank !== bRank) return bRank - aRank
      // Prefer someone who did a different kind of work yesterday.
      const kind = kindOf(group)
      const yesterdayKey = addFarmDays(date, -1)
      const kindDiff =
        Number(kindsOn.get(`${a.id}:${yesterdayKey}`)?.has(kind) ?? false) -
        Number(kindsOn.get(`${b.id}:${yesterdayKey}`)?.has(kind) ?? false)
      if (kindDiff !== 0) return kindDiff
      // Equal on everything that matters: let the date decide, so the same
      // person does not win every tie forever.
      const jitterDiff =
        seededUnit(`${date}|${rotationKey}|${b.id}`) - seededUnit(`${date}|${rotationKey}|${a.id}`)
      if (jitterDiff !== 0) return jitterDiff
      return a.name.localeCompare(b.name)
    })[0]

    const before = load.get(chosen.id) ?? 0

    // Remember this turn for the rest of the run, so a week planned in one go
    // rotates the same way a week planned a day at a time does.
    history[rotationKey] = [chosen.id, ...recent.filter((id) => id !== chosen.id)]
    placedOn.set(`${chosen.id}:${date}:${rotationKey}`, true)
    const kindKey = `${chosen.id}:${date}`
    const kinds = kindsOn.get(kindKey) ?? new Set<string>()
    kinds.add(kindOf(group))
    kindsOn.set(kindKey, kinds)

    if (isTeamBundle) {
      for (const partner of teammatesToday) {
        teammateHistory[chosen.id] = [
          partner,
          ...(teammateHistory[chosen.id] ?? []).filter((id) => id !== partner),
        ]
        teammateHistory[partner] = [
          chosen.id,
          ...(teammateHistory[partner] ?? []).filter((id) => id !== chosen.id),
        ]
      }
      teamOwnersByDate.set(date, [...teammatesToday, chosen.id])
    }

    // Record which side of each separation this bundle put them on, so the
    // rest of the day respects it.
    separations.forEach((rule, index) => {
      if (group.some((task) => matchesAny(task, rule.labelsA))) {
        sideHeld.set(sideKey(chosen.id, date, index), 'A')
      } else if (group.some((task) => matchesAny(task, rule.labelsB))) {
        sideHeld.set(sideKey(chosen.id, date, index), 'B')
      }
    })

    // A morning/evening animal bundle is one responsibility for workload and
    // cap purposes even though both occurrences still need assignment rows.
    load.set(chosen.id, before + 1)
    const dayKey = `${chosen.id}:${date}`
    assignedToday.set(dayKey, (assignedToday.get(dayKey) ?? 0) + 1)

    group.forEach((task) => {
      assignments.push({
        taskId: task.id,
        personId: chosen.id,
        reason:
          group.length > 1
            ? `bundled with ${group.length - 1} other${group.length > 2 ? 's' : ''} that day`
            : eligible.length === people.length
              ? `fewest assigned so far (${before})`
              : `fewest assigned so far (${before}) among the ${eligible.length} available`,
      })
    })
  }

  return {
    assignments,
    unassignable,
    load: people
      .map((person) => ({
        personId: person.id,
        name: person.name,
        count: load.get(person.id) ?? 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    inertConstraints: constraints.filter((c) => !usedConstraints.has(c)),
  }
}

/** How lopsided a plan is: the gap between the busiest and the least busy. */
export function fairnessSpread(plan: AssignmentPlan): number {
  if (plan.load.length === 0) return 0
  const counts = plan.load.map((entry) => entry.count)
  return Math.max(...counts) - Math.min(...counts)
}
