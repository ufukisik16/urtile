/** Many damaged copies in, one tile out. Every output pixel is an average of real pixels at that spot. */

import { area, corners, multiply } from './geometry.ts'
import type { Matrix } from './geometry.ts'
import { read, shiftMatrix, turnMatrix } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import { fine, haze, likeness, plane, stretch, toRgb, turn } from './pixels.ts'
import type { Plane } from './pixels.ts'
import type { Aligned } from './register.ts'

export interface Judged extends Copy {
  /** How much of the fine detail is left, where 1 is as good as the best-kept tiles. */
  detail: number
}

const margin = (n: number) => Math.max(2, Math.round(n * 0.06))

/** Turns under which the design as a whole looks the same, so only fine detail can tell them apart. */
export function lookalikes(design: Plane[]): number[] {
  const m = margin(design[0].w)
  return [0, 1, 2, 3].filter((q) => q === 0 || likeness(design[0], turn(design[0], q), m) > 0.6)
}

/** Best small shift and turn of a tile's fine detail onto the shared fine detail. Climbs from where the tile already sits. */
export function nudge(shared: Plane, detail: Plane, turns: number[], reach = 2): { likeness: number; turn: number; dx: number; dy: number } {
  const m = margin(shared.w)
  let best = { likeness: -1, turn: 0, dx: 0, dy: 0 }
  for (const q of turns) {
    const t = turn(detail, q)
    let here = { likeness: likeness(shared, t, m), turn: q, dx: 0, dy: 0 }
    for (let moved = true; moved;) {
      moved = false
      const { dx, dy } = here
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (Math.abs(dx + a) > reach || Math.abs(dy + b) > reach) continue
        const v = likeness(shared, t, m, dx + a, dy + b)
        if (v > here.likeness) { here = { likeness: v, turn: q, dx: dx + a, dy: dy + b }; moved = true }
      }
    }
    if (here.likeness > best.likeness) best = here
  }
  return best
}

/** Settle turns and tiny shifts from fine detail, and measure how much of that detail each copy still has. */
export function judge(copies: Aligned[], design: Plane[]): Judged[] {
  if (!copies.length) return []
  const n = design[0].w, turns = lookalikes(design)
  const own = copies.map((c) => fine(c.planes[0]))
  let how = own.map(() => ({ likeness: 1, turn: 0, dx: 0, dy: 0 }))
  const pool = () => {
    const out = plane(n, n)
    let total = 0
    own.forEach((d, i) => {
      const { likeness: v, turn: q, dx, dy } = how[i], t = turn(d, q), w = Math.max(0, v) ** 2
      total += w
      for (let y = 0; y < n; y++) {
        const from = Math.min(n - 1, Math.max(0, y + dy)) * n
        for (let x = 0; x < n; x++) out.data[y * n + x] += w * t.data[from + Math.min(n - 1, Math.max(0, x + dx))]
      }
    })
    for (let i = 0; i < out.data.length; i++) out.data[i] /= total || 1
    return out
  }
  // Start from the copy with the most detail, so that turns have something to agree on.
  const power = own.map((d) => d.data.reduce((s, v) => s + v * v, 0))
  let shared = turns.length > 1 ? own[power.indexOf(Math.max(...power))] : pool()
  for (let round = 0; round < 4; round++) {
    how = own.map((d) => nudge(shared, d, turns))
    shared = pool()
  }
  const m = margin(n)
  const slope = own.map((d, i) => {
    const { turn: q, dx, dy } = how[i], t = turn(d, q)
    let xy = 0, xx = 0
    for (let y = m; y < n - m; y++) for (let x = m; x < n - m; x++) {
      const s = shared.data[y * n + x]
      xy += s * t.data[(y + dy) * n + x + dx]; xx += s * s
    }
    return Math.max(0, xy / (xx + 1e-9))
  })
  const best = percentile(slope, 0.9) || 1
  return copies.map(({ planes: _, ...c }, i) => {
    const { turn: q, dx, dy } = how[i]
    return {
      ...c,
      turn: (c.turn + q) % 4,
      matrix: multiply(multiply(c.matrix, turnMatrix(q)), shiftMatrix(dx / n, dy / n)),
      detail: Math.min(1, slope[i] / best),
    }
  })
}

/** Most copies the picture is made from. More only cost time. */
const PLENTY = 150

/** The copies shown large enough in the photo to add detail. Distant tiles would only blur the picture. */
export function closest<C extends Copy>(copies: C[], enough: number): C[] {
  const sized = copies.map((c) => ({ c, size: Math.sqrt(area(corners(c.matrix, 0, 0))) })).sort((a, b) => b.size - a.size)
  const large = (sized[Math.floor(sized.length * 0.1)]?.size ?? 0) / 2
  return sized.filter((s, i) => i < enough || (i < PLENTY && s.size >= large)).map((s) => s.c)
}

export const percentile = (list: number[], share: number): number =>
  [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(share * list.length))] ?? 0

export interface Tile {
  n: number
  light: Plane
  rgba: Uint8ClampedArray<ArrayBuffer>
}

const LOW = 40

/** Light and tint of a tile, without its pattern. */
export const glow = (photo: Photo, m: Matrix): Plane[] => read(photo, m, LOW).map((p) => haze(p, LOW / 3))

/** Change the light on a square tile from one glow to another. The pattern stays. */
export function relight(tile: Plane[], from: Plane[], to: Plane[]): Plane[] {
  const n = tile[0].w, ratio = plane(LOW, LOW)
  for (let i = 0; i < ratio.data.length; i++) ratio.data[i] = Math.min(4, Math.max(0.25, (to[0].data[i] + 4) / (from[0].data[i] + 4)))
  const lift = [1, 2].map((k) => {
    const d = plane(LOW, LOW)
    for (let i = 0; i < d.data.length; i++) d.data[i] = to[k].data[i] - from[k].data[i] * ratio.data[i]
    return stretch(d, n, n).data
  })
  const r = stretch(ratio, n, n).data
  for (let i = 0; i < n * n; i++) {
    tile[0].data[i] *= r[i]
    tile[1].data[i] = tile[1].data[i] * r[i] + lift[0][i]
    tile[2].data[i] = tile[2].data[i] * r[i] + lift[1][i]
  }
  return tile
}

/** Read one copy at full size, relit to match the others. */
const relit = (photo: Photo, m: Matrix, n: number, target: Plane[]): Plane[] => relight(read(photo, m, n), glow(photo, m), target)

/** The light the finished tile is shown in: the average over all copies. */
export function sharedGlow(photo: Photo, copies: Copy[]): Plane[] {
  const out = [plane(LOW, LOW), plane(LOW, LOW), plane(LOW, LOW)]
  for (const c of copies) glow(photo, c.matrix).forEach((p, k) => { for (let i = 0; i < p.data.length; i++) out[k].data[i] += p.data[i] / copies.length })
  return out
}

/** How far a pixel may stray from the others, in grey levels, before it counts half. */
export const STRAY = 28

export interface Recipe {
  /** Average the copies and do nothing else. The bench uses this as a rival. */
  plain?: boolean
}

/**
 * Average the copies into one tile of n x n pixels.
 * Each later pass trusts a pixel less where it strays from the one before, so a stain or a crack on one copy fades out.
 */
export function combine(photo: Photo, copies: Copy[], n: number, { plain = false }: Recipe = {}, tick?: (share: number) => void): Tile {
  const target = sharedGlow(photo, copies), passes = plain ? 1 : 4, kept: Plane[][] = []
  // Every copy is looked at several times. Keep them at hand, unless that would fill a small device.
  const room = copies.length * n * n * 12 < 1e8, look = (i: number) => kept[i] ?? (room ? kept[i] = relit(photo, copies[i].matrix, n, target) : relit(photo, copies[i].matrix, n, target))
  let now = [plane(n, n), plane(n, n), plane(n, n)]
  for (let pass = 0; pass < passes; pass++) {
    const sum = [plane(n, n), plane(n, n), plane(n, n)], total = new Float32Array(n * n)
    copies.forEach((_, at) => {
      tick?.((pass + at / copies.length) / (passes + 1))
      const p = look(at)
      for (let i = 0; i < n * n; i++) {
        let f = 1
        if (pass) {
          const a = p[0].data[i] - now[0].data[i], b = p[1].data[i] - now[1].data[i], d = p[2].data[i] - now[2].data[i]
          f /= 1 + (a * a + 0.5 * (b * b + d * d)) / (STRAY * STRAY)
        }
        total[i] += f
        for (let k = 0; k < 3; k++) sum[k].data[i] += f * p[k].data[i]
      }
    })
    for (const s of sum) for (let i = 0; i < n * n; i++) s.data[i] /= total[i] || 1
    now = sum
  }
  if (!plain) now = strengthen(now, look, copies.length)
  return { n, light: now[0], rgba: paint(now) }
}

/** A picture split into layers of detail, from the finest to the coarsest, and what is left. */
export function layers(p: Plane): { bands: Float32Array[]; rest: Float32Array } {
  const bands: Float32Array[] = []
  let from = p
  for (let sigma = 0.7; sigma < Math.max(3, p.w / 24); sigma *= 2) {
    const to = haze(p, sigma)
    bands.push(from.data.map((v, i) => v - to.data[i]))
    from = to
  }
  return { bands, rest: from.data }
}

/** How strong the copies are that set the strength of the tile: as the best fifth. */
const CLEAR = 0.8

/**
 * A copy that is far away, out of focus or behind a glare shows the design weaker, and a plain average takes that over.
 * So measure for each layer of detail how strongly each copy shows it, and let it count by that.
 * Dividing by the sum of squares then gives the layer back the strength it has on the clear copies. No detail is invented:
 * a layer is still a sum of what the copies show.
 */
function strengthen(mean: Plane[], look: (i: number) => Plane[], count: number): Plane[] {
  const n = mean[0].w, m = margin(n), ideal = mean.map(layers), size = n * n
  const inside = (f: (i: number) => void) => { for (let y = m; y < n - m; y++) for (let x = m; x < n - m; x++) f(y * n + x) }
  const power = ideal.map((l) => l.bands.map((b) => { let s = 0; inside((i) => { s += b[i] * b[i] }); return s + 1e-6 }))
  const sum = ideal.map((l) => l.bands.map(() => new Float32Array(size))), weight = ideal.map((l) => l.bands.map(() => new Float32Array(size))), all = ideal.map((l) => l.bands.map(() => [] as number[]))
  for (let c = 0; c < count; c++) {
    const planes = look(c), trust = new Float32Array(size)
    for (let i = 0; i < size; i++) {
      const a = planes[0].data[i] - mean[0].data[i], b = planes[1].data[i] - mean[1].data[i], d = planes[2].data[i] - mean[2].data[i]
      trust[i] = 1 / (1 + (a * a + 0.5 * (b * b + d * d)) / (STRAY * STRAY))
    }
    planes.forEach((p, k) => layers(p).bands.forEach((band, j) => {
      let xy = 0
      const own = ideal[k].bands[j]
      inside((i) => { xy += own[i] * band[i] })
      const g = Math.max(0, xy / power[k][j]), s = sum[k][j], w = weight[k][j]
      all[k][j].push(g)
      for (let i = 0; i < size; i++) { s[i] += trust[i] * g * band[i]; w[i] += trust[i] * g * g }
    }))
  }
  return ideal.map((l, k) => {
    const out = plane(n, n, l.rest.slice())
    l.bands.forEach((_, j) => {
      const full = percentile(all[k][j], CLEAR)
      for (let i = 0; i < size; i++) out.data[i] += (full * sum[k][j][i]) / (weight[k][j][i] + 1e-6)
    })
    return out
  })
}

export function paint(planes: Plane[]): Uint8ClampedArray<ArrayBuffer> {
  const { w, h } = planes[0], out = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = toRgb(planes[0].data[i], planes[1].data[i], planes[2].data[i])
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = 255
  }
  return out
}
