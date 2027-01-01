/** Cut one tile out of the photo and straighten it, for small pictures on the page. */

import { fit, UNIT } from '../engine/geometry.ts'
import type { Point } from '../engine/geometry.ts'
import type { Floor } from './photo.ts'

export function cut(floor: Floor, quad: Point[], n: number): ImageData | null {
  const m = fit([...UNIT], [...quad])
  if (!m) return null
  const xs = quad.map((p) => p[0]), ys = quad.map((p) => p[1])
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys)))
  const w = Math.min(floor.w, Math.ceil(Math.max(...xs)) + 2) - x0, h = Math.min(floor.h, Math.ceil(Math.max(...ys)) + 2) - y0
  if (w < 2 || h < 2) return null
  const source = floor.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x0, y0, w, h).data, out = new ImageData(n, n)
  // Small pictures average a few spots per pixel, so that fine lines do not flicker.
  const spots = Math.min(4, Math.max(1, Math.round(Math.max(w, h) / n)))
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let r = 0, g = 0, b = 0
    for (let s = 0; s < spots * spots; s++) {
      const u = (x + ((s % spots) + 0.5) / spots) / n, v = (y + (Math.floor(s / spots) + 0.5) / spots) / n, d = m[6] * u + m[7] * v + m[8]
      const px = Math.min(w - 1, Math.max(0, Math.round((m[0] * u + m[1] * v + m[2]) / d) - x0))
      const py = Math.min(h - 1, Math.max(0, Math.round((m[3] * u + m[4] * v + m[5]) / d) - y0)), p = (py * w + px) * 4
      r += source[p]; g += source[p + 1]; b += source[p + 2]
    }
    const o = (y * n + x) * 4, all = spots * spots
    out.data[o] = r / all; out.data[o + 1] = g / all; out.data[o + 2] = b / all; out.data[o + 3] = 255
  }
  return out
}

/** The found tiles, collected side by side in the order they were found. */
export class Haul {
  private canvas: HTMLCanvasElement
  private at = 0
  private across = 1
  private rows = 1
  private size = 1
  private gap = 1

  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas }

  empty() {
    const { width, height } = this.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1)
    this.gap = Math.round(3 * dpr)
    this.across = Math.max(1, Math.round(width / 50))
    this.canvas.width = Math.round(width * dpr); this.canvas.height = Math.round(height * dpr)
    this.size = Math.floor((this.canvas.width + this.gap) / this.across) - this.gap
    this.rows = Math.floor((this.canvas.height + this.gap) / (this.size + this.gap))
    this.at = 0
  }

  add(floor: Floor, quad: Point[]) {
    const x = this.at % this.across, y = Math.floor(this.at / this.across)
    if (this.size < 4 || y >= this.rows) return
    const tile = cut(floor, quad, this.size)
    if (!tile) return
    this.canvas.getContext('2d')!.putImageData(tile, x * (this.size + this.gap), y * (this.size + this.gap))
    this.at++
  }
}
