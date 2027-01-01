import { expect, test } from 'vitest'
import { fit, invert, multiply, UNIT } from '../src/engine/geometry.ts'
import { openPhoto } from '../src/engine/index.ts'
import type { Copy } from '../src/engine/index.ts'
import { turnMatrix } from '../src/engine/grid.ts'
import { layFloor } from '../src/engine/lay.ts'
import { plane } from '../src/engine/pixels.ts'
import { cornersOf, draw, lopsided, tilted } from './drawn-floor.ts'
import type { Drawing } from './drawn-floor.ts'

/** The true design as a finished tile. */
function truth(n: number) {
  const rgba = new Uint8ClampedArray(n * n * 4).fill(255)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) lopsided((x + 0.5) / n, (y + 0.5) / n).forEach((v, k) => { rgba[(y * n + x) * 4 + k] = v })
  return { n, light: plane(n, n), rgba }
}

test('a matrix and its inverse cancel out', () => {
  const m = new Float64Array([90, 12, 300, -8, 70, 200, 0.02, 0.05, 1]), i = multiply(m, invert(m))
  ;[1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, k) => expect(i[k]).toBeCloseTo(v, 9))
})

test('new tiles land where the old ones lie, turned the same way and in the same light', () => {
  const view = tilted(95, 40, 30, 0.035), shade = (x: number) => 1 - 0.06 * x, turn = (i: number, j: number) => (i + 2 * j) % 4
  const d: Drawing = { w: 800, h: 800, columns: 7, rows: 7, ...view, turn, damage: (c, x) => c.map((v) => v * shade(x)) as [number, number, number] }
  const rgba = draw(d), photo = openPhoto(rgba, d.w, d.h), copies: Copy[] = []
  // The drawing turns tiles anticlockwise; the engine counts clockwise.
  for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) {
    const q = (4 - turn(i, j)) % 4
    copies.push({ i, j, turn: q, likeness: 1, matrix: multiply(fit([...UNIT], [...cornersOf(d, i, j)])!, turnMatrix(q)) })
  }
  const laid = layFloor(photo, copies, truth(160))
  let sum = 0, count = 0, holes = 0
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
    const [fx, fy] = d.back(x, y), p = (y * d.w + x) * 4
    if (fx > 0.02 && fy > 0.02 && fx < 5.98 && fy < 6.98) {
      if (laid[p + 3] !== 255) holes++
      for (let k = 0; k < 3; k++) sum += Math.abs(laid[p + k] - rgba[p + k])
      count += 3
    } else if (fx > 6.05 || fx < -0.05 || fy < -0.05 || fy > 7.05) expect(laid[p + 3]).toBe(0)
  }
  expect(holes).toBe(0)
  expect(sum / count).toBeLessThan(6)
})

test('new tiles keep the haze and the shadow edge of their place, but not its stains', () => {
  const size = 130, d: Drawing = { w: 800, h: 270, columns: 6, rows: 2, camera: (x, y) => [10 + x * size, 5 + y * size], back: (x, y) => [(x - 10) / size, (y - 5) / size] }
  const light = (c: [number, number, number], x: number): [number, number, number] =>
    x > 4 ? c.map((v) => v * 0.55 + 70) as [number, number, number] : x > 1.5 ? c : c.map((v) => v * 0.4) as [number, number, number]
  const stains = [[2.3, 0.6], [3.7, 1.2], [5.5, 0.5], [0.5, 1.5]]
  const clean = draw({ ...d, damage: light }), dirty = draw({ ...d, damage: (c, x, y) => (stains.some(([a, b]) => Math.hypot(x - a, y - b) < 0.09) ? [25, 20, 15] : light(c, x)) })
  const copies: Copy[] = Array.from({ length: 12 }, (_, k) => ({ i: k % 6, j: Math.floor(k / 6), turn: 0, likeness: 1, matrix: fit([...UNIT], [...cornersOf(d, k % 6, Math.floor(k / 6))])! }))
  const laid = layFloor(openPhoto(dirty, d.w, d.h), copies, truth(130))
  /** Mean difference from the clean floor between two columns of it. */
  const off = (from: number, to: number) => {
    let sum = 0, count = 0
    for (let y = 8; y < 262; y++) for (let x = Math.round(10 + from * size); x < 10 + to * size; x++) for (let k = 0; k < 3; k++) { sum += Math.abs(laid[(y * d.w + x) * 4 + k] - clean[(y * d.w + x) * 4 + k]); count++ }
    return sum / count
  }
  expect(off(0.02, 1)).toBeLessThan(4)
  expect(off(2, 4)).toBeLessThan(4)
  expect(off(4.02, 5.98)).toBeLessThan(4)
  // Right up to the edge of the shadow, which crosses the second tile.
  expect(off(1.02, 1.4)).toBeLessThan(4)
  expect(off(1.6, 1.98)).toBeLessThan(4)
  for (const [x, y] of stains) { const p = (Math.round(5 + y * size) * d.w + Math.round(10 + x * size)) * 4; expect(Math.abs(laid[p + 1] - clean[p + 1])).toBeLessThan(20) }
})

test('a large stain does not count as a shadow', () => {
  const inside = (x: number, y: number) => Math.hypot(x - Math.floor(x) - 0.4, y - Math.floor(y) - 0.45) < 0.14
  const d: Drawing = { w: 620, h: 320, columns: 4, rows: 2, camera: (x, y) => [10 + x * 150, 10 + y * 150], back: (x, y) => [(x - 10) / 150, (y - 10) / 150] }
  const clean = draw(d), dirty = draw({ ...d, damage: (c, x, y) => (inside(x, y) ? [20, 20, 20] : c) })
  const copies: Copy[] = Array.from({ length: 8 }, (_, k) => ({ i: k % 4, j: k >> 2, turn: 0, likeness: 1, matrix: fit([...UNIT], [...cornersOf(d, k % 4, k >> 2)])! }))
  const laid = layFloor(openPhoto(dirty, d.w, d.h), copies, truth(150))
  let now = 0, was = 0
  for (let y = 15; y < 305; y++) for (let x = 15; x < 605; x++) if (inside(...d.back(x, y))) { const p = (y * d.w + x) * 4 + 1; now += Math.abs(laid[p] - clean[p]); was += Math.abs(dirty[p] - clean[p]) }
  expect(now / was).toBeLessThan(0.2)
})
