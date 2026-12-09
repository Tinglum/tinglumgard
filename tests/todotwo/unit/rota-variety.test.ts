import { describe, expect, it } from 'vitest'

import { type AssignableTask, type Constraint, buildAssignmentPlan } from '@/lib/todotwo/domain/assignment'
import { ROTATION_ANCHOR, dayOffSchedule } from '@/lib/todotwo/domain/days-off'
import { addFarmDays } from '@/lib/todotwo/time'

/**
 * Eight weeks of the real farm, planned the way production plans it: one new
 * day per night, earlier days already held, history read back from what was
 * assigned, one person off a day from the days-off rotation.
 *
 * Fairness alone is not enough: a perfectly fair rotation can still settle
 * into the same people doing kitchen and dinner, or animals and Liam, week
 * after week. These tests check both.
 */
const crew = ['amber', 'faure', 'mei', 'robbert', 'takumi', 'theo'].map((id) => ({ id, name: id }))

const JOBS = ['Goats', 'Rabbits', 'Chickens + Ducks', 'Pigs', 'Liam', 'Breakfast', 'Dinner', 'Kitchen']
const OUTDOOR = new Set(['Goats', 'Rabbits', 'Chickens + Ducks', 'Pigs', 'Liam'])

function day(date: string): AssignableTask[] {
  const of = (title: string, label: string): AssignableTask => ({ id: `${title}|${date}`, date, weekday: 'MO', title, groupLabel: label })
  return [
    ...['Goats', 'Rabbits', 'Chickens + Ducks', 'Pigs', 'Liam'].flatMap((job) => [
      of(`${job} (Morning)`, job),
      of(`${job} (Evening)`, job),
    ]),
    of('Breakfast', 'Breakfast'),
    of('Dinner', 'Dinner'),
    of('Kitchen', 'Kitchen'),
  ]
}

const RULES: Constraint[] = [
  { kind: 'same_person', labels: ['Goats', 'Rabbits'] },
  { kind: 'same_person', labels: ['Chickens + Ducks', 'Pigs'] },
  { kind: 'same_person', labels: ['Liam'] },
  { kind: 'different_people', labelsA: ['Breakfast'], labelsB: ['Dinner'] },
  { kind: 'different_people', labelsA: ['Goats', 'Rabbits', 'Chickens + Ducks', 'Pigs'], labelsB: ['Breakfast', 'Dinner'] },
  { kind: 'different_people', labelsA: ['Breakfast', 'Dinner'], labelsB: ['Kitchen'] },
  { kind: 'different_people', labelsA: ['Goats', 'Rabbits'], labelsB: ['Chickens + Ducks', 'Pigs'] },
]

const DAYS = 56
const dates = Array.from({ length: DAYS }, (_, i) => addFarmDays(ROTATION_ANCHOR, i))
const schedule = dayOffSchedule(crew.map((p) => ({ ...p, unavailableDates: [] })), ROTATION_ANCHOR, DAYS)
const offRules: Constraint[] = schedule.flatMap((d) => (d.off ? [{ kind: 'unavailable_dates' as const, personId: d.off.id, dates: [d.date] }] : []))

const placed: { personId: string; date: string; label: string; title: string }[] = []
for (const date of dates) {
  const history: Record<string, string[]> = {}
  for (const p of [...placed].sort((a, b) => b.date.localeCompare(a.date))) {
    const seq = history[p.label] ?? []
    if (!seq.includes(p.personId)) history[p.label] = [...seq, p.personId]
  }
  const held = placed.map((p) => ({ personId: p.personId, date: p.date, title: p.title, groupLabel: p.label }))
  const tasks = day(date)
  const plan = buildAssignmentPlan(tasks, crew, [...RULES, ...offRules], history, held)
  for (const a of plan.assignments) {
    const task = tasks.find((t) => t.id === a.taskId)!
    placed.push({ personId: a.personId, date, label: task.groupLabel!, title: task.title })
  }
}

const who = (date: string, job: string) => placed.find((p) => p.date === date && p.label === job)?.personId

describe('eight weeks of the farm rota', () => {
  it('places every job every day, never on the person who is off', () => {
    for (const date of dates) {
      const off = schedule.find((d) => d.date === date)?.off?.id
      for (const job of JOBS) {
        expect(who(date, job)).toBeDefined()
        expect(who(date, job)).not.toBe(off)
      }
    }
  })

  it('shares every job out evenly', () => {
    for (const job of JOBS) {
      const counts = crew.map((p) => dates.filter((d) => who(d, job) === p.id).length)
      expect(Math.max(...counts) - Math.min(...counts), job).toBeLessThanOrEqual(3)
    }
  })

  it('does not repeat last week: same job, same weekday, same person is rare', () => {
    let same = 0
    let total = 0
    for (const date of dates.slice(7)) {
      for (const job of JOBS) {
        total += 1
        if (who(date, job) === who(addFarmDays(date, -7), job)) same += 1
      }
    }
    // Pure chance with five working people would be about one in five.
    expect(same / total).toBeLessThan(0.3)
  })

  it('mixes indoor and outdoor work for everybody', () => {
    for (const person of crew) {
      const mine = placed.filter((p) => p.personId === person.id && p.title.indexOf('(Evening)') === -1)
      const outdoor = mine.filter((p) => OUTDOOR.has(p.label)).length
      const share = outdoor / mine.length
      expect(share, person.id).toBeGreaterThan(0.3)
      expect(share, person.id).toBeLessThan(0.8)
    }
  })

  it('does not lock the same two people onto kitchen and dinner', () => {
    const pairs = new Map<string, number>()
    for (const date of dates) {
      const key = [who(date, 'Kitchen'), who(date, 'Dinner')].join('+')
      pairs.set(key, (pairs.get(key) ?? 0) + 1)
    }
    expect(Math.max(...Array.from(pairs.values())) / DAYS).toBeLessThan(0.2)
  })

  it('does not settle into repeating day line-ups', () => {
    const lineup = (date: string) => JOBS.map((job) => who(date, job)).join(',')
    // The old fixed rotation repeated whole days; the date-seeded nudge keeps
    // nearly every day's line-up different.
    expect(new Set(dates.map(lineup)).size).toBeGreaterThanOrEqual(DAYS - 2)
  })

  it('places all 13 jobs a day for the whole period', () => {
    expect(placed.length).toBe(DAYS * 13)
  })
})
