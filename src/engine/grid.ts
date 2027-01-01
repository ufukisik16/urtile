/** One marked tile in, every copy out. */

import { apply, area, convex, corners, fit, fitSteady, multiply, sides, signedArea, UNIT } from './geometry.ts'
import type { Matrix, Point, Quad } from './geometry.ts'
import { halve, level, plane, toPlanes, turn } from './pixels.ts'
import type { Plane, Planes } from './pixels.ts'

/** Tile size used while searching. */
const SIZE = 64
/** Search margin around a tile, in pixels at SIZE. */
const MARGIN = 12
/** Part of the template edge that is ignored, because grout varies. */
const EDGE = 6
/** How alike a neighbour must be to count as a copy. */
export const ACCEPT = 0.45
/** Tiles smaller than this in the photo hold too little detail. */
const SMALLEST = 24
/** Most copies to look for. Beyond this, more tiles only cost time. */
export const LIMIT = 240

/** A photo with smaller and smaller versions of itself, for reading distant tiles without noise. */
export interface Photo {
  w: number
  h: number
  levels: Planes[]
}

export function openPhoto(rgba: ArrayLike<number>, w: number, h: number): Photo {
  const levels = [toPlanes(rgba, w, h)]
  while (levels.length < 6 && Math.min(levels.at(-1)![0].w, levels.at(-1)![0].h) > 64)
    levels.push(levels.at(-1)!.map(halve) as Planes)
  return { w, h, levels }
}

/** Where a copy sits: column, row, quarter turns clockwise from the marked tile, and the matrix from tile units to photo pixels. */
export interface Copy {
  i: number
  j: number
  turn: number
  likeness: number
  matrix: Matrix
}

/** From an upright tile to the same tile laid with quarter turns clockwise. */
const TURNS: Matrix[] = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0, -1, 1, 1, 0, 0, 0, 0, 1],
  [-1, 0, 1, 0, -1, 1, 0, 0, 1],
  [0, 1, 0, -1, 0, 1, 0, 0, 1],
].map((m) => new Float64Array(m))

export const turnMatrix = (quarters: number): Matrix => TURNS[((quarters % 4) + 4) % 4]
export const shiftMatrix = (x: number, y: number): Matrix => new Float64Array([1, 0, x, 0, 1, y, 0, 0, 1])

/** True when the tile is in front of the camera, inside the photo and large enough to read. */
export function readable(photo: Photo, m: Matrix): boolean {
  let sign = 0
  for (const [x, y] of UNIT) {
    const d = m[6] * x + m[7] * y + m[8]
    if (!d || (sign && Math.sign(d) !== sign)) return false
    sign = Math.sign(d)
  }
  // Half a pixel of slack, because a corner on the very edge comes back from the fit with rounding.
  const q = corners(m, 0, 0), s = sides(q)
  return q.every(([x, y]) => x >= -0.5 && y >= -0.5 && x <= photo.w - 0.5 && y <= photo.h - 0.5) && convex(q)
    && Math.min(...s) >= SMALLEST && area(q) / Math.max(...s) >= SMALLEST / 2
}

/** Read a tile from the photo as an n x n patch, with a margin of extra pixels on each side. */
export function read(photo: Photo, m: Matrix, n: number, margin = 0): Plane[] {
  const side = Math.max(...sides(corners(m, 0, 0))) / n
  const lv = Math.min(photo.levels.length - 1, Math.max(0, Math.round(Math.log2(side))))
  const source = photo.levels[lv], f = 1 / 2 ** lv, { w, h } = source[0]
  const N = n + 2 * margin, out = source.map(() => plane(N, N))
  for (let y = 0; y < N; y++) {
    const v = (y - margin + 0.5) / n
    for (let x = 0; x < N; x++) {
      const u = (x - margin + 0.5) / n, d = m[6] * u + m[7] * v + m[8]
      const px = ((m[0] * u + m[1] * v + m[2]) / d + 0.5) * f - 0.5
      const py = ((m[3] * u + m[4] * v + m[5]) / d + 0.5) * f - 0.5
      const cx = Math.min(w - 1.001, Math.max(0, px)), cy = Math.min(h - 1.001, Math.max(0, py))
      const x0 = cx | 0, y0 = cy | 0, ax = cx - x0, ay = cy - y0, p = y0 * w + x0
      const a = (1 - ax) * (1 - ay), b = ax * (1 - ay), c = (1 - ax) * ay, e = ax * ay
      for (let k = 0; k < 3; k++) {
        const s = source[k].data
        out[k].data[y * N + x] = a * s[p] + b * s[p + 1] + c * s[p + w] + e * s[p + w + 1]
      }
    }
  }
  return out
}

interface Stamp {
  planes: Float32Array[]
  size: number
  energy: number
}

/** The middle of a template, made ready for comparing. */
function stamp(template: Plane[], edge: number): Stamp {
  const n = template[0].w, size = n - 2 * edge
  let energy = 0
  const planes = template.map((t) => {
    const out = new Float32Array(size * size)
    let mean = 0
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) mean += out[y * size + x] = t.data[(y + edge) * n + x + edge]
    mean /= size * size
    for (let i = 0; i < out.length; i++) { out[i] -= mean; energy += out[i] * out[i] }
    return out
  })
  return { planes, size, energy }
}

/** Likeness of the stamp to the patch at one position. */
function compare(patch: Plane[], s: Stamp, px: number, py: number): number {
  const N = patch[0].w, { size } = s, count = size * size
  let cross = 0, energy = 0
  for (let k = 0; k < patch.length; k++) {
    const a = patch[k].data, b = s.planes[k]
    let sum = 0, sq = 0
    for (let y = 0; y < size; y++) {
      const p = (y + py) * N + px, q = y * size
      for (let x = 0; x < size; x++) {
        const v = a[p + x]
        sum += v; sq += v * v; cross += v * b[q + x]
      }
    }
    energy += sq - (sum * sum) / count
  }
  return cross / Math.sqrt(energy * s.energy + 1e-9)
}

export interface Match {
  likeness: number
  turn: number
  dx: number
  dy: number
}

export interface Template {
  full: Stamp[]
  half: Stamp[]
}

export const makeTemplate = (planes: Plane[]): Template => {
  const small = planes.map(halve), turned = (t: Plane[], q: number) => t.map((p) => turn(p, -q))
  return {
    full: [0, 1, 2, 3].map((q) => stamp(turned(planes, q), EDGE)),
    half: [0, 1, 2, 3].map((q) => stamp(turned(small, q), EDGE / 2)),
  }
}

/**
 * Find the turn and shift at which the template fits a patch best. Coarse first, then fine.
 * With `near`, only look close to a shift that is already known.
 */
export function match(patch: Plane[], template: Template, near?: { dx: number; dy: number }): Match {
  const small = patch.map(halve), reach = small[0].w - template.half[0].size
  const zero = (MARGIN + EDGE) / 2
  const range = (known?: number): [number, number] => {
    if (known === undefined) return [0, reach]
    const c = Math.round(known / 2) + zero
    return [Math.max(0, Math.min(reach, c - 3)), Math.min(reach, Math.max(0, c + 3))]
  }
  // A plain diagonal looks the same when it slides along itself, so of equal matches the nearest wins.
  const far = (dx: number, dy: number) => (0.03 * (dx * dx + dy * dy)) / (MARGIN * MARGIN)
  const [left, right] = range(near?.dx), [upper, lower] = range(near?.dy)
  let best: Match = { likeness: -1, turn: 0, dx: 0, dy: 0 }
  const top: Match[] = template.half.map((s, q) => {
    let b: Match = { likeness: -1, turn: q, dx: 0, dy: 0 }
    for (let y = upper; y <= lower; y++)
      for (let x = left; x <= right; x++) {
        const v = compare(small, s, x, y) - far(2 * (x - zero), 2 * (y - zero))
        if (v > b.likeness) b = { likeness: v, turn: q, dx: x - zero, dy: y - zero }
      }
    return b
  })
  const lead = Math.max(...top.map((t) => t.likeness)), span = patch[0].w - template.full[0].size
  for (const t of top) {
    if (t.likeness < lead - 0.12) continue
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const x = 2 * t.dx + dx + MARGIN + EDGE, y = 2 * t.dy + dy + MARGIN + EDGE
        if (x < 0 || y < 0 || x > span || y > span) continue
        const v = compare(patch, template.full[t.turn], x, y) - far(x - MARGIN - EDGE, y - MARGIN - EDGE)
        // A design that looks the same when turned should stay as it is.
        if (v > best.likeness + (t.turn && best.turn === 0 ? 0.02 : 0)) best = { likeness: v, turn: t.turn, dx: x - MARGIN - EDGE, dy: y - MARGIN - EDGE }
      }
  }
  return best
}

const mean = (list: Plane[][]): Plane[] =>
  list[0].map((first, k) => {
    const out = plane(first.w, first.h)
    for (const planes of list) for (let i = 0; i < out.data.length; i++) out.data[i] += planes[k].data[i] / list.length
    return out
  })

/** The view of the marked tile. Null when the mark cannot be a tile. */
export function markMatrix(photo: Photo, mark: Quad): Matrix | null {
  if (!convex(mark)) return null
  // Corners marked the other way round would give a mirror image, so walk them clockwise.
  const [a, b, c, d] = mark, m = fit([...UNIT], signedArea(mark) > 0 ? [a, b, c, d] : [a, d, c, b])
  return m && readable(photo, m) ? m : null
}

/** Steps to try from each known tile. The longer ones cross a rug, a shoe or a missing row, once the short ones run out. */
const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const ACROSS = [[1, 1], [1, -1], [-1, 1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]

export interface Search {
  found?: (corner: Quad, i: number, j: number) => void
  /** Cells that must not be read at all. The bench hides tiles this way. */
  hide?: (i: number, j: number) => boolean
}

/** Grow outwards from the marked tile, one ring of neighbours at a time. */
export function findGrid(photo: Photo, mark: Quad, { found, hide }: Search = {}): Copy[] {
  const start = markMatrix(photo, mark)
  if (!start) return []
  let floor = start
  const at = (i: number, j: number): Matrix => multiply(floor, shiftMatrix(i, j))
  const key = (i: number, j: number) => `${i},${j}`
  interface Seen extends Match { i: number; j: number }
  const seen = new Map<string, Seen>([[key(0, 0), { i: 0, j: 0, likeness: 1, turn: 0, dx: 0, dy: 0 }]])
  const spot = new Map<string, Point>([[key(0, 0), apply(floor, 0.5, 0.5)]])
  const tries = new Map<string, number>()
  let template = makeTemplate(level(read(photo, floor, SIZE)))
  found?.(corners(floor, 0, 0), 0, 0)

  const refit = () => {
    if (seen.size < 6) return
    const cells = [...seen.values()]
    if (new Set(cells.map((c) => c.i)).size < 2 || new Set(cells.map((c) => c.j)).size < 2) return
    const side = Math.min(...sides(corners(floor, 0, 0)))
    floor = fitSteady(cells.map((c) => [c.i + 0.5, c.j + 0.5]), cells.map((c) => spot.get(key(c.i, c.j))!), floor, Math.max(2, side * 0.06))
  }
  const relearn = () => {
    const good = [...seen.values()].filter((c) => readable(photo, at(c.i, c.j))).sort((a, b) => b.likeness - a.likeness).slice(0, 25)
    if (good.length)
      template = makeTemplate(mean(good.map((c) => level(read(photo, multiply(at(c.i + c.dx / SIZE, c.j + c.dy / SIZE), turnMatrix(c.turn)), SIZE)))))
  }
  const look = (i: number, j: number, near?: Match): Match | null => {
    const m = at(i, j)
    return readable(photo, m) ? match(level(read(photo, m, SIZE, MARGIN)), template, near) : null
  }

  let steps = NEXT
  for (let ring = 0; ring < 80 && seen.size < LIMIT; ring++) {
    const next = new Map<string, Point>()
    for (const c of seen.values())
      for (const [a, b] of steps) {
        const k = key(c.i + a, c.j + b)
        if (!seen.has(k) && (tries.get(k) ?? 0) < 3 && !hide?.(c.i + a, c.j + b)) next.set(k, [c.i + a, c.j + b])
      }
    let added = 0
    for (const [k, [i, j]] of [...next].sort((p, q) => Math.hypot(...p[1]) - Math.hypot(...q[1]))) {
      if (seen.size >= LIMIT) break
      tries.set(k, (tries.get(k) ?? 0) + 1)
      const m = look(i, j)
      if (!m || m.likeness < ACCEPT) continue
      seen.set(k, { ...m, i, j })
      spot.set(k, apply(floor, i + 0.5 + m.dx / SIZE, j + 0.5 + m.dy / SIZE))
      found?.(corners(floor, i + m.dx / SIZE, j + m.dy / SIZE), i, j)
      added++
    }
    if (!added && steps === ACROSS) break
    steps = added ? NEXT : ACROSS
    if (!added) continue
    refit()
    // Shifts were measured against the old floor, so measure from the photo again.
    for (const c of seen.values()) {
      const p = spot.get(key(c.i, c.j))!, here = apply(floor, c.i + 0.5, c.j + 0.5), step = apply(floor, c.i + 1.5, c.j + 0.5), down = apply(floor, c.i + 0.5, c.j + 1.5)
      const ax = step[0] - here[0], ay = step[1] - here[1], bx = down[0] - here[0], by = down[1] - here[1], det = ax * by - ay * bx || 1
      const ex = p[0] - here[0], ey = p[1] - here[1]
      c.dx = Math.max(-MARGIN, Math.min(MARGIN, ((ex * by - ey * bx) / det) * SIZE))
      c.dy = Math.max(-MARGIN, Math.min(MARGIN, ((ax * ey - ay * ex) / det) * SIZE))
    }
    relearn()
  }

  // Look at every tile once more with what is now known about the whole floor.
  for (let round = 0; round < 2; round++) {
    for (const c of [...seen.values()]) {
      const m = look(c.i, c.j, c), k = key(c.i, c.j)
      if (!m || m.likeness < ACCEPT) { seen.delete(k); continue }
      Object.assign(c, m)
      spot.set(k, apply(floor, c.i + 0.5 + m.dx / SIZE, c.j + 0.5 + m.dy / SIZE))
    }
    if (!seen.size) return []
    relearn()
    if (!round) refit()
  }
  return [...seen.values()]
    .map((c) => ({ i: c.i, j: c.j, turn: c.turn, likeness: c.likeness, matrix: multiply(at(c.i + c.dx / SIZE, c.j + c.dy / SIZE), turnMatrix(c.turn)) }))
    .filter((c) => readable(photo, c.matrix))
    .sort((a, b) => a.j - b.j || a.i - b.i)
}

/**
 * How well the copies fill the floor: of all places next to a copy that the photo shows, the share that hold a copy too.
 * A mark that does not sit on one tile still finds lookalikes, but only here and there.
 */
export function solidity(photo: Photo, copies: Copy[]): number {
  const have = new Set(copies.map((c) => `${c.i},${c.j}`))
  let near = 0, held = 0
  for (const c of copies) {
    const upright = multiply(c.matrix, turnMatrix(-c.turn))
    for (const [a, b] of NEXT) {
      if (!readable(photo, multiply(upright, shiftMatrix(a, b)))) continue
      near++
      if (have.has(`${c.i + a},${c.j + b}`)) held++
    }
  }
  return near ? held / near : 1
}
