/**
 * Does the new floor look as true as the real one? npm run bench:laid
 *
 * Each new tile is compared with the real tile in the same place. Bold shapes do not wear, so they should be just as strong:
 * 1 is the same, more means that the real tile is stronger. Printed for the middle tile, and for the tenth part at each end.
 */
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { percentile } from '../src/engine/combine.ts'
import type { Quad } from '../src/engine/geometry.ts'
import { read } from '../src/engine/grid.ts'
import { openPhoto, rebuild } from '../src/engine/index.ts'
import { layFloor } from '../src/engine/lay.ts'
import { blur } from '../src/engine/pixels.ts'
import type { Plane } from '../src/engine/pixels.ts'

const N = 128, EDGE = 10
const here = new URL('.', import.meta.url), floors = JSON.parse(readFileSync(new URL('floors.json', here), 'utf8')) as { name: string; file: string; tile: Quad }[]
const layer = (p: Plane, a: number, b: number) => { const x = blur(p, a).data, y = blur(p, b).data; return x.map((v, i) => v - y[i]) }
const inside = (f: (i: number) => void) => { for (let y = EDGE; y < N - EDGE; y++) for (let x = EDGE; x < N - EDGE; x++) f(y * N + x) }
/** How strongly the real tile shows what the new one shows. */
const strength = (fresh: Float32Array[], real: Float32Array[]) => { let xy = 0, xx = 0; fresh.forEach((f, k) => inside((i) => { xy += f[i] * real[k][i]; xx += f[i] * f[i] })); return xy / (xx + 1e-6) }
const spread = (l: number[]) => [0.1, 0.5, 0.9].map((q) => percentile(l, q).toFixed(2)).join('  ')

console.log(`${''.padEnd(34)} bold contrast       colour              fine detail         light, grey levels off`)
for (const floor of floors) {
  const { data, info } = await sharp(new URL('floors/' + floor.file, here).pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const photo = openPhoto(data, info.width, info.height), out = rebuild(photo, floor.tile)
  if (!out.ok) { console.log(`${floor.name.padEnd(34)} no result`); continue }
  const laid = openPhoto(layFloor(photo, out.copies, out.tile), photo.w, photo.h), bold: number[] = [], colour: number[] = [], light: number[] = [], fine: number[] = []
  for (const { matrix } of out.copies) {
    const real = read(photo, matrix, N), fresh = read(laid, matrix, N), at = (p: Plane[], from: number, to: number) => p.slice(from, to).map((q) => layer(q, 2, 12))
    bold.push(strength(at(fresh, 0, 1), at(real, 0, 1)))
    colour.push(strength(at(fresh, 1, 3), at(real, 1, 3)))
    fine.push(strength([layer(fresh[0], 0.7, 2)], [layer(real[0], 0.7, 2)]))
    const a = blur(real[0], 5).data, b = blur(fresh[0], 5).data
    light.push(Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length))
  }
  console.log(`${floor.name.padEnd(34)} ${spread(bold)}    ${spread(colour)}    ${spread(fine)}    ${percentile(light, 0.5).toFixed(1)}, worst tenth ${percentile(light, 0.9).toFixed(1)}`)
}
