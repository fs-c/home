import { useEffect, useState, type ReactNode } from 'react'
import type { SyncState } from '../sync/engine'
import { inviteLink } from '../sync/invite'
import type { SyncStatus } from '../sync/useSync'
import { QrCode } from './QrCode'
import { Button, inputClass } from './ui'

const STATUS_LABEL: Record<SyncStatus, string> = {
  off: 'Not shared',
  connecting: 'Connecting…',
  online: 'Up to date',
  offline: 'Offline – changes will sync when you reconnect',
  denied: 'This invite is no longer valid for this home',
}

function Sheet({ title, onDismiss, children }: { title: string; onDismiss?: () => void; children: ReactNode }) {
  return (
    <div
      role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:items-center"
    >
      <div onClick={(e) => e.stopPropagation()} className="max-h-full w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <h2 id="share-title" className="text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  )
}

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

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
      <Sheet title="Share this home" onDismiss={onClose}>
        <p className="mt-1 text-sm text-stone-500">
          Share your rooms, TODOs and notes with the people you live with. Changes show up for everyone, and
          keep working offline.
        </p>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>Not now</Button>
          <Button variant="primary" onClick={onStart}>Start sharing</Button>
        </div>
      </Sheet>
    )
  }

  if (!published || status === 'denied') {
    return (
      <Sheet title="Share this home" onDismiss={onClose}>
        <p role="status" className="mt-2 text-sm text-stone-600">
          {status === 'denied' ? STATUS_LABEL.denied
            : status === 'offline' ? "You're offline. Your invite will appear here once this home has been uploaded."
            : 'Getting your invite ready…'}
        </p>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="danger" onClick={onStop}>Stop sharing on this device</Button>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title="Share this home" onDismiss={onClose}>
      <p className="mt-1 text-sm text-stone-500">Scan this with the other person's phone camera, or send them the link.</p>
      <QrCode value={link} label="QR code for the invite link" className="mx-auto mt-2 w-full max-w-56" />
      <Button variant="primary" className="mt-2 w-full !py-2.5" onClick={() => void share()}>
        {copied ? 'Copied!' : 'Send invite link'}
      </Button>
      <input
        readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()}
        className={`mt-2 w-full ${inputClass}`}
      />
      <p className="mt-3 text-sm text-stone-500">
        Anyone with this code or link can see and edit everything shared here, so only give it to people you trust.
        Floor plan images stay on the device that uploaded them.
      </p>
      <p role="status" className="mt-2 text-sm text-stone-600">{STATUS_LABEL[status]}</p>
      <div className="mt-4 flex justify-between gap-2">
        <Button variant="danger" onClick={onStop}>Stop sharing on this device</Button>
        <Button variant="ghost" onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  )
}

/** Stands in for the app until the shared home arrives, so a new device doesn't flash the first-run welcome. */
export function JoiningDialog({ status, onCancel }: { status: SyncStatus; onCancel: () => void }) {
  return (
    <Sheet title="Joining shared home">
      <p role="status" className="mt-2 text-sm text-stone-600">
        {status === 'denied' ? 'This invite is no longer valid. Ask for a new one.'
          : status === 'offline' ? "You're offline. You'll join as soon as you reconnect."
          : 'Getting the latest from the server…'}
      </p>
      <div className="mt-4 flex flex-col sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onCancel}>{status === 'denied' ? 'Close' : 'Cancel'}</Button>
      </div>
    </Sheet>
  )
}
