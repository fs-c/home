import { describe, expect, it } from 'vitest'
import type { HomeDoc } from '../../src/model/types'
import { build, flatten } from '../../src/sync/entities'
import { SyncEngine, type SyncState } from '../../src/sync/engine'
import type { Entity } from '../../src/sync/protocol'

const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]

const doc = (): HomeDoc => ({
  version: 2,
  name: 'Home',
  floors: [
    {
      id: 'f1',
      name: 'Ground',
      rooms: [
        { id: 'r1', name: 'Kitchen', color: '#fff', points: square, notes: 'Paint: RAL 9010' },
        { id: 'r2', name: 'Hall', color: '#000', points: square },
      ],
    },
  ],
  todos: [
    { id: 'i1', text: 'Fix tap', done: false, createdAt: 1, roomId: 'r1' },
    { id: 'i2', text: 'Oil the hinge', notes: 'the upper one', done: false, createdAt: 2, pin: { floorId: 'f1', x: 0.5, y: 0.5 } },
    { id: 'i3', text: 'Call the landlord', done: true, doneAt: 9, createdAt: 3 },
  ],
})

const state = (over: Partial<SyncState> = {}): SyncState => ({
  homeId: 'h', token: 't', seq: 0, base: {}, pending: {}, fresh: false, ...over,
})

/** Stand-in for the Durable Object's merge rule. */
class FakeServer {
  entities = new Map<string, Entity>()
  apply(ops: Entity[]) {
    const lost: Entity[] = []
    const accepted: Entity[] = []
    for (const op of ops) {
      const cur = this.entities.get(op.id)
      if (cur && cur.ts > op.ts) lost.push(cur)
      else {
        this.entities.set(op.id, op)
        accepted.push(op)
      }
    }
    return { done: ops.map(({ id, ts }) => ({ id, ts })), lost, accepted }
  }
}

describe('flatten/build', () => {
  it('round-trips a doc', () => {
    const entities = [...flatten(doc()).values()].map((d) => ({ ...d, ts: 1 }))
    expect(build(entities, doc())).toEqual(doc())
  })

  it('drops children of deleted parents and keeps device-local backdrops', () => {
    const d = doc()
    d.floors[0].backdrop = { imageId: 'img', width: 1, height: 1, x: 0, y: 0, scale: 1, opacity: 1, visible: true, calibrated: true }
    const entities = [...flatten(d).values()].map((e) => ({ ...e, ts: 1 }))
    const room = entities.find((e) => e.id === 'r1')!
    Object.assign(room, { deleted: true, data: undefined })
    const out = build(entities, d)
    expect(out.floors[0].rooms.map((r) => r.id)).toEqual(['r2'])
    expect(out.floors[0].backdrop?.imageId).toBe('img')
  })

  it('keeps to-dos whose room is gone: they just lose their place', () => {
    const entities = [...flatten(doc()).values()].map((e) => ({ ...e, ts: 1 }))
    Object.assign(entities.find((e) => e.id === 'r1')!, { deleted: true, data: undefined })
    expect(build(entities, doc()).todos.map((t) => t.id)).toEqual(['i1', 'i2', 'i3'])
  })

  it('leaves the local doc alone while the server has nothing yet', () => {
    expect(build([], doc())).toEqual(doc())
  })

  it('converts a home shared in the first format, and writes the result back', () => {
    const legacy: Entity[] = [
      { id: 'home', kind: 'home', data: { name: 'Home' }, ts: 1 },
      { id: 'f1', kind: 'floor', data: { name: 'Ground', pos: 0 }, ts: 1 },
      { id: 'r1', kind: 'room', parent: 'f1', data: { name: 'Kitchen', color: '#fff', points: square, pos: 0 }, ts: 1 },
      { id: 'a', kind: 'item', parent: 'r1', data: { kind: 'todo', text: 'Fix tap', done: true, createdAt: 2 }, ts: 1 },
      { id: 'b', kind: 'item', parent: 'r1', data: { kind: 'note', text: 'Paint: RAL 9010', createdAt: 1 }, ts: 1 },
      { id: 'c', kind: 'item', parent: 'r1', data: { kind: 'link', text: 'Manual', url: 'https://example.com/m.pdf', createdAt: 3 }, ts: 1 },
      { id: 'd', kind: 'item', parent: 'gone', data: { kind: 'todo', text: 'Orphan', createdAt: 4 }, ts: 1 },
    ]
    const e = new SyncEngine(state(), () => 100)
    const out = e.receive(legacy, 1, doc())!
    expect(out.todos).toEqual([{ id: 'a', text: 'Fix tap', done: true, createdAt: 2, roomId: 'r1' }])
    expect(out.floors[0].rooms[0].notes).toBe('Paint: RAL 9010\nManual: https://example.com/m.pdf')

    const ops = e.localChanged(out)
    expect(ops.map((o) => [o.id, !!o.deleted]).sort()).toEqual([['a', false], ['b', true], ['c', true], ['d', true], ['r1', false]])
    const a = ops.find((o) => o.id === 'a')!
    expect(a.parent).toBeUndefined()
    expect(a.data).toEqual({ text: 'Fix tap', done: true, createdAt: 2, roomId: 'r1' })
    // and it's stable from there on
    expect(e.receive([], 1, out)).toBeNull()
    expect(e.localChanged(out)).toEqual([])
  })
})

describe('a device that gets the new format while behind', () => {
  const at = (ts: number, e: Omit<Entity, 'ts'>): Entity => ({ ...e, ts })
  const legacy = (): Record<string, Entity> => Object.fromEntries([
    at(100, { id: 'home', kind: 'home', data: { name: 'Home' } }),
    at(100, { id: 'f1', kind: 'floor', data: { name: 'Ground', pos: 0 } }),
    at(100, { id: 'r1', kind: 'room', parent: 'f1', data: { name: 'Kitchen', color: '#fff', points: square, pos: 0 } }),
    at(100, { id: 't1', kind: 'item', parent: 'r1', data: { kind: 'todo', text: 'Fix tap', createdAt: 1 } }),
    at(100, { id: 't2', kind: 'item', parent: 'r1', data: { kind: 'todo', text: 'Oil hinge', createdAt: 2 } }),
    at(100, { id: 'n1', kind: 'item', parent: 'r1', data: { kind: 'note', text: 'Paint: RAL 9010', createdAt: 3 } }),
  ].map((e) => [e.id, e]))
  // what the device has in storage, already converted on load
  const local = (): HomeDoc => ({
    version: 2,
    name: 'Home',
    floors: [{ id: 'f1', name: 'Ground', rooms: [{ id: 'r1', name: 'Kitchen', color: '#fff', points: square, notes: 'Paint: RAL 9010' }] }],
    todos: [
      { id: 't1', text: 'Fix tap', done: false, createdAt: 1, roomId: 'r1' },
      { id: 't2', text: 'Oil hinge', done: false, createdAt: 2, roomId: 'r1' },
    ],
  })

  it('writes the converted form back without outranking what others did in the meantime', () => {
    const e = new SyncEngine(state({ seq: 1, base: legacy() }), () => 300)
    const ops = e.localChanged(local())
    expect(ops.map((o) => [o.id, o.ts]).sort()).toEqual([['n1', 100], ['r1', 100], ['t1', 100], ['t2', 100]])

    // meanwhile, someone else ticked t1 off, deleted t2 and renamed the room
    const theirs: Entity[] = [
      at(200, { id: 't1', kind: 'item', data: { text: 'Fix tap', done: true, doneAt: 200, createdAt: 1, roomId: 'r1' } }),
      at(200, { id: 't2', kind: 'item', deleted: true }),
      at(200, { id: 'r1', kind: 'room', parent: 'f1', data: { name: 'Big kitchen', color: '#fff', points: square, pos: 0, notes: 'Paint: RAL 9010' } }),
    ]
    const out = e.receive(theirs, 2, local())!
    expect(out.todos).toEqual([{ id: 't1', text: 'Fix tap', done: true, doneAt: 200, createdAt: 1, roomId: 'r1' }])
    expect(out.floors[0].rooms[0].name).toBe('Big kitchen')
    // all that is left to send is the old note's removal
    expect(e.localChanged(out)).toEqual([])
    expect(e.outbox().map((o) => o.id)).toEqual(['n1'])
  })

  it('still treats real edits as edits', () => {
    const e = new SyncEngine(state({ seq: 1, base: legacy() }), () => 300)
    const d = local()
    d.todos[0].text = 'Fix the tap'
    d.todos.pop()
    const ops = e.localChanged(d)
    expect(ops.find((o) => o.id === 't1')!.ts).toBeGreaterThanOrEqual(300)
    expect(ops.find((o) => o.id === 't2')).toMatchObject({ deleted: true })
    expect(ops.find((o) => o.id === 't2')!.ts).toBeGreaterThanOrEqual(300)
    expect(ops.find((o) => o.id === 'n1')!.ts).toBe(100)
  })
})

describe('SyncEngine', () => {
  it('uploads the whole doc on first change, then only diffs', () => {
    const e = new SyncEngine(state(), () => 100)
    expect(e.localChanged(doc())).toHaveLength(7) // home, floor, 2 rooms, 3 to-dos
    const d = doc()
    d.todos[0].done = true
    const ops = e.localChanged(d)
    expect(ops.map((o) => o.id)).toEqual(['i1'])
  })

  it('emits tombstones for deleted entities', () => {
    const e = new SyncEngine(state(), () => 100)
    e.localChanged(doc())
    const d = doc()
    d.floors[0].rooms.pop()
    expect(e.localChanged(d)).toMatchObject([{ id: 'r2', deleted: true }])
  })

  it('does not push the placeholder doc right after joining', () => {
    const e = new SyncEngine(state({ fresh: true }), () => 100)
    expect(e.localChanged(doc())).toEqual([])
  })

  it('converges two clients, last write wins per entity', () => {
    const server = new FakeServer()
    const a = new SyncEngine(state(), () => 100)
    const b = new SyncEngine(state(), () => 200)
    let da = doc()
    let db = doc()

    const ops = a.localChanged(da)
    const r = server.apply(ops)
    a.acked(r.done, r.lost, 1, da)
    db = b.receive(r.accepted, 1, db) ?? db
    expect(b.localChanged(db)).toEqual([])

    // Both edit the same item while apart; b is later.
    da = doc()
    da.todos[0].text = 'from a'
    db = structuredClone(db)
    db.todos[0].text = 'from b'
    const opsB = b.localChanged(db)
    const opsA = a.localChanged(da)
    const rb = server.apply(opsB)
    const ra = server.apply(opsA)
    expect(ra.lost).toHaveLength(1)
    expect(rb.accepted).toHaveLength(1)

    const nextA = a.acked(ra.done, ra.lost, 3, da)
    expect(nextA?.todos[0].text).toBe('from b')
  })

  it('keeps a newer pending local change over an older incoming one', () => {
    const e = new SyncEngine(state(), () => 500)
    const d = doc()
    e.localChanged(d)
    const incoming: Entity = { id: 'r1', kind: 'room', parent: 'f1', data: { name: 'Old', color: '#fff', points: square, pos: 0 }, ts: 10 }
    expect(e.receive([incoming], 1, d)).toBeNull()
    expect(e.state.pending.r1).toBeDefined()
  })

  it('applies a remote delete', () => {
    const e = new SyncEngine(state(), () => 100)
    const d = doc()
    const ops = e.localChanged(d)
    e.acked(ops.map(({ id, ts }) => ({ id, ts })), [], 1, d)
    const out = e.receive([{ id: 'r2', kind: 'room', parent: 'f1', deleted: true, ts: 999 }], 2, d)
    expect(out?.floors[0].rooms.map((r) => r.id)).toEqual(['r1'])
  })
})
