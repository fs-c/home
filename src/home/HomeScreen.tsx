import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isTyping } from '../lib/dom'
import { MapSettingsPanel } from '../map/MapSettingsPanel'
import type { MapHit, MapPin } from '../map/MapEngine'
import { PlanMap3D } from '../map/PlanMap3D'
import type { ScrollProgress } from '../map/scrollProgress'
import { useMapSettings } from '../map/settings'
import { findRoom, placeOf, type Target } from '../model/doc'
import type { Floor, HomeDoc, Vec } from '../model/types'
import type { SyncStatus } from '../sync/useSync'
import { useEscape, useMediaQuery } from '../ui/hooks'
import { ChevronDownIcon, CloseIcon, LayersIcon, MoreIcon, PeopleIcon, PinPlusIcon, PlanImageIcon, RulerIcon, SlidersIcon } from '../ui/icons'
import { MenuList, Popover, type MenuEntry } from '../ui/overlay'
import { Button, IconButton, MapButton, MapControls } from '../ui/primitives'
import { Composer } from './Composer'
import type { TodoEntry } from './groups'
import { revealIn } from './reveal'
import { RoomChips } from './RoomChips'
import { SheetStage, type StageHandle } from './SheetStage'
import { TodoList, type TodoActions } from './TodoList'

/** The progress of a map that is always fully shown (the side-by-side layout). */
const fullyScrolled: ScrollProgress = { value: 1, heightAt: () => undefined, subscribe: () => () => {} }

const SYNC_DOT: Partial<Record<SyncStatus, string>> = {
  online: 'bg-emerald-500',
  connecting: 'bg-amber-400',
  offline: 'bg-amber-400',
  denied: 'bg-red-500',
  outdated: 'bg-red-500',
}

export interface HomeActions extends TodoActions {
  /** Returns the new to-do's id. */
  add: (text: string, target: Target) => string
}

/** The everyday view: the home's to-dos, with the plan as a map of where they are. */
export function HomeScreen({
  doc, floor, imageUrl, roomId, onSelectRoom, onSelectFloor, actions, onEditPlan, onShare, syncStatus, menu,
}: {
  doc: HomeDoc
  /** The floor the map shows. */
  floor: Floor
  imageUrl?: string
  /** The room the list is narrowed down to. */
  roomId: string | null
  onSelectRoom: (id: string | null) => void
  onSelectFloor: (id: string) => void
  actions: HomeActions
  onEditPlan: () => void
  onShare: () => void
  syncStatus: SyncStatus
  /** What the menu offers beyond the plan and the map: things about the home as a whole. */
  menu: MenuEntry[]
}) {
  // list and map side by side: on big screens, and on phones held sideways, which are too low to stack them
  const wide = useMediaQuery('(min-width: 860px), (min-width: 600px) and (max-height: 500px)')
  const tall = useMediaQuery('(min-height: 600px)')
  const [mapSettings, setMapSettings] = useMapSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showPlan, setShowPlan] = useState(false)
  const [showDone, setShowDone] = useState(false)
  /** The to-do that is expanded in the list (and picked out on the map). */
  const [openId, setOpenId] = useState<string | null>(null)
  /** Where the composer's next to-do goes; undefined: into the room the list is narrowed down to, if any. */
  const [draft, setDraft] = useState<Target | undefined>(undefined)
  /** Waiting for a tap on the map: a spot for a new to-do, or for the one with this id. */
  const [placing, setPlacing] = useState<{ todoId: string | null } | null>(null)
  const stage = useRef<StageHandle>(null)
  const listScroller = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLInputElement>(null)

  const entries: TodoEntry[] = useMemo(() => doc.todos.map((todo) => ({ todo, place: placeOf(doc, todo) })), [doc])
  const openCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const { todo, place } of entries) if (!todo.done && place.room) counts[place.room.id] = (counts[place.room.id] ?? 0) + 1
    return counts
  }, [entries])
  const totalOpen = entries.filter((e) => !e.todo.done).length
  const selected = (roomId && findRoom(doc, roomId)) || null
  const hasRooms = floor.rooms.length > 0
  const anyRooms = doc.floors.some((f) => f.rooms.length)
  const firstRun = !anyRooms

  const target: Target = draft !== undefined ? draft : selected ? { roomId: selected.room.id } : null
  const targetPlace = placeOf(doc, target ?? {})

  // the open to-do can disappear from under us (deleted here, or by someone else)
  useEffect(() => {
    if (openId && !doc.todos.some((t) => t.id === openId)) setOpenId(null)
    if (placing?.todoId && !doc.todos.some((t) => t.id === placing.todoId)) setPlacing(null)
  }, [doc.todos, openId, placing])
  useEffect(() => {
    if (!hasRooms) setPlacing(null)
  }, [hasRooms])

  const reveal = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-todo="${CSS.escape(id)}"]`)
    if (!el) return
    if (wide) revealIn(listScroller.current!, el)
    else stage.current?.reveal(el)
  }
  // once the to-do has finished expanding, make sure all of it can be seen
  useEffect(() => {
    if (!openId) return
    const t = setTimeout(() => reveal(openId), 320)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  const selectRoom = (id: string | null) => {
    const found = id ? findRoom(doc, id) : undefined
    if (found && found.floor !== floor) onSelectFloor(found.floor.id)
    onSelectRoom(found ? id : null)
    // the composer follows the list again
    setDraft(undefined)
  }

  const selectFloor = (id: string) => {
    onSelectFloor(id)
    if (selected && selected.floor.id !== id) onSelectRoom(null)
    setPlacing(null)
  }

  const openTodo = (id: string | null) => {
    setOpenId(id)
    const place = entries.find((e) => e.todo.id === id)?.place
    if (place?.pin && place.floor && place.floor !== floor) onSelectFloor(place.floor.id)
  }

  /** A pin was tapped: show its to-do, wherever in the list it is. */
  const openFromMap = (id: string) => {
    const entry = entries.find((e) => e.todo.id === id)
    if (!entry) return
    if (selected && entry.place.room !== selected.room) onSelectRoom(null)
    if (entry.todo.done) setShowDone(true)
    setOpenId(id)
    requestAnimationFrame(() => reveal(id))
  }

  const startPlacing = (todoId: string | null) => {
    setPlacing({ todoId })
    const pin = todoId ? entries.find((e) => e.todo.id === todoId)?.place : undefined
    if (pin?.pin && pin.floor && pin.floor !== floor) onSelectFloor(pin.floor.id)
    stage.current?.showMap()
  }

  const placeAt = (pos: Vec) => {
    // to the millimetre: more would only bloat what is stored and synced
    const mm = (v: number) => Math.round(v * 1000) / 1000
    const pin = { floorId: floor.id, x: mm(pos.x), y: mm(pos.y) }
    if (placing?.todoId) {
      actions.move(placing.todoId, { pin })
      setOpenId(placing.todoId)
    } else {
      setOpenId(null)
      setDraft({ pin })
      composer.current?.focus({ preventScroll: true })
    }
    setPlacing(null)
  }

  const onTap = (hit: MapHit) => {
    if (!placing) selectRoom(hit.roomId)
    else if (hit.pos) placeAt(hit.pos)
  }

  const add = (text: string) => {
    const id = actions.add(text, target)
    // a pin is for one to-do; a room stays, for adding several to it
    if (target && 'pin' in target) setDraft(undefined)
    // what was just added should be there to see, also when it went somewhere else than the room shown
    if (selected && targetPlace.room !== selected.room) onSelectRoom(null)
    requestAnimationFrame(() => reveal(id))
  }

  useEscape(() => (placing ? setPlacing(null) : setOpenId(null)), !!placing || !!openId)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[aria-modal]')) return
      if (e.key === 'n' || e.key === '/') {
        e.preventDefault()
        composer.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const pins: MapPin[] = []
  for (const { todo, place } of entries) {
    if (!place.pin || place.floor !== floor || (todo.done && todo.id !== openId)) continue
    pins.push({ id: todo.id, x: place.pin.x, y: place.pin.y, title: todo.text, selected: todo.id === openId, done: todo.done })
  }
  if (target && 'pin' in target && target.pin.floorId === floor.id) {
    pins.push({ id: 'draft', x: target.pin.x, y: target.pin.y, title: 'New to-do', draft: true })
  }
  const openPin = entries.find((e) => e.todo.id === openId)?.place.pin
  const showsPlan = !!floor.backdrop && !!imageUrl

  const map = (scroll: ScrollProgress) =>
    hasRooms ? (
      <div className="relative h-full">
        <PlanMap3D
          floor={floor}
          imageUrl={imageUrl}
          showBackdrop={showPlan}
          selectedId={selected?.floor === floor ? roomId : null}
          openCounts={openCounts}
          pins={pins}
          settings={mapSettings}
          scroll={scroll}
          onTap={onTap}
          onLongPress={(hit) => hit.pos && placeAt(hit.pos)}
          onPin={openFromMap}
          cursor={placing ? 'crosshair' : ''}
          leftControls={showsPlan ? 2 : 1}
          reveal={openPin?.floorId === floor.id ? openPin : null}
        />
        <FadeAway scroll={scroll} className="absolute bottom-3 left-3">
          <MapControls>
            <MapButton
              label="Add a to-do at a spot on the map" pressed={placing?.todoId === null}
              onClick={() => (placing ? setPlacing(null) : startPlacing(null))}
            >
              <PinPlusIcon />
            </MapButton>
            {showsPlan && (
              <MapButton label={showPlan ? 'Hide original plan' : 'Show original plan'} pressed={showPlan} onClick={() => setShowPlan(!showPlan)}>
                <PlanImageIcon />
              </MapButton>
            )}
          </MapControls>
        </FadeAway>
        {placing && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
            <div className="pointer-events-auto flex h-10 animate-rise-in items-center gap-1 rounded-full bg-stone-900/90 pl-4 pr-1 text-sm font-medium text-white shadow-lg backdrop-blur">
              Tap where it is
              <button
                type="button" aria-label="Cancel" onClick={() => setPlacing(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/15 hover:text-white"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    ) : (
      <PlanTeaser firstRun={firstRun} floor={floor} onEditPlan={onEditPlan} />
    )

  const bar = (glass: boolean) => (
    <TopBar
      doc={doc} floor={floor} onSelectFloor={selectFloor} glass={glass} onShare={onShare} syncStatus={syncStatus}
      menu={[
        { label: 'Edit floor plan', icon: <RulerIcon />, onClick: onEditPlan },
        ...(anyRooms ? [{ label: 'Map appearance', icon: <SlidersIcon />, onClick: () => setSettingsOpen(true) }] : []),
        'divider',
        ...menu,
      ]}
    />
  )
  const chips = anyRooms && <RoomChips doc={doc} openCounts={openCounts} total={totalOpen} selectedId={selected ? roomId : null} onSelect={selectRoom} wrap={wide && tall} />
  const list = (
    <TodoList
      doc={doc} entries={entries} room={selected}
      openId={openId} onOpen={openTodo}
      actions={actions} onSelectRoom={selectRoom}
      onPlaceOnMap={hasRooms ? startPlacing : undefined}
      showDone={showDone} onShowDone={setShowDone}
      onReveal={(el) => (wide ? revealIn(listScroller.current!, el) : stage.current?.reveal(el))}
    />
  )
  const composerBar = (
    <Composer
      doc={doc} place={targetPlace} inputRef={composer}
      onTarget={setDraft} onPickOnMap={hasRooms ? () => startPlacing(null) : undefined}
      onAdd={add}
    />
  )

  return (
    <>
      {wide ? (
        <div className="flex h-(--app-h) bg-map">
          <aside className="relative z-10 my-3 ml-3 flex w-[min(26rem,44vw)] shrink-0 flex-col overflow-hidden rounded-[26px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_12px_40px_-12px_rgba(0,0,0,0.25)]">
            {bar(false)}
            {chips}
            <div ref={listScroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{list}</div>
            {composerBar}
          </aside>
          <main className="relative min-w-0 flex-1">{map(fullyScrolled)}</main>
        </div>
      ) : (
        <div className="flex h-(--app-h) flex-col overflow-hidden bg-map">
          {bar(true)}
          <SheetStage
            ref={stage} map={map} header={chips} resetKey={roomId}
            // without a plan there's only an invitation to add one, which needn't stay in view
            mapShare={hasRooms ? 0.48 : 0.36} mapMin={hasRooms ? 132 : 0}
          >
            {list}
          </SheetStage>
          {composerBar}
        </div>
      )}
      {settingsOpen && <MapSettingsPanel settings={mapSettings} onChange={setMapSettings} onClose={() => setSettingsOpen(false)} />}
    </>
  )
}

function TopBar({
  doc, floor, onSelectFloor, glass, onShare, syncStatus, menu,
}: {
  doc: HomeDoc
  floor: Floor
  onSelectFloor: (id: string) => void
  /** On the map backdrop (phones) rather than on white. */
  glass: boolean
  onShare: () => void
  syncStatus: SyncStatus
  menu: MenuEntry[]
}) {
  const [open, setOpen] = useState<'menu' | 'floors' | null>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const floorRef = useRef<HTMLButtonElement>(null)
  const dot = SYNC_DOT[syncStatus]
  return (
    // above the map, whose pins may reach up into it
    <header className={`relative z-10 flex shrink-0 items-center gap-2 pr-3 ${glass ? 'pb-2 pl-4 pt-safe' : 'pb-2 pl-5 pt-3.5'}`}>
      <h1 className="min-w-0 truncate text-[19px] font-semibold tracking-tight text-stone-900">{doc.name}</h1>
      {doc.floors.length > 1 && (
        <button
          ref={floorRef} type="button" onClick={() => setOpen('floors')} aria-label={`Floor: ${floor.name}`}
          className={`flex h-8 max-w-28 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-2 text-[13px] font-medium text-stone-700 transition-colors ${glass ? 'bg-white/60 shadow-sm ring-1 ring-stone-900/5 backdrop-blur hover:bg-white/90' : 'bg-stone-100 hover:bg-stone-200/80'}`}
        >
          <LayersIcon className="h-4 w-4 text-stone-500" />
          <span className="truncate">{floor.name}</span>
          <ChevronDownIcon className="h-3.5 w-3.5 text-stone-400" />
        </button>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <IconButton label={syncStatus === 'off' ? 'Share this home' : 'Sharing'} glass={glass} onClick={onShare}>
          <PeopleIcon />
          {dot && <span className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white ${dot}`} />}
        </IconButton>
        <IconButton ref={menuRef} label="Menu" glass={glass} onClick={() => setOpen('menu')}>
          <MoreIcon />
        </IconButton>
      </div>
      {open === 'menu' && (
        <Popover anchor={menuRef.current} align="end" onClose={() => setOpen(null)}>
          <MenuList entries={menu} />
        </Popover>
      )}
      {open === 'floors' && (
        <Popover anchor={floorRef.current} onClose={() => setOpen(null)} title="Floor">
          <MenuList entries={doc.floors.map((f) => ({ label: f.name, checked: f === floor, onClick: () => onSelectFloor(f.id) }))} />
        </Popover>
      )}
    </header>
  )
}

/** Map controls that make way as the sheet is pulled over the map, when the strip that's left is the wrong place for buttons. */
function FadeAway({ scroll, className, children }: { scroll: ScrollProgress; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const apply = () => {
      const el = ref.current!
      const collapses = scroll.heightAt(0) !== undefined
      const opacity = collapses ? Math.max(0, 1 - scroll.value * 2.5) : 1
      el.style.opacity = String(opacity)
      el.style.visibility = opacity ? 'visible' : 'hidden'
    }
    apply()
    return scroll.subscribe(apply)
  }, [scroll])
  return <div ref={ref} className={className}>{children}</div>
}

/** Stands in for the map while there is no plan: the list works without one, so this only invites. */
function PlanTeaser({ firstRun, floor, onEditPlan }: { firstRun: boolean; floor: Floor; onEditPlan: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center overflow-hidden px-6 pb-3 text-center">
      <svg viewBox="0 0 120 72" className="h-14 shrink-0 text-stone-400 sm:h-24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M14 10h58v24h34v28H14Z" fill="white" fillOpacity={0.6} />
        <path d="M48 10v22M48 44v18M14 38h20M72 34v10M72 54v8" />
        <path d="M88 4c-5.500 0-9.500 4-9.500 9.300C78.500 20.500 88 28 88 28s9.500-7.500 9.500-14.700C97.500 8 93.500 4 88 4Z" className="fill-stone-800 stroke-white" />
        <circle cx="88" cy="13.500" r="3" className="fill-white stroke-none" />
      </svg>
      <h2 className="mt-3 font-semibold text-stone-800">{firstRun ? 'Add your floor plan' : `No rooms on ${floor.name} yet`}</h2>
      <p className="mt-0.5 max-w-72 text-sm text-stone-500">
        {firstRun ? 'Trace your rooms once, then pin to-dos to the exact spot they belong.' : 'Trace the rooms of this floor to place to-dos on it.'}
      </p>
      <Button variant="primary" className="mt-3 shrink-0" onClick={onEditPlan}>{firstRun ? 'Set up floor plan' : 'Trace this floor'}</Button>
    </div>
  )
}
