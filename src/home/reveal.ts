/**
 * Scrolls just far enough that `el` is in view, below whatever is stuck to the top of the scroller
 * (`[data-sticky]`). `rest`: a scroll position the scroller snaps past (see SheetStage); rather than
 * stopping short of it, go all the way.
 */
export function revealIn(scroller: HTMLElement, el: HTMLElement, rest = 0) {
  const s = scroller.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const top = s.top + (scroller.querySelector<HTMLElement>('[data-sticky]')?.offsetHeight ?? 0) + 8
  const bottom = s.bottom - 8
  let delta = 0
  if (r.bottom > bottom) delta = r.bottom - bottom
  // when it doesn't fit, its top matters more than its bottom
  if (r.top - delta < top) delta = r.top - top
  if (Math.abs(delta) < 1) return
  let to = scroller.scrollTop + delta
  if (to > 0 && to < rest) to = delta > 0 ? rest : 0
  scroller.scrollTo({ top: to, behavior: 'smooth' })
}
