import { appendNotes, convertLegacyItem, isLegacyItem } from '../model/migrate'
import type { Floor, HomeDoc, Room, Todo } from '../model/types'
import { HOME_ID, type Entity } from './protocol'

/** An entity as derived from the local doc, before it has a timestamp. */
export type Draft = Omit<Entity, 'ts'>

type FloorData = { name: string; pos: number }
type RoomData = Omit<Room, 'id'> & { pos: number }
type TodoData = Omit<Todo, 'id'>

/** Splits the doc into independently mergeable pieces. Plan images/backdrops are device-local for now. */
export function flatten(doc: HomeDoc): Map<string, Draft> {
  const out = new Map<string, Draft>()
  out.set(HOME_ID, { id: HOME_ID, kind: 'home', data: { name: doc.name } })
  doc.floors.forEach((f, pos) => {
    out.set(f.id, { id: f.id, kind: 'floor', data: { name: f.name, pos } satisfies FloorData })
    f.rooms.forEach(({ id, ...room }, pos) => {
      out.set(id, { id, kind: 'room', parent: f.id, data: { ...room, pos } satisfies RoomData })
    })
  })
  // to-dos say where they are themselves (`roomId` / `pin`), so they have no parent
  for (const { id, ...todo } of doc.todos) out.set(id, { id, kind: 'item', data: todo satisfies TodoData })
  return out
}

/**
 * Inverse of `flatten`. Rooms of deleted floors are dropped. `local` supplies device-local fields.
 *
 * Homes shared before to-dos could be placed anywhere still hold items in the first format, as
 * children of a room. Those are converted here; the caller's next `localChanged` then writes the
 * converted form back, which is how a shared home migrates.
 */
export function build(entities: Iterable<Entity>, local: HomeDoc): HomeDoc {
  const live = [...entities].filter((e) => !e.deleted && e.data !== undefined)
  const home = live.find((e) => e.kind === 'home')?.data as { name: string } | undefined
  const byPos = (a: { pos: number }, b: { pos: number }) => a.pos - b.pos
  const roomIds = new Set(live.filter((e) => e.kind === 'room').map((e) => e.id))

  const todos: Todo[] = []
  const legacyNotes = new Map<string, string[]>()
  const items = live.filter((e) => e.kind === 'item').map((e) => ({ e, d: e.data as object }))
  for (const { e, d } of items) {
    if (!isLegacyItem(d)) todos.push({ ...(d as TodoData), id: e.id })
    else if (e.parent && roomIds.has(e.parent)) {
      const c = convertLegacyItem(d, e.parent)
      if ('todo' in c) todos.push({ ...c.todo, id: e.id })
      else legacyNotes.set(e.parent, [...(legacyNotes.get(e.parent) ?? []), c.note])
    }
  }
  todos.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))

  const floors: Floor[] = live
    .filter((e) => e.kind === 'floor')
    .map((e) => ({ e, d: e.data as FloorData }))
    .sort((a, b) => byPos(a.d, b.d))
    .map(({ e, d }) => {
      const backdrop = local.floors.find((f) => f.id === e.id)?.backdrop
      const rooms: Room[] = live
        .filter((r) => r.kind === 'room' && r.parent === e.id)
        .map((r) => ({ r, d: r.data as RoomData & { items?: unknown } }))
        .sort((a, b) => byPos(a.d, b.d))
        .map(({ r, d: { pos: _, items: _i, ...room } }) => {
          const notes = appendNotes(room.notes, legacyNotes.get(r.id) ?? [])
          return { ...room, ...(notes && { notes }), id: r.id }
        })
      return { id: e.id, name: d.name, ...(backdrop && { backdrop }), rooms }
    })

  return floors.length
    ? { version: 2, name: home?.name ?? local.name, floors, todos }
    : { version: 2, name: home?.name ?? local.name, floors: local.floors, todos: items.length ? todos : local.todos }
}
