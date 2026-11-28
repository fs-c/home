import { useState } from 'react'
import type { SyncState } from '../sync/engine'
import { inviteLink } from '../sync/invite'
import type { SyncStatus } from '../sync/useSync'
import { CancelButton, Sheet, SheetActions } from '../ui/overlay'
import { Button, inputClass } from '../ui/primitives'
import { QrCode } from './QrCode'

const STATUS: Record<SyncStatus, { label: string; dot: string }> = {
  off: { label: 'Not shared', dot: 'bg-stone-300' },
  connecting: { label: 'Connecting…', dot: 'bg-amber-400' },
  online: { label: 'Up to date', dot: 'bg-emerald-500' },
  offline: { label: 'Offline – changes will sync when you reconnect', dot: 'bg-amber-400' },
  denied: { label: 'This invite is no longer valid for this home', dot: 'bg-red-500' },
  outdated: { label: 'This device runs an old version – reload the page to keep syncing', dot: 'bg-red-500' },
}

function Status({ status, children }: { status: SyncStatus; children?: string }) {
  return (
    <p role="status" className="mt-3 flex items-start gap-2 text-sm text-stone-600">
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${STATUS[status].dot}`} />
      {children ?? STATUS[status].label}
    </p>
  )
}

const body = 'mt-1.5 text-[15px] leading-relaxed text-stone-500 sm:text-sm'

/** Starts, shows and stops sharing. Anyone with the invite link can view and edit. */
export function ShareDialog({
  state, status, published, onStart, onStop, onClose,
}: {
  state: SyncState | null
  status: SyncStatus
  /** The home is on the server, so an invite will actually get people into it. */
  published: boolean
  onStart: () => void
  onStop: () => void
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)

  const link = state ? inviteLink(state) : ''
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join my Home Hub', url: link })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
        // Unsupported: fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The field is selectable as a last resort.
    }
  }

  if (!state) {
    return (
      <Sheet title="Share this home" onClose={onClose}>
        <p className={body}>
          Keep one list with the people you live with. Changes show up for everyone right away, and it keeps
          working offline.
        </p>
        <SheetActions>
          <Button variant="primary" onClick={onStart}>Start sharing</Button>
          <CancelButton>Not now</CancelButton>
        </SheetActions>
      </Sheet>
    )
  }

  const stuck = status === 'denied' || status === 'outdated'
  if (!published || stuck) {
    return (
      <Sheet title="Share this home" onClose={onClose}>
        <Status status={status}>
          {stuck ? undefined
            : status === 'offline' ? "You're offline. Your invite will appear here once this home has been uploaded."
            : 'Getting your invite ready…'}
        </Status>
        <SheetActions>
          <CancelButton>Close</CancelButton>
          <Button variant="danger" onClick={onStop}>Stop sharing on this device</Button>
        </SheetActions>
      </Sheet>
    )
  }

  return (
    <Sheet title="Share this home" onClose={onClose}>
      <p className={body}>Scan this with the other person's phone camera, or send them the link.</p>
      <QrCode value={link} label="QR code for the invite link" className="mx-auto mt-3 w-full max-w-52 rounded-2xl" />
      <Button variant="primary" size="lg" className="mt-3 w-full" onClick={() => void share()}>
        {copied ? 'Copied!' : 'Send invite link'}
      </Button>
      <input
        readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()}
        className={`mt-2 w-full ${inputClass} !text-sm text-stone-500`}
      />
      <p className="mt-3 text-[13px] leading-relaxed text-stone-400">
        Anyone with this code or link can see and edit everything shared here, so only give it to people you trust.
        Floor plan images stay on the device that uploaded them.
      </p>
      <Status status={status} />
      <SheetActions>
        <CancelButton>Done</CancelButton>
        <Button variant="danger" onClick={onStop}>Stop sharing on this device</Button>
      </SheetActions>
    </Sheet>
  )
}

/** Stands in for the app until the shared home arrives, so a new device doesn't flash the first-run welcome. */
export function JoiningDialog({ status, onCancel }: { status: SyncStatus; onCancel: () => void }) {
  const failed = status === 'denied' || status === 'outdated'
  return (
    <Sheet title="Joining shared home">
      <Status status={failed ? status : status === 'offline' ? 'offline' : 'connecting'}>
        {status === 'denied' ? 'This invite is no longer valid. Ask for a new one.'
          : status === 'outdated' ? STATUS.outdated.label
          : status === 'offline' ? "You're offline. You'll join as soon as you reconnect."
          : 'Getting the latest from the server…'}
      </Status>
      <SheetActions>
        <Button variant="ghost" onClick={onCancel}>{failed ? 'Close' : 'Cancel'}</Button>
      </SheetActions>
    </Sheet>
  )
}
