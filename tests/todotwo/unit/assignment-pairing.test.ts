import { describe, expect, it } from 'vitest'

import {
  type AssignableTask,
  type Constraint,
  buildAssignmentPlan,
} from '@/lib/todotwo/domain/assignment'

/**
 * The rules the farm actually runs on, in the owner's own words:
 *
 *   same person for goats+rabbits, another for chickens+ducks+pigs, separate
 *   people for breakfast and dinner, morning/evening always the same person.
 *   Whoever does the animals does not do breakfast or dinner. Whoever does
 *   breakfast does not do dinner. Whoever does breakfast or dinner does not
 *   do kitchen.
 *
 * None of it was expressible before — the parser was dropping these on the
 * floor and saying so.
 */

const people = [
  { id: 'amber', name: 'Amber' },
  { id: 'robert', name: 'Robert' },
  { id: 'sam', name: 'Sam' },
  { id: 'tina', name: 'Tina' },
]

/** One day of the farm's real shape, morning and evening. */
function day(date: string): AssignableTask[] {
  const of = (title: string): AssignableTask => ({
    id: `${title}-${date}`,
    date,
    weekday: 'MO',
    title,
    groupLabel: title,
  })
  return [
    of('Goats (Morning)'),
    of('Goats (Evening)'),
    of('Rabbits (Morning)'),
    of('Rabbits (Evening)'),
    of('Chickens + Ducks (Morning)'),
    of('Chickens + Ducks (Evening)'),
    of('Pigs (Morning)'),
    of('Pigs (Evening)'),
    of('Liam (Morning)'),
    of('Liam (Evening)'),
    of('Breakfast ready'),
    of('Dinner'),
    of('Kitchen'),
  ]
}

const FARM_RULES: Constraint[] = [
  { kind: 'same_person', labels: ['Goats', 'Rabbits'] },
  { kind: 'same_person', labels: ['Chickens + Ducks', 'Pigs'] },
  // One label, two tasks: morning and evening stay together.
  { kind: 'same_person', labels: ['Liam'] },
  { kind: 'different_people', labelsA: ['Breakfast'], labelsB: ['Dinner'] },
  {
    kind: 'different_people',
    labelsA: ['Goats', 'Rabbits', 'Chickens + Ducks', 'Pigs'],
    labelsB: ['Breakfast', 'Dinner'],
  },
  { kind: 'different_people', labelsA: ['Breakfast', 'Dinner'], labelsB: ['Kitchen'] },
]

function personFor(plan: ReturnType<typeof buildAssignmentPlan>, title: string, date = '2026-09-07') {
  return plan.assignments.find((a) => a.taskId === `${title}-${date}`)?.personId
}

describe('the pairing rules the farm actually uses', () => {
  const plan = buildAssignmentPlan(day('2026-09-07'), people, FARM_RULES)

  it('assigns everything', () => {
    expect(plan.unassignable).toEqual([])
    expect(plan.assignments).toHaveLength(13)
  })

  it('keeps Liam with one person morning and evening, from a single label', () => {
    const liam = personFor(plan, 'Liam (Morning)')
    expect(liam).toBeDefined()
    expect(personFor(plan, 'Liam (Evening)')).toBe(liam)
  })

  it('lets the Liam person cook — he is lighter than a livestock round', () => {
    // Deliberately NOT in the animals-vs-meals rule. This asserts the
    // exception is real rather than accidental: nothing forbids the pairing.
    const liam = personFor(plan, 'Liam (Morning)')
    const cooks = [personFor(plan, 'Breakfast ready'), personFor(plan, 'Dinner')]
    const forbidden = FARM_RULES.some(
      (r) =>
        r.kind === 'different_people' &&
        r.labelsA.some((l) => l.toLowerCase().includes('liam'))
    )
    expect(forbidden).toBe(false)
    expect(typeof liam).toBe('string')
    expect(cooks.every((c) => typeof c === 'string')).toBe(true)
  })

  it('gives goats and rabbits to one person', () => {
    const goats = personFor(plan, 'Goats (Morning)')
    expect(personFor(plan, 'Rabbits (Morning)')).toBe(goats)
    expect(personFor(plan, 'Rabbits (Evening)')).toBe(goats)
  })

  it('gives chickens, ducks and pigs to one person', () => {
    const chickens = personFor(plan, 'Chickens + Ducks (Morning)')
    expect(personFor(plan, 'Pigs (Morning)')).toBe(chickens)
    expect(personFor(plan, 'Pigs (Evening)')).toBe(chickens)
  })

  it('keeps morning and evening with the same person', () => {
    expect(personFor(plan, 'Goats (Evening)')).toBe(personFor(plan, 'Goats (Morning)'))
    expect(personFor(plan, 'Pigs (Evening)')).toBe(personFor(plan, 'Pigs (Morning)'))
  })

  it('keeps the two animal rounds on different people', () => {
    expect(personFor(plan, 'Goats (Morning)')).not.toBe(
      personFor(plan, 'Chickens + Ducks (Morning)')
    )
  })

  it('puts breakfast and dinner on different people', () => {
    expect(personFor(plan, 'Breakfast ready')).not.toBe(personFor(plan, 'Dinner'))
  })

  it('keeps the animal people off breakfast and dinner', () => {
    const animals = [
      personFor(plan, 'Goats (Morning)'),
      personFor(plan, 'Chickens + Ducks (Morning)'),
    ]
    expect(animals).not.toContain(personFor(plan, 'Breakfast ready'))
    expect(animals).not.toContain(personFor(plan, 'Dinner'))
  })

  it('keeps the breakfast and dinner people off the kitchen', () => {
    const meals = [personFor(plan, 'Breakfast ready'), personFor(plan, 'Dinner')]
    expect(meals).not.toContain(personFor(plan, 'Kitchen'))
  })

  it('is deterministic — the same day twice gives the same rota', () => {
    const again = buildAssignmentPlan(day('2026-09-07'), people, FARM_RULES)
    expect(again.assignments).toEqual(plan.assignments)
  })
})

describe('bundles across days', () => {
  it('can rotate: the goat person tomorrow need not be the goat person today', () => {
    const two = [...day('2026-09-07'), ...day('2026-09-08')]
    const plan = buildAssignmentPlan(two, people, FARM_RULES)

    // Whoever it is, each day is internally consistent.
    for (const date of ['2026-09-07', '2026-09-08']) {
      const goats = personFor(plan, 'Goats (Morning)', date)
      expect(personFor(plan, 'Rabbits (Evening)', date)).toBe(goats)
      expect(personFor(plan, 'Breakfast ready', date)).not.toBe(goats)
    }
  })

  it('mixes four-person animal partnerships instead of repeating two fixed pairs', () => {
    const animalTasks = ['2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10']
      .flatMap((date) => day(date).filter((task) =>
        /Goats|Rabbits|Chickens|Pigs/.test(task.title)
      ))
    const animalRules = FARM_RULES.slice(0, 2)
    const plan = buildAssignmentPlan(animalTasks, people, animalRules)
    const pairs = ['2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10'].map((date) =>
      [personFor(plan, 'Goats (Morning)', date), personFor(plan, 'Chickens + Ducks (Morning)', date)]
        .sort()
        .join('+')
    )

    expect(new Set(pairs).size).toBeGreaterThan(2)
    expect(pairs[2]).not.toBe(pairs[0])
    expect(pairs[3]).not.toBe(pairs[1])
  })

  it('uses recent teammate history when a nightly run plans only one day', () => {
    const history = {
      amber: ['robert'],
      robert: ['amber'],
      sam: ['tina'],
      tina: ['sam'],
    }
    const plan = buildAssignmentPlan(
      day('2026-09-07').filter((task) => /Goats|Rabbits|Chickens|Pigs/.test(task.title)),
      people,
      FARM_RULES.slice(0, 2),
      {},
      [],
      history
    )
    const pair = [
      personFor(plan, 'Goats (Morning)'),
      personFor(plan, 'Chickens + Ducks (Morning)'),
    ]

    expect(pair.sort()).not.toEqual(['amber', 'robert'])
    expect(pair.sort()).not.toEqual(['sam', 'tina'])
  })
})

describe('when the rules cannot all hold', () => {
  it('keeps essential work assigned by relaxing only pairing preferences', () => {
    // Two people, but the rules need at least four distinct roles in a day.
    const plan = buildAssignmentPlan(day('2026-09-07'), people.slice(0, 2), FARM_RULES)
    expect(plan.unassignable).toEqual([])
    expect(plan.assignments).toHaveLength(day('2026-09-07').length)
  })
})

describe('five people, one off each day: the shape that broke dinner', () => {
  // Late November: with one person off, four people fill four jobs the rules
  // keep apart. Filled one at a time, dinner was decided by whoever was left
  // after breakfast and chickens, so Robbert cooked every other night and
  // Takumi twice running. The day's rule-bound jobs are now chosen together.
  const five = [
    { id: 'faure', name: 'Faure' },
    { id: 'robbert', name: 'Robbert' },
    { id: 'shunsuke', name: 'Shunsuke' },
    { id: 'takumi', name: 'Takumi' },
    { id: 'theo', name: 'Theo' },
  ]
  const dates = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
  const rules: Constraint[] = [
    ...FARM_RULES,
    { kind: 'different_people', labelsA: ['Goats', 'Rabbits'], labelsB: ['Chickens + Ducks', 'Pigs'] },
    // Rotating day off, two days each, as the headcount rotation hands them out.
    ...five.map((person, i) => ({
      kind: 'unavailable_dates' as const,
      personId: person.id,
      dates: dates.filter((_, d) => Math.floor(d / 2) % five.length === i),
    })),
  ]
  // As production runs it: one new day per night, everything earlier already
  // held, rotation history read back from what was assigned.
  const titleOf = (id: string) => id.replace(/-\d{4}-\d{2}-\d{2}$/, '')
  const placed: { personId: string; date: string; title: string }[] = []
  for (const date of dates) {
    const history: Record<string, string[]> = {}
    for (const p of [...placed].sort((a, b) => b.date.localeCompare(a.date))) {
      const seq = history[p.title] ?? []
      if (!seq.includes(p.personId)) history[p.title] = [...seq, p.personId]
    }
    const held = placed
      .filter((p) => p.date >= dates[0])
      .map((p) => ({ personId: p.personId, date: p.date, title: p.title, groupLabel: p.title }))
    const night = buildAssignmentPlan(day(date), five, rules, history, held)
    for (const a of night.assignments) placed.push({ personId: a.personId, date, title: titleOf(a.taskId) })
  }
  const cook = dates.map((d) => placed.find((p) => p.date === d && p.title === 'Dinner')?.personId)

  it('places every dinner', () => {
    expect(cook.every(Boolean)).toBe(true)
  })

  it('never has the same person cook two nights in a row', () => {
    for (let i = 1; i < cook.length; i += 1) expect(cook[i]).not.toBe(cook[i - 1])
  })

  it('shares dinner out evenly', () => {
    const counts = five.map((p) => cook.filter((c) => c === p.id).length)
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
  })
})

describe('replanning a day whose next day is already planned', () => {
  // 4 December: Monday was replanned by hand and Faure got dinner, though
  // Faure already had Tuesday's. The solver looked back a day, never forward.
  const five = [
    { id: 'faure', name: 'Faure' },
    { id: 'robbert', name: 'Robbert' },
    { id: 'shunsuke', name: 'Shunsuke' },
    { id: 'takumi', name: 'Takumi' },
    { id: 'theo', name: 'Theo' },
  ]
  const rules: Constraint[] = [
    ...FARM_RULES,
    { kind: 'different_people', labelsA: ['Goats', 'Rabbits'], labelsB: ['Chickens + Ducks', 'Pigs'] },
  ]

  it('does not give dinner to whoever cooks the next night', () => {
    // Faure is the longest since their last dinner, so would otherwise be first pick.
    const history = { Dinner: ['robbert', 'shunsuke', 'takumi', 'theo'] }
    const held = [{ personId: 'faure', date: '2026-12-08', title: 'Dinner', groupLabel: 'Dinner' }]
    const plan = buildAssignmentPlan(day('2026-12-07'), five, rules, history, held)
    const dinner = plan.assignments.find((a) => a.taskId.startsWith('Dinner'))
    expect(dinner).toBeDefined()
    expect(dinner?.personId).not.toBe('faure')
  })
})
