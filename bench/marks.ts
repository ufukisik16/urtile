/**
 * Does it matter how well the tile is marked? npm run bench:marks
 *
 * Marks every floor well, a little off, and plainly wrong, and shows how much of the floor each mark fills.
 */
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { apply, fit, UNIT } from '../src/engine/geometry.ts'
import type { Quad } from '../src/engine/geometry.ts'
import { openPhoto, rebuild, SOLID } from '../src/engine/index.ts'

const here = new URL('.', import.meta.url), floors = JSON.parse(readFileSync(new URL('floors.json', here), 'utf8')) as { id: string; file: string; tile: Quad }[]
/** Shift right, shift down and size, all in tiles. */
const MARKS = {
  'exact': [0, 0, 1], 'a little off': [0.04, -0.03, 1.03],
  'half a tile across': [0.5, 0, 1], 'half a tile both ways': [0.5, 0.5, 1], 'a third off': [0.3, 0.35, 1], 'too small': [0.1, 0.1, 0.7], 'too large': [0, 0, 1.3],
}
const tally: Record<string, Record<string, number>> = {}
for (const floor of floors) {
  const { data, info } = await sharp(new URL('floors/' + floor.file, here).pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const photo = openPhoto(data, info.width, info.height), view = fit([...UNIT], [...floor.tile])!, line: string[] = []
  for (const [name, [x, y, s]] of Object.entries(MARKS)) {
    const out = rebuild(photo, [[x, y], [x + s, y], [x + s, y + s], [x, y + s]].map(([a, b]) => apply(view, a, b)) as Quad)
    const verdict = !out.ok ? 'refused' : out.solid < SOLID ? 'doubted' : 'accepted'
    ;(tally[name] ??= { accepted: 0, doubted: 0, refused: 0 })[verdict]++
    line.push(`${name}: ${verdict}${out.ok ? ` ${out.solid.toFixed(2)}` : ''}`)
  }
  console.log(`${floor.id.padEnd(8)} ${line.join(', ')}`)
}
console.log()
console.table(tally)
console.log('A mark shifted from the tile can still be right: on many floors any square of the same size repeats.')
