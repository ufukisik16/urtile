/**
 * Can the wear map be believed? npm run bench:wear
 *
 * First on drawn floors, where the wear of every tile is known, and how strong the faint lines of the rebuilt tile come out there.
 * Then the verdict on each real floor, where the truth is not known: there the map is only shown when two separate measurements
 * agree and distance does not explain it.
 * Last, the count of real tiles that still show the lines at a spot, next to the same count taken at wrong spots.
 */
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { openPhoto, rebuild } from '../src/engine/index.ts'
import type { Quad } from '../src/engine/geometry.ts'
import { inspect } from '../src/engine/evidence.ts'
import type { Tile } from '../src/engine/index.ts'
import { agreement, measureWear, sortDesign } from '../src/engine/wear.ts'
import { cornersOf, lineDepth, wornFloor } from '../test/drawn-floor.ts'

const WHY = { failed: 'could not be measured', plain: 'no faint lines to judge by', soft: 'no sharp edges to tell the blur by', noise: 'two measurements disagree', distance: 'distant tiles look worn' }

const drawn = (options: Parameters<typeof wornFloor>[0]) => {
  const { drawing, rgba, lost } = wornFloor(options), out = rebuild(openPhoto(rgba, drawing.w, drawing.h), cornersOf(drawing, 4, 6))
  if (!out.ok) throw new Error(out.reason)
  return { out, lost }
}

const strong: string[] = []
console.log('Drawn floors: how closely the measure follows the known wear (1 is perfect)')
for (const [name, options] of Object.entries({
  'from above': {}, 'at an angle': { tilt: 0.05 }, 'from above, half out of focus': { blurFar: 1.6 }, 'at an angle, far end out of focus': { tilt: 0.05, blurFar: 1.2 },
  'out of focus all over': { blurAll: 1.6 }, 'small tiles, 45 pixels': { side: 45 }, 'from above, wide path': { wide: 4 }, 'at an angle, wide path': { wide: 4, tilt: 0.05 }, 'from above, very wide path': { wide: 5.5 }, 'new': { worn: false }, 'new, half out of focus': { worn: false, blurFar: 1.6 },
})) {
  const { out, lost } = drawn(options)
  const left = out.copies.map((c) => 1 - lost(c.i + 4, c.j + 6)), { wear } = out
  const half = (l: number[]) => l.filter((v) => v < 0.5).length
  console.log(`  ${name.padEnd(36)} ${agreement(wear.kept, left).toFixed(2)}   more than half lost: ${half(wear.kept)} of ${left.length}, truly ${half(left)}   fine detail alone ${agreement(out.copies.map((c) => c.detail), left).toFixed(2)}   trust ${wear.trust.toFixed(2)}   edges ${wear.bold.toFixed(2)}   ${wear.doubt ? `not shown: ${WHY[wear.doubt]}` : 'shown'}`)
  if (options.worn === false || wear.doubt) continue
  const unworn = drawn({ ...options, worn: false }).out.mean, percent = (t: Tile) => `${Math.round((100 * lineDepth(t)) / lineDepth(unworn))}%`.padStart(4)
  strong.push(`  ${name.padEnd(36)} averaged ${percent(out.mean)}   then strengthened ${percent(out.tile)}`)
}

console.log(`\nHow dark the faint lines of the rebuilt tile are, against the same floor unworn (100% is as dark)\n${strong.join('\n')}`)

console.log('\nReal floors')
const PLACES = [0.15, 0.38, 0.62, 0.85], counts: string[] = []
const here = new URL('.', import.meta.url)
for (const floor of JSON.parse(readFileSync(new URL('floors.json', here), 'utf8')) as { id: string; name: string; file: string; tile: Quad }[]) {
  const { data, info } = await sharp(new URL('floors/' + floor.file, here).pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const photo = openPhoto(data, info.width, info.height), out = rebuild(photo, floor.tile)
  if (!out.ok) continue
  const { wear } = out, half = wear.kept.filter((k) => k < 0.5).length
  console.log(`  ${floor.name.padEnd(36)} trust ${wear.trust.toFixed(2)}   edges ${wear.bold.toFixed(2)}   ${wear.doubt ? `not shown: ${WHY[wear.doubt]}` : `shown: ${half} of ${wear.kept.length} tiles have lost more than half; lines on the best-kept tiles against the rebuilt one: ${wear.gain.toFixed(2)} averaged, ${measureWear(photo, out.copies, out.tile).gain.toFixed(2)} then strengthened`}`)
  const design = sortDesign(out.mean), spots = PLACES.flatMap((u) => PLACES.map((v): [number, number] => [u, v])), right: number[] = [], wrong: number[] = []
  spots.forEach(([u, v], k) => {
    const share = (from: [number, number]) => { const { shows } = inspect(photo, out.used, out.mean, design, u, v, from); return shows && shows.filter(Boolean).length / shows.length }
    const here = share([u, v])
    if (here === null) return
    right.push(here)
    for (const far of [5, 7, 10]) wrong.push(share(spots[(k + far) % spots.length])!)
  })
  const mean = (l: number[]) => `${Math.round((100 * l.reduce((a, b) => a + b, 0)) / l.length)}%`.padStart(4)
  counts.push(`  ${floor.name.padEnd(36)} right spot ${mean(right)}   wrong spot ${mean(wrong)}`)
}
console.log(`\nReal tiles that show the lines of the rebuilt tile, mean of up to 16 spots\n${counts.join('\n')}`)
