import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createActor, destroyActor, readRlsEnv, type Actor, type RlsEnv } from './harness'
const env = readRlsEnv()
const suite = env ? describe : describe.skip
suite('shared tablet dashboard actions', () => {
  const e = env as RlsEnv
  let staff: Actor, owner: Actor, other: Actor
  const tasks: string[] = []
  async function task() {
    const result = await adminClient(e).from('tasks').insert({ title: 'Dashboard fixture', due_date: '2030-07-01', status: 'unassigned' }).select('id').single()
    if (result.error) throw result.error
    const id = result.data!.id as string
    tasks.push(id)
    return id
  }
  beforeAll(async () => {
    staff = await createActor(e, 'dash-staff', ['coordinator'])
    owner = await createActor(e, 'dash-owner', ['workawayer'])
    other = await createActor(e, 'dash-other', ['workawayer'])
  })
  afterAll(async () => {
    if (tasks.length) {
      await adminClient(e).from('task_comments').delete().in('task_id', tasks)
      await adminClient(e).from('task_assignments').delete().in('task_id', tasks)
      await adminClient(e).from('tasks').delete().in('id', tasks)
    }
    for (const actor of [staff, owner, other]) if (actor) await destroyActor(e, actor)
  })
  it('lets staff select an owner, but never replace a claim', async () => {
    const id = await task()
    expect((await staff.db.rpc('claim_task_for', { p_task_id: id, p_person_id: owner.personId })).error).toBeNull()
    expect((await staff.db.rpc('claim_task_for', { p_task_id: id, p_person_id: other.personId })).error).toBeTruthy()
    const result = await adminClient(e).from('task_assignments').select('person_id').eq('task_id', id).is('unassigned_at', null).eq('role', 'assignee')
    expect(result.data).toEqual([{ person_id: owner.personId }])
  })
  it('does not let an ordinary member assign another person', async () => {
    const id = await task()
    expect((await owner.db.rpc('claim_task_for', { p_task_id: id, p_person_id: other.personId })).error).toBeTruthy()
  })
  it('restricts problem reports to the holder or staff and preserves history on resolution', async () => {
    const id = await task()
    await owner.db.rpc('claim_task', { p_task_id: id })
    expect((await other.db.rpc('set_task_problem', { p_task_id: id, p_reason: 'other', p_details: 'Not my task' })).error).toBeTruthy()
    expect((await owner.db.rpc('set_task_problem', { p_task_id: id, p_reason: 'broken_equipment', p_details: 'Wheel is broken' })).error).toBeNull()
    expect((await adminClient(e).from('tasks').select('status').eq('id', id).single()).data?.status).toBe('blocked')
    expect((await owner.db.rpc('set_task_problem', { p_task_id: id, p_reason: null, p_details: null })).error).toBeNull()
    expect((await adminClient(e).from('tasks').select('status').eq('id', id).single()).data?.status).toBe('assigned')
    expect((await adminClient(e).from('task_comments').select('id').eq('task_id', id)).data).toHaveLength(2)
  })
})
