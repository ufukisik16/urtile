/** Fine alignment: each copy is nudged, stretched and sheared until it sits exactly on the shared design. */

import { multiply, solve } from './geometry.ts'
import type { Matrix } from './geometry.ts'
import { read, readable } from './grid.ts'
import type { Copy, Photo } from './grid.ts'
import { halve, level, plane } from './pixels.ts'
import type { Plane } from './pixels.ts'

const MARGIN_SHARE = 0.15

interface Slope {
  n: number
  edge: number
  ref: Plane[]
  /** For every plane, six numbers per pixel: how the design changes under each small movement. */
  steps: Float32Array[]
  hessian: number[][]
  /** How strongly each movement is held back, so a tile does not drift where the design gives no hold. */
  hold: number[]
}

function prepare(ref: Plane[]): Slope {
  const n = ref[0].w, edge = Math.round(n * 0.05)
  const hessian = Array.from({ length: 6 }, () => new Array<number>(6).fill(0))
  const steps = ref.map(({ data }) => {
    const out = new Float32Array(n * n * 6)
    for (let y = edge; y < n - edge; y++)
      for (let x = edge; x < n - edge; x++) {
        const p = y * n + x, gx = ((data[p + 1] - data[p - 1]) / 2) * n, gy = ((data[p + n] - data[p - n]) / 2) * n
        const u = (x + 0.5) / n - 0.5, v = (y + 0.5) / n - 0.5
        const s = [gx, gx * u, gx * v, gy, gy * u, gy * v]
        for (let a = 0; a < 6; a++) {
          out[p * 6 + a] = s[a]
          for (let b = a; b < 6; b++) hessian[a][b] += s[a] * s[b]
        }
      }
    return out
  })
  // A plain diagonal can slide along itself without any change, so staying put needs to be worth a little.
  const pull = 0.003 * (hessian[0][0] + hessian[3][3]) / 2, hold = [pull, pull / 12, pull / 12, pull, pull / 12, pull / 12]
  for (let a = 0; a < 6; a++) {
    for (let b = 0; b < a; b++) hessian[a][b] = hessian[b][a]
    hessian[a][a] += hold[a]
  }
  return { n, edge, ref, steps, hessian, hold }
}

/** An affine move about the tile centre, in tile units. */
type Move = [number, number, number, number, number, number]
const STILL: Move = [0, 1, 0, 0, 0, 1]

/** Follow the move `a` by the inverse of the small step `d`. */
function undo(a: Move, d: number[]): Move | null {
  const p = 1 + d[1], q = d[2], r = d[4], s = 1 + d[5], det = p * s - q * r
  if (Math.abs(det) < 0.2) return null
  const ip = s / det, iq = -q / det, ir = -r / det, is = p / det
  const tx = -(ip * d[0] + iq * d[3]), ty = -(ir * d[0] + is * d[3])
  return [
    a[0] + a[1] * tx + a[2] * ty, a[1] * ip + a[2] * ir, a[1] * iq + a[2] * is,
    a[3] + a[4] * tx + a[5] * ty, a[4] * ip + a[5] * ir, a[4] * iq + a[5] * is,
  ]
}

export const moveMatrix = (m: Move): Matrix =>
  new Float64Array([m[1], m[2], 0.5 + m[0] - (m[1] + m[2]) / 2, m[4], m[5], 0.5 + m[3] - (m[4] + m[5]) / 2, 0, 0, 1])

/** Slide one patch onto the design. The patch has a margin so it can move without running out of pixels. */
function settle(slope: Slope, patch: Plane[], margin: number, start: Move, rounds: number): { move: Move; likeness: number } {
  const { n, edge, ref, steps, hessian, hold } = slope, N = patch[0].w
  let move = start, likeness = -1
  const count = patch.length, sample = new Float32Array(n * n)
  for (let round = 0; round <= rounds; round++) {
    let xx = 0, xr = 0, rr = 0
    const seen: Float32Array[] = []
    for (let k = 0; k < count; k++) {
      const src = patch[k].data, r = ref[k].data, out = k ? new Float32Array(n * n) : sample
      let sx = 0, sr = 0, sxx = 0, srr = 0, sxr = 0, c = 0
      for (let y = edge; y < n - edge; y++) {
        const v = (y + 0.5) / n - 0.5
        for (let x = edge; x < n - edge; x++) {
          const u = (x + 0.5) / n - 0.5
          const px = (move[0] + move[1] * u + move[2] * v + 0.5) * n - 0.5 + margin
          const py = (move[3] + move[4] * u + move[5] * v + 0.5) * n - 0.5 + margin
          const cx = px < 0 ? 0 : px > N - 1.001 ? N - 1.001 : px, cy = py < 0 ? 0 : py > N - 1.001 ? N - 1.001 : py
          const x0 = cx | 0, y0 = cy | 0, ax = cx - x0, ay = cy - y0, p = y0 * N + x0
          const t = (src[p] * (1 - ax) + src[p + 1] * ax) * (1 - ay) + (src[p + N] * (1 - ax) + src[p + N + 1] * ax) * ay
          const o = r[y * n + x]
          out[y * n + x] = t
          sx += t; sr += o; sxx += t * t; srr += o * o; sxr += t * o; c++
        }
      }
      xx += sxx - (sx * sx) / c; rr += srr - (sr * sr) / c; xr += sxr - (sx * sr) / c
      seen.push(out)
    }
    likeness = xr / Math.sqrt(xx * rr + 1e-9)
    if (round === rounds) break
    const gain = xr / (xx + 1e-9)
    if (gain <= 0) break
    const b = hold.map((h, a) => h * (move[a] - STILL[a]))
    for (let k = 0; k < count; k++) {
      const r = ref[k].data, s = steps[k], t = seen[k]
      for (let y = edge; y < n - edge; y++)
        for (let x = edge; x < n - edge; x++) {
          const p = y * n + x, e = gain * t[p] - r[p]
          for (let a = 0; a < 6; a++) b[a] += s[p * 6 + a] * e
        }
    }
    const d = solve(hessian, b)
    if (!d) break
    const next = undo(move, d)
    if (!next) break
    move = next
    if (Math.max(...d.map(Math.abs)) * n < 0.02) rounds = round + 1
  }
  return { move, likeness }
}

/** A move this large means the tile was matched to the wrong thing. */
const sane = (m: Move) =>
  Math.abs(m[0]) < 0.12 && Math.abs(m[3]) < 0.12 && Math.abs(m[1] * m[5] - m[2] * m[4] - 1) < 0.16 && Math.abs(m[2]) + Math.abs(m[4]) < 0.2

/**
 * Take the movement that all copies share back out. They are aligned to their own average,
 * so nothing else stops the whole group from drifting or stretching away from the marked tile.
 */
function together<C extends { move: Move }>(copies: C[]): C[] {
  if (!copies.length) return copies
  const shared = STILL.map((still, a) => copies.map((c) => c.move[a]).sort((x, y) => x - y)[copies.length >> 1] - still)
  return copies.map((c) => ({ ...c, move: undo(c.move, shared) ?? c.move }))
}

export interface Aligned extends Copy {
  /** Levelled planes at the working size, sitting on the shared design. */
  planes: Plane[]
}

export interface Registration {
  copies: Aligned[]
  design: Plane[]
}

/** Align copies to a design that is already known, without changing it. */
export function alignTo(photo: Photo, copies: Copy[], design: Plane[]): Copy[] {
  const n = design[0].w, half = design.map(halve)
  let moves = copies.map((c) => ({ c, move: STILL as Move }))
  for (const [ref, size, rounds] of [[half, n / 2, 30], [design, n, 8]] as const) {
    const slope = prepare(ref), margin = Math.round(size * MARGIN_SHARE)
    moves = moves.map(({ c, move }) => ({ c, move: settle(slope, level(read(photo, c.matrix, size, margin)), margin, move, rounds).move }))
  }
  return moves.map(({ c, move }) => ({ ...c, matrix: sane(move) ? multiply(c.matrix, moveMatrix(move)) : c.matrix }))
}

/** Align every copy at the working size `n`, learning the shared design on the way. */
export function register(photo: Photo, copies: Copy[], n: number, tick?: (share: number) => void): Registration {
  let current = copies.map((c) => ({ ...c, move: STILL as Move }))
  let design: Plane[] = []
  const passes = [{ size: n / 2, rounds: 25 }, { size: n / 2, rounds: 12 }, { size: n, rounds: 6 }]
  passes.forEach(({ size, rounds }, pass) => {
    const margin = Math.round(size * MARGIN_SHARE)
    design = average(current, (c) => level(read(photo, multiply(c.matrix, moveMatrix(c.move)), size)), size)
    const slope = prepare(design)
    current = current.map((c, at) => {
      tick?.((pass + at / current.length) / passes.length)
      const { move, likeness } = settle(slope, level(read(photo, c.matrix, size, margin)), margin, c.move, rounds)
      return { ...c, move, likeness }
    })
    current = together(current).filter((c) => sane(c.move))
  })
  // Leave out copies that fit far worse than the rest: borders, patches and feet.
  const marks = current.map((c) => c.likeness).sort((a, b) => a - b)
  const middle = marks[marks.length >> 1] ?? 0
  const spread = marks.map((m) => Math.abs(m - middle)).sort((a, b) => a - b)[marks.length >> 1] ?? 0
  const floor = Math.max(0.3, middle - Math.max(0.2, 5 * spread))
  const out: Aligned[] = []
  for (const { move, ...c } of current) {
    const matrix = multiply(c.matrix, moveMatrix(move))
    if (c.likeness < floor || !readable(photo, matrix)) continue
    out.push({ ...c, matrix, planes: level(read(photo, matrix, n)) })
  }
  return { copies: out, design }
}

function average<C extends Copy>(copies: C[], look: (c: C) => Plane[], n: number): Plane[] {
  const out = [plane(n, n), plane(n, n), plane(n, n)]
  let total = 0
  for (const c of copies) {
    const w = Math.max(0, c.likeness) ** 2, p = look(c)
    total += w
    for (let k = 0; k < 3; k++) for (let i = 0; i < out[k].data.length; i++) out[k].data[i] += w * p[k].data[i]
  }
  for (const p of out) for (let i = 0; i < p.data.length; i++) p.data[i] /= total || 1
  return out
}
