import { expect, test } from 'vitest'
import { blur, halve, haze, level, likeness, plane, toPlanes, toRgb, turn } from '../src/engine/pixels.ts'

const of = (n: number, f: (x: number, y: number) => number) => {
  const p = plane(n, n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) p.data[y * n + x] = f(x, y)
  return p
}

test('a colour survives the trip to light and colour differences and back', () => {
  for (const rgb of [[200, 30, 90], [0, 0, 0], [255, 255, 255], [12, 240, 66]]) {
    const [l, r, y] = toPlanes([...rgb, 255], 1, 1)
    toRgb(l.data[0], r.data[0], y.data[0]).forEach((v, k) => expect(v).toBeCloseTo(rgb[k], 3))
  }
})

test('light follows the usual weights for red, green and blue', () => {
  expect(toPlanes([100, 0, 0, 255], 1, 1)[0].data[0]).toBeCloseTo(29.9, 4)
  expect(toPlanes([0, 100, 0, 255], 1, 1)[0].data[0]).toBeCloseTo(58.7, 4)
})

test('a quarter turn goes anticlockwise', () => {
  // 0 1      1 3
  // 2 3  ->  0 2
  expect([...turn({ w: 2, h: 2, data: new Float32Array([0, 1, 2, 3]) }, 1).data]).toEqual([1, 3, 0, 2])
  expect([...turn({ w: 2, h: 2, data: new Float32Array([0, 1, 2, 3]) }, 2).data]).toEqual([3, 2, 1, 0])
  expect([...turn({ w: 2, h: 2, data: new Float32Array([0, 1, 2, 3]) }, -1).data]).toEqual([2, 0, 3, 1])
})

test('halving averages blocks of four pixels', () => {
  expect([...halve({ w: 4, h: 2, data: new Float32Array([0, 4, 10, 10, 8, 4, 10, 30]) }).data]).toEqual([4, 15])
})

test('blurring keeps a flat plane flat and keeps the total of a dot', () => {
  expect(Math.max(...blur(of(20, () => 7), 2).data)).toBeCloseTo(7, 4)
  expect(blur(of(41, (x, y) => (x === 20 && y === 20 ? 100 : 0)), 2).data.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2)
})

test('the fast wide blur loses fine checks and keeps a slope, like the exact one', () => {
  // 130 does not divide evenly into blocks, which once shifted the result.
  const n = 130, wavy = of(n, (x, y) => 100 + 0.5 * x + (((x >> 2) + (y >> 2)) % 2) * 60), a = blur(wavy, 20), b = haze(wavy, 20)
  // The border is left out: there the two repeat different things.
  for (let y = 40; y < n - 40; y++) for (let x = 40; x < n - 40; x++) expect(Math.abs(a.data[y * n + x] - b.data[y * n + x])).toBeLessThan(1)
  expect(b.data[65 * n + 85] - b.data[65 * n + 45]).toBeGreaterThan(18)
  expect(b.data[65 * n + 85] - b.data[65 * n + 45]).toBeLessThan(21)
})

test('likeness is 1 for the same picture in other light, and about 0 for unrelated ones', () => {
  const a = of(40, (x, y) => ((x >> 2) + (y >> 3)) % 3), brighter = of(40, (x, y) => 20 + 5 * (((x >> 2) + (y >> 3)) % 3))
  expect(likeness(a, brighter)).toBeCloseTo(1, 4)
  expect(likeness(a, of(40, (x, y) => -(((x >> 2) + (y >> 3)) % 3)))).toBeCloseTo(-1, 4)
  expect(Math.abs(likeness(of(40, (x) => x % 2), of(40, (_, y) => y % 2)))).toBeLessThan(0.01)
})

test('levelling makes a tile in shadow look like the same tile in sun', () => {
  const pattern = (x: number, y: number) => ((x >> 3) + (y >> 3)) % 2 ? 200 : 60
  const sun = [of(64, pattern)], shade = [of(64, (x, y) => pattern(x, y) * (0.3 + 0.004 * x))]
  expect(likeness(sun[0], shade[0], 4)).toBeLessThan(0.97)
  expect(likeness(level(sun)[0], level(shade)[0], 4)).toBeGreaterThan(0.99)
})
