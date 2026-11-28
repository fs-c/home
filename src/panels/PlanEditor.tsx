import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { PlanCanvas, type Tool } from '../editor/PlanCanvas'
import type { SnapSettings } from '../editor/snapping'
import { isTyping } from '../lib/dom'
import { add, area, dist, fmtArea, mul, rotate, sub } from '../lib/geometry'
import { loadPlanFile } from '../lib/loadPlanFile'
import { carryTodos, newFloor, ROOM_COLORS, updateFloor, updateRoom } from '../model/doc'
import { uid } from '../model/ids'
import { putImage } from '../model/persistence'
import type { Backdrop, Floor, HomeDoc, Room, Vec } from '../model/types'
import type { useHistory } from '../model/useHistory'
import { CalibrateDialog, straightenAngle } from './CalibrateDialog'
import { PlanSettings } from './PlanSettings'
import { ToolHint, Toolbar, TOOLS } from './Toolbar'
import { CloseIcon, TrashIcon } from '../ui/icons'
import { ConfirmDialog, Sheet } from '../ui/overlay'
import { Button, FloorTabs, IconButton, inputClass } from '../ui/primitives'

/** Full-screen floor plan editor: mostly used once while setting up, then for small fixes. */
export function PlanEditor({
  doc, floor, history, imageUrl, registerImage, selectedId, onSelect, onSelectFloor, onMessage, onDone,
}: {
  doc: HomeDoc
  floor: Floor
  history: ReturnType<typeof useHistory<HomeDoc>>
  imageUrl?: string
  registerImage: (id: string, blob: Blob) => void
  selectedId: string | null
  onSelect: (id: string | null) => void
  onSelectFloor: (id: string) => void
  onMessage: (msg: string) => void
  onDone: () => void
}) {
  const bd = floor.backdrop
  const [tool, setTool] = useState<Tool>(() => (floor.rooms.length ? 'select' : bd && !bd.calibrated ? 'calibrate' : 'polygon'))
  const [snap, setSnap] = useState<SnapSettings>({ enabled: true, angles: true })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [drawWithoutPlan, setDrawWithoutPlan] = useState(false)
  const [calibration, setCalibration] = useState<[Vec, Vec] | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [fitRequest, setFitRequest] = useState<{ n: number; focus?: Vec[] }>({ n: 0 })
  const refit = (focus?: Vec[]) => setFitRequest((r) => ({ n: r.n + 1, focus }))
  const fileRef = useRef<HTMLInputElement>(null)

  const selected = floor.rooms.find((r) => r.id === selectedId) ?? null

  // to-dos stay with the plan as it changes: see `carryTodos`
  const commitFloor = useCallback((fn: (f: Floor) => Floor) => history.commit((d) => carryTodos(d, updateFloor(d, floor.id, fn))), [history.commit, floor.id])
  /** The doc when the drag in progress began: every step of a drag is measured from there. */
  const dragStart = useRef(doc)
  const latest = useRef(doc)
  latest.current = doc
  const checkpoint = useCallback(() => {
    dragStart.current = latest.current
    history.checkpoint()
  }, [history.checkpoint])
  const replaceFloor = useCallback((fn: (f: Floor) => Floor) => history.replace((d) => carryTodos(dragStart.current, updateFloor(d, floor.id, fn))), [history.replace, floor.id])
  const changeRoom = (room: Room) => (fn: (r: Room) => Room, mergeKey?: string) =>
    history.commit((d) => updateRoom(d, room.id, fn), mergeKey)
  const pins = doc.todos.flatMap((t) => (t.pin?.floorId === floor.id && !t.done ? [t.pin] : []))
  const patchBackdrop = (patch: Partial<Backdrop>) =>
    commitFloor((f) => (f.backdrop ? { ...f, backdrop: { ...f.backdrop, ...patch } } : f))

  const upload = async (file: File) => {
    try {
      onMessage('Loading plan…')
      const { blob, width, height } = await loadPlanFile(file)
      const imageId = uid()
      await putImage(imageId, blob)
      registerImage(imageId, blob)
      const prev = floor.backdrop
      // Keep the same world size as a previous stencil so existing rooms stay roughly in place.
      const scale = prev ? (prev.width * prev.scale) / width : 15 / width
      const backdrop: Backdrop = {
        imageId, width, height, scale,
        x: prev?.x ?? 0, y: prev?.y ?? 0, rotation: prev?.rotation ?? 0,
        opacity: prev?.opacity ?? 0.6, visible: true, calibrated: false,
      }
      commitFloor((f) => ({ ...f, backdrop }))
      setTool('calibrate')
      setSettingsOpen(false)
      refit()
      onMessage('Plan loaded. Now set the scale: mark both ends of a dimension you know.')
    } catch (e) {
      console.error(e)
      onMessage(`Could not load that file: ${(e as Error).message}`)
    }
  }

  const applyCalibration = (meters: number, straighten: boolean) => {
    if (!calibration || !bd) return
    const [a, b] = calibration
    const f = meters / dist(a, b)
    const turn = straighten ? straightenAngle(a, b) : 0
    const o = { x: bd.x, y: bd.y }
    const mapPt = (p: Vec) => add(o, mul(rotate(sub(p, o), turn), f))
    // Rooms were traced on the stencil, so they scale and rotate with it; and pinned to-dos with them.
    history.commit((d) => ({
      ...updateFloor(d, floor.id, (fl) => ({
        ...fl,
        backdrop: fl.backdrop && {
          ...fl.backdrop,
          scale: fl.backdrop.scale * f,
          rotation: (fl.backdrop.rotation ?? 0) + turn,
          calibrated: true,
        },
        rooms: fl.rooms.map((r) => ({ ...r, points: r.points.map(mapPt) })),
      })),
      todos: d.todos.map((t) => (t.pin?.floorId === floor.id ? { ...t, pin: { ...t.pin, ...mapPt(t.pin) } } : t)),
    }))
    setCalibration(null)
    setTool('polygon')
    refit([...calibration.map(mapPt), ...floor.rooms.flatMap((r) => r.points.map(mapPt))])
    onMessage('Scale set. Next: draw rooms, or trace the outline and draw across it to split it into rooms.')
  }

  const addFloor = () => {
    const f = newFloor(`Floor ${doc.floors.length + 1}`)
    history.commit((d) => ({ ...d, floors: [...d.floors, f] }))
    onSelectFloor(f.id)
    setDrawWithoutPlan(false)
    // nothing to select on an empty floor
    setTool('polygon')
  }

  const deleteFloor = () => {
    const remaining = doc.floors.filter((x) => x.id !== floor.id)
    if (!remaining.length) return
    history.commit((d) => ({ ...d, floors: d.floors.filter((x) => x.id !== floor.id) }))
    onSelectFloor(remaining[0].id)
    setConfirmDelete(false)
    setSettingsOpen(false)
  }

  const deleteRoom = () => {
    commitFloor((f) => ({ ...f, rooms: f.rooms.filter((r) => r.id !== selectedId) }))
    onSelect(null)
  }

  const showStart = !bd && floor.rooms.length === 0 && !drawWithoutPlan
  const blocked = useRef(showStart)
  blocked.current = showStart

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blocked.current || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase())
      if (t) setTool(t.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const dropTarget = {
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      const f = e.dataTransfer.files[0]
      if (f) void upload(f)
    },
  }

  return (
    <div className="flex h-(--app-h) animate-fade-in flex-col bg-stone-100">
      <input
        ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
          e.target.value = ''
        }}
      />
      {/* everything behind the start dialog is inert while it's open */}
      <div className="contents" inert={showStart}>
      <header className="flex shrink-0 items-center gap-2 border-b border-stone-200/70 bg-white px-3 pb-2 pt-safe">
        <FloorTabs
          floors={doc.floors}
          current={floor.id}
          onSelect={(id) => {
            onSelectFloor(id)
            setDrawWithoutPlan(false)
          }}
          onAdd={addFloor}
        />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button variant="ghost" onClick={() => setSettingsOpen(!settingsOpen)}>Settings</Button>
          <Button variant="primary" onClick={onDone}>Done</Button>
        </div>
      </header>

      <main className="relative min-h-0 flex-1" {...dropTarget}>
        <PlanCanvas
          floor={floor}
          imageUrl={imageUrl}
          mode="plan"
          tool={tool}
          selectedId={selectedId}
          onSelect={onSelect}
          snap={snap}
          showBackdrop={!!bd?.visible}
          fitRequest={fitRequest}
          pendingCalibration={calibration}
          onCalibrate={(a, b) => setCalibration([a, b])}
          onCalibrationChange={setCalibration}
          onMessage={onMessage}
          commit={commitFloor}
          replace={replaceFloor}
          checkpoint={checkpoint}
          pins={pins}
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-2">
          {selected && tool === 'select' ? (
            <RoomCard room={selected} onChange={changeRoom(selected)} onDelete={deleteRoom} onClose={() => onSelect(null)} />
          ) : (
            !showStart && <ToolHint tool={tool} />
          )}
        </div>

        {calibration && (
          <CalibrateDialog line={calibration} onApply={applyCalibration} onCancel={() => setCalibration(null)} />
        )}

        {settingsOpen && (
          <PlanSettings
            floor={floor}
            canDeleteFloor={doc.floors.length > 1}
            selectedId={selectedId}
            onSelect={(id) => {
              onSelect(id)
              setTool('select')
              setSettingsOpen(false)
            }}
            onPickFile={() => fileRef.current?.click()}
            onBackdrop={patchBackdrop}
            onRemoveBackdrop={() => commitFloor((f) => ({ ...f, backdrop: undefined }))}
            setTool={(t) => {
              setTool(t)
              setSettingsOpen(false)
            }}
            onRenameFloor={(name) => history.commit((d) => updateFloor(d, floor.id, (f) => ({ ...f, name })), `floor-name:${floor.id}`)}
            onDeleteFloor={() => setConfirmDelete(true)}
            snap={snap}
            setSnap={setSnap}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </main>

      <Toolbar
        tool={tool}
        setTool={setTool}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        undo={history.undo}
        redo={history.redo}
      />
      </div>

      {showStart && (
        <Sheet title="Trace your floor plan">
          <div {...dropTarget}>
            <p className="mt-1.5 text-[15px] leading-relaxed text-stone-500 sm:text-sm">
              Upload a plan (photo, image or PDF) to trace your rooms on. You only need to do this once.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button variant="primary" size="lg" onClick={() => fileRef.current?.click()}>Upload floor plan</Button>
              <Button size="lg" onClick={() => setDrawWithoutPlan(true)}>Draw rooms without a plan</Button>
              <Button variant="ghost" size="lg" onClick={onDone}>Not now</Button>
            </div>
          </div>
        </Sheet>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete “${floor.name}”?`} confirmLabel="Delete floor" danger
          onConfirm={deleteFloor} onCancel={() => setConfirmDelete(false)}
        >
          Its {floor.rooms.length === 1 ? 'room goes' : `${floor.rooms.length} rooms go`} with it. To-dos that were on this floor are kept, without a location.
        </ConfirmDialog>
      )}
    </div>
  )
}

function RoomCard({
  room, onChange, onDelete, onClose,
}: {
  room: Room
  onChange: (fn: (r: Room) => Room, mergeKey?: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  return (
    <div className="pointer-events-auto w-full max-w-md animate-rise-in rounded-3xl bg-white p-2.5 shadow-[0_0_0_1px_rgba(0,0,0,0.05),0_8px_24px_-6px_rgba(0,0,0,0.25)]">
      <div className="flex items-center gap-1.5">
        <input
          value={room.name} aria-label="Room name"
          onChange={(e) => onChange((r) => ({ ...r, name: e.target.value }), `name:${room.id}`)}
          className={`${inputClass} min-w-0 flex-1 font-medium`}
        />
        <span className="shrink-0 px-1 text-xs tabular-nums text-stone-500">{fmtArea(area(room.points))}</span>
        <IconButton label="Delete room" onClick={onDelete} className="hover:!bg-red-50 hover:text-red-600"><TrashIcon /></IconButton>
        <IconButton label="Deselect" onClick={onClose}><CloseIcon /></IconButton>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2 px-1 pb-0.5">
        {ROOM_COLORS.map((c) => (
          <button
            key={c} type="button"
            aria-label={`Colour ${c}`} aria-pressed={room.color === c}
            onClick={() => onChange((r) => ({ ...r, color: c }))}
            className={`h-6 w-6 rounded-full ring-1 ring-inset ring-stone-900/10 transition-transform active:scale-90 ${room.color === c ? 'outline-2 outline-offset-2 outline-stone-900' : ''}`}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  )
}
