import { describe, expect, it } from 'vitest'
import { findLinks, groupByPlace, placeLabel, type TodoEntry } from '../../src/home/groups'
import { placeOf } from '../../src/model/doc'
import type { HomeDoc, Todo, Vec } from '../../src/model/types'

const rect = (x0: number, y0: number, x1: number, y1: number): Vec[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
const todo = (id: string, where: Partial<Todo> = {}): Todo => ({ id, text: id, done: false, createdAt: 1, ...where })

const doc: HomeDoc = {
  version: 2,
  name: 'Home',
  floors: [
    { id: 'f1', name: 'Ground', rooms: [
      { id: 'kitchen', name: 'Kitchen', color: '#0f0', points: rect(0, 0, 4, 3) },
      { id: 'hall', name: 'Hall', color: '#ff0', points: rect(4, 0, 6, 3) },
    ] },
    { id: 'f2', name: 'Upstairs', rooms: [{ id: 'bed', name: 'Bedroom', color: '#f0f', points: rect(0, 0, 4, 3) }] },
  ],
  todos: [
    todo('upstairs', { roomId: 'bed' }),
    todo('garden', { pin: { floorId: 'f1', x: 20, y: 20 } }),
    todo('anywhere'),
    todo('by the window', { pin: { floorId: 'f1', x: 1, y: 1 } }),
    todo('kitchen', { roomId: 'kitchen' }),
    todo('orphan', { roomId: 'removed' }),
  ],
}
const entries: TodoEntry[] = doc.todos.map((t) => ({ todo: t, place: placeOf(doc, t) }))

describe('groupByPlace', () => {
  it('lists what is nowhere first, then each floor room by room, skipping empty groups', () => {
    const groups = groupByPlace(doc, entries)
    expect(groups.map((g) => [g.title, g.detail, g.entries.map((e) => e.todo.id)])).toEqual([
      ['General', undefined, ['anywhere', 'orphan']],
      ['Kitchen', 'Ground', ['by the window', 'kitchen']],
      ['Elsewhere', 'Ground', ['garden']],
      ['Bedroom', 'Upstairs', ['upstairs']],
    ])
    expect(groups.map((g) => g.roomId)).toEqual([undefined, 'kitchen', undefined, 'bed'])
  })

  it('only names the floor when there are several', () => {
    const single = { ...doc, floors: doc.floors.slice(0, 1) }
    const groups = groupByPlace(single, single.todos.map((t) => ({ todo: t, place: placeOf(single, t) })))
    expect(groups.every((g) => g.detail === undefined)).toBe(true)
  })
})

describe('placeLabel', () => {
  it('names the room, or says that there is none', () => {
    expect(entries.map((e) => placeLabel(e.place))).toEqual(['Bedroom', 'Elsewhere', 'No location', 'Kitchen', 'Kitchen', 'No location'])
  })
})

describe('findLinks', () => {
  it('finds web addresses and leaves sentence punctuation behind', () => {
    expect(findLinks('Manual: https://example.com/m.pdf, see also (http://example.org/a?b=1).\nhttps://example.com/m.pdf')).toEqual([
      'https://example.com/m.pdf',
      'http://example.org/a?b=1',
    ])
  })

  it('ignores everything that is not http(s)', () => {
    expect(findLinks('javascript:alert(1) ftp://x.y www.example.com')).toEqual([])
  })
})
