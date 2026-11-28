import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const on = () => setMatches(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return matches
}

/** Phones in portrait, roughly: the layout where sheets come up from the bottom. */
export const useCompact = () => !useMediaQuery('(min-width: 640px)')

/**
 * Keeps `--app-h` at the height that is actually visible. iOS slides the keyboard over the page
 * instead of resizing it, which would leave the bottom of a full-height layout underneath.
 */
export function useAppHeight() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const update = () => {
      root.style.setProperty('--app-h', `${vv.height}px`)
      // iOS also scrolls the page to reveal the focused field; the layout handles that itself
      if (vv.offsetTop) window.scrollTo(0, 0)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      root.style.removeProperty('--app-h')
    }
  }, [])
}

/** What Escape closes, most recently opened last: with a dialog over an open to-do, it is the dialog's turn. */
const escapes: { current: () => void }[] = []
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const top = escapes[escapes.length - 1]
    if (e.key !== 'Escape' || e.defaultPrevented || !top) return
    e.preventDefault()
    top.current()
  })
}

/** Runs `onEscape` when Escape is pressed, unless something opened later is listening for it too. */
export function useEscape(onEscape: () => void, active = true) {
  const ref = useRef(onEscape)
  ref.current = onEscape
  useEffect(() => {
    if (!active) return
    escapes.push(ref)
    return () => void escapes.splice(escapes.indexOf(ref), 1)
  }, [active])
}

export interface Present<T> {
  key: string
  item: T
  /** Gone from the list, but kept for a moment so it can animate out. */
  exiting: boolean
  /** Arrived after the list was first shown, so it should animate in. */
  fresh: boolean
}

/**
 * Lets list rows animate in and out: rows that disappear from `items` stay in the result (in
 * place, marked `exiting`) for `ms`. A change of `resetKey` swaps the list without any of that,
 * e.g. when switching to a different filter.
 */
export function usePresence<T>(items: T[], getKey: (item: T) => string, resetKey: unknown = null, ms = 320): Present<T>[] {
  type Row = Present<T> & { since: number }
  const store = useRef<{ resetKey: unknown; rows: Row[]; initial: Set<string> } | null>(null)
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  const prev = store.current
  const reset = !prev || prev.resetKey !== resetKey
  const keys = new Set(items.map(getKey))
  const initial = reset ? keys : prev.initial

  const rows: Row[] = items.map((item) => {
    const key = getKey(item)
    return { key, item, exiting: false, fresh: !initial.has(key), since: 0 }
  })
  if (!reset) {
    // re-insert what is animating out after the row it used to follow
    let at = -1
    for (const p of prev.rows) {
      if (keys.has(p.key)) at = rows.findIndex((r) => r.key === p.key)
      else if (!p.exiting || now - p.since < ms) rows.splice(++at, 0, { ...p, exiting: true, since: p.exiting ? p.since : now })
    }
  }

  useLayoutEffect(() => {
    // once gone, a row animates in again if it comes back
    for (const r of rows) if (r.exiting) initial.delete(r.key)
    store.current = { resetKey, rows, initial }
  })
  const next = Math.min(...rows.filter((r) => r.exiting).map((r) => r.since + ms))
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const t = setTimeout(bump, Math.max(0, next - performance.now()) + 16)
    return () => clearTimeout(t)
  }, [next])

  return rows
}
