import { labelPoint, pointInPolygon } from '../lib/geometry'
import { uid } from './ids'
import type { Floor, HomeDoc, Pin, Room, Todo, Vec } from './types'

export const ROOM_COLORS = [
  '#93c5fd', '#86efac', '#fcd34d', '#f9a8d4', '#c4b5fd',
  '#fdba74', '#5eead4', '#fca5a5', '#bef264', '#a5b4fc',
]

export function newFloor(name: string): Floor {
  return { id: uid(), name, rooms: [] }
}

export function newDoc(): HomeDoc {
  return { version: 2, name: 'My Home', floors: [newFloor('Ground floor')], todos: [] }
}

export function nextRoomColor(floor: Floor): string {
  return ROOM_COLORS[floor.rooms.length % ROOM_COLORS.length]
}

export function nextRoomName(floor: Floor): string {
  let n = floor.rooms.length + 1
  while (floor.rooms.some((r) => r.name === `Room ${n}`)) n++
  return `Room ${n}`
}

export function updateFloor(doc: HomeDoc, floorId: string, fn: (f: Floor) => Floor): HomeDoc {
  return { ...doc, floors: doc.floors.map((f) => (f.id === floorId ? fn(f) : f)) }
}

export function updateRoom(doc: HomeDoc, roomId: string, fn: (r: Room) => Room): HomeDoc {
  return { ...doc, floors: doc.floors.map((f) => (f.rooms.some((r) => r.id === roomId) ? { ...f, rooms: f.rooms.map((r) => (r.id === roomId ? fn(r) : r)) } : f)) }
}

// ---------- to-dos ----------

/** Where a new to-do goes, or an existing one moves to. */
export type Target = { roomId: string } | { pin: Pin } | null

export function newTodo(text: string, target: Target = null): Todo {
  return { id: uid(), text, done: false, createdAt: Date.now(), ...target }
}

export function updateTodo(doc: HomeDoc, id: string, fn: (t: Todo) => Todo): HomeDoc {
  return { ...doc, todos: doc.todos.map((t) => (t.id === id ? fn(t) : t)) }
}

/** `todo` with its location replaced. */
export function moveTodo({ roomId: _r, pin: _p, ...rest }: Todo, target: Target): Todo {
  return { ...rest, ...target }
}

export function setDone(todo: Todo, done: boolean, now = Date.now()): Todo {
  const { doneAt: _, ...rest } = todo
  return done ? { ...rest, done, doneAt: now } : { ...rest, done }
}

/** Puts a to-do (back) where its creation time says it belongs. */
export function insertTodo(doc: HomeDoc, todo: Todo): HomeDoc {
  const todos = [...doc.todos.filter((t) => t.id !== todo.id), todo].sort((a, b) => a.createdAt - b.createdAt)
  return { ...doc, todos }
}

// ---------- places ----------

/** A to-do's location, resolved against the plan as it is now. All empty: it isn't anywhere in particular. */
export interface Place {
  floor?: Floor
  room?: Room
  pin?: Pin
}

export function roomAt(floor: Floor, p: Vec): Room | undefined {
  return floor.rooms.find((r) => pointInPolygon(p, r.points))
}

export function findRoom(doc: HomeDoc, roomId: string): { floor: Floor; room: Room } | undefined {
  for (const floor of doc.floors) {
    const room = floor.rooms.find((r) => r.id === roomId)
    if (room) return { floor, room }
  }
}

/** A pin on a floor that no longer exists, or a room that was removed, leaves the to-do without a place. */
export function placeOf(doc: HomeDoc, todo: Pick<Todo, 'roomId' | 'pin'>): Place {
  if (todo.pin) {
    const floor = doc.floors.find((f) => f.id === todo.pin!.floorId)
    return floor ? { floor, room: roomAt(floor, todo.pin), pin: todo.pin } : {}
  }
  return (todo.roomId && findRoom(doc, todo.roomId)) || {}
}

/**
 * Keeps to-dos where they are when the plan under them changes: pins travel with a room that is
 * moved as a whole, and the to-dos of a removed room stay behind as pins.
 *
 * `before` is the state the edit started from. A drag is many edits from the same start, each
 * replacing the last: what travels is decided by where pins were then, not by what the room
 * passes over on its way.
 */
export function carryTodos(before: HomeDoc, after: HomeDoc): HomeDoc {
  if (before.floors === after.floors) return after
  const shifts: { floorId: string; points: Vec[]; d: Vec }[] = []
  const removed = new Map<string, Pin>()
  const edited = new Set<string>()
  for (const fb of before.floors) {
    const fa = after.floors.find((f) => f.id === fb.id)
    if (fa === fb) continue
    edited.add(fb.id)
    for (const rb of fb.rooms) {
      const ra = fa?.rooms.find((r) => r.id === rb.id)
      if (ra === rb) continue
      if (!ra) {
        // without the floor there's nowhere to keep them
        if (fa) removed.set(rb.id, { floorId: fb.id, ...labelPoint(rb.points) })
        continue
      }
      const d = { x: ra.points[0].x - rb.points[0].x, y: ra.points[0].y - rb.points[0].y }
      const rigid =
        ra.points.length === rb.points.length &&
        (d.x !== 0 || d.y !== 0) &&
        ra.points.every((p, i) => Math.abs(p.x - rb.points[i].x - d.x) < 1e-9 && Math.abs(p.y - rb.points[i].y - d.y) < 1e-9)
      if (rigid) shifts.push({ floorId: fb.id, points: rb.points, d })
    }
  }
  if (!edited.size) return after
  const started = new Map(before.todos.map((t) => [t.id, t]))
  /** How many to-dos of a removed room have been turned into pins: they go around the spot rather than all onto it. */
  const dropped = new Map<string, number>()
  let changed = false
  const todos = after.todos.map((t) => {
    if (t.pin) {
      const from = started.get(t.id)?.pin ?? t.pin
      if (!edited.has(from.floorId)) return t
      const s = shifts.find((x) => x.floorId === from.floorId && pointInPolygon(from, x.points))
      const pin = s ? { ...from, x: from.x + s.d.x, y: from.y + s.d.y } : from
      if (pin.floorId === t.pin.floorId && pin.x === t.pin.x && pin.y === t.pin.y) return t
      changed = true
      return { ...t, pin }
    }
    const spot = t.roomId && removed.get(t.roomId)
    if (!spot) return t
    changed = true
    const n = dropped.get(t.roomId!) ?? 0
    dropped.set(t.roomId!, n + 1)
    const pin = n ? { ...spot, x: spot.x + 0.3 * Math.cos(n * 2.4), y: spot.y + 0.3 * Math.sin(n * 2.4) } : spot
    return moveTodo(t, { pin })
  })
  return changed ? { ...after, todos } : after
}
