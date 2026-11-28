import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { area, fmtArea } from '../lib/geometry'
import type { Target } from '../model/doc'
import type { Floor, HomeDoc, Room, Todo } from '../model/types'
import { usePresence } from '../ui/hooks'
import { AllDoneIcon, ChevronRightIcon, PinIcon, TrashIcon } from '../ui/icons'
import { AutoTextarea, CheckCircle, Collapse, Expand, IconButton, Reveal, Swatch } from '../ui/primitives'
import { Links } from './Links'
import { groupByPlace, placeLabel, type TodoEntry } from './groups'
import { LocationPicker, PlaceChip } from './places'

/** How long a ticked-off to-do stays where it was, so it can be unticked and the list doesn't jump under the finger. */
const LINGER_MS = 1400

export interface TodoActions {
  patch: (id: string, patch: Partial<Pick<Todo, 'text' | 'notes'>>) => void
  toggle: (id: string) => void
  move: (id: string, target: Target) => void
  remove: (id: string) => void
  clearDone: (ids: string[]) => void
  patchRoom: (roomId: string, patch: Partial<Pick<Room, 'name' | 'notes'>>) => void
}

type Row =
  | { type: 'header'; key: string; title: string; detail?: string; color?: string; roomId?: string }
  | { type: 'todo'; key: string; entry: TodoEntry }

/** The to-dos of the home, or of one room: open ones grouped by place, done ones folded away below. */
export function TodoList({
  doc, entries, room, openId, onOpen, actions, onSelectRoom, onPlaceOnMap, showDone, onShowDone, onReveal,
}: {
  doc: HomeDoc
  /** Every to-do, with its place resolved. */
  entries: TodoEntry[]
  /** Only show this room's, below a card about the room itself. */
  room: { room: Room; floor: Floor } | null
  /** The to-do that is expanded for editing. */
  openId: string | null
  onOpen: (id: string | null) => void
  actions: TodoActions
  onSelectRoom: (id: string) => void
  /** Lets the user pick a spot for a to-do on the map; absent when there is no map. */
  onPlaceOnMap?: (id: string) => void
  showDone: boolean
  onShowDone: (show: boolean) => void
  /** Scrolls part of the list into view. */
  onReveal: (el: HTMLElement) => void
}) {
  const doneRef = useRef<HTMLDivElement>(null)
  // the completed ones unfold below everything else, which is usually out of view
  useEffect(() => {
    if (!showDone) return
    const t = setTimeout(() => doneRef.current && onReveal(doneRef.current), 320)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDone])
  // ticked off a moment ago: still shown among the open ones
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set())
  const timers = useRef(new Map<string, number>())
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const toggle = (todo: Todo) => {
    clearTimeout(timers.current.get(todo.id))
    const set = (on: boolean) =>
      setLingering((s) => {
        const next = new Set(s)
        if (on) next.add(todo.id)
        else next.delete(todo.id)
        return next
      })
    if (!todo.done) {
      set(true)
      timers.current.set(todo.id, window.setTimeout(() => set(false), LINGER_MS))
      // done with it: put it away
      if (todo.id === openId) onOpen(null)
    } else set(false)
    actions.toggle(todo.id)
  }

  const scope = room ? entries.filter((e) => e.place.room === room.room) : entries
  const open = scope.filter((e) => !e.todo.done || lingering.has(e.todo.id))
  const done = scope.filter((e) => e.todo.done && !lingering.has(e.todo.id)).sort((a, b) => (b.todo.doneAt ?? 0) - (a.todo.doneAt ?? 0))

  const rows: Row[] = room
    ? open.map((entry) => ({ type: 'todo', key: entry.todo.id, entry }))
    : groupByPlace(doc, open).flatMap((g): Row[] => [
        { type: 'header', key: `h:${g.key}`, title: g.title, detail: g.detail, color: g.color, roomId: g.roomId },
        ...g.entries.map((entry): Row => ({ type: 'todo', key: entry.todo.id, entry })),
      ])
  const scopeKey = room?.room.id ?? null
  const present = usePresence(rows, (r) => r.key, scopeKey)
  const presentDone = usePresence(done, (e) => e.todo.id, scopeKey)

  const row = (entry: TodoEntry, showPlace: boolean) => (
    <TodoRow
      doc={doc} entry={entry} showPlace={showPlace}
      open={entry.todo.id === openId} onOpen={onOpen}
      onToggle={() => toggle(entry.todo)} actions={actions} onPlaceOnMap={onPlaceOnMap}
    />
  )

  return (
    <div
      className="pb-3"
      // a click that lands on nothing in particular puts the open to-do away
      onClick={(e) => {
        if (openId && !(e.target as Element).closest('[data-todo], button, a, input, textarea')) onOpen(null)
      }}
    >
      {room && <RoomCard key={room.room.id} room={room.room} floor={doc.floors.length > 1 ? room.floor : undefined} actions={actions} />}

      {present.map(({ key, item, fresh, exiting }) => {
        const roomId = item.type === 'header' && item.roomId
        return (
          <Reveal key={key} fresh={fresh} exiting={exiting}>
            {item.type === 'todo' ? (
              row(item.entry, false)
            ) : (
              <GroupHeader title={item.title} detail={item.detail} color={item.color} onSelect={roomId ? () => onSelectRoom(roomId) : undefined} />
            )}
          </Reveal>
        )
      })}

      {open.length === 0 && (
        <div className="flex animate-fade-in flex-col items-center px-8 pb-6 pt-10 text-center">
          <AllDoneIcon className="h-10 w-10 text-stone-300" />
          <p className="mt-3 font-medium text-stone-700">{done.length ? 'All done' : 'Nothing to do yet'}</p>
          <p className="mt-1 max-w-64 text-sm text-stone-400">
            {room ? `Add what needs doing in ${room.room.name || 'this room'} below.` : done.length ? 'Enjoy it while it lasts.' : 'Add the first thing that needs doing around the home below.'}
          </p>
        </div>
      )}

      {presentDone.length > 0 && (
        <div ref={doneRef} className="mt-2">
          <div className="flex items-center pr-2">
            <button
              type="button" aria-expanded={showDone} onClick={() => onShowDone(!showDone)}
              className="flex h-11 flex-1 items-center gap-1.5 px-4 text-left text-[13px] font-semibold text-stone-500"
            >
              <ChevronRightIcon className={`h-3.5 w-3.5 transition-transform duration-200 ${showDone ? 'rotate-90' : ''}`} />
              Completed
              <span className="font-normal tabular-nums text-stone-400">{done.length}</span>
            </button>
            {showDone && done.length > 0 && (
              <button
                type="button" onClick={() => actions.clearDone(done.map((e) => e.todo.id))}
                className="h-8 animate-fade-in rounded-full px-3 text-[13px] font-medium text-stone-500 transition-colors hover:bg-stone-900/5"
              >
                Clear
              </button>
            )}
          </div>
          <Collapse open={showDone}>
            {presentDone.map((p) => (
              <Reveal key={p.key} fresh={p.fresh} exiting={p.exiting}>{row(p.item, !room)}</Reveal>
            ))}
          </Collapse>
        </div>
      )}
    </div>
  )
}

function GroupHeader({ title, detail, color, onSelect }: { title: string; detail?: string; color?: string; onSelect?: () => void }) {
  const content = (
    <>
      {color && <Swatch color={color} />}
      <span className="text-[13px] font-semibold text-stone-900">{title}</span>
      {detail && <span className="text-[13px] text-stone-400">{detail}</span>}
      {onSelect && <ChevronRightIcon className="-ml-1 h-3.5 w-3.5 text-stone-300 transition-colors group-hover/header:text-stone-500" />}
    </>
  )
  const cls = 'group/header flex w-full items-center gap-2 px-4 pb-0.5 pt-4 text-left'
  return onSelect ? <button type="button" onClick={onSelect} className={cls}>{content}</button> : <div className={cls}>{content}</div>
}

/** What a room is and what's worth knowing about it, at the top of its to-dos. */
function RoomCard({ room, floor, actions }: { room: Room; floor?: Floor; actions: TodoActions }) {
  return (
    <div className="mx-3 mb-1 mt-1 rounded-2xl px-3.5 pb-3 pt-2.5" style={{ background: `color-mix(in oklab, ${room.color} 24%, white)` }}>
      <div className="flex items-baseline gap-2">
        <input
          value={room.name} aria-label="Room name" enterKeyHint="done"
          onChange={(e) => actions.patchRoom(room.id, { name: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="min-w-0 flex-1 bg-transparent text-lg font-semibold tracking-tight text-stone-900 placeholder:text-stone-400 focus:outline-none"
          placeholder="Room name"
        />
        <span className="shrink-0 text-xs tabular-nums text-stone-500">
          {floor && `${floor.name} · `}{fmtArea(area(room.points))}
        </span>
      </div>
      <AutoTextarea
        value={room.notes ?? ''} onChange={(notes) => actions.patchRoom(room.id, { notes })}
        aria-label="Notes about this room"
        placeholder="Notes: paint colours, measurements, manuals…"
        className="mt-0.5 text-base leading-[22px] text-stone-700 placeholder:text-stone-500/70 sm:text-sm sm:leading-5"
      />
      <Links text={room.notes} className="mt-2" />
    </div>
  )
}

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const DAY_YEAR = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const fmtDay = (t: number) => (new Date(t).getFullYear() === new Date().getFullYear() ? DAY : DAY_YEAR).format(t)

/** One to-do. Collapsed it is a line (or two); open it becomes a card where everything about it can be edited. */
function TodoRow({
  doc, entry: { todo, place }, open, onOpen, onToggle, actions, onPlaceOnMap, showPlace,
}: {
  doc: HomeDoc
  entry: TodoEntry
  open: boolean
  onOpen: (id: string | null) => void
  onToggle: () => void
  actions: TodoActions
  onPlaceOnMap?: (id: string) => void
  /** Say where it is, for lists that aren't grouped by place. */
  showPlace: boolean
}) {
  const placeRef = useRef<HTMLButtonElement>(null)
  const [picking, setPicking] = useState(false)
  /** The title as it is being typed, while that differs from what is stored: an empty title never is. */
  const [title, setTitle] = useState<string | null>(null)
  useEffect(() => {
    if (!open) setTitle(null)
  }, [open])
  const caption = [showPlace && place.floor && placeLabel(place), todo.notes?.trim().split('\n')[0]].filter(Boolean).join(' · ')

  return (
    <div
      data-todo={todo.id}
      className={`relative mx-2 scroll-my-3 rounded-2xl transition-[background-color,box-shadow,margin] duration-300 ease-spring ${open ? 'my-1.5 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06),0_6px_20px_-4px_rgba(0,0,0,0.12)] ring-1 ring-stone-900/5' : 'pointer-fine:hover:bg-stone-900/[0.035]'}`}
    >
      <div className={`flex items-start ${open ? '' : 'cursor-pointer'}`} onClick={() => !open && onOpen(todo.id)}>
        <CheckCircle checked={todo.done} onChange={onToggle} label={todo.done ? `Not done: ${todo.text}` : `Done: ${todo.text}`} />
        <div
          className={`min-w-0 flex-1 rounded-lg pr-3 pt-[11px] transition-[padding] duration-300 ease-spring ${open ? 'pb-1' : 'pb-[11px]'}`}
          // collapsed, the text is what opens it; with a keyboard too
          {...(!open && {
            role: 'button',
            tabIndex: 0,
            'aria-expanded': false,
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              onOpen(todo.id)
            },
          })}
        >
          {open ? (
            <AutoTextarea
              singleLine value={title ?? todo.text} aria-label="To-do" placeholder={todo.text} enterKeyHint="done"
              onBlur={() => setTitle(null)}
              onChange={(text) => {
                setTitle(text.trim() ? null : text)
                if (text.trim()) actions.patch(todo.id, { text })
              }}
              onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
              className={`text-base font-medium leading-[22px] sm:text-[15px] ${todo.done ? 'text-stone-400' : 'text-stone-900'}`}
            />
          ) : (
            <p className={`break-words text-base leading-[22px] transition-colors duration-300 sm:text-[15px] ${todo.done ? 'text-stone-400 line-through decoration-stone-300' : 'text-stone-900'}`}>
              {todo.text}
            </p>
          )}
          {!open && caption && <p className="truncate text-[13px] leading-[18px] text-stone-400">{caption}</p>}
        </div>
        {!open && place.pin && (
          <span className="flex h-11 items-center pr-3.5 text-stone-300" title="Pinned on the map"><PinIcon filled className="h-4 w-4" /></span>
        )}
      </div>

      <Expand open={open}>{() => (
        <div className="pb-2 pl-10 pr-2">
          <AutoTextarea
            value={todo.notes ?? ''} onChange={(notes) => actions.patch(todo.id, { notes })}
            aria-label="Notes" placeholder="Notes"
            onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
            className="min-h-8 pr-1 text-base leading-[22px] text-stone-600 placeholder:text-stone-400 sm:text-sm sm:leading-5"
          />
          <Links text={todo.notes} className="mt-1.5" />
          <div className="mt-2 flex items-center gap-2">
            <button
              ref={placeRef} type="button" onClick={() => setPicking(true)}
              className="-ml-1 inline-flex h-8 min-w-0 items-center rounded-full bg-stone-100 px-2.5 text-[13px] font-medium text-stone-700 transition-colors hover:bg-stone-200/80"
            >
              <PlaceChip place={place} />
            </button>
            <span className="ml-auto shrink-0 text-xs text-stone-400">
              {todo.done && todo.doneAt ? `Done ${fmtDay(todo.doneAt)}` : `Added ${fmtDay(todo.createdAt)}`}
            </span>
            <IconButton label="Delete" onClick={() => actions.remove(todo.id)} className="hover:!bg-red-50 hover:text-red-600">
              <TrashIcon className="h-[18px] w-[18px]" />
            </IconButton>
          </div>
        </div>
      )}</Expand>

      {picking && (
        <LocationPicker
          anchor={placeRef.current} doc={doc} place={place}
          onPick={(target) => actions.move(todo.id, target)}
          onPickOnMap={onPlaceOnMap && (() => onPlaceOnMap(todo.id))}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}
