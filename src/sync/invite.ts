import type { HomeDoc } from '../model/types'
import type { SyncState } from './engine'

export type Invite = Pick<SyncState, 'homeId' | 'token'>

export function inviteLink({ homeId, token }: Invite): string {
  return `${location.origin}/#join=${homeId}.${token}`
}

export function parseInvite(hash: string): Invite | null {
  const m = /^#join=([\w-]{8,64})\.([0-9a-f]{32})$/.exec(hash)
  return m && { homeId: m[1], token: m[2] }
}

/** What opening an invite should do: joining replaces this device's data, so only ask if there's something to lose. */
export function inviteAction(invite: Invite, current: Invite | null, doc: HomeDoc): 'already-joined' | 'join' | 'confirm' {
  if (current?.homeId === invite.homeId && current.token === invite.token) return 'already-joined'
  const blank = !doc.todos.length && doc.floors.every((f) => !f.rooms.length && !f.backdrop)
  return !current && blank ? 'join' : 'confirm'
}
