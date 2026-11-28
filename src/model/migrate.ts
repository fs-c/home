import type { Floor, HomeDoc, Room, Todo } from './types'

/** An item of the first document format, where everything lived inside a room. */
export interface LegacyItem {
  kind: 'note' | 'todo' | 'link'
  text: string
  url?: string
  done?: boolean
  createdAt: number
}

/** Whether stored item data is in the first format (which had kinds; now everything is a to-do). */
export const isLegacyItem = (data: object): data is LegacyItem => 'kind' in data

/** What a legacy item turns into: TODOs stay, notes and links become lines of their room's notes. */
export function convertLegacyItem(item: LegacyItem, roomId: string): { todo: Omit<Todo, 'id'> } | { note: string } {
  if (item.kind === 'todo') return { todo: { text: item.text, done: !!item.done, createdAt: item.createdAt, roomId } }
  if (item.kind === 'link' && item.url) return { note: item.text && item.text !== item.url ? `${item.text}: ${item.url}` : item.url }
  return { note: item.text }
}

/** Adds lines to a room's notes, skipping ones it already has (so converting twice is harmless). */
export function appendNotes(notes: string | undefined, lines: string[]): string | undefined {
  const have = new Set((notes ?? '').split('\n'))
  const add = lines.filter((l) => l && !have.has(l))
  return [notes, ...add].filter(Boolean).join('\n') || undefined
}

type LegacyRoom = Room & { items?: (LegacyItem & { id: string })[] }
interface LegacyDoc {
  version: 1
  name: string
  floors: (Omit<Floor, 'rooms'> & { rooms: LegacyRoom[] })[]
}

/** Brings a stored or imported document up to the current format. Returns null if it isn't one. */
export function migrate(raw: unknown): HomeDoc | null {
  const doc = raw as HomeDoc | LegacyDoc | null
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.floors) || !doc.floors.length) return null
  if (doc.version === 2) return { ...doc, todos: Array.isArray(doc.todos) ? doc.todos : [] }

  const todos: Todo[] = []
  const floors = doc.floors.map((f) => ({
    ...f,
    rooms: (f.rooms ?? []).map(({ items = [], ...room }): Room => {
      const lines: string[] = []
      for (const { id, ...item } of [...items].sort((a, b) => a.createdAt - b.createdAt)) {
        const c = convertLegacyItem(item, room.id)
        if ('todo' in c) todos.push({ ...c.todo, id })
        else lines.push(c.note)
      }
      const notes = appendNotes(room.notes, lines)
      return notes ? { ...room, notes } : room
    }),
  }))
  todos.sort((a, b) => a.createdAt - b.createdAt)
  return { version: 2, name: doc.name ?? 'My Home', floors, todos }
}
