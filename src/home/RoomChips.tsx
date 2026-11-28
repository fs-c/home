import { useEffect, useRef } from 'react'
import type { HomeDoc } from '../model/types'
import { Swatch } from '../ui/primitives'

/** Filters the list to one room; the same thing tapping a room on the map does. */
export function RoomChips({
  doc, openCounts, total, selectedId, onSelect, wrap,
}: {
  /** Show all of them, on several lines, rather than one line to swipe through: for use with a mouse. */
  wrap?: boolean
  doc: HomeDoc
  /** Open to-dos per room id. */
  openCounts: Record<string, number>
  total: number
  selectedId: string | null
  onSelect: (id: string | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  // a room picked on the map may be scrolled out of the row
  useEffect(() => {
    ref.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  const chip = (id: string | null, label: string, count: number, color?: string) => {
    const on = id === selectedId
    return (
      <button
        key={id ?? 'all'} type="button" aria-pressed={on} onClick={() => onSelect(on ? null : id)}
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-[background-color,color,transform] duration-200 active:scale-95 ${on ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200/80'}`}
      >
        {color && <Swatch color={color} />}
        {label}
        {count > 0 && <span className={`tabular-nums ${on ? 'text-white/60' : 'text-stone-400'}`}>{count}</span>}
      </button>
    )
  }

  return (
    <div ref={ref} className={`flex gap-1.5 px-3 pb-2.5 pt-1 ${wrap ? 'max-h-[7.25rem] flex-wrap overflow-y-auto' : 'no-scrollbar overflow-x-auto'}`}>
      {chip(null, 'All', total)}
      {doc.floors.flatMap((f) => f.rooms.map((r) => chip(r.id, r.name || 'Unnamed', openCounts[r.id] ?? 0, r.color)))}
    </div>
  )
}
