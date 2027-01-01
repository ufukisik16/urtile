/**
 * Scores the engine on real floors: npm run bench [floor ...] [--save]
 *
 * Every tile the engine finds is dealt into five groups. Five times, one group is hidden: the engine never
 * reads those tiles, and rebuilds the design from the rest. The result is then compared with the hidden
 * tiles, in fine detail only. 1 is identical.
 *
 * The rival is the best single tile among those not hidden, chosen with hindsight in every round.
 * That is harder to beat than any tile a person would pick.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import sharp from 'sharp'
import { combine, nudge } from '../src/engine/combine.ts'
import { openPhoto, read } from '../src/engine/grid.ts'
import type { Copy, Photo } from '../src/engine/grid.ts'
import type { Quad } from '../src/engine/geometry.ts'
import { rebuild, WORK } from '../src/engine/index.ts'
import { whole } from '../src/engine/lay.ts'
import { fine, turn } from '../src/engine/pixels.ts'
import type { Plane } from '../src/engine/pixels.ts'
import { alignTo } from '../src/engine/register.ts'

const GROUPS = 5
interface Floor { id: string; file: string; name: string; use: string; tile: Quad }
interface Task { floor: Floor; group: number; hidden: Copy[] }
interface Score { rebuilt: number; best: number; typical: number; average: number; sideways: number }
export type Row = { id: string; name: string; use: string; tiles: number; seconds: number; wins: number; beats: boolean; failed?: string } & Score

const here = new URL('.', import.meta.url)
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1]
const f2 = (v: number) => v.toFixed(2)
const cell = (c: { i: number; j: number }) => `${c.i},${c.j}`

async function open(floor: Floor): Promise<Photo> {
  const { data, info } = await sharp(new URL('floors/' + floor.file, here).pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return openPhoto(data, info.width, info.height)
}

/** One round: hide a group, rebuild from the rest, compare with the hidden tiles. */
async function round({ floor, hidden }: Task): Promise<Score | null> {
  const photo = await open(floor), away = new Set(hidden.map(cell))
  const out = rebuild(photo, floor.tile, { hide: (i, j) => away.has(cell({ i, j })), enough: 8 })
  if (!out.ok || out.copies.some((c) => away.has(cell(c)))) return null
  const detail = (p: Photo, m: Copy['matrix']): Plane => fine(read(p, m, WORK)[0])
  const picture = ({ rgba, n }: { rgba: Uint8ClampedArray; n: number }) => detail(openPhoto(rgba, n, n), whole(n))
  const targets = alignTo(photo, hidden, out.design).map((c) => detail(photo, c.matrix))
  const score = (t: Plane) => mean(targets.map((h) => nudge(h, t, [0, 2]).likeness))
  const tile = picture(out.tile), singles = out.copies.map((c) => score(detail(photo, c.matrix)))
  return {
    rebuilt: score(tile), best: Math.max(...singles), typical: middle(singles),
    average: score(picture(combine(photo, out.used, out.tile.n, { plain: true }))),
    sideways: Math.max(...[1, 3].map((q) => score(turn(tile, q)))),
  }
}

/** Share the rounds between a few workers. */
function share(tasks: Task[]): Promise<(Score | null)[]> {
  const results: (Score | null)[] = new Array(tasks.length).fill(null)
  let next = 0
  const work = () => new Promise<void>((done, fail) => {
    const worker = new Worker(new URL(import.meta.url))
    const send = () => { if (next < tasks.length) worker.postMessage({ at: next, task: tasks[next++] }); else void worker.terminate().then(() => done()) }
    worker.on('message', ({ at, score }: { at: number; score: Score | null }) => { results[at] = score; send() })
    worker.on('error', fail)
    send()
  })
  return Promise.all(Array.from({ length: Math.min(tasks.length, Math.max(1, availableParallelism() >> 1)) }, work)).then(() => results)
}

async function main() {
  const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--')), save = process.argv.includes('--save')
  const floors = (JSON.parse(readFileSync(new URL('floors.json', here), 'utf8')) as Floor[]).filter((f) => !wanted.length || wanted.includes(f.id))
  if (save) mkdirSync(new URL('out/', here), { recursive: true })

  // One floor at a time first, so that the times are fair.
  const tasks: Task[] = [], rows: Row[] = []
  for (const floor of floors) {
    const photo = await open(floor), began = performance.now(), out = rebuild(photo, floor.tile)
    const row: Row = { id: floor.id, name: floor.name, use: floor.use, tiles: 0, seconds: (performance.now() - began) / 1000, wins: 0, beats: false, rebuilt: 0, best: 0, typical: 0, average: 0, sideways: 0 }
    rows.push(row)
    if (!out.ok) { row.failed = `no result: ${out.reason}, ${out.found} tiles found`; continue }
    row.tiles = out.copies.length
    if (save) await sharp(Buffer.from(out.tile.rgba.buffer), { raw: { width: out.tile.n, height: out.tile.n, channels: 4 } }).png().toFile(new URL(`out/${floor.id}.png`, here).pathname)
    // The marked tile is what the person points at, so it is never hidden.
    const others = out.copies.filter((c) => c.i || c.j)
    for (let group = 0; group < GROUPS; group++) tasks.push({ floor, group, hidden: others.filter((_, i) => i % GROUPS === group) })
  }
  const scores = await share(tasks)
  for (const row of rows) {
    const mine = scores.filter((_, i) => tasks[i].floor.id === row.id), good = mine.filter((s) => s !== null)
    if (!row.failed && good.length < mine.length) row.failed = `no result in ${mine.length - good.length} of ${mine.length} rounds`
    if (!row.failed) {
      for (const k of ['rebuilt', 'best', 'typical', 'average', 'sideways'] as const) row[k] = mean(good.map((s) => s[k]))
      row.wins = good.filter((s) => s.rebuilt > s.best).length
      row.beats = row.rebuilt > row.best
    }
    console.log(row.failed ? `${row.id.padEnd(8)} FAIL  ${row.failed}` : `${row.id.padEnd(8)} tiles ${String(row.tiles).padStart(3)}  rebuilt ${f2(row.rebuilt)}  best single ${f2(row.best)}  typical ${f2(row.typical)}  plain average ${f2(row.average)}  sideways ${f2(row.sideways)}  ${row.beats ? 'pass' : 'FAIL'} (${row.wins} of ${GROUPS} rounds)  ${row.seconds.toFixed(1)} s`)
  }
  const test = rows.filter((r) => r.use === 'test')
  if (test.length) console.log(`\nTest floors where the rebuilt tile beats the best single tile: ${test.filter((r) => r.beats).length} of ${test.length}`)
  const tidy = (r: Row) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v]))
  if (!wanted.length) writeFileSync(new URL('results.json', here), JSON.stringify(rows.map(tidy), null, 1) + '\n')
  if (rows.some((r) => !r.beats)) process.exitCode = 1
}

if (isMainThread) await main()
else parentPort!.on('message', async ({ at, task }: { at: number; task: Task }) => parentPort!.postMessage({ at, score: await round(task) }))
