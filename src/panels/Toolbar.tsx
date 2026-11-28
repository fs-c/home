import type { ReactNode } from 'react'
import type { Tool } from '../editor/PlanCanvas'
import { CursorIcon, MeasureIcon, PolygonIcon, RedoIcon, UndoIcon } from '../ui/icons'
import { Kbd } from '../ui/primitives'

export const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: <CursorIcon /> },
  { id: 'polygon', label: 'Draw', key: 'D', icon: <PolygonIcon /> },
  { id: 'calibrate', label: 'Scale', key: 'S', icon: <MeasureIcon /> },
]

const HINTS: Record<Tool, string> = {
  select: 'Select a room to edit it: drag its corners or walls, ◦ on a wall adds a corner',
  polygon: 'Place the corners, then close on the first one · draw across a room, wall to wall, to split it',
  calibrate: 'Place both ends of a dimension you know, e.g. a labelled wall',
}

const KEY_HINTS: Partial<Record<Tool, string>> = {
  select: 'Double-click a corner to remove it · Del removes the room',
  polygon: 'Type a number + ⏎ for an exact wall length · ⌫ removes the last corner',
}

export function ToolHint({ tool }: { tool: Tool }) {
  return (
    <div className="max-w-md rounded-2xl bg-stone-900/85 px-3.5 py-2 text-center text-xs leading-relaxed text-stone-100 shadow-lg backdrop-blur">
      {HINTS[tool]}
      {/* keyboard and mouse extras only matter with a mouse */}
      <span className="mt-0.5 hidden text-stone-400 pointer-fine:block">
        {KEY_HINTS[tool] && <>{KEY_HINTS[tool]} · </>}
        {tool !== 'select' && <><Kbd>Shift</Kbd> angle snapping · <Kbd>Alt</Kbd> no snapping · </>}
        <Kbd>Space</Kbd>+drag pan · <Kbd>Ctrl</Kbd>+scroll zoom
      </span>
    </div>
  )
}

export function Toolbar({
  tool, setTool, canUndo, canRedo, undo, redo,
}: {
  tool: Tool
  setTool: (t: Tool) => void
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
}) {
  const btn = 'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors md:max-w-24'
  const idle = 'text-stone-600 hover:bg-stone-900/5 active:bg-stone-900/10'
  return (
    <nav className="flex shrink-0 items-stretch justify-center gap-1 border-t border-stone-200/70 bg-white px-2 pb-safe pt-1.5">
      {TOOLS.map((t) => (
        <button
          key={t.id} type="button"
          title={`${t.label} (${t.key})`} aria-pressed={tool === t.id}
          onClick={() => setTool(t.id)}
          className={`${btn} ${tool === t.id ? 'bg-stone-900 text-white' : idle}`}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
      <div className="mx-1 my-2 w-px bg-stone-200" />
      <button type="button" title="Undo (Ctrl/⌘+Z)" disabled={!canUndo} onClick={undo} className={`${btn} ${idle} disabled:pointer-events-none disabled:opacity-30`}>
        <UndoIcon />Undo
      </button>
      <button type="button" title="Redo (Ctrl/⌘+Shift+Z)" disabled={!canRedo} onClick={redo} className={`${btn} ${idle} disabled:pointer-events-none disabled:opacity-30`}>
        <RedoIcon />Redo
      </button>
    </nav>
  )
}
