import * as THREE from 'three'
import { cssColor } from '../lib/dom'
import { bounds, labelPoint, pointInPolygon } from '../lib/geometry'
import type { Floor, Room, Vec } from '../model/types'
import { slabGeometry, wallGeometry } from './geometry3d'
import type { MapSettings } from './settings'

export interface MapData {
  floor: Floor
  openCounts: Record<string, number>
  selectedId: string | null
  settings: MapSettings
  /** The original plan image, drawn on the floor when set. */
  backdropUrl?: string
}

/** A to-do with an exact spot on this floor. */
export interface MapPin {
  id: string
  x: number
  y: number
  /** Shown on hover, and read out. */
  title: string
  /** The to-do that is open in the list. */
  selected?: boolean
  /** A spot that is being chosen for a to-do that doesn't exist yet. */
  draft?: boolean
  done?: boolean
}

/** What is under a tap: the room, and the spot on the floor (null when that is far off the plan, or a label was tapped). */
export interface MapHit {
  roomId: string | null
  pos: Vec | null
}

export interface ViewState {
  rotated: boolean
  fitted: boolean
}

/** How the page scroll maps to the camera, so label layouts can be solved ahead of time. */
interface ScrollModel {
  /** camera tilt in degrees for a scroll progress from 0 to 1 */
  pitchAt: (t: number) => number
  /** height of the map in px at a scroll progress; undefined when the map does not scroll */
  heightAt: (t: number) => number | undefined
}

/** A label layout, solved for one scroll progress: where each label sits relative to its anchor. */
interface Keyframes {
  key: string
  /** room id per label, as `frames` are indexed by label */
  rooms: string[]
  frames: Frame[][]
}
type Frame = { off: Pt; floating: boolean }
const KEYFRAMES = 5

interface Callbacks {
  onTap: (hit: MapHit) => void
  /** A press held in place, or a right click: "put something here". */
  onLongPress: (hit: MapHit) => void
  onPin: (id: string) => void
  onView: (v: ViewState) => void
}

interface PinEl {
  el: HTMLButtonElement
  data: MapPin
  anchor: THREE.Vector3
}

interface Label {
  el: HTMLElement
  pill: HTMLElement
  /** leader line + anchor dot, shown while the label floats outside its room */
  leader: SVGGElement
  line: SVGLineElement[]
  dot: SVGCircleElement
  /** measured pill size in px (0 until first layout) */
  w: number
  h: number
  room: Room
  anchor: THREE.Vector3
  corners: THREE.Vector3[]
}

type Pt = { x: number; y: number }
interface Rect { x0: number; y0: number; x1: number; y1: number }

const SVG_NS = 'http://www.w3.org/2000/svg'
const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) => {
  const e = document.createElementNS(SVG_NS, tag)
  for (const k in attrs) e.setAttribute(k, attrs[k])
  return e
}
const rectsOverlap = (a: Rect, b: Rect, gap = 0) =>
  a.x0 < b.x1 + gap && a.x1 + gap > b.x0 && a.y0 < b.y1 + gap && a.y1 + gap > b.y0
const inPoly = (p: Pt, poly: Pt[]) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}
/** Whether the rect touches the polygon (screen space). */
const rectHitsPoly = (r: Rect, poly: Pt[]) => {
  const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2
  const probes = [
    [r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1], [mx, my],
    [mx, r.y0], [mx, r.y1], [r.x0, my], [r.x1, my],
  ]
  return probes.some(([x, y]) => inPoly({ x, y }, poly)) || poly.some((q) => q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1)
}

const ccw = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
const segsCross = (p1: Pt, p2: Pt, p3: Pt, p4: Pt) => ccw(p1, p2, p3) * ccw(p1, p2, p4) < 0 && ccw(p3, p4, p1) * ccw(p3, p4, p2) < 0
const segHitsRect = (p: Pt, q: Pt, r: Rect) => {
  const inside = (v: Pt) => v.x >= r.x0 && v.x <= r.x1 && v.y >= r.y0 && v.y <= r.y1
  if (inside(p) || inside(q)) return true
  const c = [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }]
  return c.some((v, i) => segsCross(p, q, v, c[(i + 1) % 4]))
}
const segHitsPoly = (p: Pt, q: Pt, poly: Pt[]) =>
  inPoly(p, poly) || inPoly(q, poly) || poly.some((v, i) => segsCross(p, q, v, poly[(i + 1) % poly.length]))

/** Latest label layout, for debugging (see the `debugLabels` setting): paste it to someone who can analyse it. */
export const labelDebug = { snapshot: '' }

const RAD = Math.PI / 180
const TAP_SLOP = 6
const HOLD_MS = 450
/** Size of a pin on screen, tip at the bottom centre; labels keep clear of it. */
const PIN_W = 24
const PIN_H = 31
const PIN_SVG = `<svg viewBox="0 0 28 36" width="${PIN_W}" height="${PIN_H}" class="relative block overflow-visible drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.3)]"><path d="M14 35S3 23.5 3 13.5a11 11 0 0 1 22 0C25 23.5 14 35 14 35Z" fill="currentColor" stroke="white" stroke-width="1.75"/><circle cx="14" cy="13.5" r="4" fill="white"/></svg>`
const WARM_WHITE = new THREE.Color('#faf7f2')

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const pitchRad = (deg: number) => clamp(deg * RAD, 0.05, 1.45)

/**
 * Renders the floor as a small 3D model (floor slabs, thick walls, sun and shadows) and handles
 * the touch / mouse camera. Plain three.js rather than React state, so gestures stay smooth.
 */
export class MapEngine {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(24, 1, 0.1, 1000)
  private content = new THREE.Group()
  private hemi = new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 1)
  private sun = new THREE.DirectionalLight(0xfff1de, 2)
  private ground: THREE.Mesh
  private textures = new Map<string, THREE.Texture>()
  private raycaster = new THREE.Raycaster()
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private roomMeshes: THREE.Mesh[] = []
  private labels: Label[] = []
  private leaders: SVGSVGElement | null = null
  private pins = new Map<string, PinEl>()
  private pinKey = ''
  private controlCount = 0
  private leftControlCount = 0
  private hold = 0
  private tmp = new THREE.Vector3()

  private data: MapData | null = null
  private floorId = ''
  private bbox = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }
  private size = { w: 0, h: 0 }
  private raf = 0
  private scrollModel: ScrollModel | null = null
  private scrollT = 0
  private keyframes: Keyframes | null = null
  /** the last layout solved, kept after `keyframes` is invalidated so the next one can stay close to it */
  private lastKeyframes: Keyframes | null = null
  private proj = new THREE.Vector3()
  private sunKey = ''
  private lastView: ViewState | null = null
  private ro: ResizeObserver

  // camera state: it looks at `target` from `dist` away, `pitch` off the vertical and turned by `yaw`
  private target = new THREE.Vector3()
  private dist = 20
  private fitDist = 20
  private yaw = 0
  private pitch = 45 * RAD
  /** Whether the camera is still the automatic fit (the user hasn't panned or zoomed since). */
  private autoFit = true

  private pointers = new Map<number, Pt>()
  private tap: { x: number; y: number; t: number; moved: boolean; single: boolean; held?: boolean } | null = null
  private lastTap: { x: number; y: number; t: number } | null = null

  /**
   * Pins get their own layers, `pinHosts`: one underneath `labelHost` (a label over a pin still
   * reads, a pin over a label doesn't) and one on top of it, for the pin that is picked out. Unlike
   * labels they needn't be clipped to the map: a pin by the far wall may stick out over the top edge.
   */
  constructor(
    private host: HTMLElement,
    private labelHost: HTMLElement,
    private pinHosts: { below: HTMLElement; above: HTMLElement },
    private cb: Callbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    // the shadow map is re-rendered only when the scene or the sun changes, not on every camera move
    this.renderer.shadowMap.autoUpdate = false
    const canvas = this.renderer.domElement
    canvas.style.cssText = 'display:block;touch-action:none;user-select:none'
    host.append(canvas)

    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.02
    this.scene.add(this.hemi, this.sun, this.sun.target, this.content)

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowMaterial())
    this.ground.receiveShadow = true
    this.scene.add(this.ground)

    canvas.addEventListener('pointerdown', this.onDown)
    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerup', this.onUp)
    canvas.addEventListener('pointercancel', this.onUp)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.hold)
    this.ro.disconnect()
    this.clear()
    this.pinHosts.below.replaceChildren()
    this.pinHosts.above.replaceChildren()
    this.textures.forEach((t) => t.dispose())
    this.ground.geometry.dispose()
    ;(this.ground.material as THREE.Material).dispose()
    this.sun.shadow.map?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  // ---------- public API ----------

  /** Camera tilt in degrees from straight down. */
  setPitch(deg: number) {
    const p = pitchRad(deg)
    if (p === this.pitch) return
    this.pitch = p
    if (this.autoFit) this.fit()
    else this.apply()
    this.requestRender()
  }

  /** Tells the engine how scrolling maps to tilt and map height. */
  setScrollModel(model: ScrollModel) {
    this.scrollModel = model
    this.keyframes = null
    this.setScroll(this.scrollT)
  }

  /** The scroll progress, from 0 (page at its top) to 1 (map fully collapsed). */
  setScroll(t: number) {
    this.scrollT = t
    if (this.scrollModel) this.setPitch(this.scrollModel.pitchAt(t))
    this.requestRender()
  }

  setData(data: MapData) {
    this.data = data
    if (data.floor.id !== this.floorId) {
      this.floorId = data.floor.id
      this.autoFit = true
    }
    this.camera.fov = data.settings.fov
    this.camera.updateProjectionMatrix()
    this.rebuild()
    if (this.autoFit) this.fit()
    else this.apply()
    this.requestRender()
  }

  /** `commit` false only computes the fitted camera, without notifying or drawing (see `solveKeyframes`). */
  fit(commit = true) {
    const d = this.data
    if (!d || !this.size.w) return
    const { minX, maxX, minZ, maxZ } = this.bbox
    const h = d.settings.wallHeight
    this.target.set((minX + maxX) / 2, h / 2, (minZ + maxZ) / 2)
    const corners = [minX, maxX].flatMap((x) => [minZ, maxZ].flatMap((z) => [0, h].map((y) => new THREE.Vector3(x, y, z))))
    let dist = Math.max(maxX - minX, maxZ - minZ) * 2
    for (let i = 0; i < 6; i++) {
      this.dist = dist
      this.apply(false)
      let m = 0.01
      for (const c of corners) {
        const v = this.tmp.copy(c).project(this.camera)
        m = Math.max(m, Math.abs(v.x), Math.abs(v.y))
      }
      dist *= m / 0.9
    }
    this.dist = this.fitDist = dist
    this.autoFit = true
    this.apply(commit)
    if (commit) this.requestRender()
  }

  /** The to-dos pinned to this floor. Cheap compared to `setData`: the scene stays as it is. */
  setPins(pins: MapPin[]) {
    const next = new Map<string, PinEl>()
    for (const p of pins) {
      let e = this.pins.get(p.id)
      if (!e) {
        const el = document.createElement('button')
        el.type = 'button'
        el.innerHTML = `<span class="absolute bottom-0 left-1/2 h-4 w-4 -translate-x-1/2 translate-y-1/2 rounded-full bg-blue-500"></span><span class="block origin-bottom animate-pin-drop">${PIN_SVG}</span>`
        el.addEventListener('click', () => this.cb.onPin(e!.data.id))
        // once it has dropped in, it shouldn't do so again when it changes layers
        const drop = el.lastElementChild!
        drop.addEventListener('animationend', () => drop.classList.remove('animate-pin-drop'), { once: true })
        e = { el, data: p, anchor: new THREE.Vector3() }
      }
      const layer = p.selected || p.draft ? this.pinHosts.above : this.pinHosts.below
      if (e.el.parentElement !== layer) layer.append(e.el)
      e.data = p
      e.el.title = p.title
      e.el.setAttribute('aria-label', p.title)
      const tone = p.draft || p.selected ? 'text-blue-600' : p.done ? 'text-stone-400' : 'text-stone-800'
      // 36×44 to be easy to hit; the pin itself sits at its bottom centre
      e.el.className = `absolute left-0 top-0 flex h-11 w-9 items-end justify-center will-change-transform ${tone} ${p.draft ? 'pointer-events-none' : 'pointer-events-auto cursor-pointer'}`
      const [pulse, body] = e.el.children as unknown as HTMLElement[]
      pulse.style.display = p.draft ? '' : 'none'
      pulse.classList.toggle('animate-pin-pulse', !!p.draft)
      body.style.transition = 'scale 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)'
      body.style.scale = `calc(var(--pin-scale, 1) * ${p.selected || p.draft ? 1.25 : 1})`
      next.set(p.id, e)
    }
    for (const [id, e] of this.pins) if (!next.has(id)) e.el.remove()
    this.pins = next
    this.anchorPins()
    // labels keep clear of pins, so they need laying out again when pins are somewhere else
    const key = pins.map((p) => [p.id, p.x, p.y]).join()
    if (key !== this.pinKey) this.keyframes = null
    this.pinKey = key
    this.requestRender()
  }

  /** How many buttons sit in the bottom left corner, for labels to keep clear of. */
  setLeftControls(count: number) {
    if (count === this.leftControlCount) return
    this.leftControlCount = count
    this.keyframes = null
    this.requestRender()
  }

  setCursor(cursor: string) {
    this.renderer.domElement.style.cursor = cursor
  }

  /** Makes sure a spot on the floor is on screen, by going back to the whole plan if it isn't. */
  reveal(p: Vec) {
    if (this.autoFit || !this.size.w) return
    const a = this.project(new THREE.Vector3(p.x, 0, p.y))
    if (a.x < 16 || a.y < PIN_H + 8 || a.x > this.size.w - 16 || a.y > this.size.h - 8) this.fit()
  }

  resetRotation() {
    this.yaw = 0
    if (this.autoFit) this.fit()
    else this.apply()
    this.requestRender()
  }

  // ---------- scene ----------

  private clear() {
    this.content.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;[o.material].flat().forEach((m: THREE.Material) => m.dispose())
      }
    })
    this.content.clear()
    this.labelHost.replaceChildren()
    this.leaders = svgEl('svg', { class: 'absolute inset-0 h-full w-full overflow-visible' })
    this.labelHost.append(this.leaders)
    this.roomMeshes = []
    this.labels = []
    this.keyframes = null
  }

  private rebuild() {
    const d = this.data!
    const s = d.settings
    this.clear()
    this.renderer.shadowMap.needsUpdate = true
    const rooms = d.floor.rooms
    const selecting = d.selectedId !== null
    const shadows = s.shadows

    for (const room of rooms) {
      const sel = room.id === d.selectedId
      const open = d.openCounts[room.id] ?? 0
      // rooms that need attention stay colorful, the others recede (all but the selection, when there is one)
      const fade = selecting ? (sel ? 0 : Math.max(s.idleFade, 0.6)) : open > 0 ? 0 : s.idleFade
      const base = new THREE.Color(room.color)
      const top = base.clone().lerp(WARM_WHITE, 0.1 + fade * 0.75)
      const side = base.clone().multiplyScalar(0.72).lerp(WARM_WHITE, fade * 0.6)
      const mat = (c: THREE.Color) =>
        new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, emissive: sel ? base : 0x000000, emissiveIntensity: sel ? 0.12 : 0 })
      const mesh = new THREE.Mesh(slabGeometry(room.points, s.floorThickness), [mat(top), mat(side)])
      mesh.position.y = sel ? s.selectedLift : 0
      mesh.castShadow = mesh.receiveShadow = shadows
      mesh.userData.roomId = room.id
      this.roomMeshes.push(mesh)
      this.content.add(mesh)
      this.addLabel(room, sel, open, mesh.position.y)
    }

    const wg = wallGeometry(rooms, s.wallThickness, s.wallHeight)
    if (wg) {
      const walls = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: cssColor('--color-stone-100'), roughness: 0.95 }))
      walls.castShadow = walls.receiveShadow = shadows
      this.content.add(walls)
    }

    const bd = d.floor.backdrop
    if (bd && d.backdropUrl) this.addBackdrop(bd, d.backdropUrl)

    const all = rooms.flatMap((r) => r.points)
    const b = all.length ? bounds(all) : { minX: 0, minY: 0, maxX: 10, maxY: 8 }
    const pad = s.wallThickness
    this.bbox = { minX: b.minX - pad, maxX: b.maxX + pad, minZ: b.minY - pad, maxZ: b.maxY + pad }

    this.ground.position.y = -s.floorThickness - 0.002
    const gm = this.ground.material as THREE.ShadowMaterial
    gm.opacity = s.shadows ? s.shadowStrength : 0
    this.hemi.intensity = s.ambient
    this.sun.intensity = s.sun
    this.sun.castShadow = shadows
    this.sun.shadow.radius = s.shadowSoftness
    this.sun.shadow.intensity = s.shadowStrength + 0.2
    this.updateSun()
    this.anchorPins()
  }

  /** Pins stand on the floor, which is higher in the selected room. */
  private anchorPins() {
    const d = this.data
    const sel = d?.floor.rooms.find((r) => r.id === d.selectedId)
    for (const e of this.pins.values()) {
      const lifted = !!sel && pointInPolygon(e.data, sel.points)
      e.anchor.set(e.data.x, lifted ? d!.settings.selectedLift : 0, e.data.y)
    }
  }

  private addBackdrop(bd: NonNullable<Floor['backdrop']>, url: string) {
    let tex = this.textures.get(url)
    if (!tex) {
      tex = new THREE.TextureLoader().load(url, () => this.requestRender())
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      this.textures.set(url, tex)
    }
    const w = bd.width * bd.scale
    const h = bd.height * bd.scale
    const g = new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2).translate(w / 2, 0, h / 2)
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: bd.opacity, depthWrite: false, toneMapped: false })
    const mesh = new THREE.Mesh(g, m)
    mesh.rotation.y = -(bd.rotation ?? 0)
    mesh.position.set(bd.x, 0.01 + this.data!.settings.selectedLift, bd.y)
    mesh.renderOrder = 1
    this.content.add(mesh)
  }

  private addLabel(room: Room, selected: boolean, open: number, lift: number) {
    const s = this.data!.settings
    if (!s.labels) return
    const el = document.createElement('div')
    el.className = 'absolute left-0 top-0 will-change-transform'
    const pill = document.createElement('div')
    pill.className = `flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 pointer-events-auto cursor-pointer font-medium leading-tight ${selected ? 'text-stone-800 ring-2 ring-blue-500' : 'text-stone-600 ring-1 ring-black/5'}`
    pill.style.fontSize = `${11 * s.labelSize}px`
    const name = document.createElement('span')
    name.textContent = room.name
    pill.append(name)
    if (open > 0) {
      const badge = document.createElement('span')
      badge.className = 'rounded-full bg-amber-500 px-1.5 text-[0.9em] font-semibold leading-snug text-white'
      badge.textContent = String(open)
      pill.append(badge)
    }
    pill.style.background = selected ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.6)'
    pill.style.boxShadow = selected ? '0 1px 4px rgba(0,0,0,0.14)' : 'none'
    pill.addEventListener('click', () => this.cb.onTap({ roomId: room.id, pos: null }))
    el.append(pill)
    this.labelHost.append(el)

    const leader = svgEl('g', {})
    const line = [
      svgEl('line', { stroke: 'rgba(255,255,255,0.5)', 'stroke-width': '3', 'stroke-linecap': 'round' }),
      svgEl('line', { stroke: 'rgba(68,64,60,0.5)', 'stroke-width': '1', 'stroke-linecap': 'round' }),
    ]
    const dot = svgEl('circle', { r: '2.5', fill: 'rgba(68,64,60,0.6)', stroke: 'rgba(255,255,255,0.7)', 'stroke-width': '1' })
    leader.append(...line, dot)
    this.leaders!.append(leader)

    const p = labelPoint(room.points)
    this.labels.push({
      el, pill, leader, line, dot, w: 0, h: 0, room,
      anchor: new THREE.Vector3(p.x, lift + 0.02, p.y),
      corners: room.points.map((q: Vec) => new THREE.Vector3(q.x, lift, q.y)),
    })
  }

  private updateSun() {
    const s = this.data?.settings
    if (!s) return
    const { minX, maxX, minZ, maxZ } = this.bbox
    const cx = (minX + maxX) / 2
    const cz = (minZ + maxZ) / 2
    const r = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 1
    const az = (s.sunAzimuth - (s.sunFollowsCamera ? this.yaw / RAD : 0)) * RAD
    const el = s.sunElevation * RAD
    const key = [cx, cz, r, az, el].join()
    if (key !== this.sunKey) {
      this.sunKey = key
      this.renderer.shadowMap.needsUpdate = true
    }
    this.sun.position.set(cx + Math.sin(az) * Math.cos(el) * r * 3, Math.sin(el) * r * 3, cz - Math.cos(az) * Math.cos(el) * r * 3)
    this.sun.target.position.set(cx, 0, cz)
    this.sun.target.updateMatrixWorld()
    const sc = this.sun.shadow.camera
    sc.left = sc.bottom = -r * 1.1
    sc.right = sc.top = r * 1.1
    sc.near = r * 0.5
    sc.far = r * 6
    sc.updateProjectionMatrix()
  }

  // ---------- camera ----------

  private apply(notify = true) {
    const { target: t, dist: d, pitch: p, yaw: y } = this
    this.camera.position.set(t.x + d * Math.sin(p) * Math.sin(y), t.y + d * Math.cos(p), t.z + d * Math.sin(p) * Math.cos(y))
    this.camera.lookAt(t)
    this.camera.updateMatrixWorld()
    const rotated = Math.abs(Math.atan2(Math.sin(y), Math.cos(y))) > 1e-3
    this.controlCount = (rotated ? 1 : 0) + (this.autoFit ? 0 : 1) // the buttons PlanMap3D shows
    if (notify && (rotated !== this.lastView?.rotated || this.autoFit !== this.lastView?.fitted)) {
      this.cb.onView((this.lastView = { rotated, fitted: this.autoFit }))
    }
  }

  /** The point of the floor under a screen position. */
  private ground_(x: number, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera)
    return this.raycaster.ray.intersectPlane(this.groundPlane, new THREE.Vector3())
  }

  /**
   * Zoom and rotate about the target, then pan so that the floor point that was under `from` is under `to`.
   * With `from` = `to` this zooms / rotates about that screen position, which is what fingers expect.
   */
  private move(from: Pt, to: Pt, zoom = 1, dYaw = 0) {
    const p0 = this.ground_(from.x, from.y)
    this.yaw += dYaw
    this.dist = clamp(this.dist / zoom, this.fitDist * 0.12, this.fitDist * 2.5)
    this.apply(false)
    const p1 = this.ground_(to.x, to.y)
    if (p0 && p1) {
      const { minX, maxX, minZ, maxZ } = this.bbox
      const mx = (maxX - minX) * 0.5
      const mz = (maxZ - minZ) * 0.5
      this.target.x = clamp(this.target.x + p0.x - p1.x, minX - mx, maxX + mx)
      this.target.z = clamp(this.target.z + p0.z - p1.z, minZ - mz, maxZ + mz)
    }
    this.autoFit = false
    this.apply()
    this.requestRender()
  }

  // ---------- gestures ----------

  private onDown = (e: PointerEvent) => {
    this.renderer.domElement.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    clearTimeout(this.hold)
    if (this.pointers.size === 1) {
      this.tap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, single: true }
      if (e.button === 0) this.hold = window.setTimeout(this.onHold, HOLD_MS)
    } else if (this.tap) this.tap.single = false
  }

  private onHold = () => {
    const tap = this.tap
    if (!tap || tap.moved || !tap.single) return
    tap.held = true
    this.longPress(tap.x, tap.y)
  }

  private longPress(x: number, y: number) {
    const hit = this.hit(x, y)
    if (!hit.pos) return
    navigator.vibrate?.(12)
    this.cb.onLongPress(hit)
  }

  private onMove = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId)
    if (!prev) return
    const now = { x: e.clientX, y: e.clientY }
    if (this.tap && !this.tap.moved && Math.hypot(now.x - this.tap.x, now.y - this.tap.y) > TAP_SLOP) {
      this.tap.moved = true
      clearTimeout(this.hold)
    }
    // the press has turned into a long press: what follows is not a drag
    if (this.tap?.held) return
    if (this.pointers.size === 1) {
      this.pointers.set(e.pointerId, now)
      if (!this.tap?.moved) return
      if (e.pointerType === 'mouse' && (e.buttons & 2 || e.shiftKey)) {
        this.yaw += (now.x - prev.x) * 0.008
        this.autoFit = false
        this.apply()
        this.requestRender()
      } else {
        this.move(prev, now)
      }
    } else if (this.pointers.size === 2) {
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)![1]
      this.pointers.set(e.pointerId, now)
      const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      const span = (a: Pt, b: Pt) => Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1)
      const ang = (a: Pt, b: Pt) => Math.atan2(b.y - a.y, b.x - a.x)
      const dA = ang(other, now) - ang(other, prev)
      this.move(mid(other, prev), mid(other, now), span(other, now) / span(other, prev), Math.atan2(Math.sin(dA), Math.cos(dA)))
    }
  }

  private onUp = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return
    clearTimeout(this.hold)
    const tap = this.tap
    if (this.pointers.size > 0 || !tap) return
    this.tap = null
    if (e.type === 'pointercancel' || !tap.single || tap.moved || tap.held) return
    if (e.pointerType === 'mouse' && e.button === 2) return this.longPress(tap.x, tap.y)
    if (performance.now() - tap.t > 500) return
    const now = performance.now()
    if (this.lastTap && now - this.lastTap.t < 320 && Math.hypot(tap.x - this.lastTap.x, tap.y - this.lastTap.y) < 30) {
      this.lastTap = null
      this.fit()
      return
    }
    this.lastTap = { x: tap.x, y: tap.y, t: now }
    this.cb.onTap(this.hit(tap.x, tap.y))
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const p = { x: e.clientX, y: e.clientY }
    if (e.ctrlKey || e.metaKey) this.move(p, p, Math.exp(-e.deltaY * 0.01))
    else this.move(p, { x: p.x - e.deltaX, y: p.y - e.deltaY })
  }

  /** The room whose floor is under a screen position (walls don't take taps), and the spot on it. */
  private hit(x: number, y: number): MapHit {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera)
    const room = this.raycaster.intersectObjects(this.roomMeshes, false)[0]
    if (room) return { roomId: room.object.userData.roomId, pos: { x: room.point.x, y: room.point.z } }
    // off the rooms: anywhere on the ground that is still near the plan (a garden, a landing)
    const g = this.raycaster.ray.intersectPlane(this.groundPlane, new THREE.Vector3())
    const { minX, maxX, minZ, maxZ } = this.bbox
    const m = Math.max(maxX - minX, maxZ - minZ) / 2
    const near = g && g.x > minX - m && g.x < maxX + m && g.z > minZ - m && g.z < maxZ + m
    return { roomId: null, pos: near ? { x: g.x, y: g.z } : null }
  }

  // ---------- drawing ----------

  private resize() {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.size = { w, h }
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (this.data) {
      if (this.autoFit) this.fit()
      else this.apply()
      this.draw() // right away: a resized canvas is blank until redrawn
      cancelAnimationFrame(this.raf) // ...which makes a pending frame redundant
      this.raf = 0
    }
  }

  private requestRender() {
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.draw()
    })
  }

  private draw() {
    this.updateSun()
    this.renderer.render(this.scene, this.camera)
    this.placeLabels()
    // on the strip that is left of a collapsed map, full-size pins would crowd out the plan
    const collapses = this.scrollModel?.heightAt(0) !== undefined
    const pinScale = String(collapses ? 1 - 0.3 * clamp(this.scrollT, 0, 1) : 1)
    this.pinHosts.below.style.setProperty('--pin-scale', pinScale)
    this.pinHosts.above.style.setProperty('--pin-scale', pinScale)
    for (const e of this.pins.values()) {
      const a = this.project(e.anchor)
      e.el.style.transform = `translate(${a.x}px, ${a.y}px) translate(-50%, -100%)`
      // pins further down the screen are closer, so they go on top
      e.el.style.zIndex = String(Math.round(a.y))
    }
  }

  private project(v: THREE.Vector3): Pt {
    this.proj.copy(v).project(this.camera)
    return { x: ((this.proj.x + 1) / 2) * this.size.w, y: ((1 - this.proj.y) / 2) * this.size.h }
  }

  /**
   * While the map is auto-fitted, its camera depends on the scroll position alone, so the label layout
   * is solved for a few scroll positions and interpolated in between: labels glide instead of
   * re-arranging with every scroll event. Once the user pans, zooms or rotates, the layout is solved live.
   */
  private placeLabels() {
    const model = this.scrollModel
    const h0 = model?.heightAt(0), h1 = model?.heightAt(1)
    // a map that has (or would have) no height has nothing to lay out, and no aspect ratio to do it with
    if (!this.size.h || h0 === 0 || h1 === 0) return
    if (!model || !this.autoFit || h0 === undefined || h1 === undefined || !this.size.w) {
      for (const r of this.layoutLabels()) this.paintLabel(r.l, r.a, r.pos, r.floating ? 1 : 0)
      return
    }
    const key = [this.size.w, h0, h1, this.yaw, model.pitchAt(0), model.pitchAt(1)].join()
    if (this.keyframes?.key !== key) this.keyframes = this.solveKeyframes(model, key)
    const kf = this.keyframes
    if (!kf) return
    const x = clamp(this.scrollT, 0, 1) * (KEYFRAMES - 1)
    const k = Math.min(Math.floor(x), KEYFRAMES - 2)
    const f = x - k
    this.labels.forEach((l, i) => {
      const A = kf.frames[k][i], B = kf.frames[k + 1][i]
      const a = this.project(l.anchor)
      const pos = { x: a.x + A.off.x + (B.off.x - A.off.x) * f, y: a.y + A.off.y + (B.off.y - A.off.y) * f }
      this.paintLabel(l, a, pos, (A.floating ? 1 - f : 0) + (B.floating ? f : 0))
    })
  }

  /** Lays the labels out as if the page were scrolled to each of the keyframe positions. */
  private solveKeyframes(model: ScrollModel, key: string): Keyframes {
    const saved = {
      size: this.size, pitch: this.pitch, target: this.target.clone(), dist: this.dist, fitDist: this.fitDist, autoFit: this.autoFit,
    }
    // re-solving (e.g. after selecting a room, which lifts it and resizes the map) shouldn't rearrange the
    // labels: each keyframe stays close to what was shown at that scroll position before, else to the previous keyframe
    const last = this.lastKeyframes
    const rooms = this.labels.map((l) => l.room.id)
    const frames: Keyframes['frames'] = []
    for (let k = 0; k < KEYFRAMES; k++) {
      const t = k / (KEYFRAMES - 1)
      this.size = { w: saved.size.w, h: model.heightAt(t)! }
      this.camera.aspect = this.size.w / this.size.h
      this.camera.updateProjectionMatrix()
      this.pitch = pitchRad(model.pitchAt(t))
      this.fit(false)
      const prev = new Map<string, Frame>()
      frames[k - 1]?.forEach((f, i) => prev.set(rooms[i], f))
      last?.frames[k].forEach((f, i) => prev.set(last.rooms[i], f))
      frames.push(this.layoutLabels(prev).map((r) => ({ off: { x: r.pos.x - r.a.x, y: r.pos.y - r.a.y }, floating: r.floating })))
    }
    this.size = saved.size
    this.camera.aspect = this.size.w / this.size.h
    this.camera.updateProjectionMatrix()
    this.pitch = saved.pitch
    this.target.copy(saved.target)
    this.dist = saved.dist
    this.fitDist = saved.fitDist
    this.autoFit = saved.autoFit
    this.apply(false)
    return (this.lastKeyframes = { key, rooms, frames })
  }

  /**
   * Labels that fit inside their room stay there. The others float: they are moved just outside
   * the building (or into any free spot) and tied to their room by a leader line and dot.
   * Returns where each label goes, for the camera as it is now. `prev` is a reference layout, by room
   * id: labels that floated there are penalised for moving away from where they were, so they don't
   * jump around.
   */
  private layoutLabels(prev?: Map<string, Frame>) {
    const { w, h } = this.size
    const MARGIN = 4
    const edge = this.data?.settings.floatLabels ?? false
    const project = (v: THREE.Vector3) => this.project(v)

    const items = this.labels.map((l) => {
      if (!l.w) {
        l.w = l.pill.offsetWidth
        l.h = l.pill.offsetHeight
      }
      const poly = l.corners.map(project)
      const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y)
      const rw = Math.max(...xs) - Math.min(...xs)
      const rh = Math.max(...ys) - Math.min(...ys)
      const a = project(l.anchor)
      const fits = !edge && rw > l.w + 8 && rh > l.h + 4
      return { l, poly, a, fits, pos: a, placed: false }
    })

    const polys = items.map((i) => i.poly)
    const boxOf = (p: Pt, l: Label): Rect => ({ x0: p.x - l.w / 2, y0: p.y - l.h / 2, x1: p.x + l.w / 2, y1: p.y + l.h / 2 })
    const taken: Rect[] = items.filter((i) => i.fits).map((i) => boxOf(i.a, i.l))
    // keep clear of the map buttons in the bottom right corner (36px each, 12px from the edges)
    if (this.controlCount) taken.push({ x0: w - 52, y0: h - 12 - 36 * this.controlCount - 4, x1: w, y1: h })
    if (this.leftControlCount) taken.push({ x0: 0, y0: h - 12 - 36 * this.leftControlCount - 4, x1: 52, y1: h })
    const pinRects: Rect[] = [...this.pins.values()].map((e) => {
      const a = project(e.anchor)
      return { x0: a.x - PIN_W / 2, y0: a.y - PIN_H, x1: a.x + PIN_W / 2, y1: a.y }
    })

    // direction "away from the building", measured from the centre of everything on screen
    const all = polys.flat()
    // how far outside the plan labels go at most
    const FRAME = 36
    const xs = all.map((p) => p.x), ys = all.map((p) => p.y)
    const frame: Rect = all.length
      ? { x0: Math.min(...xs) - FRAME, y0: Math.min(...ys) - FRAME, x1: Math.max(...xs) + FRAME, y1: Math.max(...ys) + FRAME }
      : { x0: 0, y0: 0, x1: w, y1: h }
    const cx = (frame.x0 + frame.x1) / 2
    const cy = (frame.y0 + frame.y1) / 2

    const floating = items
      .filter((i) => !i.fits)
      .sort((m, n) => Math.hypot(n.a.x - cx, n.a.y - cy) - Math.hypot(m.a.x - cx, m.a.y - cy))

    // penalties, in px-equivalents of leader length
    const W = {
      coverRoom: 400, // the label itself sits on top of a room
      lineRoom: 40, // the leader passes over a foreign room (each)
      lineLine: 120, // the leader crosses another leader (each)
      lineLabel: 300, // the leader runs through another label, or another leader through this label (each)
      move: 1.5, // per px the label's offset from its anchor differs from the reference layout
      coverPin: 80, // the label sits on a pin: worth a small detour, but not a long leader
    }
    const inView = (r: Rect) => r.x0 >= MARGIN && r.y0 >= MARGIN && r.x1 <= w - MARGIN && r.y1 <= h - MARGIN
    type Item = (typeof items)[number]
    const fixedLabels = items.filter((i) => i.fits)
    const prevOff = (it: Item) => {
      const f = prev?.get(it.l.room.id)
      return f?.floating ? f.off : null
    }

    /** Costs that depend only on the label and its own spot. */
    const staticTerms = (it: Item, p: Pt) => {
      const r = boxOf(p, it.l)
      return {
        // the visible leader: from the dot to the nearest edge of the label
        dist: Math.hypot(Math.max(r.x0 - it.a.x, 0, it.a.x - r.x1), Math.max(r.y0 - it.a.y, 0, it.a.y - r.y1)),
        coverRoom: polys.some((poly) => rectHitsPoly(r, poly)) ? W.coverRoom : 0,
        coverPin: pinRects.some((pin) => rectsOverlap(r, pin, 2)) ? W.coverPin : 0,
        lineRoom: W.lineRoom * items.filter((o) => o !== it && segHitsPoly(it.a, p, o.poly)).length,
        move: (() => {
          const off = prevOff(it)
          return off ? W.move * Math.hypot(p.x - it.a.x - off.x, p.y - it.a.y - off.y) : 0
        })(),
      }
    }
    /** Costs that depend on where the other labels currently are. */
    const dynamicTerms = (it: Item, p: Pt) => {
      const r = boxOf(p, it.l)
      const others = floating.filter((o) => o !== it && o.placed)
      return {
        lineLine: W.lineLine * others.filter((o) => segsCross(it.a, p, o.a, o.pos)).length,
        lineLabel:
          W.lineLabel *
          (fixedLabels.filter((o) => segHitsRect(it.a, p, boxOf(o.a, o.l))).length +
            others.filter((o) => segHitsRect(it.a, p, boxOf(o.pos, o.l)) || segHitsRect(o.a, o.pos, r)).length),
      }
    }
    const sum = (t: Record<string, number>) => Object.values(t).reduce((m, n) => m + n, 0)
    const costAt = (it: Item, p: Pt) => sum(staticTerms(it, p)) + sum(dynamicTerms(it, p))

    // 1. candidate spots per label: along the screen border, or in rings around the room
    type Cand = { p: Pt; rect: Rect; cost: number }
    const candsOf = new Map<Item, Cand[]>()
    for (const it of floating) {
      const { l, a } = it
      const spots: Pt[] = []
      if (edge) {
        // along the border of the screen, or of a frame around the plan where the screen is much bigger than it
        const x0 = Math.max(MARGIN + l.w / 2, frame.x0 - l.w / 2), x1 = Math.min(w - MARGIN - l.w / 2, frame.x1 + l.w / 2)
        const y0 = Math.max(MARGIN + l.h / 2, frame.y0 - l.h / 2), y1 = Math.min(h - MARGIN - l.h / 2, frame.y1 + l.h / 2)
        for (let x = x0; x <= x1; x += 10) spots.push({ x, y: y0 }, { x, y: y1 })
        for (let y = y0; y <= y1; y += 10) spots.push({ x: x0, y }, { x: x1, y })
      } else {
        for (let r = 4; r <= 204; r += 8) {
          for (let k = 0; k < 24; k++) {
            const ang = (k * Math.PI) / 12
            // keep the label's near edge, not just its centre, at distance r
            const reach = r + (Math.abs(Math.cos(ang)) * l.w) / 2 + (Math.abs(Math.sin(ang)) * l.h) / 2
            spots.push({ x: a.x + Math.cos(ang) * reach, y: a.y + Math.sin(ang) * reach })
          }
        }
      }
      // where the label was before, which is rarely exactly on the grid once the camera has moved a bit
      // (and, when it hugged the screen edge, may now be a fraction of a pixel out of view)
      const off = prevOff(it)
      if (off) {
        spots.push({
          x: clamp(a.x + off.x, MARGIN + l.w / 2, w - MARGIN - l.w / 2),
          y: clamp(a.y + off.y, MARGIN + l.h / 2, h - MARGIN - l.h / 2),
        })
      }
      candsOf.set(
        it,
        spots.map((p) => ({ p, rect: boxOf(p, l) })).filter((c) => inView(c.rect)).map((c) => ({ ...c, cost: sum(staticTerms(it, c.p)) })),
      )
    }

    const free = (rect: Rect, skip: Item[]) =>
      !taken.some((t) => rectsOverlap(rect, t, 3)) &&
      !floating.some((o) => !skip.includes(o) && o.placed && rectsOverlap(rect, boxOf(o.pos, o.l), 3))

    // 2. greedy start: furthest-out labels first, each taking its cheapest free spot
    for (const it of floating) {
      const best = candsOf.get(it)!.filter((c) => free(c.rect, [it])).sort((m, n) => m.cost - n.cost)[0]
      it.placed = !!best
      if (best) it.pos = best.p
      else taken.push(boxOf(it.a, it.l))
    }
    const movable = floating.filter((it) => it.placed)

    // 3. refine: greedy order alone gives odd results (e.g. two labels that would both be closer if swapped),
    //    so repeatedly move single labels and swap pairs while that lowers the total cost
    for (let pass = 0; pass < 6; pass++) {
      let changed = false
      for (const it of movable) {
        let best = costAt(it, it.pos)
        let bestP: Pt | null = null
        for (const c of candsOf.get(it)!) {
          if (c.cost >= best || !free(c.rect, [it])) continue
          const v = c.cost + sum(dynamicTerms(it, c.p))
          if (v < best - 0.5) { best = v; bestP = c.p }
        }
        if (bestP) { it.pos = bestP; changed = true }
      }
      for (let i = 0; i < movable.length; i++) {
        for (let j = i + 1; j < movable.length; j++) {
          const m = movable[i], n = movable[j]
          const rm = boxOf(n.pos, m.l), rn = boxOf(m.pos, n.l)
          if (!inView(rm) || !inView(rn) || rectsOverlap(rm, rn, 3) || !free(rm, [m, n]) || !free(rn, [m, n])) continue
          const before = costAt(m, m.pos) + costAt(n, n.pos)
          const mp = m.pos, np = n.pos
          m.pos = np; n.pos = mp
          if (costAt(m, m.pos) + costAt(n, n.pos) < before - 0.5) changed = true
          else { m.pos = mp; n.pos = np }
        }
      }
      if (changed) continue
      // 4. stuck: a label with a conflict may need another one to step aside first (two labels crossing
      //    can often only be untangled by moving both), so try joint moves of the top spots of each pair
      const K = 24
      const top = new Map(movable.map((it) => [it, [...candsOf.get(it)!].sort((m, n) => m.cost - n.cost).slice(0, K)]))
      const conflicted = movable.filter((it) => sum(dynamicTerms(it, it.pos)) > 0)
      for (const m of conflicted) {
        for (const n of movable) {
          if (n === m) continue
          const mp = m.pos, np = n.pos
          let best = costAt(m, mp) + costAt(n, np)
          let pick: [Pt, Pt] | null = null
          for (const cm of top.get(m)!) {
            if (!free(cm.rect, [m, n])) continue
            for (const cn of top.get(n)!) {
              if (rectsOverlap(cm.rect, cn.rect, 3) || !free(cn.rect, [m, n])) continue
              m.pos = cm.p; n.pos = cn.p
              const v = cm.cost + cn.cost + sum(dynamicTerms(m, cm.p)) + sum(dynamicTerms(n, cn.p))
              if (v < best - 0.5) { best = v; pick = [cm.p, cn.p] }
            }
          }
          m.pos = pick ? pick[0] : mp
          n.pos = pick ? pick[1] : np
          if (pick) changed = true
        }
      }
      if (!changed) break
    }

    if (this.data?.settings.debugLabels) {
      const r = (n: number) => Math.round(n)
      const pt = (p: Pt) => [r(p.x), r(p.y)]
      labelDebug.snapshot = JSON.stringify({
        viewport: { w, h }, edge, labelSize: this.data.settings.labelSize, weights: W,
        labels: items.map((it) => {
          const base = { room: it.l.room.name, size: [r(it.l.w), r(it.l.h)], anchor: pt(it.a), roomOnScreen: it.poly.map(pt) }
          if (it.fits) return { ...base, mode: 'inside room' }
          if (!it.placed) return { ...base, mode: 'floating, NO FREE SPOT' }
          const terms = { ...staticTerms(it, it.pos), ...dynamicTerms(it, it.pos) }
          const alternatives = candsOf.get(it)!
            .filter((c) => free(c.rect, [it]) && (c.p.x !== it.pos.x || c.p.y !== it.pos.y))
            .map((c) => ({ c, v: c.cost + sum(dynamicTerms(it, c.p)) }))
            .sort((m, n) => m.v - n.v).slice(0, 3)
            .map(({ c, v }) => ({ at: pt(c.p), cost: r(v), ...staticTerms(it, c.p), ...dynamicTerms(it, c.p) }))
          return { ...base, mode: 'floating', at: pt(it.pos), cost: r(sum(terms)), terms, bestAlternatives: alternatives }
        }),
      }, null, 1)
    }

    return items.map((it) => ({ l: it.l, a: it.a, pos: it.pos, floating: !it.fits }))
  }

  /** `floating`: 0 for a label inside its room, 1 for one tied to it by a leader line (in between while fading). */
  private paintLabel(l: Label, a: Pt, pos: Pt, floating: number) {
    l.el.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%)`
    l.leader.style.display = floating < 0.01 ? 'none' : ''
    if (floating < 0.01) return
    l.leader.style.opacity = String(floating)
    // leader ends where the line from the anchor meets the pill's edge
    const dx = pos.x - a.x, dy = pos.y - a.y
    const t = Math.min(dx ? l.w / 2 / Math.abs(dx) : Infinity, dy ? l.h / 2 / Math.abs(dy) : Infinity, 1)
    const ex = pos.x - dx * t, ey = pos.y - dy * t
    for (const ln of l.line) {
      ln.setAttribute('x1', String(a.x)); ln.setAttribute('y1', String(a.y))
      ln.setAttribute('x2', String(ex)); ln.setAttribute('y2', String(ey))
    }
    l.dot.setAttribute('cx', String(a.x)); l.dot.setAttribute('cy', String(a.y))
  }
}
