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
