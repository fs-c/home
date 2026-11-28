import type { Place, Target } from '../model/doc'
import type { HomeDoc } from '../model/types'
import { PinIcon } from '../ui/icons'
import { MenuList, Popover, type MenuEntry } from '../ui/overlay'
import { Swatch } from '../ui/primitives'
import { placeLabel } from './groups'

/** Icon and name of a place, for buttons that show or change it. */
export function PlaceChip({ place, className = '' }: { place: Place; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      {place.pin ? <PinIcon filled className="h-3.5 w-3.5" /> : place.room ? <Swatch color={place.room.color} /> : <PinIcon className="h-3.5 w-3.5" />}
      <span className="truncate">{place.pin || place.room ? placeLabel(place) : 'Location'}</span>
    </span>
  )
}

/** Picks where a to-do goes: nowhere, a room, or (through `onPickOnMap`) a spot on the map. */
export function LocationPicker({
  anchor, doc, place, onPick, onPickOnMap, onClose,
}: {
  anchor: HTMLElement | null
  doc: HomeDoc
  /** Where it is now. */
  place: Place
  onPick: (target: Target) => void
  /** Absent when there is no map to pick on. */
  onPickOnMap?: () => void
  onClose: () => void
}) {
  const multi = doc.floors.length > 1
  const entries: MenuEntry[] = [
    { label: 'No location', icon: <span className="h-px w-3 bg-current" />, checked: !place.floor, onClick: () => onPick(null) },
  ]
  if (onPickOnMap) {
    entries.push({
      label: place.pin ? 'Move the pin…' : 'Choose a spot on the map…',
      detail: place.pin ? `Pinned ${place.room ? `in ${place.room.name}` : 'outside the rooms'}` : undefined,
      icon: <PinIcon filled={!!place.pin} />,
      checked: !!place.pin,
      onClick: onPickOnMap,
    })
  }
  for (const f of doc.floors) {
    if (!f.rooms.length) continue
    entries.push(multi ? { heading: f.name } : 'divider')
    for (const r of f.rooms) {
      entries.push({ label: r.name, icon: <Swatch color={r.color} className="h-3 w-3" />, checked: !place.pin && place.room === r, onClick: () => onPick({ roomId: r.id }) })
    }
  }
  return (
    <Popover anchor={anchor} onClose={onClose} title="Where is it?">
      <MenuList entries={entries} />
    </Popover>
  )
}
