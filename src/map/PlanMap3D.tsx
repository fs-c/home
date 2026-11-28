import { useLayoutEffect, useRef, useState } from 'react'
import type { Floor, Vec } from '../model/types'
import { CompassIcon, FitIcon } from '../ui/icons'
import { MapButton, MapControls } from '../ui/primitives'
import { MapEngine, type MapHit, type MapPin, type ViewState } from './MapEngine'
import type { ScrollProgress } from './scrollProgress'
import type { MapSettings } from './settings'

/** The floor as a tilted 3D model, with the to-dos pinned to it. Transparent: put it on a `bg-map`. */
export function PlanMap3D({
  floor, imageUrl, showBackdrop, selectedId, openCounts, pins, settings, scroll, onTap, onLongPress, onPin,
  cursor = '', leftControls = 0, reveal,
}: {
  floor: Floor
  imageUrl?: string
  showBackdrop: boolean
  /** The room that is picked out. */
  selectedId: string | null
  /** Open to-dos per room id; rooms with some stand out. */
  openCounts: Record<string, number>
  pins: MapPin[]
  settings: MapSettings
  /** 0 when the page is at its top, 1 once the map has collapsed completely; drives the tilt. */
  scroll: ScrollProgress
  onTap: (hit: MapHit) => void
  onLongPress: (hit: MapHit) => void
  onPin: (id: string) => void
  cursor?: string
  /** Buttons the caller puts in the bottom left corner (36px each), which labels then avoid. */
  leftControls?: number
  /** A spot that should be in view. */
  reveal?: Vec | null
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const pinsRef = useRef<HTMLDivElement>(null)
  const topPinsRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<MapEngine | null>(null)
  const [view, setView] = useState<ViewState>({ rotated: false, fitted: true })
  const handlers = useRef({ onTap, onLongPress, onPin })
  handlers.current = { onTap, onLongPress, onPin }

  const countsKey = JSON.stringify(openCounts)
  const pinsKey = JSON.stringify(pins)
  const { fixPitch, fixedPitch, pitchMin, pitchMax } = settings

  useLayoutEffect(() => {
    const engine = new MapEngine(hostRef.current!, labelsRef.current!, { below: pinsRef.current!, above: topPinsRef.current! }, {
      onTap: (hit) => handlers.current.onTap(hit),
      onLongPress: (hit) => handlers.current.onLongPress(hit),
      onPin: (id) => handlers.current.onPin(id),
      onView: setView,
    })
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  // the scroll position goes straight to the engine, without a React render per scroll event
  useLayoutEffect(() => {
    const engine = engineRef.current!
    engine.setScrollModel({
      pitchAt: (t) => (fixPitch ? fixedPitch : pitchMin + (pitchMax - pitchMin) * t),
      heightAt: scroll.heightAt,
    })
    engine.setScroll(scroll.value)
    return scroll.subscribe(() => engine.setScroll(scroll.value))
  }, [scroll, fixPitch, fixedPitch, pitchMin, pitchMax])

  useLayoutEffect(() => {
    engineRef.current!.setData({
      floor, openCounts, selectedId, settings, backdropUrl: showBackdrop ? imageUrl : undefined,
    })
    // `openCounts` is covered by its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floor, countsKey, selectedId, settings, imageUrl, showBackdrop])

  useLayoutEffect(() => {
    engineRef.current!.setPins(pins)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinsKey])

  useLayoutEffect(() => engineRef.current!.setLeftControls(leftControls), [leftControls])
  useLayoutEffect(() => engineRef.current!.setCursor(cursor), [cursor])
  useLayoutEffect(() => {
    if (reveal) engineRef.current!.reveal(reveal)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal?.x, reveal?.y, floor.id])

  return (
    <div className="relative h-full w-full">
      <div ref={hostRef} className="absolute inset-0 overflow-hidden" />
      {/* its own stacking context: pins order themselves by z-index, and all of them stay below the labels */}
      <div ref={pinsRef} className="pointer-events-none absolute inset-0 isolate" />
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
      <div ref={topPinsRef} className="pointer-events-none absolute inset-0" />
      {(view.rotated || !view.fitted) && (
        <MapControls className="absolute bottom-3 right-3 animate-fade-in">
          {view.rotated && (
            <MapButton label="Reset rotation" onClick={() => engineRef.current?.resetRotation()}>
              <CompassIcon />
            </MapButton>
          )}
          {!view.fitted && (
            <MapButton label="Fit to content" onClick={() => engineRef.current?.fit()}>
              <FitIcon />
            </MapButton>
          )}
        </MapControls>
      )}
    </div>
  )
}
