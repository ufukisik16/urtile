/** The proof behind the rebuilt tile, and the words and colours of the wear map. */

import { PIECE, SPOTS } from '../engine/evidence.ts'
import type { Point } from '../engine/geometry.ts'
import type { Wear } from '../engine/wear.ts'
import type { FromWorker, Picture } from '../worker/messages.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
/** The piece around a spot stays inside the tile. */
const clamp = (v: number) => Math.max(PIECE / 2, Math.min(1 - PIECE / 2, v))
/** Below this share of real tiles that agree, a part of the tile gets stripes. */
const SPLIT = 0.6

function put(canvas: HTMLCanvasElement, { n, rgba }: Picture) {
  canvas.width = canvas.height = n
  canvas.getContext('2d')!.putImageData(new ImageData(rgba, n, n), 0, 0)
}

/** Lets a person pick a spot on the rebuilt tile, and shows that spot on real tiles. */
export class Proof {
  private spot: Point = [0.5, 0.5]
  private used = 0
  /** One question at a time. While it is open, only the newest spot is kept. */
  private busy = false
  private next = false
  private ask: (u: number, v: number) => void
  private say: (text: string) => void

  constructor(ask: (u: number, v: number) => void, say: (text: string) => void) {
    this.ask = ask
    this.say = say
    const pick = $('pick')
    const at = (e: PointerEvent) => { const r = pick.getBoundingClientRect(); this.move((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }
    pick.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button) return; pick.setPointerCapture(e.pointerId); at(e) })
    pick.addEventListener('pointermove', (e) => { if (pick.hasPointerCapture(e.pointerId)) at(e) })
    pick.addEventListener('keydown', (e) => {
      const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Point>)[e.key]
      if (!way) return
      e.preventDefault()
      const far = e.shiftKey ? 0.2 : 0.05
      this.move(this.spot[0] + way[0] * far, this.spot[1] + way[1] * far)
    })
  }

  start(tile: HTMLCanvasElement, used: number) {
    const copy = $<HTMLCanvasElement>('whole-tile')
    copy.width = copy.height = tile.width
    copy.getContext('2d')!.drawImage(tile, 0, 0)
    $('stripes').hidden = $('split').hidden = true
    this.used = used
    this.busy = this.next = false
    this.move(0.5, 0.5)
  }

  private move(u: number, v: number) {
    this.spot = [clamp(u), clamp(v)]
    const [left, top] = this.spot.map((c) => `${((c - PIECE / 2) * 100).toFixed(1)}%`)
    $('ring').style.cssText = `left:${left};top:${top};width:${PIECE * 100}%;height:${PIECE * 100}%`
    if (this.busy) { this.next = true; return }
    this.busy = true
    $('show-proof').setAttribute('aria-busy', 'true')
    this.ask(...this.spot)
  }

  answer({ shows, same, rebuilt, real }: Extract<FromWorker, { type: 'spot' }>) {
    put($<HTMLCanvasElement>('rebuilt'), rebuilt)
    $('pieces').replaceChildren(...real.map((p) => { const c = document.createElement('canvas'); put(c, p); return c }))
    const text = !shows
      ? `There are no lines here, only colour. ${same} of ${this.used} real tiles have the same colour.`
      : `${shows.length} of ${this.used} real tiles still show these lines.`
    $('fact').textContent = text
    $('key').hidden = !shows
    this.busy = false
    if (this.next) { this.next = false; this.move(...this.spot) }
    else {
      $('show-proof').removeAttribute('aria-busy')
      const [across, down] = this.spot.map((c) => Math.round(c * 100))
      if (document.activeElement === $('pick')) this.say(`${across}% across, ${down}% down. ${text}`)
    }
  }

  /** The question that was open will not be answered. */
  drop() {
    this.busy = this.next = false
    $('show-proof').removeAttribute('aria-busy')
  }

  /** Stripe the parts of the tile on which the real tiles do not agree. */
  doubts(agree: Float32Array) {
    const split = agree.some((v) => v < SPLIT), canvas = $<HTMLCanvasElement>('stripes')
    canvas.hidden = $('split').hidden = !split
    if (!split) return
    const n = SPOTS * 4, image = new ImageData(n, n)
    canvas.width = canvas.height = n
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (agree[(y >> 2) * SPOTS + (x >> 2)] >= SPLIT) continue
      image.data.set((x + y) % 14 < 7 ? [240, 187, 79, 255] : [15, 23, 40, 255], (y * n + x) * 4)
    }
    canvas.getContext('2d')!.putImageData(image, 0, 0)
  }
}

/** From worn to kept. Lightness falls all the way, so the map also reads without colour. Keep in step with .ramp in style.css. */
const RAMP = [[255, 214, 92], [170, 150, 108], [96, 100, 118], [38, 62, 128]]

export function wearColour(kept: number): string {
  const at = Math.max(0, Math.min(1, kept)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(at)), t = at - i
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * t)).join(' ')})`
}

/** The finding, and what stands behind it. */
export function wearWords(wear: Pick<Wear, 'kept' | 'doubt'>): [string, string] {
  if (wear.doubt === 'failed') return ['The wear could not be measured', 'This device could not do it. A smaller photo may work.']
  if (wear.doubt === 'plain') return ['Wear can’t be measured on this floor', 'It is measured on the faint lines of a design, and this photo shows none clearly.']
  if (wear.doubt === 'soft') return ['This photo can’t show the wear', 'It has too few sharp edges to tell wear from blur. Try a sharper photo, or one taken closer.']
  if (wear.doubt === 'noise') return ['This photo can’t show the wear', 'The differences between the tiles are no larger than the noise. They may be evenly kept, or the photo may not be sharp enough to tell.']
  if (wear.doubt === 'distance') return ['This photo can’t show the wear', 'Tiles further from the camera look more worn here, and distance alone could cause that. Try a photo taken from higher up.']
  const half = wear.kept.filter((k) => k < 0.5).length, all = wear.kept.length
  return [half ? `${half} of ${all} tiles have lost more than half of their faint lines` : `None of the ${all} tiles has lost more than half of its faint lines`,
    'Each tile is compared with the best-kept tiles in this photo. Blur in the photo is taken into account.']
}
