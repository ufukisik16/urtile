/** What the real tiles say about each spot of the rebuilt one. */

import { glow, relight, STRAY } from './combine.ts'
import type { Tile } from './combine.ts'
import { multiply } from './geometry.ts'
import type { Matrix } from './geometry.ts'
import { openPhoto, read } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import { whole } from './lay.ts'
import { blur, fine, plane } from './pixels.ts'
import type { Plane } from './pixels.ts'
import { LINES, VISIBLE } from './wear.ts'
import type { Sorted } from './wear.ts'

/** Size of the agreement map. */
export const SPOTS = 80

/** For every spot: the share of real tiles that look like the rebuilt tile there, once the light is evened out. */
export function agreeing(photo: Photo, copies: Copy[], tile: Tile): Plane {
  const source = openPhoto(tile.rgba, tile.n, tile.n), light = glow(source, whole(tile.n)), out = plane(SPOTS, SPOTS)
  // A little softness, so that a tile sitting half a pixel off does not count as a different tile.
  const soft = (planes: Plane[]) => planes.map((p) => blur(p, 1))
  const [l, r, y] = soft(read(source, whole(tile.n), SPOTS))
  for (const { matrix } of copies) {
    const [a, b, c] = soft(relight(read(photo, matrix, SPOTS), glow(photo, matrix), light))
    for (let i = 0; i < out.data.length; i++) {
      const far = (a.data[i] - l.data[i]) ** 2 + 0.5 * ((b.data[i] - r.data[i]) ** 2 + (c.data[i] - y.data[i]) ** 2)
      if (far < STRAY * STRAY) out.data[i] += 1 / copies.length
    }
  }
  return out
}

/** Width of the piece shown around a spot, in tiles. */
export const PIECE = 0.24
const LOOK = 48
/** A piece shows the lines when its fine detail is at least this much like the rebuilt tile's. A piece from a wrong spot passes less than one time in ten: npm run bench:wear. */
const SHOWS = 0.4
/** Fine detail weaker than this, in grey levels, is not a line. */
const LINE = 0.8

/** Reads a square window of a tile, PIECE tiles wide, with the spot (u, v) in the middle or as near to it as the edge allows. */
export function windowAt(m: Matrix, u: number, v: number): Matrix {
  const at = (x: number) => Math.min(1 - PIECE, Math.max(0, x - PIECE / 2))
  return multiply(m, new Float64Array([PIECE, 0, at(u), 0, PIECE, at(v), 0, 0, 1]))
}

export interface Spot {
  /** For each copy: does it still show the lines here? Null when the rebuilt tile has no lines here. */
  shows: boolean[] | null
  /** The copies, from the one that shows this spot best to the one that shows it worst. */
  order: number[]
}

/**
 * Look at one spot on every real tile. Bold edges hardly wear, so where there are faint lines, only those count.
 * The bench reads the real tiles at another spot, to learn what chance gives.
 */
export function inspect(photo: Photo, copies: Copy[], tile: Tile, design: Sorted, u: number, v: number, [ru, rv] = [u, v]): Spot {
  // Pieces are cut a little larger, and only the middle is compared, because blurring is unsure at the border.
  const n = LOOK / PIECE, w = LOOK + 12, view = (p: Photo, m: Matrix, x: number, y: number) => fine(read(p, windowAt(m, x, y), LOOK, 6)[0], n)
  const ideal = view(openPhoto(tile.rgba, tile.n, tile.n), whole(tile.n), u, v), place = windowAt(whole(1), u, v)
  const all: number[] = [], faint: number[] = [], weight = new Float32Array(w * w)
  for (let y = 6; y < LOOK + 6; y++) for (let x = 6; x < LOOK + 6; x++) {
    const tu = place[0] * ((x - 5.5) / LOOK) + place[2] + 0.5, tv = place[4] * ((y - 5.5) / LOOK) + place[5] + 0.5
    const at = Math.min(design.n - 1, Math.floor(tv * design.n)) * design.n + Math.min(design.n - 1, Math.floor(tu * design.n)), p = y * w + x
    weight[p] = design.weight[at]
    all.push(p)
    if (design.kind[at] === LINES) faint.push(p)
  }
  const strength = (l: number[]) => Math.sqrt(l.reduce((s, p) => s + ideal.data[p] ** 2, 0) / (l.length || 1))
  const chosen = faint.length > all.length * 0.15 && strength(faint) >= VISIBLE ? faint : all
  const like = copies.map((c) => {
    const real = view(photo, c.matrix, ru, rv).data
    let best = -1
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      let ab = 0, aa = 0, bb = 0
      for (const p of chosen) { const a = ideal.data[p], b = real[p + dy * w + dx]; ab += weight[p] * a * b; aa += weight[p] * a * a; bb += weight[p] * b * b }
      best = Math.max(best, ab / Math.sqrt(aa * bb + 1e-12))
    }
    return best
  })
  return {
    shows: strength(chosen) < LINE ? null : like.map((l) => l >= SHOWS),
    order: like.map((_, i) => i).sort((a, b) => like[b] - like[a]),
  }
}
