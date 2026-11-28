/**
 * Wire format shared by the client (src/sync) and the Durable Object (worker/).
 *
 * The document is flattened into entities (home, floors, rooms, items = to-dos). Each
 * entity is merged independently, last write (by `ts`) wins. Deletions are
 * tombstones so they can propagate to peers that were offline.
 */

/**
 * Bumped when clients before the change would damage data written after it. A client deletes the
 * entities it can't find in its doc, so one that doesn't understand a newer shape must not sync.
 *
 * 2: to-dos are top-level and carry their own location (they used to be children of a room).
 */
export const PROTOCOL_VERSION = 2

export type EntityKind = 'home' | 'floor' | 'room' | 'item'

export interface Entity {
  id: string
  kind: EntityKind
  /** The floor, for rooms. */
  parent?: string
  /** JSON-serialisable payload; absent on tombstones. */
  data?: unknown
  deleted?: boolean
  /** Client clock (ms), made monotonic per client. Decides the winner. */
  ts: number
}

export type ClientMessage =
  | { type: 'hello'; token: string; since: number; v: number }
  | { type: 'ops'; ops: Entity[] }

export type ServerMessage =
  /** Everything newer than `since`, sent in reply to `hello`. */
  | { type: 'sync'; changes: Entity[]; seq: number }
  /** Changes made by other clients. */
  | { type: 'changes'; changes: Entity[]; seq: number }
  /** Reply to `ops`: which were processed, and the current winners for those that lost. */
  | { type: 'ack'; done: { id: string; ts: number }[]; lost: Entity[]; seq: number }
  /** `outdated`: the client speaks an older protocol version and has to be reloaded. */
  | { type: 'error'; reason: 'unauthorized' | 'too-large' | 'bad-request' | 'outdated' }

export const HOME_ID = 'home'
export const MAX_MESSAGE_BYTES = 512 * 1024
export const MAX_OPS = 500
