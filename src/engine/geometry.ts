/** Flat floors seen at an angle: homographies as nine numbers, row by row. */

export type Point = [number, number]
export type Quad = [Point, Point, Point, Point]
export type Matrix = Float64Array

/** Corners of the marked tile in tile units, in the order they are marked. */
export const UNIT: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]]

export function apply(m: Matrix, x: number, y: number): Point {
  const d = m[6] * x + m[7] * y + m[8]
  return [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d]
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Float64Array(9)
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
  return out
}

/** The way back: photo pixels to tile units. */
export function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C
  return new Float64Array([A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d]).map((v) => v / det)
}

/** Solve a small linear system. Returns null when it has no single answer. */
export function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length, m = a.map((row, i) => [...row, b[i]])
  const scale = Math.max(...a.flat().map(Math.abs), 1e-300)
  for (let c = 0; c < n; c++) {
    let best = c
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r
    if (Math.abs(m[best][c]) < 1e-11 * scale) return null
    ;[m[c], m[best]] = [m[best], m[c]]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = m[r][c] / m[c][c]
      if (f) for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]
    }
  }
  return m.map((row, i) => row[n] / row[i])
}

/** Move points to around zero with unit spread, which keeps the fit stable. */
function centre(points: Point[]): { points: Point[]; to: Matrix; from: Matrix } {
  const n = points.length
  const x = points.reduce((s, p) => s + p[0], 0) / n, y = points.reduce((s, p) => s + p[1], 0) / n
  const s = points.reduce((t, p) => t + Math.hypot(p[0] - x, p[1] - y), 0) / n || 1
  return {
    points: points.map((p) => [(p[0] - x) / s, (p[1] - y) / s]),
    to: new Float64Array([1 / s, 0, -x / s, 0, 1 / s, -y / s, 0, 0, 1]),
    from: new Float64Array([s, 0, x, 0, s, y, 0, 0, 1]),
  }
}

/** Least-squares homography taking each `from` point to its `to` point. */
export function fit(from: Point[], to: Point[], weights?: number[]): Matrix | null {
  if (from.length < 4) return null
  const a = centre(from), b = centre(to)
  const lhs = Array.from({ length: 8 }, () => new Array<number>(8).fill(0)), rhs = new Array<number>(8).fill(0)
  const add = (row: number[], value: number, w: number) => {
    for (let i = 0; i < 8; i++) {
      rhs[i] += w * row[i] * value
      for (let j = 0; j < 8; j++) lhs[i][j] += w * row[i] * row[j]
    }
  }
  a.points.forEach(([x, y], i) => {
    const [u, v] = b.points[i], w = weights ? weights[i] : 1
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u, w)
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v, w)
  })
  const h = solve(lhs, rhs)
  if (!h || h.some((v) => !Number.isFinite(v))) return null
  const m = multiply(multiply(b.from, new Float64Array([...h, 1])), a.to)
  return Math.abs(m[8]) < 1e-12 ? null : m.map((v) => v / m[8])
}

/** Fit again and again, dropping points that land further than `limit` from where they should. */
export function fitSteady(from: Point[], to: Point[], start: Matrix, limit: number): Matrix {
  let m = start, reach = limit * 3
  for (let round = 0; round < 6; round++) {
    const w = from.map((p, i): number => {
      const q = apply(m, p[0], p[1])
      return Math.hypot(q[0] - to[i][0], q[1] - to[i][1]) <= reach ? 1 : 0
    })
    if (w.reduce((s, v) => s + v, 0) < Math.max(5, from.length * 0.5)) {
      // The start was too far off to say which points are wrong, so begin from all of them.
      const all = fit(from, to)
      if (!all || round) return m
      m = all
      continue
    }
    const next = fit(from, to, w)
    if (!next) return m
    m = next
    reach = Math.max(limit, reach / 1.6)
  }
  return m
}

/** Photo corners of tile (i, j). */
export const corners = (m: Matrix, i: number, j: number): Quad => UNIT.map(([x, y]) => apply(m, i + x, j + y)) as Quad

export const sides = (q: Quad): number[] => q.map((p, i) => Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1]))

/** Area inside a quad: positive when its corners run clockwise on screen. */
export const signedArea = (q: Quad): number => q.reduce((s, p, i) => { const r = q[(i + 1) % 4]; return s + p[0] * r[1] - r[0] * p[1] }, 0) / 2
export const area = (q: Quad): number => Math.abs(signedArea(q))

/** Corners in order round the quad, no crossing, no dent. */
export function convex(q: Quad): boolean {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(z) < 1e-6 || (sign && Math.sign(z) !== sign)) return false
    sign = Math.sign(z)
  }
  return true
}
