import { expect, test } from 'vitest'
import { apply } from '../src/engine/geometry.ts'
import type { Quad } from '../src/engine/geometry.ts'
import { ENOUGH, openPhoto, rebuild, SOLID } from '../src/engine/index.ts'
import type { Progress } from '../src/engine/index.ts'
import { colourOnly, cornersOf, dice, draw, lopsided, tilted } from './drawn-floor.ts'
import type { Drawing } from './drawn-floor.ts'

const view = tilted(95, 40, 30, 0.035)
const floor: Drawing = { w: 800, h: 800, columns: 7, rows: 7, ...view, noise: 6 }
const open = (d: Drawing) => openPhoto(draw(d), d.w, d.h)

/** Mean colour error against the true design, away from the tile's edge. With `flat`, only where the design has one plain colour. */
function error(rgba: ArrayLike<number>, n: number, truth: (u: number, v: number) => number[], flat = false): number {
  let sum = 0, count = 0
  for (let y = Math.ceil(n * 0.08); y < n * 0.92; y++) for (let x = Math.ceil(n * 0.08); x < n * 0.92; x++) {
    const want = [0, 0, 0], at = String(truth(x / n, y / n))
    if (flat && [[-0.04, 0], [0.04, 0], [0, -0.04], [0, 0.04]].some(([a, b]) => String(truth(x / n + a, y / n + b)) !== at)) continue
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) truth((x + (a + 0.5) / 3) / n, (y + (b + 0.5) / 3) / n).forEach((v, k) => { want[k] += v / 9 })
    for (let k = 0; k < 3; k++) sum += Math.abs(rgba[(y * n + x) * 4 + k] - want[k])
    count += 3
  }
  return sum / count
}

test('finds every tile of a drawn floor, in the right place', () => {
  const found: Progress[] = [], out = rebuild(open(floor), cornersOf(floor, 3, 5), { progress: (p) => found.push(p) })
  if (!out.ok) throw new Error(out.reason)
  expect(out.copies.length).toBe(49)
  const off = out.copies.map((c) => {
    const got = apply(c.matrix, 0.5, 0.5), want = floor.camera(c.i + 3.5, c.j + 5.5)
    expect(c.turn).toBe(0)
    return Math.hypot(got[0] - want[0], got[1] - want[1])
  }).sort((a, b) => a - b)
  expect(off[24]).toBeLessThan(0.25)
  expect(off[48]).toBeLessThan(0.7)
  expect(new Set(found.filter((p) => p.type === 'found').map((p) => `${p.i},${p.j}`)).size).toBeGreaterThanOrEqual(49)
  expect(error(out.tile.rgba, out.tile.n, lopsided)).toBeLessThan(6)
})

test('sorts out tiles that were laid with quarter turns', () => {
  const roll = dice(3), laid = Array.from({ length: 49 }, () => Math.floor(roll() * 4)), turn = (i: number, j: number) => laid[j * 7 + i]
  const d = { ...floor, turn }, out = rebuild(open(d), cornersOf(d, 3, 4))
  if (!out.ok) throw new Error(out.reason)
  expect(out.copies.length).toBe(49)
  // The drawing turns tiles anticlockwise. The engine counts clockwise, from the marked tile.
  for (const c of out.copies) expect((turn(3, 4) - c.turn + 4) % 4).toBe(turn(c.i + 3, c.j + 4))
})

test('tells turned tiles apart by colour when grey cannot', () => {
  const turn = (i: number, j: number) => (i * 3 + j * 2) % 4, d = { ...floor, design: colourOnly, turn }, out = rebuild(open(d), cornersOf(d, 4, 4))
  if (!out.ok) throw new Error(out.reason)
  expect(out.copies.length).toBeGreaterThanOrEqual(45)
  for (const c of out.copies) expect((turn(4, 4) - c.turn + 4) % 4).toBe(turn(c.i + 4, c.j + 4))
})

test('stains that differ from tile to tile fade out', () => {
  // Every tile has its own dark stain, so no single tile is clean.
  const roll = dice(11), spots = Array.from({ length: 49 }, () => [0.2 + 0.6 * roll(), 0.2 + 0.6 * roll()])
  const d: Drawing = { ...floor, damage: (c, x, y) => {
    const i = Math.floor(x), j = Math.floor(y)
    if (i < 0 || j < 0 || i > 6 || j > 6) return c
    const [u, v] = spots[j * 7 + i]
    return Math.hypot(x - i - u, y - j - v) < 0.16 ? [70, 62, 55] : c
  } }
  const out = rebuild(open(d), cornersOf(d, 3, 4))
  if (!out.ok) throw new Error(out.reason)
  // Blurred edges are another matter, so look at plain areas. A stain covers a twelfth of every tile.
  expect(markedAlone(d)).toBeGreaterThan(8)
  expect(error(out.tile.rgba, out.tile.n, lopsided, true)).toBeLessThan(2.5)
})

/** Error of the marked tile on its own, read straight from the drawing. */
function markedAlone(d: Drawing): number {
  const rgba = draw(d), n = 80, out = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const [px, py] = d.camera(3 + (x + 0.5) / n, 4 + (y + 0.5) / n), p = (Math.round(py) * d.w + Math.round(px)) * 4
    for (let k = 0; k < 4; k++) out[(y * n + x) * 4 + k] = rgba[p + k]
  }
  return error(out, n, lopsided, true)
}

test('says so when the floor shows too few tiles', () => {
  const d = { ...floor, columns: 3, rows: 3 }, out = rebuild(open(d), cornersOf(d, 1, 1))
  expect(out.ok).toBe(false)
  if (out.ok) return
  expect(out.reason).toBe('few')
  expect(out.found).toBeGreaterThan(0)
  expect(out.found).toBeLessThan(ENOUGH)
})

test('refuses a mark that is crossed, outside the photo or tiny', () => {
  const photo = open({ ...floor, w: 300, h: 300 })
  for (const mark of [
    [[50, 50], [150, 150], [150, 50], [50, 150]],
    [[-20, 50], [80, 50], [80, 150], [-20, 150]],
    [[50, 50], [60, 50], [60, 60], [50, 60]],
    [[20, 100], [220, 100], [290, 101], [90, 101]],
  ] as const) expect(rebuild(photo, mark.map((p) => [...p]) as never)).toEqual({ ok: false, reason: 'mark', found: 0 })
})

test('takes the corners in any order and direction, and never returns a mirror image', () => {
  const photo = open(floor), [a, b, c, d] = cornersOf(floor, 3, 5)
  // The first two corners set which way is up, so only the direction may be corrected.
  for (const mark of [[a, d, c, b], [c, b, a, d]] as Quad[]) {
    const out = rebuild(photo, mark)
    if (!out.ok) throw new Error(out.reason)
    const best = Math.min(...[0, 1, 2, 3].map((q) => error(out.tile.rgba, out.tile.n, (u, v) => { for (let k = 0; k < q; k++) [u, v] = [1 - v, u]; return lopsided(u, v) })))
    expect(best).toBeLessThan(6)
  }
})

test('accepts a mark on the very edge of the photo', () => {
  const edge: Drawing = { w: 561, h: 561, columns: 7, rows: 7, camera: (x, y) => [x * 80, y * 80], back: (x, y) => [x / 80, y / 80], noise: 4 }
  const out = rebuild(open(edge), [[0, 0], [80, 0], [80, 80], [0, 80]])
  if (!out.ok) throw new Error(out.reason)
  expect(out.copies.length).toBe(49)
})

test('steps over a row of covered tiles', () => {
  const d: Drawing = { ...floor, damage: (c, x) => (x > 2 && x < 3 ? [90, 90, 90] : c) }, out = rebuild(open(d), cornersOf(d, 5, 4))
  if (!out.ok) throw new Error(out.reason)
  expect(out.copies.filter((c) => c.i + 5 < 2).length).toBe(14)
  expect(out.copies.filter((c) => c.i + 5 === 2).length).toBe(0)
})

test('hidden cells are never read', () => {
  // Hidden tiles are painted with nonsense. If any were read, the result would change.
  const hide = (i: number, j: number) => (i + 2 * j + 50) % 5 === 1, mark = cornersOf(floor, 3, 4)
  const spoilt: Drawing = { ...floor, damage: (c, x, y) => {
    const u = x - Math.floor(x), v = y - Math.floor(y)
    return x > 0 && y > 0 && x < 7 && y < 7 && hide(Math.floor(x) - 3, Math.floor(y) - 4) && Math.min(u, v, 1 - u, 1 - v) > 0.3 ? [255, 0, 255] : c
  } }
  const a = rebuild(open(floor), mark, { hide }), b = rebuild(open(spoilt), mark, { hide })
  if (!a.ok || !b.ok) throw new Error('no result')
  expect(a.copies.some((c) => hide(c.i, c.j))).toBe(false)
  expect(b.copies.map((c) => c.likeness)).toEqual(a.copies.map((c) => c.likeness))
  expect(b.tile.rgba).toEqual(a.tile.rgba)
})

test('turns that show only in thin lines are settled by fine detail', () => {
  // A square and a ring that look the same from all sides, plus hairlines that do not.
  const nearly = (u: number, v: number): [number, number, number] =>
    Math.abs(u - 0.5) + Math.abs(v - 0.5) < 0.2 ? [60, 70, 120] : Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) > 0.42 ? [150, 60, 50]
      : [0.18, 0.24, 0.3].some((a) => Math.abs(v - a) < 0.009 && u > 0.15 && u < 0.85) ? [150, 142, 125] : [222, 210, 182]
  const turn = (i: number, j: number) => (i * i + 2 * j + i * j) % 4, d = { ...floor, design: nearly, turn }, out = rebuild(open(d), cornersOf(d, 3, 4))
  if (!out.ok) throw new Error(out.reason)
  const lie = out.copies.map((c) => (turn(c.i + 3, c.j + 4) + c.turn) % 4)
  // All tiles must agree with each other on which way is up.
  expect(new Set(lie).size).toBe(1)
  const line = (q: number) => {
    // Darkness along the true hairlines, were the picture turned by q.
    let s = 0
    for (let k = 0; k < 40; k++) { let u = 0.25 + k / 80, v = 0.24; for (let t = 0; t < q; t++) [u, v] = [1 - v, u]; s += out.tile.rgba[(Math.floor(v * out.tile.n) * out.tile.n + Math.floor(u * out.tile.n)) * 4] }
    return s / 40
  }
  const dark = [0, 1, 2, 3].map(line)
  expect(dark.filter((v) => v < 205).length).toBe(1)
})

test('a mark that sits across turned tiles fills the floor only here and there', () => {
  // Tiles lie turned in pairs, so a square across two of them repeats only at every second place.
  const d: Drawing = { ...floor, w: 1000, h: 800, columns: 9, rows: 8, camera: (x, y) => [20 + x * 100, 10 + y * 95], back: (x, y) => [(x - 20) / 100, (y - 10) / 95], turn: (i, j) => ((i & 1) + 2 * (j & 1)) % 4 }
  const right = rebuild(open(d), cornersOf(d, 4, 3)), across = rebuild(open(d), cornersOf(d, 4.5, 3.5))
  if (!right.ok) throw new Error(right.reason)
  expect(right.copies.length).toBe(72)
  expect(right.solid).toBe(1)
  if (across.ok) expect(across.solid).toBeLessThan(SOLID)
  else expect(across.reason).toBe('few')
})
