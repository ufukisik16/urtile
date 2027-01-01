import { expect, test } from 'vitest'
import { apply, area, convex, fit, fitSteady, solve, UNIT } from '../src/engine/geometry.ts'
import type { Point, Quad } from '../src/engine/geometry.ts'

test('solves a small system worked out by hand', () => {
  // x + 2y = 5 and 3x - y = 1 give x = 1, y = 2
  expect(solve([[1, 2], [3, -1]], [5, 1])!.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 2])
  expect(solve([[1, 2], [2, 4]], [1, 2])).toBeNull()
})

test('four corners give the one matching view of the floor', () => {
  const seen: Quad = [[100, 50], [300, 60], [340, 220], [80, 200]], m = fit([...UNIT], [...seen])!
  UNIT.forEach(([x, y], i) => apply(m, x, y).forEach((v, k) => expect(v).toBeCloseTo(seen[i][k], 6)))
  // Straight lines stay straight, so the middle of the tile is where its diagonals cross: worked out by hand.
  const [a, b, c, d] = seen, s = ((b[0] - a[0]) * (b[1] - d[1]) - (b[1] - a[1]) * (b[0] - d[0])) / ((c[0] - a[0]) * (b[1] - d[1]) - (c[1] - a[1]) * (b[0] - d[0]))
  const middle = apply(m, 0.5, 0.5)
  expect(middle[0]).toBeCloseTo(a[0] + s * (c[0] - a[0]), 6)
  expect(middle[1]).toBeCloseTo(a[1] + s * (c[1] - a[1]), 6)
})

test('a steady fit ignores points that are plainly wrong', () => {
  const place = (x: number, y: number): Point => [(50 * x + 10) / (1 + 0.02 * y), (40 * y + 5) / (1 + 0.02 * y)]
  const from: Point[] = [], to: Point[] = []
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { from.push([i, j]); to.push(place(i, j)) }
  to[7] = [900, -300]; to[13] = [0, 0]
  // Start from a view that is a little off everywhere, as after the first ring of tiles.
  const start = new Float64Array([51.5, 0.4, 8, -0.3, 41, 7, 0, 0.018, 1])
  expect(Math.hypot(apply(start, 2.5, 2.5)[0] - place(2.5, 2.5)[0], apply(start, 2.5, 2.5)[1] - place(2.5, 2.5)[1])).toBeGreaterThan(1)
  const m = fitSteady(from, to, start, 2)
  const p = apply(m, 2.5, 2.5), q = place(2.5, 2.5)
  expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(0.01)
})

test('refuses marks that cannot be a tile', () => {
  expect(convex([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(true)
  expect(convex([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(false)
  expect(convex([[0, 0], [10, 0], [2, 2], [0, 10]])).toBe(false)
  expect(convex([[0, 0], [10, 0], [20, 0], [0, 10]])).toBe(false)
})

test('measures the area of a quad', () => {
  expect(area([[0, 0], [4, 0], [4, 3], [0, 3]])).toBe(12)
  expect(area([[0, 0], [2, 0], [3, 2], [1, 2]])).toBe(4)
})
