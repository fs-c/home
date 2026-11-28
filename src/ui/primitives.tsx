import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react'
import type { Floor } from '../model/types'

/** Text inputs are 16px on small screens so iOS doesn't zoom in on focus. */
export const inputClass =
  'rounded-xl border border-stone-200 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-400 transition-colors focus:border-blue-500 focus:outline-none sm:text-sm'

export function Section({ title, step, children, right }: { title: string; step?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-stone-100 px-4 py-4 last:border-b-0">
      <div className="mb-3 flex items-center gap-2">
        {step && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-stone-900 text-[11px] font-semibold text-white">
            {step}
          </span>
        )}
        <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-400">{title}</h2>
        <div className="ml-auto">{right}</div>
      </div>
      {children}
    </section>
  )
}

const BUTTON_STYLES = {
  default: 'bg-stone-100 text-stone-800 hover:bg-stone-200/80 active:bg-stone-200',
  primary: 'bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-700',
  ghost: 'text-stone-600 hover:bg-stone-900/5 active:bg-stone-900/10',
  danger: 'bg-red-50 text-red-600 hover:bg-red-100 active:bg-red-100',
  'danger-solid': 'bg-red-600 text-white hover:bg-red-700 active:bg-red-700',
}

export function Button({
  children, onClick, variant = 'default', size = 'md', className = '', title, disabled, autoFocus, type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  variant?: keyof typeof BUTTON_STYLES
  /** `lg` for the main action of a sheet, which should be easy to hit with a thumb. */
  size?: 'md' | 'lg'
  className?: string
  title?: string
  disabled?: boolean
  autoFocus?: boolean
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      autoFocus={autoFocus}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-[background-color,transform,opacity] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${size === 'lg' ? 'h-11 rounded-2xl px-4 text-[15px]' : 'h-9 rounded-xl px-3 text-sm'} ${BUTTON_STYLES[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

/** A round button holding just an icon. `glass` for sitting on the map backdrop rather than on white. */
export function IconButton({
  label, onClick, children, glass, className = '', ref, pressed,
}: {
  label: string
  onClick?: () => void
  children: ReactNode
  glass?: boolean
  className?: string
  ref?: Ref<HTMLButtonElement>
  pressed?: boolean
}) {
  return (
    <button
      ref={ref} type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone-600 transition-[background-color,transform] duration-150 active:scale-90 ${glass ? 'bg-white/60 shadow-sm ring-1 ring-stone-900/5 backdrop-blur hover:bg-white/90' : 'hover:bg-stone-900/5 active:bg-stone-900/10'} ${className}`}
    >
      {children}
    </button>
  )
}

/** The round tick box of a to-do. Its hit area is 44px, larger than it looks. */
export function CheckCircle({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={checked} aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        navigator.vibrate?.(8)
        onChange(!checked)
      }}
      className="group/check flex h-11 w-10 shrink-0 items-center justify-center"
    >
      <span
        className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,transform] duration-200 ease-bounce group-active/check:scale-85 ${checked ? 'border-blue-600 bg-blue-600' : 'border-stone-300 bg-white group-hover/check:border-blue-500'}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            d="m5 12.500 4.500 4.500L19 7.500" pathLength={1} strokeDasharray={1}
            className="transition-[stroke-dashoffset] duration-200 ease-out"
            style={{ strokeDashoffset: checked ? 0 : 1, transitionDelay: checked ? '60ms' : '0ms' }}
          />
        </svg>
      </span>
    </button>
  )
}

/** Animates its content's height between nothing and whatever it needs. */
export function Collapse({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }) {
  return (
    <div
      inert={!open}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-spring ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'} ${className}`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

/**
 * Like `Collapse`, but the content only exists while it is open (or closing): for the many rows of a
 * list of which one is expanded at a time.
 */
export function Expand({ open, children }: { open: boolean; children: () => ReactNode }) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  useEffect(() => {
    if (open || !mounted) return
    const t = setTimeout(() => setMounted(false), 320)
    return () => clearTimeout(t)
  }, [open, mounted])
  if (!mounted) return null
  return (
    <div
      inert={!open}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-spring starting:grid-rows-[0fr] starting:opacity-0 ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    >
      <div className="min-h-0 overflow-hidden">{children()}</div>
    </div>
  )
}

/**
 * One row of a list whose rows come and go (see `usePresence`): grows in when `fresh`, shrinks away
 * when `exiting`. Clips only while it is doing either, so shadows aren't cut off the rest of the time.
 */
export function Reveal({ fresh, exiting, children }: { fresh: boolean; exiting: boolean; children: ReactNode }) {
  const [settled, setSettled] = useState(!fresh)
  useEffect(() => {
    if (settled) return
    const t = setTimeout(() => setSettled(true), 340)
    return () => clearTimeout(t)
  }, [settled])
  return (
    <div
      inert={exiting}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-spring ${exiting ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'} ${fresh ? 'starting:grid-rows-[0fr] starting:opacity-0' : ''}`}
    >
      <div className={`min-h-0 ${settled && !exiting ? '' : 'overflow-hidden'}`}>{children}</div>
    </div>
  )
}

/** A textarea as tall as its text, that reads like plain text until it is edited. */
export function AutoTextarea({
  value, onChange, singleLine, ref, className = '', ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & {
  value: string
  onChange: (value: string) => void
  /** Enter finishes editing instead of adding a line. */
  singleLine?: boolean
  ref?: Ref<HTMLTextAreaElement>
}) {
  const own = useRef<HTMLTextAreaElement | null>(null)
  const fit = () => {
    const el = own.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${el.scrollHeight}px`
  }
  useLayoutEffect(fit, [value])
  // the width (and with it the wrapping) changes with the window
  useEffect(() => {
    const ro = new ResizeObserver(fit)
    ro.observe(own.current!)
    return () => ro.disconnect()
  }, [])
  return (
    <textarea
      {...rest}
      ref={(el) => {
        own.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      }}
      rows={1}
      value={value}
      onChange={(e) => onChange(singleLine ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
      onKeyDown={(e) => {
        rest.onKeyDown?.(e)
        if (singleLine && e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      className={`block w-full resize-none overflow-hidden bg-transparent focus:outline-none ${className}`}
    />
  )
}

/** A column of icon buttons floating over a map; secondary to the map itself, so it stays quiet. */
export function MapControls({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col divide-y divide-stone-900/5 overflow-hidden rounded-xl bg-white/75 shadow-sm ring-1 ring-stone-900/5 backdrop-blur ${className}`}>
      {children}
    </div>
  )
}

/** One button of `MapControls` (or on its own). 36px square: MapEngine keeps labels clear of that size. */
export function MapButton({
  label, onClick, pressed, children,
}: {
  label: string
  onClick: () => void
  /** For toggles: on shows in the accent color. */
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center transition-colors hover:bg-white active:bg-stone-100 ${pressed ? 'text-blue-600' : 'text-stone-500 hover:text-stone-800'}`}
    >
      {children}
    </button>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-stone-300/70 bg-stone-50 px-1 py-px font-mono text-[10px] text-stone-600">
      {children}
    </kbd>
  )
}

export function Slider({
  label, value, min, max, step, onChange, format,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  return (
    <label className="block text-sm">
      <div className="flex justify-between text-stone-700">
        <span>{label}</span>
        <span className="tabular-nums text-stone-400">{format ? format(value) : value}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-stone-900"
      />
    </label>
  )
}

/** An on/off setting, as a switch. */
export function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  return (
    <label className="flex items-center gap-3 py-1.5 text-sm text-stone-700">
      <span className="flex-1">{label}</span>
      {hint}
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative h-6 w-10 shrink-0 rounded-full bg-stone-200 transition-colors duration-200 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-200 after:ease-spring peer-checked:bg-blue-600 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2" />
    </label>
  )
}

/** A small dot in a room's colour. */
export function Swatch({ color, className = 'h-2.5 w-2.5' }: { color: string; className?: string }) {
  return <span className={`shrink-0 rounded-full ring-1 ring-inset ring-stone-900/10 ${className}`} style={{ background: color }} />
}

export function FloorTabs({
  floors, current, onSelect, onAdd,
}: {
  floors: Floor[]
  current: string
  onSelect: (id: string) => void
  onAdd?: () => void
}) {
  return (
    <nav className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
      {floors.map((f) => (
        <button
          key={f.id}
          onClick={() => onSelect(f.id)}
          className={`h-8 shrink-0 rounded-full px-3 text-sm font-medium transition-colors ${f.id === current ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-900/5'}`}
        >
          {f.name}
        </button>
      ))}
      {onAdd && (
        <button onClick={onAdd} className="h-8 shrink-0 rounded-full px-2.5 text-sm text-stone-500 hover:bg-stone-900/5">+ Floor</button>
      )}
    </nav>
  )
}
