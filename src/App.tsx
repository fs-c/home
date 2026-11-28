import { useEffect, useMemo, useRef, useState } from 'react'
import { HomeScreen, type HomeActions } from './home/HomeScreen'
import { isTyping } from './lib/dom'
import { insertTodo, moveTodo, newDoc, newTodo, setDone, updateRoom, updateTodo } from './model/doc'
import { clearImages, exportDoc, getImage, importDoc, loadDoc, saveDoc } from './model/persistence'
import type { HomeDoc, Todo } from './model/types'
import { useHistory } from './model/useHistory'
import { PlanEditor } from './panels/PlanEditor'
import { JoiningDialog, ShareDialog } from './panels/ShareDialog'
import { inviteAction, parseInvite } from './sync/invite'
import { useSync } from './sync/useSync'
import { useAppHeight } from './ui/hooks'
import { DownloadIcon, PencilIcon, ResetIcon, UploadIcon } from './ui/icons'
import { ConfirmDialog, PromptDialog, Toast, type ToastData } from './ui/overlay'

/** Empty notes aren't stored at all, so "no notes" has one representation (which keeps syncing quiet). */
function tidy<T extends { notes?: string }>(x: T): T {
  if (x.notes) return x
  const { notes: _, ...rest } = x
  return rest as T
}

export default function App() {
  useAppHeight()
  const history = useHistory<HomeDoc>(() => loadDoc() ?? newDoc())
  const doc = history.present
  const docRef = useRef(doc)
  docRef.current = doc
  const [floorId, setFloorId] = useState(doc.floors[0].id)
  const floor = doc.floors.find((f) => f.id === floorId) ?? doc.floors[0]
  const [view, setView] = useState<'home' | 'plan'>('home')
  const [roomId, setRoomId] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastData | null>(null)
  const say = (text: string) => setToast({ text })
  const imageUrls = useImageUrls(doc)
  const importRef = useRef<HTMLInputElement>(null)
  const [dialog, setDialog] = useState<'reset' | 'rename' | 'share' | null>(null)
  const [invite, setInvite] = useState(() => parseInvite(location.hash))
  const sync = useSync(doc, (next) => history.replace(() => next))

  // ---------- persistence ----------

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        saveDoc(doc)
      } catch {
        say('Could not save to browser storage.')
      }
    }, 300)
    return () => clearTimeout(t)
  }, [doc])

  // ---------- to-dos ----------

  const { commit } = history
  const actions: HomeActions = useMemo(() => {
    const restore = (todos: Todo[]) => () => commit((d) => todos.reduce(insertTodo, d))
    return {
      add: (text, target) => {
        const todo = newTodo(text, target)
        commit((d) => ({ ...d, todos: [...d.todos, todo] }))
        return todo.id
      },
      // typing is one undo step per field
      patch: (id, patch) => commit((d) => updateTodo(d, id, (t) => tidy({ ...t, ...patch })), `todo:${id}:${Object.keys(patch)}`),
      toggle: (id) => commit((d) => updateTodo(d, id, (t) => setDone(t, !t.done))),
      move: (id, target) => commit((d) => updateTodo(d, id, (t) => moveTodo(t, target))),
      remove: (id) => {
        const todo = docRef.current.todos.find((t) => t.id === id)
        if (!todo) return
        commit((d) => ({ ...d, todos: d.todos.filter((t) => t.id !== id) }))
        setToast({ text: 'To-do deleted', action: { label: 'Undo', run: restore([todo]) } })
      },
      clearDone: (ids) => {
        const gone = docRef.current.todos.filter((t) => ids.includes(t.id))
        if (!gone.length) return
        commit((d) => ({ ...d, todos: d.todos.filter((t) => !ids.includes(t.id)) }))
        setToast({ text: gone.length === 1 ? 'Completed to-do cleared' : `${gone.length} completed to-dos cleared`, action: { label: 'Undo', run: restore(gone) } })
      },
      patchRoom: (id, patch) => commit((d) => updateRoom(d, id, (r) => tidy({ ...r, ...patch })), `room:${id}:${Object.keys(patch)}`),
    }
  }, [commit])

  // ---------- home ----------

  const selectFloor = (id: string) => {
    setFloorId(id)
    setRoomId(null)
  }

  const doExport = async () => {
    const blob = await exportDoc(doc)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${doc.name.replace(/[^\w-]+/g, '_') || 'home'}.homehub.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const closeInvite = () => {
    setInvite(null)
    window.history.replaceState(null, '', location.pathname)
  }

  const acceptInvite = () => {
    if (!invite) return
    sync.join(invite)
    // Undoing back to this device's old data would push it over the shared home.
    history.reset(doc)
    setView('home')
    setRoomId(null)
    setDialog(null)
    closeInvite()
  }

  const inviteStep = invite && inviteAction(invite, sync.state, doc)

  // The app may already be open when a link is followed, which doesn't reload the page.
  useEffect(() => {
    const onHash = () => setInvite(parseInvite(location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (inviteStep === 'join') acceptInvite()
    if (inviteStep === 'already-joined') {
      say("You're already in this home.")
      closeInvite()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite])

  const doImport = async (file: File) => {
    try {
      const next = await importDoc(file)
      sync.stop()
      history.reset(next)
      selectFloor(next.floors[0].id)
      say(`Imported “${next.name}”.`)
    } catch (e) {
      say(`Import failed: ${(e as Error).message}`)
    }
  }

  const doReset = () => {
    sync.stop()
    const next = newDoc()
    history.reset(next)
    selectFloor(next.floors[0].id)
    setDialog(null)
    void clearImages().catch(() => {})
    say('Everything was reset.')
  }

  // ---------- keyboard shortcuts ----------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) history.redo()
        else history.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        history.redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [history.undo, history.redo])

  const bd = floor.backdrop
  const imageUrl = bd ? imageUrls.urls[bd.imageId] : undefined

  return (
    <>
      {view === 'plan' ? (
        <PlanEditor
          doc={doc}
          floor={floor}
          history={history}
          imageUrl={imageUrl}
          registerImage={imageUrls.register}
          selectedId={roomId}
          onSelect={setRoomId}
          onSelectFloor={selectFloor}
          onMessage={say}
          onDone={() => {
            setRoomId(null)
            setView('home')
          }}
        />
      ) : (
        <HomeScreen
          doc={doc}
          floor={floor}
          imageUrl={imageUrl}
          roomId={roomId}
          onSelectRoom={setRoomId}
          onSelectFloor={setFloorId}
          actions={actions}
          onEditPlan={() => {
            setRoomId(null)
            setView('plan')
          }}
          onShare={() => setDialog('share')}
          syncStatus={sync.status}
          menu={[
            { label: 'Rename home', icon: <PencilIcon />, onClick: () => setDialog('rename') },
            { label: 'Export backup', icon: <DownloadIcon />, onClick: () => void doExport() },
            { label: 'Import backup…', icon: <UploadIcon />, onClick: () => importRef.current?.click() },
            'divider',
            { label: 'Reset…', icon: <ResetIcon />, danger: true, onClick: () => setDialog('reset') },
          ]}
        />
      )}
      <input
        ref={importRef} type="file" accept=".json,application/json" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void doImport(f)
          e.target.value = ''
        }}
      />
      {dialog === 'share' && (
        <ShareDialog
          state={sync.state}
          status={sync.status}
          published={sync.published}
          onStart={sync.start}
          onStop={() => {
            sync.stop()
            setDialog(null)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'rename' && (
        <PromptDialog
          title="Rename home" label="Name" initial={doc.name}
          onSubmit={(name) => {
            commit((d) => ({ ...d, name }))
            setDialog(null)
          }}
          onCancel={() => setDialog(null)}
        />
      )}
      {inviteStep === 'confirm' && (
        <ConfirmDialog title="Join shared home?" confirmLabel="Join" onConfirm={acceptInvite} onCancel={closeInvite}>
          This replaces everything on this device with the shared home{sync.state && ', and you\'ll leave the one you\'re in now'}.
          Export a backup first if you want to keep what's here.
        </ConfirmDialog>
      )}
      {sync.joining && <JoiningDialog status={sync.status} onCancel={sync.stop} />}
      {dialog === 'reset' && (
        <ConfirmDialog title="Reset everything?" confirmLabel="Reset" danger onConfirm={doReset} onCancel={() => setDialog(null)}>
          All to-dos, rooms, notes and uploaded plans will be deleted from this device. This can't be undone, so
          export a backup first if you might want them back. If this home is shared, you'll leave it; the others
          keep their copy.
        </ConfirmDialog>
      )}
      {toast && <Toast toast={toast} onDone={() => setToast(null)} />}
    </>
  )
}

/** Object URLs for the stencil images stored in IndexedDB. */
function useImageUrls(doc: HomeDoc) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const ids = doc.floors.map((f) => f.backdrop?.imageId).filter((x): x is string => !!x)
  const key = ids.join(',')

  useEffect(() => {
    let cancelled = false
    for (const id of ids) {
      if (urls[id]) continue
      void getImage(id).then((blob) => {
        if (blob && !cancelled) setUrls((u) => (u[id] ? u : { ...u, [id]: URL.createObjectURL(blob) }))
      })
    }
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const register = (id: string, blob: Blob) => setUrls((u) => ({ ...u, [id]: URL.createObjectURL(blob) }))
  return { urls, register }
}
