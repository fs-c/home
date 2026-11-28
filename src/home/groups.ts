import type { Place } from '../model/doc'
import type { HomeDoc, Todo } from '../model/types'

export interface TodoEntry {
  todo: Todo
  place: Place
}

export interface Group {
  key: string
  title: string
  /** The floor, when the home has several. */
  detail?: string
  color?: string
  /** Set for groups that are a room. */
  roomId?: string
  entries: TodoEntry[]
}

/** To-dos by where they are: first those that aren't anywhere, then floor by floor, room by room. */
export function groupByPlace(doc: HomeDoc, entries: TodoEntry[]): Group[] {
  const multi = doc.floors.length > 1
  const groups: Group[] = [{ key: 'none', title: 'General', entries: entries.filter((e) => !e.place.floor) }]
  for (const f of doc.floors) {
    const detail = multi ? f.name : undefined
    for (const r of f.rooms) {
      groups.push({ key: r.id, title: r.name || 'Unnamed room', detail, color: r.color, roomId: r.id, entries: entries.filter((e) => e.place.room === r) })
    }
    // pinned to the floor but outside every room: a landing, the garden, …
    groups.push({ key: `floor:${f.id}`, title: 'Elsewhere', detail, entries: entries.filter((e) => e.place.floor === f && !e.place.room) })
  }
  return groups.filter((g) => g.entries.length)
}

/** Where something is, in a word or two. */
export function placeLabel(place: Place): string {
  return place.room ? place.room.name || 'Unnamed room' : place.floor ? 'Elsewhere' : 'No location'
}

const LINK = /https?:\/\/[^\s<>"']+/g

/** The web addresses in a text, without the punctuation that tends to follow them in a sentence. */
export function findLinks(text: string): string[] {
  const found = (text.match(LINK) ?? []).map((u) => u.replace(/[.,;:!?)\]]+$/, ''))
  return [...new Set(found)]
}
