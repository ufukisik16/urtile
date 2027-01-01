/** How much of the design each tile has lost, and how sure we can be about it. */

import type { Tile } from './combine.ts'
import { area, corners } from './geometry.ts'
import { openPhoto, read } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import { layFloor, whole } from './lay.ts'
import { blur, fine, level, plane } from './pixels.ts'
import type { Plane } from './pixels.ts'

const SIZE = 160, MARGIN = 10
/** The tile is cut into this many blocks each way, to measure it twice. */
const BLOCKS = 6

export interface Wear {
  /** For every copy: the share of the faint lines that is left. 1 is as good as the best-kept tiles. */
  kept: number[]
  /** How much stronger the faint lines are on the best-kept tiles than on the rebuilt one. Averaging in worn tiles makes them pale. */
  gain: number
  /** The best-kept and the most worn copy. */
  best: number
  worst: number
  /** How well two separate measurements of the same tiles agree. Near 0 the differences are only noise. */
  trust: number
  /** Share of the tile that holds faint lines, and share that holds bold edges. */
  faint: number
  bold: number
  /**
   * Why the numbers should not be shown as wear, if there is a reason.
   * plain: no faint lines to judge by. soft: no sharp edges to tell the blur by. noise: two measurements disagree.
   * distance: tiles only look worn further away. failed: the device could not do it.
   */
  doubt: 'plain' | 'soft' | 'noise' | 'distance' | 'failed' | null
}

/** Below these the map says more about the photo than the floor. Chosen on the bench floors: npm run bench:wear. */
const ENOUGH_LINES = 0.08, ENOUGH_EDGES = 0.25, STEADY = 0.8, FAR = 0.5
/** Faint lines must be this strong in the photo itself, in grey levels. Weaker ones are lost in the rounding and compression of a photo. */
export const VISIBLE = 2

/** Correlation of two lists. */
export function agreement(a: number[], b: number[]): number {
  const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n
  let ab = 0, aa = 0, bb = 0
  for (let i = 0; i < n; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2 }
  return ab / Math.sqrt(aa * bb + 1e-12)
}

/** Edges this strong, in the levelled picture, belong to the bold shapes. They stay when the surface wears. */
const BOLD = 0.35
/** Blurs to try, in pixels at SIZE. */
const BLURS = [0, 0.7, 1.1, 1.6, 2.2, 3, 4]
/** Detail weaker than this is noise. */
const FAINT = 0.03
/** Grey levels added before taking logarithms, so that noise in black areas does not count as detail. */
const DARK = 12

export const PLAIN = 0, LINES = 1, EDGE = 2

export interface Sorted {
  n: number
  /** For every pixel: PLAIN, LINES (faint ones) or EDGE (of a bold shape). */
  kind: Uint8Array
  /** Gives every part of the tile about the same say, however strong its lines are. */
  weight: Float32Array
  /** The fine detail in grey levels. */
  grey: Plane
}

/** Sort the design into bold edges, faint lines and nothing. */
export function sortDesign(tile: Tile): Sorted {
  const n = SIZE, seen = read(openPhoto(tile.rgba, tile.n, tile.n), whole(tile.n), n), design = fine(level(seen)[0])
  const near = blur(plane(n, n, design.data.map((v) => (Math.abs(v) > BOLD ? 1 : 0))), n * 0.018)
  const power = blur(plane(n, n, design.data.map((v) => v * v)), n * 0.025)
  return {
    n, grey: fine(seen[0]),
    kind: Uint8Array.from(near.data, (v, p) => (v > 0.02 ? EDGE : Math.sqrt(power.data[p]) > FAINT ? LINES : PLAIN)),
    weight: power.data.map((v) => 1 / (v + FAINT * FAINT)),
  }
}

/**
 * Compare each tile with a new one laid in the same place in the photo. The new one is just as small and
 * just as slanted, so a distant tile is not taken for a worn one.
 *
 * Blur takes away faint lines too, but it also softens the bold edges, which feet leave alone.
 * So the bold edges of each tile say how blurred the photo is there. The new tile gets that same blur,
 * and what is then still missing from the faint lines is wear.
 */
export function measureWear(photo: Photo, copies: Copy[], tile: Tile, laid = layFloor(photo, copies, tile, true)): Wear {
  const fresh = openPhoto(laid, photo.w, photo.h), n = SIZE, { kind, weight, grey } = sortDesign(tile)
  // Every tile is measured twice, on two halves laid out like a chessboard, so each half sees the whole tile.
  // The halves share no pixels, not even those that tell the blur. So what they agree on is not a shared mistake.
  const half = new Uint8Array(n * n).fill(2), count = [0, 0, 0]
  let inside = 0, strength = 0
  for (let y = MARGIN; y < n - MARGIN; y++) for (let x = MARGIN; x < n - MARGIN; x++) {
    const p = y * n + x
    half[p] = (Math.floor((x * BLOCKS) / n) + Math.floor((y * BLOCKS) / n)) & 1
    inside++; count[kind[p]]++
    if (kind[p] === LINES) strength += grey.data[p] ** 2
  }
  // Logarithms turn a shadow into a constant, which blurring then removes. Levelling would do that too,
  // but it lifts the contrast of worn tiles, and makes them look better kept than they are.
  const bright = (p: Plane) => plane(n, n, p.data.map((v) => Math.log(Math.max(v, 0) + DARK)))
  /** The fine detail that is left of a picture after blurring it. Blurs add up, so two passes are enough. */
  const detail = (p: Plane, soft: number): Float32Array => {
    const a = blur(p, Math.hypot(n * 0.0045, soft)), b = blur(p, Math.hypot(n * 0.022, soft))
    return a.data.map((v, i) => v - b.data[i])
  }
  const parts = copies.map((c) => {
    const real = detail(bright(read(photo, c.matrix, n)[0]), 0), fresher = bright(read(fresh, c.matrix, n)[0]), blurred: Float32Array[] = []
    /** How much of the new tile's detail the real one shows, on one kind of pixel in one half. */
    const share = (ideal: Float32Array, what: number, side: number) => {
      let xy = 0, xx = 0, yy = 0
      for (let p = 0; p < half.length; p++) if (half[p] === side && kind[p] === what) {
        xy += weight[p] * real[p] * ideal[p]; xx += weight[p] * ideal[p] * ideal[p]; yy += weight[p] * real[p] * real[p]
      }
      return { slope: xy / (xx + 1e-9), like: xy / Math.sqrt(xx * yy + 1e-12) }
    }
    return [0, 1].map((side) => {
      let ideal = blurred[0] ??= detail(fresher, 0), edge = share(ideal, EDGE, side)
      for (let k = 1; k < BLURS.length; k++) {
        const next = blurred[k] ??= detail(fresher, BLURS[k]), found = share(next, EDGE, side)
        if (found.like <= edge.like) break
        ideal = next; edge = found
      }
      return share(ideal, LINES, side).slope / Math.max(0.2, edge.slope)
    })
  })
  const all = parts.map(([a, b]) => (a + b) / 2), order = all.map((_, i) => i).sort((a, b) => all[a] - all[b]), top = Math.max(1e-6, all[order[Math.floor(order.length * 0.9)]])
  const agree = agreement(parts.map((p) => p[0]), parts.map((p) => p[1]))
  // Two halves together are steadier than one. This is the usual correction for that.
  const trust = agree <= 0 ? 0 : (2 * agree) / (1 + agree), kept = all.map((v) => Math.max(0, Math.min(1, v / top)))
  const faint = count[LINES] / inside, bold = count[EDGE] / inside
  // If tiles only get "worn" as they get smaller, the camera explains it as well as feet do.
  // That only makes sense where some tiles are clearly further away than others.
  const sizes = copies.map((c) => Math.sqrt(area(corners(c.matrix, 0, 0)))), sorted = [...sizes].sort((a, b) => a - b)
  const deep = sorted[Math.floor(sorted.length * 0.9)] > 1.15 * sorted[Math.floor(sorted.length * 0.1)]
  const doubt = faint < ENOUGH_LINES || Math.sqrt(strength / count[LINES]) < VISIBLE ? 'plain' : bold < ENOUGH_EDGES ? 'soft'
    : trust < STEADY ? 'noise' : deep && agreement(kept, sizes) > FAR ? 'distance' : null
  return { kept, gain: top, best: order[order.length - 1], worst: order[0], trust, faint, bold, doubt }
}

/**
 * Give the faint lines of the rebuilt tile the strength they have on the best-kept tiles, which are `gain` times as strong.
 * Bold edges keep theirs, because feet leave them alone.
 *
 * Noise grows along with the lines. Averaging `count` tiles divides the noise of a single one by the root of the count,
 * so this limit keeps it under half of what one real tile shows.
 */
export function deepen(tile: Tile, design: Sorted, gain: number, count: number): Tile {
  const goal = Math.min(gain, Math.sqrt(count) / 2)
  if (goal < 1.05) return tile
  const { n } = tile, lines = fine(tile.light), place = (x: number) => Math.floor(((x + 0.5) * design.n) / n)
  const at = (i: number) => place(Math.floor(i / n)) * design.n + place(i % n)
  const bold = blur(plane(n, n, lines.data.map((_, i) => (design.kind[at(i)] === EDGE ? 1 : 0))), n * 0.01)
  const extra = plane(n, n, lines.data.map((v, i) => v * (1 - bold.data[i])))
  // Picking out the fine detail loses some of it, so look how much stronger one helping makes the lines.
  const gained = fine(extra).data
  let ab = 0, bb = 0
  for (let i = 0; i < n * n; i++) if (design.kind[at(i)] === LINES) { const w = design.weight[at(i)] * lines.data[i]; ab += w * gained[i]; bb += w * lines.data[i] }
  const times = (goal - 1) / Math.max(0.3, ab / (bb + 1e-9)), light = plane(n, n), rgba = tile.rgba.slice()
  for (let i = 0; i < n * n; i++) {
    const add = times * extra.data[i]
    light.data[i] = tile.light.data[i] + add
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = tile.rgba[i * 4 + k] + add
  }
  return { n, light, rgba }
}
