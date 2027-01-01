/** Put the rebuilt tile back into the photo, in every place where a copy was found. */

import { apply, corners, invert, sides } from './geometry.ts'
import type { Matrix } from './geometry.ts'
import { glow, relight } from './combine.ts'
import type { Tile } from './combine.ts'
import { openPhoto, read } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import { blur, haze, plane, stretch, toRgb } from './pixels.ts'
import type { Plane } from './pixels.ts'

/** Tiles reach this far past their edge, so that no gap shows between neighbours. */
const OVERLAP = 0.006

/** A matrix that reads a square picture of n x n pixels as one whole tile. */
export const whole = (n: number): Matrix => new Float64Array([n, 0, -0.5, 0, n, -0.5, 0, 0, 1])

/** Size at which contrast is compared, and the smaller one at which the light is worked out. */
const LOOK = 96, COARSE = 24
/** Reach of the median that follows the light closely, and of the one that looks past larger stains. */
const NEAR = 3, WIDE = 6
/** Where the two differ by more than this share, there is a stain or the edge of a shadow. */
const ODD = 0.08
/** A real tile can show the design this much weaker or stronger than the rebuilt one. More than that is a mistake. */
const WEAKEST = 0.5, STRONGEST = 1.6

/** A small version, in which each pixel is the mean of a block. */
const shrink = (p: Plane): Plane => {
  const f = p.w / COARSE, out = plane(COARSE, COARSE)
  for (let i = 0; i < p.data.length; i++) out.data[Math.floor(Math.floor(i / p.w) / f) * COARSE + Math.floor((i % p.w) / f)] += p.data[i] / (f * f)
  return out
}

/** The bold shapes alone: no noise, and no light. */
const bold = (p: Plane): Float32Array => { const a = blur(p, 1.5).data, b = haze(p, LOOK / 6).data; return a.map((v, i) => v - b[i]) }

/** The middle value around each pixel. Unlike a blur, it drops small marks and keeps the edge of a shadow sharp. */
function median(p: Plane, reach: number): Plane {
  const { w, h } = p, out = plane(w, h), near = new Float32Array((2 * reach + 1) ** 2)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = 0
    for (let v = Math.max(0, y - reach); v <= Math.min(h - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(w - 1, x + reach); u++) near[c++] = p.data[v * w + u]
    out.data[y * w + x] = near.subarray(0, c).sort()[c >> 1]
  }
  return out
}

/**
 * The light on a tile, from how bright the real tile is next to the new one. A shadow runs across the tile, and a stain mostly
 * lies inside it. So follow the brightness closely, but not in an odd patch that touches fewer than two sides of the tile.
 */
function lightOf(ratio: Plane): Plane {
  const { w, h } = ratio, near = median(ratio, NEAR), wide = median(ratio, WIDE), patch = new Float32Array(w * h)
  const odd = near.data.map((v, i) => (Math.abs(v - wide.data[i]) > ODD * wide.data[i] ? 1 : 0))
  for (let from = 0; from < odd.length; from++) {
    if (!odd[from]) continue
    const found = [from], sides = new Set<string>()
    odd[from] = 0
    for (const i of found) {
      const x = i % w, y = Math.floor(i / w)
      for (const [u, v, side] of [[x - 1, y, 'left'], [x + 1, y, 'right'], [x, y - 1, 'top'], [x, y + 1, 'bottom']] as const) {
        if (u < 0 || v < 0 || u >= w || v >= h) sides.add(side)
        else if (odd[v * w + u]) { odd[v * w + u] = 0; found.push(v * w + u) }
      }
    }
    if (sides.size < 2) for (const i of found) patch[i] = 1
  }
  // Cover the soft rim of the patch too.
  const stain = blur(plane(w, h, patch), 1).data
  return plane(w, h, near.data.map((v, i) => { const t = Math.min(1, 3 * stain[i]); return v * (1 - t) + wide.data[i] * t }))
}

/** What has to be known about the new tile to compare it with a real one. */
interface Fresh { bold: Float32Array[]; small: Plane[]; mid: number[] }
const study = (planes: Plane[]): Fresh => {
  const small = planes.map(shrink)
  return { bold: planes.map(bold), small, mid: small.map((p) => p.data.reduce((s, v) => s + v, 0) / p.data.length) }
}

/**
 * Show a new tile the way the photo shows the real one in its place: first its contrast and depth of colour,
 * which glare and distance change, then the light and shadow that fall on it.
 */
export function asSeen(tile: Plane[], fresh: Fresh, real: Plane[]): Plane[] {
  const n = tile[0].w, edge = LOOK * 0.06
  const small = real.map(shrink), { mid } = fresh
  const set = (v: number, k: number, strength: number) => mid[k] + strength * (v - mid[k])
  const shine = (strength: number) => lightOf(plane(COARSE, COARSE, fresh.small[0].data.map((v, i) => Math.min(6, Math.max(0.1, (small[0].data[i] + 2) / (Math.max(0, set(v, 0, strength)) + 2))))))
  // The bold shapes tell the contrast, because they do not wear. A shadow weakens them too, so look at them in the light found so far.
  const first = stretch(shine(1), LOOK, LOOK).data, strength = fresh.bold.map((f, k) => {
    const seen = bold(real[k])
    let xy = 0, xx = 0, c = 0
    for (let y = edge | 0; y < LOOK - edge; y++) for (let x = edge | 0; x < LOOK - edge; x++) { const i = y * LOOK + x, v = f[i] * first[i]; xy += v * seen[i]; xx += v * v; c++ }
    // Without bold shapes there is nothing to go by.
    return xx < c ? 1 : Math.min(STRONGEST, Math.max(WEAKEST, xy / xx))
  })
  const light = shine(strength[0])
  const tint = [1, 2].map((k) => blur(plane(COARSE, COARSE, fresh.small[k].data.map((v, i) => small[k].data[i] - set(v, k, strength[k]) * light.data[i])), COARSE / 8))
  const l = stretch(light, n, n).data, t = tint.map((p) => stretch(p, n, n).data)
  return [
    plane(n, n, tile[0].data.map((v, i) => Math.max(0, set(v, 0, strength[0])) * l[i])),
    ...[1, 2].map((k) => plane(n, n, tile[k].data.map((v, i) => set(v, k, strength[k]) * l[i] + t[k - 1][i]))),
  ]
}

/**
 * The photo with new tiles: same size, see-through where no tile was found. Each tile keeps the look it has in the photo.
 * With `plain` it only gets the soft light of its place. Measuring wear needs that, because there the new tile must not
 * learn anything else from the real one it is compared with.
 */
export function layFloor(photo: Photo, copies: Copy[], tile: Tile, plain = false): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(photo.w * photo.h * 4), source = openPhoto(tile.rgba, tile.n, tile.n), fresh = study(read(source, whole(tile.n), LOOK)), soft = glow(source, whole(tile.n))
  for (const { matrix } of copies) {
    const q = corners(matrix, 0, 0), n = Math.min(tile.n, Math.max(16, Math.round(Math.max(...sides(q)))))
    const seen = read(source, whole(tile.n), n)
    const [l, r, y] = plain ? relight(seen, soft, glow(photo, matrix)) : asSeen(seen, fresh, read(photo, matrix, LOOK)), back = invert(matrix)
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
