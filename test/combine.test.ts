import { expect, test } from 'vitest'
import { closest, combine, judge, nudge } from '../src/engine/combine.ts'
import { read, shiftMatrix, turnMatrix } from '../src/engine/grid.ts'
import type { Copy } from '../src/engine/grid.ts'
import { openPhoto } from '../src/engine/index.ts'
import { blur, fine, level, plane, turn } from '../src/engine/pixels.ts'
import { cornersOf, dice, draw, lopsided } from './drawn-floor.ts'
import type { Drawing } from './drawn-floor.ts'
import { fit, multiply, UNIT } from '../src/engine/geometry.ts'

const flat: Drawing = { w: 660, h: 180, columns: 4, rows: 1, camera: (x, y) => [10 + x * 160, 10 + y * 160], back: (x, y) => [(x - 10) / 160, (y - 10) / 160] }
const at = (i: number): Copy => ({ i, j: 0, turn: 0, likeness: 1, matrix: fit([...UNIT], [...cornersOf(flat, i, 0)])! })
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length }

test('tiles in shade help to clear a stain from a tile in the sun', () => {
  // Two tiles in the sun, one of them stained, and two in deep shade. Shade must not be taken for a stain.
  const photo = openPhoto(draw({ ...flat, damage: (c, x, y) => {
    if (Math.hypot(x - 0.2, y - 0.3) < 0.08) return [70, 62, 55]
    return x > 2 && x < 4 ? [c[0] * 0.4, c[1] * 0.4, c[2] * 0.4] : c
  } }), flat.w, flat.h)
  const n = 160, { light } = combine(photo, [0, 1, 2, 3].map(at), n)
  // Both spots are plain cream in the design.
  const spot = (u: number, v: number) => light.data[Math.floor(v * n) * n + Math.floor(u * n)]
  expect(lopsided(0.2, 0.3)).toEqual(lopsided(0.2, 0.45))
  expect(spot(0.2, 0.3) / spot(0.2, 0.45)).toBeGreaterThan(0.93)
})

test('judging puts back a tile that was matched a quarter turn and two pixels off', () => {
  const design = (u: number, v: number): [number, number, number] =>
    Math.abs(u - 0.5) + Math.abs(v - 0.5) < 0.2 ? [60, 70, 120] : Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) > 0.42 ? [150, 60, 50]
      : [0.18, 0.24, 0.3].some((a) => Math.abs(v - a) < 0.01 && u > 0.15 && u < 0.85) ? [130, 122, 105] : [222, 210, 182]
  const photo = openPhoto(draw({ ...flat, design }), flat.w, flat.h), n = 160
  const wrong = { ...at(3), matrix: multiply(multiply(at(3).matrix, turnMatrix(1)), shiftMatrix(2 / n, -1 / n)), turn: 1 }
  const copies = [at(0), at(1), at(2), wrong].map((c) => ({ ...c, planes: level(read(photo, c.matrix, n)) }))
  const judged = judge(copies, copies[0].planes).map((c) => ({ turn: c.turn, light: read(photo, c.matrix, n)[0].data }))
  expect(gap(read(photo, wrong.matrix, n)[0].data, read(photo, at(0).matrix, n)[0].data)).toBeGreaterThan(5)
  expect(new Set(judged.map((c) => c.turn)).size).toBe(1)
  for (const c of judged) expect(gap(c.light, judged[0].light)).toBeLessThan(1.5)
})

test('nudge finds a known turn and shift', () => {
  // Soft random detail, as a lens would show it.
  const n = 160, roll = dice(5), noise = plane(n, n)
  for (let i = 0; i < n * n; i++) noise.data[i] = 100 * roll()
  const detail = fine(blur(noise, 2)), moved = plane(n, n)
  // The moved copy shows at (x + 2, y - 1) what the original shows at (x, y).
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) moved.data[y * n + x] = detail.data[Math.min(n - 1, y + 1) * n + Math.max(0, x - 2)]
  expect(nudge(detail, moved, [0])).toMatchObject({ dx: 2, dy: -1, turn: 0 })
  expect(nudge(detail, turn(moved, 1), [0, 1, 2, 3])).toMatchObject({ dx: 2, dy: -1, turn: 3 })
})

test('blurred and hazy tiles do not make the result soft or pale', () => {
  // Two tiles are clear. The other two lie behind a haze that takes half of the contrast, and out of focus.
  const clear = draw(flat), hazy = draw({ ...flat, damage: (c) => c.map((v) => v * 0.5 + 60) as [number, number, number] })
  const planes = [0, 1, 2].map((k) => blur(plane(flat.w, flat.h, Float32Array.from({ length: flat.w * flat.h }, (_, i) => hazy[i * 4 + k])), 2))
  const rgba = clear.map((v, p) => (p % 4 < 3 && (p >> 2) % flat.w > 330 ? planes[p % 4].data[p >> 2] : v))
  const photo = openPhoto(rgba, flat.w, flat.h), n = 160, copies = [0, 1, 2, 3].map(at), truth = read(photo, at(0).matrix, n)[0]
  // The thin line at v = 0.12 against the cream next to it.
  const line = (t: { data: Float32Array }) => t.data[Math.floor(0.19 * n) * n + Math.floor(0.8 * n)] - t.data[Math.floor(0.12 * n) * n + Math.floor(0.8 * n)]
  const whole = combine(photo, copies, n).light, average = combine(photo, copies, n, { plain: true }).light
  expect(line(average) / line(truth)).toBeLessThan(0.75)
  expect(line(whole) / line(truth)).toBeGreaterThan(0.85)
  expect(line(whole) / line(truth)).toBeLessThan(1.1)
  expect(gap(whole.data, truth.data)).toBeLessThan(0.8 * gap(average.data, truth.data))
})

test('distant tiles are left out only when enough near ones remain', () => {
  const sized = (size: number): Copy => ({ i: 0, j: 0, turn: 0, likeness: 1, matrix: new Float64Array([size, 0, 0, 0, size, 0, 0, 0, 1]) })
  const near = Array.from({ length: 20 }, () => sized(100)), far = Array.from({ length: 20 }, () => sized(30))
  expect(closest([...far, ...near], 12).length).toBe(20)
  expect(closest([...far, ...near.slice(0, 5)], 12).length).toBe(12)
  expect(closest(Array.from({ length: 200 }, () => sized(50)), 12).length).toBe(150)
})
