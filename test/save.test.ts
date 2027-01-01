import { inflateSync } from 'node:zlib'
import sharp from 'sharp'
import { expect, test } from 'vitest'
import { pageSize, pdf } from '../src/save/pdf.ts'
import { enlarge } from '../src/save/pixels.ts'
import type { Image } from '../src/save/pixels.ts'
import { png } from '../src/save/png.ts'
import { about, caption } from '../src/save/words.ts'
import { outputSize } from '../src/engine/index.ts'

/** A picture in which no two pixels near each other are alike, so a mix-up of rows, columns or colours shows. */
function picture(w: number, h: number): Image {
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) rgba.set([(i * 37) % 256, (i * 91 + 13) % 256, (i * i + 5) % 256, 255], i * 4)
  return { w, h, rgba }
}
const colours = ({ rgba }: Image) => [...rgba].filter((_, i) => i % 4 < 3)

test('making a picture larger keeps its place, its colours and its straight slopes', () => {
  const w = 12, h = 8, slope: Image = { w, h, rgba: new Uint8ClampedArray(w * h * 4) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) slope.rgba.set([20 + 10 * x, 200 - 12 * y, 77, 255], (y * w + x) * 4)
  const big = enlarge(slope, 60, 24)
  expect([big.w, big.h]).toEqual([60, 24])
  // Away from the border every new pixel lies on the slope. Its middle is at (x + 0.5) / 5 - 0.5 in the small picture.
  for (let y = 5; y < 19; y++) for (let x = 8; x < 52; x++) {
    const [r, g, b, a] = big.rgba.subarray((y * 60 + x) * 4)
    expect(Math.abs(r - (20 + 10 * ((x + 0.5) / 5 - 0.5)))).toBeLessThanOrEqual(1)
    expect(Math.abs(g - (200 - 12 * ((y + 0.5) / 3 - 0.5)))).toBeLessThanOrEqual(1)
    expect([b, a]).toEqual([77, 255])
  }
})

test('making a picture larger keeps its borders, and loses no contrast', () => {
  const flat: Image = { w: 6, h: 5, rgba: new Uint8ClampedArray(6 * 5 * 4).map((_, i) => [200, 120, 40, 255][i % 4]) }
  expect([...enlarge(flat, 20, 13).rgba].every((v, i) => v === [200, 120, 40, 255][i % 4])).toBe(true)
  // At three times the size, the middle one of each three pixels lies exactly on an old one, and must be equal to it.
  const image = picture(9, 7), big = enlarge(image, 27, 21)
  for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++)
    expect([...big.rgba.subarray(((y * 3 + 1) * 27 + x * 3 + 1) * 4).subarray(0, 4)]).toEqual([...image.rgba.subarray((y * 9 + x) * 4).subarray(0, 4)])
})

test('a tile that is large in the photo is rebuilt large', () => {
  expect([60, 200, 500, 2000].map(outputSize)).toEqual([160, 208, 496, 640])
})

test('saved files name the photo, its licence and its address, and pass on a doubt', () => {
  const photo = { author: 'Jörg', licence: 'CC BY-SA 3.0', source: 'https://commons.wikimedia.org/x', terms: 'https://creativecommons.org/licenses/by-sa/3.0/' }
  expect(about({ photo, doubt: false })).toBe('Photo: Jörg, CC BY-SA 3.0 (creativecommons.org/licenses/by-sa/3.0). This tile was rebuilt from it and is under the same licence. Source: commons.wikimedia.org/x')
  expect(about({ photo: { ...photo, licence: 'CC0 1.0' }, doubt: false })).not.toContain('same licence')
  expect(about({ doubt: false })).toBe('Rebuilt from a photo of the floor.')
  expect(about({ doubt: true })).toContain('may not fit one tile')
  for (const word of ['Jörg', 'Wikimedia Commons', 'CC BY-SA 3.0', 'creativecommons.org/licenses/by-sa/3.0', 'Changed']) expect(caption({ photo, doubt: false }).join(' ')).toContain(word)
  expect(caption({ photo, doubt: true }).join(' ')).toContain('may not fit one tile')
  expect(caption({ doubt: false }).join(' ')).not.toContain('Photo:')
})

test('the PNG holds every pixel, the real size and the credit', async () => {
  const image = picture(40, 25), file = Buffer.from(await png(image, 20, 'Photo: Jörg'))
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  expect([info.width, info.height, info.channels]).toEqual([40, 25, 3])
  expect([...data]).toEqual(colours(image))
  // 40 pixels over 20 cm are 200 per metre, across and down.
  const at = file.indexOf('pHYs') + 4
  expect([file.readUInt32BE(at), file.readUInt32BE(at + 4), file[at + 8]]).toEqual([200, 200, 1])
  expect(Buffer.from(await png(image, null, '')).includes('pHYs')).toBe(false)
  expect(file.includes(Buffer.from('Photo: Jörg'))).toBe(true)
})

test('the PDF page has the tile at its real size, with every pixel', async () => {
  const image = picture(30, 50), file = Buffer.from(await pdf({ image, width: 15.5, height: 30, title: 'Tile (test)', notes: ['Photo: Jörg (Łukasz)'] })), text = file.toString('latin1'), cm = 72 / 2.54
  // The table at the end must point at each object, or readers call the file damaged.
  const start = Number(text.match(/startxref\n(\d+)/)![1])
  expect(text.slice(start, start + 4)).toBe('xref')
  const places = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
  expect(places.length).toBe(7)
  places.forEach((at, i) => expect(text.slice(at, at + 7)).toBe(`${i + 1} 0 obj`))
  const box = (name: string) => text.match(new RegExp(`/${name} \\[([^\\]]+)\\]`))![1].split(' ').map((v) => Number(v) / cm)
  const [, , pageW, pageH] = box('MediaBox'), [x0, y0, x1, y1] = box('TrimBox')
  expect([pageW, pageH].map((v) => Number(v.toFixed(3)))).toEqual(pageSize(15.5, 30))
  expect(x1 - x0).toBeCloseTo(15.5, 3)
  expect(y1 - y0).toBeCloseTo(30, 3)
  const [w, h, left, low] = text.match(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/Tile Do Q/)!.slice(1).map((v) => Number(v) / cm)
  expect(w).toBeCloseTo(15.5, 3); expect(h).toBeCloseTo(30, 3); expect(left).toBeCloseTo(x0, 3); expect(low).toBeCloseTo(y0, 3)
  // The check line really is 5 cm long.
  const [a, , b] = text.match(/([\d.]+) ([\d.]+) m ([\d.]+) \2 l S\n[\d.]+ [\d.]+ m [\d.]+ [\d.]+ l S\n[\d.]+ [\d.]+ m [\d.]+ [\d.]+ l S\nBT/)!.slice(1).map(Number)
  expect((b - a) / cm).toBeCloseTo(5, 3)
  // Letters outside Western Europe cannot be shown. The brackets must not end the text early.
  expect(text).toContain('(Photo: J\\366rg \\(?ukasz\\))')
  const at = text.indexOf('/Subtype /Image'), length = Number(text.slice(at).match(/\/Length (\d+)/)![1]), from = text.indexOf('stream\n', at) + 7
  const rows = inflateSync(file.subarray(from, from + length)), wide = 30 * 3 + 1, out: number[] = []
  expect(rows.length).toBe(wide * 50)
  for (let y = 0; y < 50; y++) {
    expect(rows[y * wide]).toBe(1)
    for (let i = 0; i < 90; i++) out.push((rows[y * wide + 1 + i] + (i > 2 ? out[y * 90 + i - 3] : 0)) & 255)
  }
  expect(out).toEqual(colours(image))
})

test('all the text fits on the smallest page', async () => {
  const photo = { author: 'Jörg Blobelt', licence: 'CC BY-SA 4.0', terms: 'https://creativecommons.org/licenses/by-sa/4.0/', source: 'https://commons.wikimedia.org/wiki/File:20070916355DR_Dresden-L%C3%B6btau_Klingestra%C3%9Fe_7_Fliesen.jpg' }
  const text = Buffer.from(await pdf({ image: picture(4, 4), width: 6, height: 6, title: '', notes: ['Tile: 6 × 6 cm. Print at 100%, not "fit to page". Made with Urtile.', about({ photo, doubt: true })] })).toString('latin1')
  const lines = [...text.matchAll(/Tf ([\d.-]+) ([\d.-]+) Td \(((?:[^)\\]|\\.)*)\)/g)].map(([, x, y, s]) => ({ x: Number(x), y: Number(y), s }))
  expect(lines.map((l) => l.s).join('')).toContain('_7_Fliesen.jpg')
  for (const { x, y, s } of lines) { expect(y).toBeGreaterThan(5); expect(x + s.length * 6.5 * 0.53).toBeLessThan(14 * (72 / 2.54)) }
})

test('a small tile still gets a page that holds the text', () => {
  expect(pageSize(5, 5)[0]).toBe(14)
  expect(pageSize(20, 10)).toEqual([22, 14.6])
})
