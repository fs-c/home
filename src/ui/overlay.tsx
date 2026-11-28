import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon } from './icons'
import { useCompact, useEscape } from './hooks'
import { Button, inputClass } from './primitives'

const DismissContext = createContext<() => void>(() => {})
/** Closes the sheet or popover this is called in, with its closing animation. */
export const useDismiss = () => useContext(DismissContext)

/**
 * A modal: slides up from the bottom edge on phones, a centred dialog on larger screens.
 * `onClose` runs once the closing animation is over. Without it the sheet can't be dismissed.
 */
export function Sheet({
  title, onClose, children, role = 'dialog', flush,
}: {
  title?: string
  onClose?: () => void
  children: ReactNode
  role?: 'dialog' | 'alertdialog'
  /** No padding around the content, for lists that run edge to edge. */
  flush?: boolean
}) {
  const id = useId()
  const [closing, setClosing] = useState(false)
  const dismissible = !!onClose
  const dismiss = useCallback(() => dismissible && setClosing(true), [dismissible])
  useEscape(dismiss)
  // (through a ref: callers pass a new function with every render, which mustn't restart the wait)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!closing) return
    const t = setTimeout(() => close.current?.(), 170)
    return () => clearTimeout(t)
  }, [closing])

  return createPortal(
    <DismissContext value={dismiss}>
      <div
        onClick={dismiss}
        className={`fixed inset-x-0 top-0 z-50 flex h-(--app-h) items-end justify-center bg-stone-900/35 sm:items-center sm:p-4 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
      >
        <div
          role={role} aria-modal="true" aria-labelledby={title ? id : undefined}
          onClick={(e) => e.stopPropagation()}
          className={`flex max-h-[calc(var(--app-h)-1.5rem)] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:max-w-sm sm:rounded-[28px] ${closing ? 'animate-sheet-out sm:animate-pop-out' : 'animate-sheet-in sm:animate-pop-in'}`}
        >
          <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-stone-300 sm:hidden" />
          <div className={`min-h-0 overflow-y-auto overscroll-contain pb-safe ${flush ? 'pt-2 sm:pb-2' : 'px-5 pt-4 sm:p-6'}`}>
            {title && <h2 id={id} className={`text-lg font-semibold tracking-tight ${flush ? 'px-5 pb-1 pt-2' : ''}`}>{title}</h2>}
            {children}
          </div>
        </div>
      </div>
    </DismissContext>,
    document.body,
  )
}

/** The row of buttons that ends a sheet: stacked and thumb-sized on phones, in a row on larger screens. */
export function SheetActions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start [&>button]:h-11 sm:[&>button]:h-9">{children}</div>
}

/**
 * Something that opens from a button: a small panel next to it, or a sheet on phones, where a
 * panel would be too small to hit comfortably.
 */
export function Popover({
  anchor, onClose, children, align = 'start', title,
}: {
  anchor: HTMLElement | null
  onClose: () => void
  children: ReactNode
  /** Which edge of the anchor the panel lines up with. */
  align?: 'start' | 'end'
  /** Heads the sheet on phones. */
  title?: string
}) {
  const compact = useCompact()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null)
  useEscape(onClose, !compact)

  useLayoutEffect(() => {
    const el = ref.current
    if (compact || !el || !anchor) return
    const place = () => {
      const a = anchor.getBoundingClientRect()
      const w = el.offsetWidth, h = el.offsetHeight
      const left = Math.min(Math.max(align === 'end' ? a.right - w : a.left, 8), innerWidth - w - 8)
      const below = a.bottom + 6 + h <= innerHeight - 8 || a.top < innerHeight / 2
      setPos({ left, top: below ? a.bottom + 6 : Math.max(8, a.top - 6 - h), origin: `${align === 'end' ? 'right' : 'left'} ${below ? 'top' : 'bottom'}` })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [compact, anchor, align])

  if (compact) return <Sheet title={title} onClose={onClose} flush>{children}</Sheet>

  return createPortal(
    <DismissContext value={onClose}>
      {/* closes on the click rather than as the pointer goes down: on touch screens the click that follows would otherwise land on whatever is underneath */}
      <div className="fixed inset-0 z-50" onClick={onClose} />
      <div
        ref={ref} role="menu"
        className="fixed z-50 max-h-[min(30rem,calc(100dvh-1rem))] w-64 animate-pop-in overflow-y-auto overscroll-contain rounded-2xl bg-white/95 py-1.5 shadow-[0_10px_38px_-10px_rgba(0,0,0,0.3),0_0_0_1px_rgba(0,0,0,0.06)] backdrop-blur-xl"
        style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, transformOrigin: pos?.origin, visibility: pos ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </DismissContext>,
    document.body,
  )
}

export interface MenuItem {
  label: string
  /** A second, quieter line. */
  detail?: string
  icon?: ReactNode
  onClick: () => void
  danger?: boolean
  /** Marks the current choice in a list of options. */
  checked?: boolean
}
export type MenuEntry = MenuItem | { heading: string } | 'divider'

/** The contents of a `Popover` that is a menu or a list of options. */
export function MenuList({ entries }: { entries: MenuEntry[] }) {
  const dismiss = useDismiss()
  return (
    <div className="px-1.5 max-sm:px-2.5">
      {entries.map((e, i) =>
        e === 'divider' ? (
          <div key={i} className="mx-2.5 my-1.5 h-px bg-stone-900/5" />
        ) : 'heading' in e ? (
          <div key={i} className="px-2.5 pb-1 pt-2.5 text-xs font-semibold uppercase tracking-wide text-stone-400">{e.heading}</div>
        ) : (
          <button
            key={i} type="button" role="menuitem"
            onClick={() => {
              dismiss()
              e.onClick()
            }}
            className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-base transition-colors hover:bg-stone-900/5 active:bg-stone-900/10 sm:min-h-9 sm:text-sm ${e.danger ? 'text-red-600' : 'text-stone-800'}`}
          >
            {e.icon && <span className={`flex w-5 shrink-0 justify-center ${e.danger ? '' : 'text-stone-500'}`}>{e.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{e.label}</span>
              {e.detail && <span className="block truncate text-xs text-stone-400">{e.detail}</span>}
            </span>
            {e.checked && <CheckIcon className="h-4 w-4 text-blue-600" />}
          </button>
        ),
      )}
    </div>
  )
}

/** Modal yes/no question, e.g. before something destructive. Cancel has focus so Enter doesn't confirm by accident. */
export function ConfirmDialog({
  title, children, confirmLabel, danger, onConfirm, onCancel,
}: {
  title: string
  children: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Sheet title={title} onClose={onCancel} role="alertdialog">
      <div className="mt-1.5 text-[15px] leading-relaxed text-stone-500 sm:text-sm">{children}</div>
      <SheetActions>
        <Button variant={danger ? 'danger-solid' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
        <CancelButton autoFocus />
      </SheetActions>
    </Sheet>
  )
}

/** Closes the sheet it is in. */
export function CancelButton({ children = 'Cancel', autoFocus }: { children?: ReactNode; autoFocus?: boolean }) {
  const dismiss = useDismiss()
  return <Button variant="ghost" onClick={dismiss} autoFocus={autoFocus}>{children}</Button>
}

/** Asks for one line of text. */
export function PromptDialog({
  title, label, initial, confirmLabel = 'Save', onSubmit, onCancel,
}: {
  title: string
  label: string
  initial: string
  confirmLabel?: string
  onSubmit: (value: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <Sheet title={title} onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) onSubmit(value.trim())
        }}
      >
        <input
          value={value} onChange={(e) => setValue(e.target.value)} aria-label={label} autoFocus
          onFocus={(e) => e.target.select()} enterKeyHint="done"
          className={`${inputClass} mt-3 h-11 w-full`}
        />
        <SheetActions>
          <Button variant="primary" type="submit" disabled={!value.trim()}>{confirmLabel}</Button>
          <CancelButton />
        </SheetActions>
      </form>
    </Sheet>
  )
}

export interface ToastData {
  text: string
  action?: { label: string; run: () => void }
}

/** A short message that floats above the bottom bar and goes away on its own. */
export function Toast({ toast, onDone }: { toast: ToastData; onDone: () => void }) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const t = setTimeout(() => done.current(), toast.action ? 6000 : 4000)
    return () => clearTimeout(t)
  }, [toast])
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex h-(--app-h) items-end justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+5rem)] sm:pb-6">
      <div role="status" className="pointer-events-auto flex max-w-md animate-rise-in items-center gap-1 rounded-2xl bg-stone-900/95 py-1.5 pl-4 pr-1.5 text-sm text-white shadow-xl backdrop-blur">
        <span className="py-1.5 pr-2.5">{toast.text}</span>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action!.run()
              onDone()
            }}
            className="rounded-xl px-3 py-1.5 font-semibold text-blue-300 transition-colors hover:bg-white/10 active:bg-white/15"
          >
            {toast.action.label}
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
