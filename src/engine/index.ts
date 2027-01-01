/** The whole run: a photo and one marked tile in, the original tile out. */

import { closest, combine, judge, percentile } from './combine.ts'
import type { Judged, Tile } from './combine.ts'
import { corners, sides } from './geometry.ts'
import type { Quad } from './geometry.ts'
import { findGrid, markMatrix, openPhoto, solidity } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import type { Plane } from './pixels.ts'
import { register } from './register.ts'
import { deepen, measureWear, sortDesign } from './wear.ts'
import type { Wear } from './wear.ts'

/** Size at which tiles are aligned and compared. */
export const WORK = 160
/** Fewer copies than this and the result says more about the photo than the tile. */
export const ENOUGH = 12

/** Below this share of filled places, the mark probably does not sit on one tile. See bench/marks.ts. */
export const SOLID = 0.67

export type Step = 'find' | 'align' | 'combine'
export type Progress =
  | { type: 'found'; i: number; j: number; quad: Quad }
  | { type: 'step'; step: Step; share: number }

export type Outcome =
  | { ok: false; reason: 'mark' | 'few'; found: number }
  | {
      ok: true
      tile: Tile
      /** The tile before its faint lines were made stronger. */
      mean: Tile
      wear: Wear
      /** How large the tiles are in the photo, in pixels. The rebuilt tile can be larger, but holds no more detail. */
      side: number
      /** Every copy on the floor. */
      copies: Judged[]
      /** The copies the tile was made from: those shown large enough. */
      used: Judged[]
      found: number
      /** Share of the places around the copies that hold a copy too. */
      solid: number
      design: Plane[]
    }

export interface Options {
  progress?: (p: Progress) => void
  /** Cells that must not be read at all. Only the bench uses this. */
  hide?: (i: number, j: number) => boolean
  /** Fewest copies to accept. */
  enough?: number
}

/** How large the tiles are in the photo, in pixels along their longest side. */
export const photoSize = (copies: Copy[]): number => percentile(copies.map((c) => Math.max(...sides(corners(c.matrix, 0, 0)))), 0.75)

/** Pick an output size close to that. */
export function outputSize(side: number): number {
  return Math.min(640, Math.max(WORK, Math.round(side / 16) * 16))
}

export function rebuild(photo: Photo, mark: Quad, { progress, hide, enough = ENOUGH }: Options = {}): Outcome {
  const step = (name: Step) => (share: number) => progress?.({ type: 'step', step: name, share })
  if (!markMatrix(photo, mark)) return { ok: false, reason: 'mark', found: 0 }
  step('find')(0)
  const found = findGrid(photo, mark, { hide, found: (quad, i, j) => progress?.({ type: 'found', i, j, quad }) })
  if (found.length < enough) return { ok: false, reason: 'few', found: found.length }
  step('align')(0)
  const { copies: aligned, design } = register(photo, found, WORK, step('align'))
  if (aligned.length < enough) return { ok: false, reason: 'few', found: aligned.length }
  const { copies, crispness } = judge(aligned, design), used = closest(copies, enough)
  step('combine')(0)
  const side = photoSize(used), mean = combine(photo, used, outputSize(side), { crispness }, (share) => step('combine')(share * 0.6))
  const finished = finish(photo, copies, used, mean)
  step('combine')(1)
  return { ok: true, ...finished, mean, side, copies, used, found: found.length, solid: solidity(photo, copies), design }
}

/** Averaging in worn tiles leaves faint lines pale. Where wear can be measured, they get their strength back. */
function finish(photo: Photo, copies: Judged[], used: Judged[], mean: Tile): { tile: Tile; wear: Wear } {
  try {
    const wear = measureWear(photo, copies, mean)
    return { wear, tile: wear.doubt ? mean : deepen(mean, sortDesign(mean), wear.gain, used.length) }
  } catch {
    // It needs a second copy of the floor. A device without room for that still gets its tile.
    return { tile: mean, wear: { kept: copies.map(() => 1), gain: 1, best: 0, worst: 0, trust: 0, faint: 0, bold: 0, doubt: 'failed' } }
  }
}

export { openPhoto }
export type { Copy, Judged, Photo, Quad, Tile }
