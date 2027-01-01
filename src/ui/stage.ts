/** The photo on the page: zoom, corner marking, the spreading tiles, and the wipe between old and new. */

import { PIECE } from '../engine/evidence.ts'
import { apply, fit as fitQuad, UNIT } from '../engine/geometry.ts'
import type { Point, Quad } from '../engine/geometry.ts'
import type { Floor } from './photo.ts'

export type Mode = 'look' | 'place' | 'adjust' | 'watch' | 'compare' | 'spots' | 'wear'

const MUSTARD = '#f0bb4f', INK = '#0f1728'
const CORNERS = ['Top left', 'Top right', 'Bottom right', 'Bottom left']
const LOUPE = 152
/** How long a newly found tile glows, in milliseconds. */
const GLOW = 700
/** Pointer travel, in screen pixels, that turns a tap into a drag. */
const SLIP = 8

const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Put four corners in order round the tile, starting at the top left. */
export function inOrder(points: Point[]): Quad {
  const x = points.reduce((s, p) => s + p[0], 0) / 4, y = points.reduce((s, p) => s + p[1], 0) / 4
  const round = [...points].sort((a, b) => Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x))
  const first = round.reduce((best, p, i) => (p[0] + p[1] < round[best][0] + round[best][1] ? i : best), 0)
  return [0, 1, 2, 3].map((i) => round[(first + i) % 4]) as Quad
}

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

/** What the stage shows, kept so that a person can come back to it. */
export interface Scene {
  floor: Floor | null
  marks: Point[]
  laid: HTMLCanvasElement | null
  found: { quad: Quad; at: number }[]
  wipe: number
}

export class Stage {
  mode: Mode = 'look'
  marks: Point[] = []
  /** Called whenever the person changes the marks. */
  onMarks: () => void = () => {}
  onWipe: (share: number) => void = () => {}
  onZoom: (zoomed: boolean) => void = () => {}

  /** One colour for each settled tile, shown in the mode 'wear'. */
  colours: string[] = []

  private spot: Point = [0.5, 0.5]
  /** Tiles that were asked about the spot, and those among them that show it. */
  private asked: number[] = []
  private bright = new Set<number>()
  private floor: Floor | null = null
  private laid: HTMLCanvasElement | null = null
  private found: { quad: Quad; at: number }[] = []
  private wipe = 1
  private view = { k: 1, x: 0, y: 0 }
  private fitted = true
  private due = 0
  private size: Point = [0, 0]
  /** Which opening sweep is running. Zero once the person takes over. */
  private sweep = 0
  private glide = 0
  private pointers = new Map<number, Point>()
  private grab: { kind: 'pan' | 'wipe' | 'tile'; start: Point; from: Point; moved: boolean; marks: Point[] } | null = null
  private pinch: { gap: number; middle: Point } | null = null
  private canvas: HTMLCanvasElement
  private handles: HTMLButtonElement[]
  private loupe: HTMLCanvasElement
  private root: HTMLElement
  /** True while the wipe has keyboard focus, so the divider can show it. */
  focused = false

  constructor(root: HTMLElement) {
    this.root = root
    this.canvas = root.querySelector('canvas.photo')!
    this.loupe = root.querySelector('canvas.loupe')!
    this.handles = CORNERS.map((name, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'corner'
      b.setAttribute('aria-label', `${name} corner. Use the arrow keys to move it.`)
      this.hold(b, i)
      this.loupe.before(b)
      return b
    })
    new ResizeObserver(() => this.resized()).observe(root)
    this.listen()
  }

  show(floor: Floor, marks: Point[]) {
    this.floor = floor
    this.marks = marks
    this.clear()
    this.fit(false)
  }

  /** Forget a result, and keep the photo and marks. */
  clear() {
    this.laid = null
    this.found = []
    this.wipe = 1
    this.draw()
  }

  keep(): Scene {
    // While the opening sweep runs, the divider is on its way to the middle.
    return { floor: this.floor, marks: this.marks, laid: this.laid, found: this.found, wipe: this.sweep ? 0.5 : this.wipe }
  }

  bringBack({ wipe, ...scene }: Scene) {
    Object.assign(this, scene)
    this.sweep = 0
    this.setWipe(wipe)
    this.fit(false)
  }

  setMode(mode: Mode) {
    this.mode = mode
    this.root.dataset.mode = mode
    // Right away, not with the next picture, so that a corner can take the keyboard focus.
    this.pin()
    this.draw()
  }

  add(quad: Quad) {
    this.found.push({ quad, at: performance.now() })
    this.draw()
  }

  /** Light up the same spot on every tile. */
  point(u: number, v: number) {
    this.spot = [u, v]
    this.draw()
  }

  /** Light the spot on the tiles that were asked, with a yellow frame on those that show it. */
  frame(asked: number[], bright: number[]) {
    this.asked = asked
    this.bright = new Set(bright)
    this.draw()
  }

  /** Swap the first guesses for the final outlines. */
  settle(quads: Quad[]) {
    this.found = quads.map((quad) => ({ quad, at: -Infinity }))
    this.draw()
  }

  reveal(laid: Uint8ClampedArray<ArrayBuffer>) {
    if (!this.floor) return
    const c = document.createElement('canvas')
    c.width = this.floor.w; c.height = this.floor.h
    c.getContext('2d')!.putImageData(new ImageData(laid, c.width, c.height), 0, 0)
    this.laid = c
    this.fit(true)
    this.setMode('compare')
    const goal = 0.5
    if (calm()) return this.setWipe(goal)
    const began = performance.now(), mine = this.sweep = began
    // Sweep past the middle and settle there, so both the old and the new floor are seen.
    const step = (now: number) => {
      if (this.laid !== c || this.sweep !== mine) return
      const t = clamp((now - began) / 1900, 0, 1), ease = (v: number) => (v < 0.5 ? 2 * v * v : 1 - (2 - 2 * v) ** 2 / 2)
      this.setWipe(t < 0.65 ? 1 - 0.94 * ease(t / 0.65) : 0.06 + (goal - 0.06) * ease((t - 0.65) / 0.35))
      if (t < 1) requestAnimationFrame(step)
    }
    this.setWipe(1)
    requestAnimationFrame(step)
  }

  /** The photo, with the new floor on its right half. */
  halves(longest: number): HTMLCanvasElement {
    const { canvas, w, h } = this.floor!, k = Math.min(1, longest / Math.max(w, h)), c = document.createElement('canvas'), ctx = c.getContext('2d')!
    c.width = Math.round(w * k); c.height = Math.round(h * k)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(canvas, 0, 0, c.width, c.height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(c.width / 2, 0, c.width, c.height)
    ctx.clip()
    if (this.laid) ctx.drawImage(this.laid, 0, 0, c.width, c.height)
    ctx.restore()
    ctx.fillStyle = MUSTARD
    ctx.fillRect(c.width / 2 - 2, 0, 4, c.height)
    return c
  }

  /** The person moves the divider. That ends the opening sweep. */
  wipeBy(share: number) {
    this.sweep = 0
    this.setWipe(share)
  }

  private setWipe(share: number) {
    this.wipe = clamp(share, 0, 1)
    this.onWipe(this.wipe)
    this.draw()
  }

  fit(smooth = true) {
    if (!this.floor) return
    this.fitted = true
    this.go(this.whole(), smooth)
  }

  zoom(by: number, smooth = true) {
    const { width, height } = this.root.getBoundingClientRect()
    this.zoomAt(by, [width / 2, height / 2], smooth)
  }

  /** Move in close, so that the marked tile is easy to adjust. */
  closeUp() {
    if (!this.floor || this.marks.length < 4) return
    const { width, height } = this.root.getBoundingClientRect(), xs = this.marks.map((p) => p[0]), ys = this.marks.map((p) => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const k = Math.max(this.whole().k, Math.min((0.42 * width) / (x1 - x0), (0.42 * height) / (y1 - y0), 6))
    this.fitted = k <= this.whole().k
    this.go(this.inside({ k, x: width / 2 - ((x0 + x1) / 2) * k, y: height / 2 - ((y0 + y1) / 2) * k }), true)
  }

  /** Four corners in the middle of what is on screen, for people who do not use a pointer. */
  placeSquare() {
    if (!this.floor) return
    const { width, height } = this.root.getBoundingClientRect(), r = Math.min(width, height) / 8
    this.marks = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => this.within(this.toPhoto([width / 2 + x, height / 2 + y])))
    this.onMarks()
    this.draw()
  }

  focusCorner() { this.handles[0].focus({ preventScroll: true }) }

  /** Keep the middle of the picture in the middle when the window changes. */
  private resized() {
    const { width, height } = this.root.getBoundingClientRect(), [w, h] = this.size
    this.size = [width, height]
    if (!this.floor || !width || !height) return
    if (this.fitted || !w) return this.fit(false)
    cancelAnimationFrame(this.glide)
    const [x, y] = this.toPhoto([w / 2, h / 2]), k = Math.max(this.view.k, this.whole().k)
    this.view = this.inside({ k, x: width / 2 - x * k, y: height / 2 - y * k })
    this.draw()
  }

  private whole() {
    const { width, height } = this.root.getBoundingClientRect(), { w, h } = this.floor!
    const k = Math.min(width / w, height / h)
    return { k, x: (width - w * k) / 2, y: (height - h * k) / 2 }
  }

  private go(to: { k: number; x: number; y: number }, smooth: boolean) {
    cancelAnimationFrame(this.glide)
    if (!smooth || calm()) { this.view = to; return this.draw() }
    const from = this.view, began = performance.now()
    const step = (now: number) => {
      const t = clamp((now - began) / 320, 0, 1), e = 1 - (1 - t) ** 3, k = from.k * (to.k / from.k) ** e
      // Move so that the zoom and the slide end together.
      const share = Math.abs(to.k - from.k) < 1e-9 ? e : (k - from.k) / (to.k - from.k)
      this.view = { k, x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
      this.draw()
      if (t < 1) this.glide = requestAnimationFrame(step)
    }
    this.glide = requestAnimationFrame(step)
  }

  private zoomAt(by: number, [x, y]: Point, smooth: boolean) {
    if (!this.floor) return
    const base = this.whole().k, k = clamp(this.view.k * by, base, Math.max(base * 2, 8)), f = k / this.view.k
    this.fitted = k <= base * 1.001
    this.go(this.fitted ? this.whole() : this.inside({ k, x: x - (x - this.view.x) * f, y: y - (y - this.view.y) * f }), smooth)
  }

  /** Keep the photo from being dragged off the stage. */
  private inside(v: { k: number; x: number; y: number }) {
    const { width, height } = this.root.getBoundingClientRect(), w = this.floor!.w * v.k, h = this.floor!.h * v.k
    return {
      k: v.k,
      x: w <= width ? (width - w) / 2 : clamp(v.x, width - w, 0),
      y: h <= height ? (height - h) / 2 : clamp(v.y, height - h, 0),
    }
  }

  private toPhoto = ([x, y]: Point): Point => [(x - this.view.x) / this.view.k, (y - this.view.y) / this.view.k]
  private toScreen = ([x, y]: Point): Point => [x * this.view.k + this.view.x, y * this.view.k + this.view.y]
  private within = ([x, y]: Point): Point => [clamp(x, 0, this.floor!.w - 1), clamp(y, 0, this.floor!.h - 1)]

  /** The part of the stage the photo covers, left to right. */
  private span(): [number, number] {
    const { width } = this.root.getBoundingClientRect()
    return [Math.max(0, this.view.x), Math.min(width, this.view.x + this.floor!.w * this.view.k)]
  }

  private listen() {
    const c = this.canvas
    const at = (e: PointerEvent): Point => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    c.addEventListener('pointerdown', (e) => {
      if (!this.floor || (e.pointerType === 'mouse' && e.button)) return
      const p = at(e)
      c.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, p)
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        this.pinch = { gap: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
        this.grab = null
        return
      }
      const [left, right] = this.span(), divider = left + this.wipe * (right - left)
      const wipes = this.mode === 'compare' && (this.fitted || Math.abs(p[0] - divider) < 36)
      const kind = wipes ? 'wipe' : this.mode === 'adjust' && this.over(this.toPhoto(p)) ? 'tile' : 'pan'
      if (wipes) this.sweep = 0
      this.grab = { kind, start: p, from: [this.view.x, this.view.y], moved: false, marks: this.marks }
      if (wipes && e.pointerType === 'mouse') this.wipeTo(p[0])
    })
    c.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return
      const p = at(e)
      this.pointers.set(e.pointerId, p)
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        this.view = { ...this.view, x: this.view.x + middle[0] - this.pinch.middle[0], y: this.view.y + middle[1] - this.pinch.middle[1] }
        this.zoomAt(gap / this.pinch.gap, middle, false)
        this.pinch = { gap, middle }
        return
      }
      const g = this.grab
      if (!g) return
      const dx = p[0] - g.start[0], dy = p[1] - g.start[1]
      if (!g.moved && Math.hypot(dx, dy) < SLIP) return
      g.moved = true
      if (g.kind === 'wipe') this.wipeTo(p[0])
      else if (g.kind === 'tile') this.shift(g.marks, dx / this.view.k, dy / this.view.k)
      else if (!this.fitted) { this.view = this.inside({ k: this.view.k, x: g.from[0] + dx, y: g.from[1] + dy }); this.draw() }
    })
    const end = (e: PointerEvent) => {
      const g = this.grab, p = this.pointers.get(e.pointerId)
      this.pointers.delete(e.pointerId)
      if (this.pointers.size < 2) this.pinch = null
      if (!this.pointers.size) this.grab = null
      if (e.type !== 'pointerup' || !g || g.moved || !p) return
      if (g.kind === 'wipe') this.wipeTo(p[0])
      else if (this.mode === 'place' && this.marks.length < 4) this.place(this.toPhoto(p))
    }
    c.addEventListener('pointerup', end)
    c.addEventListener('pointercancel', end)
    // Pinching on a trackpad arrives as a wheel with ctrl held. A plain wheel still scrolls the page.
    c.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const r = c.getBoundingClientRect()
      this.zoomAt(Math.exp(-e.deltaY * 0.01), [e.clientX - r.left, e.clientY - r.top], false)
    }, { passive: false })
  }

  private wipeTo(x: number) {
    const [left, right] = this.span()
    this.wipeBy((x - left) / (right - left))
  }

  private place(p: Point) {
    const { w, h } = this.floor!
    if (p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > h) return
    this.marks = [...this.marks, this.within(p)]
    if (this.marks.length === 4) this.marks = inOrder(this.marks)
    this.onMarks()
    this.draw()
  }

  /** Move all four corners, as far as the photo allows. */
  private shift(marks: Point[], dx: number, dy: number) {
    const { w, h } = this.floor!, xs = marks.map((p) => p[0]), ys = marks.map((p) => p[1])
    const x = clamp(dx, -Math.min(...xs), w - 1 - Math.max(...xs)), y = clamp(dy, -Math.min(...ys), h - 1 - Math.max(...ys))
    this.marks = marks.map((p) => [p[0] + x, p[1] + y])
    this.onMarks()
    this.draw()
  }

  private over([x, y]: Point): boolean {
    let inside = false
    this.marks.forEach((a, i) => {
      const b = this.marks[(i + 1) % this.marks.length]
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
    })
    return inside
  }

  /** Make one corner handle work by mouse, touch and keyboard. */
  private hold(b: HTMLButtonElement, i: number) {
    let start: Point | null = null, from: Point = [0, 0]
    const move = (p: Point) => {
      this.marks = this.marks.map((m, k) => (k === i ? this.within(p) : m))
      this.onMarks()
      this.draw()
      this.magnify(i)
    }
    const drop = () => { start = null; this.loupe.hidden = true }
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button) return
      b.setPointerCapture(e.pointerId)
      start = [e.clientX, e.clientY]; from = this.marks[i]
      this.magnify(i)
    })
    b.addEventListener('pointermove', (e) => { if (start) move([from[0] + (e.clientX - start[0]) / this.view.k, from[1] + (e.clientY - start[1]) / this.view.k]) })
    b.addEventListener('pointerup', drop)
    b.addEventListener('pointercancel', drop)
    b.addEventListener('blur', drop)
    b.addEventListener('focus', () => this.bring(this.marks[i]))
    b.addEventListener('keydown', (e) => {
      const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Point>)[e.key]
      if (!way) return
      e.preventDefault()
      const far = e.shiftKey ? 10 : 1, [x, y] = this.marks[i]
      move([x + way[0] * far, y + way[1] * far])
    })
  }

  /** Move the view so that a point can be seen. */
  private bring(p: Point) {
    const { width, height } = this.root.getBoundingClientRect(), [x, y] = this.toScreen(p), edge = 24
    if (x >= edge && y >= edge && x <= width - edge && y <= height - edge) return
    cancelAnimationFrame(this.glide)
    this.view = this.inside({ k: this.view.k, x: width / 2 - p[0] * this.view.k, y: height / 2 - p[1] * this.view.k })
    this.pin()
    this.draw()
  }

  /** Show the photo around one corner, much larger, away from the finger. */
  private magnify(i: number) {
    if (!this.floor) return
    const { width, height } = this.root.getBoundingClientRect(), dpr = devicePixelRatio || 1, l = this.loupe, ctx = l.getContext('2d')!
    const [px, py] = this.marks[i], [sx, sy] = this.toScreen(this.marks[i]), z = clamp(this.view.k * 4, 2.5, 10)
    l.hidden = false
    l.width = l.height = LOUPE * dpr
    // Above the finger if there is room, else below it, else beside it.
    const far = 40, above = sy - LOUPE - far, below = sy + far, beside = above < 6 && below + LOUPE > height - 6
    const left = beside ? (sx + far + LOUPE < width - 6 ? sx + far : sx - LOUPE - far) : sx - LOUPE / 2
    l.style.left = `${clamp(left, 6, width - LOUPE - 6)}px`
    l.style.top = `${beside ? clamp(sy - LOUPE / 2, 6, height - LOUPE - 6) : above < 6 ? below : above}px`
    ctx.scale(dpr, dpr)
    ctx.fillStyle = INK
    ctx.fillRect(0, 0, LOUPE, LOUPE)
    ctx.translate(LOUPE / 2, LOUPE / 2)
    ctx.scale(z, z)
    ctx.translate(-px - 0.5, -py - 0.5)
    ctx.imageSmoothingEnabled = z < 5
    ctx.drawImage(this.floor.canvas, 0, 0)
    ctx.translate(0.5, 0.5)
    ctx.beginPath()
    this.marks.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.lineWidth = 3.5 / z; ctx.strokeStyle = INK; ctx.stroke()
    ctx.lineWidth = 1.5 / z; ctx.strokeStyle = MUSTARD; ctx.stroke()
  }

  /** Put the corner handles where the corners are. */
  private pin() {
    const marking = this.mode === 'adjust' && this.marks.length === 4
    this.handles.forEach((b, i) => {
      b.hidden = !marking
      if (marking) { const [x, y] = this.toScreen(this.marks[i]); b.style.transform = `translate(${x}px, ${y}px)` }
    })
  }

  /** Ask for a new picture. Many changes in one frame are drawn once. */
  draw() {
    if (!this.due) this.due = requestAnimationFrame(() => { this.due = 0; this.paint() })
  }

  private paint() {
    const { width, height } = this.root.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), c = this.canvas, ctx = c.getContext('2d')!
    if (c.width !== Math.round(width * dpr) || c.height !== Math.round(height * dpr)) { c.width = Math.round(width * dpr); c.height = Math.round(height * dpr) }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, c.width, c.height)
    this.pin()
    this.canvas.style.touchAction = this.fitted ? 'pan-y' : 'none'
    this.onZoom(!this.fitted)
    if (!this.floor) return
    const { k, x, y } = this.view, { w, h } = this.floor
    const photo = () => ctx.drawImage(this.floor!.canvas, x, y, w * k, h * k)
    const path = (quads: Point[][]) => {
      ctx.beginPath()
      for (const q of quads) { q.forEach((p, i) => { const [a, b] = this.toScreen(p); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b) }); if (q.length > 2) ctx.closePath() }
    }
    ctx.scale(dpr, dpr)
    ctx.imageSmoothingQuality = 'high'
    photo()

    if (this.mode === 'watch') {
      // Dim the room, and let every tile that is found light up.
      ctx.fillStyle = 'rgba(15, 23, 40, 0.68)'
      ctx.fillRect(x, y, w * k, h * k)
      ctx.save()
      path(this.found.map((f) => f.quad))
      ctx.clip()
      photo()
      ctx.restore()
      const now = performance.now(), fresh = calm() ? [] : this.found.filter((f) => now - f.at < GLOW)
      for (const f of fresh) {
        ctx.globalAlpha = 0.75 * (1 - (now - f.at) / GLOW)
        ctx.fillStyle = MUSTARD
        path([f.quad])
        ctx.fill()
      }
      ctx.globalAlpha = 1
      if (fresh.length) this.draw()
    }

    if (this.mode === 'spots') {
      const [u, v] = this.spot.map((c) => clamp(c - PIECE / 2, 0, 1 - PIECE))
      const patches = this.asked.map((i) => {
        const m = fitQuad([...UNIT], [...this.found[i].quad])
        return m ? UNIT.map(([a, b]) => apply(m, u + a * PIECE, v + b * PIECE)) : []
      })
      ctx.fillStyle = 'rgba(15, 23, 40, 0.68)'
      ctx.fillRect(x, y, w * k, h * k)
      ctx.save()
      path(patches)
      ctx.clip()
      photo()
      ctx.restore()
      for (const on of [false, true]) {
        ctx.lineWidth = on ? 2.5 : 1; ctx.strokeStyle = on ? MUSTARD : '#c3cad8'
        path(patches.filter((_, k) => this.bright.has(this.asked[k]) === on))
        ctx.stroke()
      }
    }

    if (this.mode === 'wear') {
      ctx.fillStyle = 'rgba(15, 23, 40, 0.55)'
      ctx.fillRect(x, y, w * k, h * k)
      ctx.globalAlpha = 0.8
      this.found.forEach(({ quad }, i) => {
        ctx.fillStyle = this.colours[i] ?? INK
        path([quad])
        ctx.fill()
      })
      ctx.globalAlpha = 1
    }

    if (this.mode === 'compare' && this.laid) {
      const [left, right] = this.span(), at = left + this.wipe * (right - left)
      ctx.save()
      ctx.beginPath()
      ctx.rect(at, 0, width - at, height)
      ctx.clip()
      ctx.drawImage(this.laid, x, y, w * k, h * k)
      ctx.restore()
      const top = Math.max(0, y), low = Math.min(height, y + h * k), middle = (top + low) / 2
      ctx.fillStyle = INK
      ctx.fillRect(at - 2.5, top, 5, low - top)
      ctx.fillStyle = MUSTARD
      ctx.fillRect(at - 1.5, top, 3, low - top)
      if (this.focused) { ctx.fillStyle = '#fff'; ctx.fillRect(at - 26, middle - 26, 52, 52) }
      ctx.fillStyle = INK
      ctx.fillRect(at - 23, middle - 23, 46, 46)
      ctx.fillStyle = MUSTARD
      ctx.fillRect(at - 20, middle - 20, 40, 40)
      ctx.fillStyle = INK
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(at + s * 5, middle - 7); ctx.lineTo(at + s * 13, middle); ctx.lineTo(at + s * 5, middle + 7); ctx.fill() }
    }

    if (this.marks.length && ['look', 'place', 'adjust'].includes(this.mode)) {
      path([this.marks])
      ctx.lineJoin = 'round'
      ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke()
      ctx.lineWidth = 3; ctx.strokeStyle = MUSTARD; ctx.stroke()
      if (this.mode === 'place') for (const p of this.marks) {
        const [a, b] = this.toScreen(p)
        ctx.fillStyle = INK; ctx.fillRect(a - 7, b - 7, 14, 14)
        ctx.fillStyle = MUSTARD; ctx.fillRect(a - 4.5, b - 4.5, 9, 9)
      }
    }
  }
}
