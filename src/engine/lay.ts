/** Put the rebuilt tile back into the photo, in every place where a copy was found. */

import { apply, corners, invert, sides } from './geometry.ts'
import type { Matrix } from './geometry.ts'
import { glow, relight } from './combine.ts'
import type { Tile } from './combine.ts'
import { openPhoto, read } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import { toRgb } from './pixels.ts'

/** Tiles reach this far past their edge, so that no gap shows between neighbours. */
const OVERLAP = 0.006

/** A matrix that reads a square picture of n x n pixels as one whole tile. */
export const whole = (n: number): Matrix => new Float64Array([n, 0, -0.5, 0, n, -0.5, 0, 0, 1])

/** The photo with new tiles: same size, see-through where no tile was found. Each tile keeps the light it has in the photo. */
export function layFloor(photo: Photo, copies: Copy[], tile: Tile): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(photo.w * photo.h * 4), source = openPhoto(tile.rgba, tile.n, tile.n), light = glow(source, whole(tile.n))
  for (const { matrix } of copies) {
    const q = corners(matrix, 0, 0), n = Math.min(tile.n, Math.max(16, Math.round(Math.max(...sides(q)))))
    const [l, r, y] = relight(read(source, whole(tile.n), n), light, glow(photo, matrix)), back = invert(matrix)
    const x0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[0]))) - 2), x1 = Math.min(photo.w - 1, Math.ceil(Math.max(...q.map((p) => p[0]))) + 2)
    const y0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[1]))) - 2), y1 = Math.min(photo.h - 1, Math.ceil(Math.max(...q.map((p) => p[1]))) + 2)
    for (let py = y0; py <= y1; py++)
      for (let px = x0; px <= x1; px++) {
        const [u, v] = apply(back, px, py)
        if (u < -OVERLAP || v < -OVERLAP || u > 1 + OVERLAP || v > 1 + OVERLAP) continue
        const cx = Math.min(n - 1.001, Math.max(0, u * n - 0.5)), cy = Math.min(n - 1.001, Math.max(0, v * n - 0.5))
        const ix = cx | 0, iy = cy | 0, ax = cx - ix, ay = cy - iy, p = iy * n + ix
        const at = (d: Float32Array) => (d[p] * (1 - ax) + d[p + 1] * ax) * (1 - ay) + (d[p + n] * (1 - ax) + d[p + n + 1] * ax) * ay
        const [red, green, blue] = toRgb(at(l.data), at(r.data), at(y.data)), o = (py * photo.w + px) * 4
        out[o] = red; out[o + 1] = green; out[o + 2] = blue; out[o + 3] = 255
      }
  }
  return out
}
