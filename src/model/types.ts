/** World coordinates are in meters. */
export type Vec = { x: number; y: number }

/** An exact spot on a floor. */
export interface Pin {
  floorId: string
  x: number
  y: number
}

export interface Todo {
  id: string
  text: string
  /** Free-form context: details, measurements, links. */
  notes?: string
  done: boolean
  createdAt: number
  /** When it was ticked off; orders the completed list. */
  doneAt?: number
  /** A whole room it belongs to. Unused while there is a `pin`, whose room follows from where it is. */
  roomId?: string
  pin?: Pin
}

export interface Room {
  id: string
  name: string
  color: string
  points: Vec[]
  /** Things worth knowing about the room: paint colours, measurements, manuals, … */
  notes?: string
}

/** The uploaded plan image used as a tracing stencil. */
export interface Backdrop {
  imageId: string
  /** Natural image size in pixels. */
  width: number
  height: number
  /** World position of the image's top-left corner. */
  x: number
  y: number
  /** Meters per image pixel. */
  scale: number
  /** Rotation (radians) about the top-left corner, e.g. to straighten a skewed plan. */
  rotation?: number
  opacity: number
  visible: boolean
  calibrated: boolean
}

export interface Floor {
  id: string
  name: string
  backdrop?: Backdrop
  rooms: Room[]
}

export interface HomeDoc {
  version: 2
  name: string
  floors: Floor[]
  /** Ordered by creation. */
  todos: Todo[]
}
