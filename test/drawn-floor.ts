/** Draws a floor whose tile, camera and damage are all known, so tests have answers the engine did not make. */

import type { Tile } from '../src/engine/combine.ts'
import type { Quad } from '../src/engine/geometry.ts'
import { blur, plane } from '../src/engine/pixels.ts'

type Rgb = [number, number, number]

/** The true design: a lopsided shape in three colours with thin lines. u and v run from 0 to 1. */
export function lopsided(u: number, v: number): Rgb {
  if (Math.abs(v - 0.12) < 0.018 || Math.abs(u - 0.3 - 0.2 * v) < 0.014) return [40, 45, 70]
  if (Math.hypot(u - 0.68, v - 0.34) < 0.17) return [175, 60, 45]
  if (u < 0.42 && v > 0.52 && u + v > 0.72) return [60, 95, 140]
  return [222, 210, 182]
}

/** The same grey everywhere once colour is ignored, so only colour can tell which way up it lies. */
export function colourOnly(u: number, v: number): Rgb {
  // Both have a light value of 120 by the usual 0.299, 0.587, 0.114 weights.
  const red: Rgb = [200, 86.9, 80], blue: Rgb = [60, 134.8, 201.2]
  return u + v < 1 ? red : blue
}

export interface Drawing {
  w: number
  h: number
  design?: (u: number, v: number) => Rgb
  /** Columns and rows of tiles; everything else is plain floor. */
  columns: number
  rows: number
  /** Quarter turns of the tile at (i, j), anticlockwise. */
  turn?: (i: number, j: number) => number
  /** Photo position of a floor point given in tile units. */
  camera: (x: number, y: number) => [number, number]
  /** Floor point for a photo position. Must undo `camera`. */
  back: (x: number, y: number) => [number, number]
  /** Damage: changes the colour of a floor point. */
  damage?: (rgb: Rgb, x: number, y: number) => Rgb
  noise?: number
}

/** A small repeatable random number maker. */
export function dice(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function draw(d: Drawing): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(d.w * d.h * 4), roll = dice(7), design = d.design ?? lopsided, S = 3
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const sum = [0, 0, 0]
      for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) {
        const [fx, fy] = d.back(x + (a + 0.5) / S - 0.5, y + (b + 0.5) / S - 0.5)
        const i = Math.floor(fx), j = Math.floor(fy)
        let c: Rgb = [150, 146, 140]
        if (i >= 0 && j >= 0 && i < d.columns && j < d.rows) {
          let u = fx - i, v = fy - j
          // Lying a quarter turn anticlockwise, a tile shows at (u, v) what was at (1 - v, u).
          for (let q = (d.turn?.(i, j) ?? 0) % 4; q > 0; q--) [u, v] = [1 - v, u]
          c = design(u, v)
        }
        if (d.damage) c = d.damage(c, fx, fy)
        for (let k = 0; k < 3; k++) sum[k] += c[k]
      }
      for (let k = 0; k < 3; k++) out[(y * d.w + x) * 4 + k] = sum[k] / (S * S) + (roll() - 0.5) * 2 * (d.noise ?? 0)
      out[(y * d.w + x) * 4 + 3] = 255
    }
  return out
}

/** A camera that looks at the floor at an angle: rows shrink towards the top of the photo. */
export function tilted(size: number, left: number, top: number, tilt: number): Pick<Drawing, 'camera' | 'back'> {
  return {
    camera: (x, y) => { const s = 1 / (1 + tilt * (8 - y)); return [left + size * x * s + 300 * (1 - s), top + size * 8 * s - size * (8 - y) * s * 0.9] },
    back: (px, py) => {
      // py = top + size * s * (8 - 0.9 z), with z = 8 - y and s = 1 / (1 + tilt * z)
      const p = (py - top) / size, z = (8 - p) / (p * tilt + 0.9), s = 1 / (1 + tilt * z)
      return [(px - left - 300 * (1 - s)) / (size * s), 8 - z]
    },
  }
}

export const cornersOf = (d: Pick<Drawing, 'camera'>, i: number, j: number): Quad => [d.camera(i, j), d.camera(i + 1, j), d.camera(i + 1, j + 1), d.camera(i, j + 1)]

export interface WornFloor {
  drawing: Drawing
  rgba: Uint8ClampedArray<ArrayBuffer>
  /** How much of its faint lines the tile at (i, j) has lost, from 0 to 1. */
  lost: (i: number, j: number) => number
}

/** The faint lines of wornFloor. With `reach`, everything that close to the middle of a line. */
const faintLine = (u: number, v: number, reach?: number) =>
  [0.14, 0.29, 0.44, 0.59, 0.74, 0.89].some((a) => Math.abs(v - a) < (reach ?? 0.012)) || [0.2, 0.5, 0.8].some((a) => Math.abs(u - a - 0.06 * Math.sin(9 * v)) < (reach ?? 0.011))

/** Ten by ten tiles of bold shapes and faint lines. A path runs down the middle, where the lines are walked away. With `away` the far end is worn instead. `wide` makes the path wider. */
export function wornFloor({ tilt = 0, blurFar = 0, blurAll = 0, worn = true, lines = true, side = 0, away = false, wide = 2.6 } = {}): WornFloor {
  const N = 10, roll = dice(21), size = side || (tilt ? 130 : 75), view = tilted(size, 30, 20, tilt)
  const table = Array.from({ length: N * N }, (_, k) => {
    const i = k % N, j = Math.floor(k / N), path = 1.15 - Math.abs(i - 4.5 - (j - 5) * 0.3) / wide + (roll() - 0.5) * 0.25
    return away ? 1 - j / 9 : worn ? Math.max(0, Math.min(1, path)) : 0
  })
  const lost = (i: number, j: number) => table[j * N + i]
  const bold = (u: number, v: number): Rgb => (Math.hypot(u - 0.64, v - 0.36) < 0.2 ? [60, 72, 110] : u + v < 0.42 ? [150, 62, 50] : [222, 210, 182])
  const drawing: Drawing = {
    w: 1000, h: 900, columns: N, rows: N, ...view, noise: 6, design: bold,
    damage: (c, x, y) => {
      const i = Math.floor(x), j = Math.floor(y)
      if (!lines || i < 0 || j < 0 || i >= N || j >= N || !faintLine(x - i, y - j)) return c
      const dark = 0.72 + 0.28 * lost(i, j)
      return [c[0] * dark, c[1] * dark, c[2] * dark]
    },
  }
  const rgba = draw(drawing)
  if (blurFar || blurAll) {
    // Out of focus towards the top of the photo, which is the far end of a tilted floor.
    const { w, h } = drawing
    for (let k = 0; k < 3; k++) {
      const sharp = plane(w, h)
      for (let p = 0; p < w * h; p++) sharp.data[p] = rgba[p * 4 + k]
      const soft = blur(sharp, blurFar || blurAll)
      for (let y = 0; y < h; y++) {
        const m = blurAll ? 1 : Math.max(0, Math.min(1, (h * 0.55 - y) / (h * 0.2)))
        for (let x = 0; x < w; x++) rgba[(y * w + x) * 4 + k] = sharp.data[y * w + x] * (1 - m) + soft.data[y * w + x] * m
      }
    }
  }
  return { drawing, rgba, lost }
}

/** How much darker the faint lines of a rebuilt wornFloor tile are than the plain ground beside them, in grey levels. Read straight from the picture, away from the bold shapes. */
export function lineDepth({ n, rgba }: Tile): number {
  const sum = [0, 0], count = [0, 0]
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n, v = (y + 0.5) / n, p = (y * n + x) * 4
    if (Math.hypot(u - 0.64, v - 0.36) < 0.26 || u + v < 0.5 || Math.min(u, v) < 0.05 || Math.max(u, v) > 0.95) continue
    const line = faintLine(u, v, 0.007), k = line ? 0 : 1
    if (!line && faintLine(u, v, 0.045)) continue
    sum[k] += 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]; count[k]++
  }
  return sum[1] / count[1] - sum[0] / count[0]
}
