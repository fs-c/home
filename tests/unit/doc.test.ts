import { describe, expect, it } from 'vitest'
import { carryTodos, insertTodo, moveTodo, placeOf, setDone } from '../../src/model/doc'
import { migrate } from '../../src/model/migrate'
import type { HomeDoc, Vec } from '../../src/model/types'

const rect = (x0: number, y0: number, x1: number, y1: number): Vec[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]

const doc = (): HomeDoc => ({
  version: 2,
  name: 'Home',
  floors: [
    { id: 'f1', name: 'Ground', rooms: [
      { id: 'kitchen', name: 'Kitchen', color: '#fff', points: rect(0, 0, 4, 3) },
      { id: 'hall', name: 'Hall', color: '#000', points: rect(4, 0, 6, 3) },
    ] },
    { id: 'f2', name: 'Upstairs', rooms: [] },
  ],
  todos: [
    { id: 'room', text: 'In the kitchen', done: false, createdAt: 1, roomId: 'kitchen' },
    { id: 'pin', text: 'By the kitchen window', done: false, createdAt: 2, pin: { floorId: 'f1', x: 1, y: 1 } },
    { id: 'garden', text: 'Outside every room', done: false, createdAt: 3, pin: { floorId: 'f1', x: 20, y: 20 } },
    { id: 'none', text: 'Anywhere', done: false, createdAt: 4 },
  ],
})

describe('placeOf', () => {
  it('resolves rooms, pins (by where they are) and nothing', () => {
    const d = doc()
    const [room, pin, garden, none] = d.todos.map((t) => placeOf(d, t))
    expect([room.floor?.id, room.room?.id, room.pin]).toEqual(['f1', 'kitchen', undefined])
    expect([pin.floor?.id, pin.room?.id, pin.pin]).toEqual(['f1', 'kitchen', d.todos[1].pin])
    expect([garden.floor?.id, garden.room]).toEqual(['f1', undefined])
    expect(none).toEqual({})
  })

  it('treats a removed room or floor as no place', () => {
    const d = doc()
    expect(placeOf(d, { roomId: 'gone' })).toEqual({})
    expect(placeOf(d, { pin: { floorId: 'gone', x: 0, y: 0 } })).toEqual({})
  })
})

describe('to-do helpers', () => {
  it('moving replaces the location, whatever it was', () => {
    const [room, pin] = doc().todos
    expect(moveTodo(room, { pin: pin.pin! })).toEqual({ id: 'room', text: room.text, done: false, createdAt: 1, pin: pin.pin })
    expect('roomId' in moveTodo(room, null)).toBe(false)
    expect(moveTodo(pin, { roomId: 'hall' })).toEqual({ id: 'pin', text: pin.text, done: false, createdAt: 2, roomId: 'hall' })
  })

  it('remembers when something was done, and forgets when it is reopened', () => {
    const [t] = doc().todos
    const done = setDone(t, true, 99)
    expect(done).toMatchObject({ done: true, doneAt: 99 })
    expect(setDone(done, false)).toEqual(t)
  })

  it('puts a restored to-do back in creation order', () => {
    const d = doc()
    const without = { ...d, todos: d.todos.filter((t) => t.id !== 'pin') }
    expect(insertTodo(without, d.todos[1]).todos.map((t) => t.id)).toEqual(['room', 'pin', 'garden', 'none'])
  })
})

describe('carryTodos', () => {
  it('moves pins along with a room that is moved as a whole', () => {
    const before = doc()
    const after = structuredClone(before)
    after.floors[0].rooms[0].points = rect(10, 5, 14, 8)
    const out = carryTodos(before, after)
    expect(out.todos[1].pin).toEqual({ floorId: 'f1', x: 11, y: 6 })
    expect(out.todos[2].pin).toEqual(before.todos[2].pin)
  })

  it('measures a drag from where it began, so a room does not sweep up pins it passes over', () => {
    const start = doc()
    start.todos.push({ id: 'hall', text: 'In the hall', done: false, createdAt: 5, pin: { floorId: 'f1', x: 5, y: 1 } })
    let cur = start
    // the kitchen (x 0–4) is dragged 10 m to the right, straight through the hall, one metre at a time
    for (let dx = 1; dx <= 10; dx++) {
      const next = structuredClone(cur)
      next.floors[0].rooms[0].points = rect(dx, 0, 4 + dx, 3)
      cur = carryTodos(start, next)
    }
    expect(cur.todos.find((t) => t.id === 'pin')!.pin).toEqual({ floorId: 'f1', x: 11, y: 1 })
    expect(cur.todos.find((t) => t.id === 'hall')!.pin).toEqual({ floorId: 'f1', x: 5, y: 1 })
    // and back again: everything is where it was
    const back = structuredClone(cur)
    back.floors[0].rooms[0].points = rect(0, 0, 4, 3)
    expect(carryTodos(start, back).todos).toEqual(start.todos)
  })

  it('leaves pins where they are when a room only changes shape', () => {
    const before = doc()
    const after = structuredClone(before)
    after.floors[0].rooms[0].points = rect(0, 0, 5, 3)
    expect(carryTodos(before, after)).toBe(after)
  })

  it('turns the to-dos of a removed room into pins where it was', () => {
    const before = doc()
    const after = structuredClone(before)
    after.floors[0].rooms.shift()
    const out = carryTodos(before, after)
    expect(out.todos[0]).toEqual({ id: 'room', text: 'In the kitchen', done: false, createdAt: 1, pin: { floorId: 'f1', x: 2, y: 1.5 } })
  })

  it('spreads several to-dos of a removed room out, so each pin can be reached', () => {
    const before = doc()
    before.todos.push({ id: 'room2', text: 'Also in the kitchen', done: false, createdAt: 6, roomId: 'kitchen' })
    const after = structuredClone(before)
    after.floors[0].rooms.shift()
    const [a, b] = carryTodos(before, after).todos.filter((t) => t.id.startsWith('room')).map((t) => t.pin!)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(0.3)
  })

  it('does nothing when the plan is untouched', () => {
    const before = doc()
    const after = { ...before, name: 'Renamed' }
    expect(carryTodos(before, after)).toBe(after)
  })
})

describe('migrate', () => {
  const v1 = {
    version: 1,
    name: 'Old',
    floors: [{
      id: 'f1', name: 'Ground',
      rooms: [{
        id: 'r1', name: 'Kitchen', color: '#fff', points: rect(0, 0, 1, 1),
        items: [
          { id: 'a', kind: 'todo', text: 'Fix tap', createdAt: 5 },
          { id: 'b', kind: 'note', text: 'Paint: RAL 9010', createdAt: 1 },
          { id: 'c', kind: 'link', text: 'https://example.com', url: 'https://example.com', createdAt: 2 },
          { id: 'd', kind: 'todo', text: 'Descale kettle', done: true, createdAt: 3 },
        ],
      }],
    }],
  }

  it('lifts TODOs out of their rooms and folds notes and links into the room notes', () => {
    const out = migrate(v1)!
    expect(out.version).toBe(2)
    expect(out.todos).toEqual([
      { id: 'd', text: 'Descale kettle', done: true, createdAt: 3, roomId: 'r1' },
      { id: 'a', text: 'Fix tap', done: false, createdAt: 5, roomId: 'r1' },
    ])
    expect(out.floors[0].rooms[0]).toEqual({ id: 'r1', name: 'Kitchen', color: '#fff', points: rect(0, 0, 1, 1), notes: 'Paint: RAL 9010\nhttps://example.com' })
  })

  it('passes current documents through and rejects anything else', () => {
    expect(migrate(doc())).toEqual(doc())
    expect(migrate({ version: 2, name: 'x', floors: [{ id: 'f', name: 'F', rooms: [] }] })?.todos).toEqual([])
    expect(migrate(null)).toBeNull()
    expect(migrate({ floors: [] })).toBeNull()
  })
})
