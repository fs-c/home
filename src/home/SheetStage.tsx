import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { createScrollProgress, type ScrollProgress } from '../map/scrollProgress'
import { revealIn } from './reveal'

export interface StageHandle {
  /** Brings the sheet down so that the map is at its largest. */
  showMap: () => void
  /** Scrolls an element of the sheet's content into view, pulling the sheet up if that's what it takes. */
  reveal: (el: HTMLElement) => void
}

/**
 * The phone layout: a map with the list in a sheet on top of it. Scrolling the list first pulls the
 * sheet up over the map, which shrinks to a strip, and then scrolls the list; it rests in either of
 * those two positions.
 *
 * It is all one native scroll container (with scroll snapping), so it moves and coasts like the
 * platform's own sheets. The container ignores the pointer except on the sheet, which leaves the
 * map above it free to be panned and tapped.
 */
export function SheetStage({
  map, header, children, resetKey, mapShare = 0.48, mapMin = 132, ref,
}: {
  /** `scroll`: how far the sheet has been pulled over the map, from 0 to 1. */
  map: (scroll: ScrollProgress) => ReactNode
  /** Stays at the top of the sheet. */
  header?: ReactNode
  children: ReactNode
  /** When this changes, content that was scrolled away starts from its top again. */
  resetKey: unknown
  /** Share of the height the map gets while the sheet is down. */
  mapShare?: number
  /** Height in px the map keeps when the sheet is up. */
  mapMin?: number
  ref?: Ref<StageHandle>
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  const [progress] = useState(createScrollProgress)
  // with the keyboard up there is too little room for a map worth looking at: the list gets all of it
  const cramped = height < 300
  const max = cramped ? 0 : Math.round(height * mapShare)
  const min = Math.min(mapMin, max)
  const travel = max - min

  useLayoutEffect(() => {
    const el = stageRef.current!
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
    ro.observe(el)
    setHeight(el.clientHeight)
    return () => ro.disconnect()
  }, [])

  const sync = () => {
    const top = scrollRef.current!.scrollTop
    const visible = Math.max(min, max - top)
    mapRef.current!.style.height = `${visible}px`
    // pins aren't clipped to the map, so with no height at all it has to go altogether
    mapRef.current!.style.visibility = visible ? '' : 'hidden'
    progress.set(travel > 0 ? Math.min(1, Math.max(0, top / travel)) : 1)
  }
  useLayoutEffect(() => {
    // (a map without height keeps the range it had: there is nothing to lay out for it)
    if (max > 0) progress.setRange(max, min)
    sync()
  }, [max, min])

  useEffect(() => {
    const el = scrollRef.current!
    if (el.scrollTop > travel) el.scrollTop = travel
  }, [resetKey])

  const scrollTo = (top: number) => scrollRef.current?.scrollTo({ top, behavior: 'smooth' })
  useImperativeHandle(ref, () => ({
    showMap: () => scrollTo(0),
    reveal: (el) => revealIn(scrollRef.current!, el, travel),
  }))

  return (
    <div ref={stageRef} className="relative min-h-0 flex-1">
      <div ref={mapRef} className="absolute inset-x-0 top-0" style={{ height: max }}>
        {height > 0 && map(progress)}
      </div>
      <div
        ref={scrollRef}
        onScroll={sync}
        // snapping only once the sizes are known: before that everything is at 0, and the browser
        // would pick the sheet as what it is snapped to and follow it up
        className={`no-scrollbar pointer-events-none absolute inset-x-0 bottom-0 overflow-y-auto overscroll-contain rounded-t-[26px] ${height ? 'snap-y snap-mandatory' : ''}`}
        style={{ top: min }}
      >
        {/* the part of the map the sheet can be pulled over */}
        <div className="snap-start" style={{ height: travel }} />
        <div
          className="pointer-events-auto relative snap-start rounded-t-[26px] bg-white shadow-[0_-1px_0_rgba(0,0,0,0.04),0_-10px_30px_-8px_rgba(0,0,0,0.18)]"
          // tall enough that the sheet can always be pulled all the way up
          style={{ minHeight: height - min }}
        >
          <div data-sticky className="sticky top-0 z-10 rounded-t-[26px] bg-white">
            <button
              type="button" aria-label="Show more or less of the map"
              onClick={() => scrollTo(scrollRef.current!.scrollTop < travel / 2 ? travel : 0)}
              className="flex h-5 w-full items-center justify-center"
            >
              <span className="h-1 w-9 rounded-full bg-stone-300" />
            </button>
            {header}
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}
