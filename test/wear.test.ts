import { expect, test } from 'vitest'
import { agreeing, inspect, SPOTS } from '../src/engine/evidence.ts'
import { openPhoto, rebuild } from '../src/engine/index.ts'
import { agreement, deepen, EDGE, LINES, sortDesign } from '../src/engine/wear.ts'
import { cornersOf, lineDepth, wornFloor } from './drawn-floor.ts'

type Options = Parameters<typeof wornFloor>[0]
const runs = new Map<string, ReturnType<typeof make>>()
/** Several tests look at the same floor, so each is rebuilt once. */
function run(options: Options) {
  const key = JSON.stringify(options)
  if (!runs.has(key)) runs.set(key, make(options))
  return runs.get(key)!
}

function make(options: Options) {
  const { drawing, rgba, lost } = wornFloor(options), photo = openPhoto(rgba, drawing.w, drawing.h), out = rebuild(photo, cornersOf(drawing, 4, 6))
  if (!out.ok) throw new Error(out.reason)
  return { photo, out, wear: out.wear, left: out.copies.map((c) => 1 - lost(c.i + 4, c.j + 6)) }
}

test('measures known wear, from above and at an angle', () => {
  for (const tilt of [0, 0.05]) {
    const { wear, left } = run({ tilt })
    expect(agreement(wear.kept, left)).toBeGreaterThan(0.95)
    // The numbers mean what they say, so the count of badly worn tiles is about right too.
    const half = (l: number[]) => l.filter((v) => v < 0.5).length / l.length
    expect(Math.abs(half(wear.kept) - half(left))).toBeLessThan(0.1)
    expect(wear.doubt).toBeNull()
  }
})

test('does not take blur for wear', () => {
  const far = run({ tilt: 0.05, blurFar: 2.2 }), error = far.wear.kept.reduce((s, v, i) => s + (v - far.left[i]) ** 2, 0) / far.left.length
  expect(Math.sqrt(error)).toBeLessThan(0.11)
  const { wear, left, out } = run({ blurFar: 1.6 })
  expect(agreement(wear.kept, left)).toBeGreaterThan(0.9)
  // Judging fine detail alone would be fooled here.
  expect(agreement(out.copies.map((c) => c.detail), left)).toBeLessThan(0.7)
})

test('says when it cannot tell, and why', () => {
  expect(run({ lines: false }).wear.doubt).toBe('plain')
  // Out of focus all over: the bold edges are gone, so nothing tells blur from wear.
  expect(run({ blurAll: 1.6 }).wear.doubt).toBe('soft')
  // Nothing is worn, and half the photo is out of focus. What differs between the tiles is not wear.
  expect(run({ worn: false, blurFar: 1.6 }).wear.doubt).toBe('noise')
  // The far end is worn. That looks the same as a far end that is only far away.
  expect(run({ away: true, tilt: 0.05 }).wear.doubt).toBe('distance')
})

test('names the best-kept and the most worn tile', () => {
  const { wear, left } = run({})
  expect(left[wear.best]).toBeGreaterThan(0.9)
  expect(left[wear.worst]).toBeLessThan(0.1)
})

test('brings pale lines back towards their true darkness, and never past it', () => {
  // The path is wide, so about half of the tiles have lost most of their lines.
  for (const options of [{ wide: 4 }, { wide: 5.5 }]) {
    const { out } = run(options), truth = lineDepth(run({ ...options, worn: false }).out.mean)
    expect(lineDepth(out.mean) / truth).toBeLessThan(0.6)
    expect(lineDepth(out.tile) / truth).toBeGreaterThan(0.7)
    expect(lineDepth(out.tile) / truth).toBeLessThan(1)
  }
})

test('strengthens the lines as much as asked, and leaves the bold shapes alone', () => {
  const { mean } = run({}).out, design = sortDesign(mean)
  /** How much stronger one kind of detail got. */
  const grown = (tile: typeof mean, what: number) => {
    const now = sortDesign(tile).grey.data
    let ab = 0, bb = 0
    design.kind.forEach((k, p) => { if (k === what) { ab += design.weight[p] * now[p] * design.grey.data[p]; bb += design.weight[p] * design.grey.data[p] ** 2 } })
    return ab / bb
  }
  for (const gain of [1.4, 2, 3]) {
    const tile = deepen(mean, design, gain, 100)
    expect(Math.abs(grown(tile, LINES) / gain - 1)).toBeLessThan(0.1)
    expect(grown(tile, EDGE)).toBeLessThan(1.2)
  }
  // With few tiles there is more noise left, and it would grow too.
  expect(grown(deepen(mean, design, 3, 16), LINES)).toBeLessThan(2.2)
  expect(deepen(mean, design, 1, 100)).toBe(mean)
})

test('leaves the tile alone when wear cannot be measured', () => {
  const { out } = run({ blurAll: 1.6 })
  expect(out.wear.doubt).toBe('soft')
  expect(out.tile).toBe(out.mean)
})

test('does not find wear on a new floor, even out of focus', () => {
  for (const blurFar of [0, 1.6, 2.2]) {
    const { kept } = run({ worn: false, tilt: 0.05, blurFar }).wear
    expect(Math.min(...kept)).toBeGreaterThan(0.8)
  }
})

test('counts the real tiles that still show the lines at a spot', () => {
  const { photo, out, left } = run({})
  // Lines cross at (0.2, 0.74), on plain ground. A tile that kept half of them shows them clearly; one that lost nearly all does not.
  const design = sortDesign(out.mean), { order } = inspect(photo, out.copies, out.mean, design, 0.2, 0.74)
  // The second spot holds the edge of the bold circle too. That edge is on every tile, and must not count as lines.
  for (const [u, v] of [[0.2, 0.74], [0.5, 0.5]]) {
    const { shows } = inspect(photo, out.copies, out.mean, design, u, v)
    left.forEach((l, i) => { if (l > 0.5) expect(shows![i]).toBe(true); if (l < 0.05) expect(shows![i]).toBe(false) })
  }
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length
  expect(mean(order.slice(0, 20).map((i) => left[i]))).toBeGreaterThan(mean(order.slice(-20).map((i) => left[i])) + 0.6)
})

test('a spot without lines says so', () => {
  const { photo, out } = run({ lines: false })
  expect(inspect(photo, out.copies, out.mean, sortDesign(out.mean), 0.2, 0.8).shows).toBeNull()
})

test('marks the part of a tile on which the real tiles disagree', () => {
  // On six tiles in ten the lower right corner has another colour.
  const { drawing, rgba } = wornFloor({ worn: false }), plain = openPhoto(rgba.slice(), drawing.w, drawing.h), out = rebuild(plain, cornersOf(drawing, 4, 6))
  if (!out.ok) throw new Error(out.reason)
  const other = (i: number, j: number) => (i * 3 + j * 7) % 10 > 3
  for (let y = 0; y < drawing.h; y++) for (let x = 0; x < drawing.w; x++) {
    const [fx, fy] = drawing.back(x, y), i = Math.floor(fx), j = Math.floor(fy)
    if (other(i, j) && fx - i > 0.75 && fy - j > 0.75) rgba.set([90, 150, 80], (y * drawing.w + x) * 4)
  }
  const map = agreeing(openPhoto(rgba, drawing.w, drawing.h), out.copies, out.mean), at = (u: number, v: number) => map.data[Math.floor(v * SPOTS) * SPOTS + Math.floor(u * SPOTS)]
  const same = out.copies.filter((c) => !other(c.i + 4, c.j + 6)).length / out.copies.length
  expect(Math.abs(at(0.88, 0.88) - same)).toBeLessThan(0.05)
  expect(at(0.3, 0.7)).toBeGreaterThan(0.95)
})
