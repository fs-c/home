import type { CSSProperties, ReactNode } from 'react'

interface IconProps {
  /** Overrides the default 20px square. */
  className?: string
  style?: CSSProperties
}

/** A 24×24 stroke icon that takes the current text color. */
function Icon({ children, className = 'h-5 w-5', style, strokeWidth = 1.75 }: IconProps & { children: ReactNode; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`} style={style}
    >
      {children}
    </svg>
  )
}

/** A compass needle pointing to the plan's "up"; `rotation` (radians) turns it with the view. */
export function CompassIcon({ rotation = 0, ...p }: IconProps & { rotation?: number }) {
  return (
    <Icon {...p} style={{ transform: `rotate(${rotation}rad)` }}>
      <path d="M12 3 16 12H8Z" fill="currentColor" />
      <path d="M8 12h8l-4 9Z" strokeOpacity={0.45} />
    </Icon>
  )
}

export function FitIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
    </Icon>
  )
}

/** The scanned / imported floor plan image. */
export function PlanImageIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 12h7v9M10 7v1M14 12h7M14 3v9" />
    </Icon>
  )
}

export const PlusIcon = (p: IconProps) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
export const MinusIcon = (p: IconProps) => <Icon {...p}><path d="M5 12h14" /></Icon>
export const CloseIcon = (p: IconProps) => <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>
export const CheckIcon = (p: IconProps) => <Icon {...p} strokeWidth={2.25}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>
export const ChevronDownIcon = (p: IconProps) => <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>
export const ChevronRightIcon = (p: IconProps) => <Icon {...p}><path d="m9 6 6 6-6 6" /></Icon>
export const ArrowUpIcon = (p: IconProps) => <Icon {...p} strokeWidth={2.25}><path d="M12 19V5M6 11l6-6 6 6" /></Icon>

export function MoreIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <circle cx="5" cy="12" r="1.25" fill="currentColor" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" />
      <circle cx="19" cy="12" r="1.25" fill="currentColor" />
    </Icon>
  )
}

/** A map pin; `filled` for a spot that is set. */
export function PinIcon({ filled, ...p }: IconProps & { filled?: boolean }) {
  return (
    <Icon {...p}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" fill={filled ? 'currentColor' : 'none'} />
      <circle cx="12" cy="10" r="2.25" fill={filled ? 'white' : 'none'} stroke={filled ? 'none' : 'currentColor'} />
    </Icon>
  )
}

/** Dropping a new pin. */
export function PinPlusIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M18.4 11.2C18.47 10.8 18.5 10.4 18.5 10a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11s1.1-.950 2.4-2.45" />
      <circle cx="12" cy="10" r="2.25" />
      <path d="M18.5 15v6M15.5 18h6" />
    </Icon>
  )
}

export function TrashIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M4 7h16M10 11v6M14 11v6M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12" />
    </Icon>
  )
}

/** People sharing a home. */
export function PeopleIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3 19.5c.400-3.2 2.9-5 6-5s5.6 1.8 6 5M16 5.1a3.25 3.25 0 0 1 0 5.8M17.8 14.8c1.8.600 3 2.2 3.2 4.7" />
    </Icon>
  )
}

export function LayersIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="m12 4 9 4.5-9 4.5-9-4.5Z" />
      <path d="m3 13 9 4.5 9-4.5" />
    </Icon>
  )
}

/** Tracing the floor plan. */
export function RulerIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="m15.5 3.5 5 5-12 12-5-5Z" />
      <path d="m12 7 1.5 1.5M9 10l2 2M6 13l1.5 1.5" />
    </Icon>
  )
}

export function SlidersIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Icon>
  )
}

export function PencilIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M4 20h4L19.5 8.5a2.12 2.12 0 0 0-3-3L5 17l-1 3ZM14.5 7.5l3 3" />
    </Icon>
  )
}

export function DownloadIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" />
    </Icon>
  )
}

export function UploadIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19h14" />
    </Icon>
  )
}

export function ResetIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5v4h4" />
    </Icon>
  )
}

export function UndoIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M8 6 4 10l4 4" />
      <path d="M4 10h10a5 5 0 0 1 0 10h-3" />
    </Icon>
  )
}

export function RedoIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="m16 6 4 4-4 4" />
      <path d="M20 10H10a5 5 0 0 0 0 10h3" />
    </Icon>
  )
}

/** Select / move tool. */
export function CursorIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="m5 4 5.5 15 2.3-6.2L19 10.5Z" />
    </Icon>
  )
}

/** Draw-a-room tool. */
export function PolygonIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M6 6h8l4 6-3 6H7Z" />
      <circle cx="6" cy="6" r="1.5" fill="currentColor" />
      <circle cx="14" cy="6" r="1.5" fill="currentColor" />
      <circle cx="18" cy="12" r="1.5" fill="currentColor" />
      <circle cx="15" cy="18" r="1.5" fill="currentColor" />
      <circle cx="7" cy="18" r="1.5" fill="currentColor" />
    </Icon>
  )
}

/** Set-the-scale tool: a dimension line. */
export function MeasureIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M4 7v10M20 7v10M4 12h16M7.5 9 4.5 12l3 3M16.5 9l3 3-3 3" />
    </Icon>
  )
}

export function LinkIcon(p: IconProps) {
  return (
    <Icon {...p}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </Icon>
  )
}

/** Nothing left to do. */
export function AllDoneIcon(p: IconProps) {
  return (
    <Icon {...p} strokeWidth={1.5}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 3 3 5.5-6" />
    </Icon>
  )
}
