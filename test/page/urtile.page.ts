/** Uses the built page in a real browser: npm run test:page */
import { existsSync, readFileSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import type { Browser, BrowserContextOptions, Page } from 'playwright'
import sharp from 'sharp'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { preview } from 'vite'
import type { PreviewServer } from 'vite'
import { draw, lopsided, tilted, wornFloor } from '../drawn-floor.ts'
import type { Drawing } from '../drawn-floor.ts'

let server: PreviewServer, browser: Browser, home: string
beforeAll(async () => {
  server = await preview({ preview: { port: 0 }, logLevel: 'error' })
  home = server.resolvedUrls!.local[0]
  browser = await chromium.launch()
})
afterAll(async () => { await browser?.close(); await server?.close() })

/** Open the page. Any error, or any request to another place, fails the test that uses it. */
async function visit(options: BrowserContextOptions, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options }), page = await context.newPage(), wrong: string[] = []
  page.on('pageerror', (e) => wrong.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()) })
  page.on('request', (r) => { if (!r.url().startsWith(home) && !/^(blob|data):/.test(r.url())) wrong.push(`outside request: ${r.url()}`) })
  await page.goto(home)
  await page.waitForFunction(() => !(document.querySelector('#go') as HTMLButtonElement).disabled)
  await use(page)
  expect(wrong).toEqual([])
  await context.close()
}
const state = (p: Page) => p.getAttribute('#app', 'data-state')
const settled = (p: Page) => p.waitForFunction(() => !['run', 'loading'].includes(document.querySelector<HTMLElement>('#app')!.dataset.state!))
const canvas = (p: Page, id: string) => p.evaluate((i) => {
  const c = document.getElementById(i) as HTMLCanvasElement
  return { n: c.width, rgba: [...c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data] }
}, id)

const view = tilted(95, 40, 30, 0.035)
const floor: Drawing = { w: 800, h: 800, columns: 7, rows: 7, ...view, noise: 6 }
const photo = async (d: Drawing) => ({ name: 'floor.png', mimeType: 'image/png', buffer: await sharp(Buffer.from(draw(d).buffer), { raw: { width: d.w, height: d.h, channels: 4 } }).png().toBuffer() })

/** Tap floor points, given in tile units, on the photo as it is shown when it fills the stage. */
async function tap(p: Page, d: Drawing, points: [number, number][], touch = false) {
  const box = (await p.locator('#photo').boundingBox())!, k = Math.min(box.width / d.w, box.height / d.h)
  for (const [x, y] of points) {
    const [px, py] = d.camera(x, y), sx = box.x + (box.width - d.w * k) / 2 + px * k, sy = box.y + (box.height - d.h * k) / 2 + py * k
    if (touch) await p.touchscreen.tap(sx, sy)
    else await p.mouse.click(sx, sy)
  }
}

test('a sample floor: one click to the rebuilt tile', () => visit({}, async (p) => {
  expect(await p.textContent('#credit')).toContain('Jörg Blobelt')
  await p.click('#go')
  await settled(p)
  expect(await state(p)).toBe('done')
  const text = (await p.textContent('#sum'))!, [, tiles, seconds] = text.match(/Rebuilt from (\d+) tiles in ([\d.]+) seconds/)!
  expect(Number(tiles)).toBeGreaterThanOrEqual(85)
  expect(Number(seconds)).toBeLessThan(15)
  console.log(`Dresden sample in the browser: ${text}`)
  // The slider shows other real tiles from the photo.
  await p.waitForFunction(() => (document.getElementById('real') as HTMLCanvasElement).width === 320)
  const worn = await canvas(p, 'real')
  await p.focus('#which'); await p.keyboard.press('Home')
  await expect.poll(async () => String((await canvas(p, 'real')).rgba) !== String(worn.rgba)).toBe(true)
}))

test('every sample opens with its credit and can be rebuilt', () => visit({}, async (p) => {
  for (const b of await p.locator('#samples button').all()) {
    await b.click()
    await expect.poll(() => b.getAttribute('aria-pressed')).toBe('true')
    expect(await p.locator('#credit a').count()).toBe(2)
    await p.click('#go')
    await settled(p)
    expect(await state(p)).toBe('done')
  }
}))

test('an own photo: tap four corners in any order, and get the true design', () => visit({}, async (p) => {
  await p.setInputFiles('#file', await photo(floor))
  await expect.poll(() => state(p)).toBe('place')
  expect(await p.textContent('#credit')).toBe('')
  await tap(p, floor, [[4, 5], [3, 4], [3, 5], [4, 4]])
  await expect.poll(() => state(p)).toBe('adjust')
  await p.click('#go')
  await settled(p)
  expect(await state(p)).toBe('done')
  expect(await p.textContent('#sum')).toContain('Rebuilt from 49 tiles')
  const { n, rgba } = await canvas(p, 'tile')
  for (const [u, v] of [[0.68, 0.34], [0.2, 0.8], [0.85, 0.7], [0.15, 0.3]])
    lopsided(u, v).forEach((want, k) => expect(Math.abs(rgba[(Math.floor(v * n) * n + Math.floor(u * n)) * 4 + k] - want)).toBeLessThan(12))
}))

test('too few tiles: says so, and keeps the photo and corners', () => visit({}, async (p) => {
  const few = { ...floor, columns: 3, rows: 3 }
  await p.setInputFiles('#file', await photo(few))
  await expect.poll(() => state(p)).toBe('place')
  await tap(p, few, [[1, 1], [2, 1], [2, 2], [1, 2]])
  await p.click('#go')
  await settled(p)
  expect(await state(p)).toBe('sorry')
  expect(await p.textContent('#sorry')).toMatch(/^Only \d+ matching tiles?$/)
  expect(await p.locator('.corner:visible').count()).toBe(4)
  await p.click('#retry')
  expect(await p.isEnabled('#go')).toBe(true)
}))

test('a mark across two tiles is doubted, not shown as the truth', () => visit({}, async (p) => {
  const d: Drawing = { ...floor, w: 1000, h: 800, columns: 9, rows: 8, camera: (x, y) => [20 + x * 100, 10 + y * 95], back: (x, y) => [(x - 20) / 100, (y - 10) / 95], turn: (i, j) => ((i & 1) + 2 * (j & 1)) % 4 }
  await p.setInputFiles('#file', await photo(d))
  await expect.poll(() => state(p)).toBe('place')
  await tap(p, d, [[4.5, 3.5], [5.5, 3.5], [5.5, 4.5], [4.5, 4.5]])
  await p.click('#go')
  await settled(p)
  expect(await state(p)).toBe('sorry')
  expect(await p.textContent('#sorry')).toBe('These corners may not fit one tile')
  await p.focus('#anyway')
  await p.keyboard.press('Enter')
  expect(await state(p)).toBe('done')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('wipe')
  expect(await p.isVisible('#doubtful')).toBe(true)
  // The doubt goes with the file.
  await p.click('#tab-save')
  await p.fill('#wide', '20')
  await p.fill('#high', '20')
  expect((await saved(p, '#save-pdf')).file.toString('latin1')).toContain('may not fit one tile')
}))

test('a file that is not a photo gets a plain answer and changes nothing else', () => visit({}, async (p) => {
  const bad = { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') }
  await p.click('#go')
  await p.setInputFiles('#file', bad)
  await expect.poll(() => p.textContent('#notice')).toContain('Try a JPEG or PNG')
  await settled(p)
  expect(await state(p)).toBe('done')
  await p.setInputFiles('#file', bad)
  await expect.poll(() => p.isVisible('#notice')).toBe(true)
  expect(await state(p)).toBe('done')
}))

/** Every tile has its own stain, at a known place. */
const spot = (i: number, j: number): [number, number] => [0.25 + 0.07 * ((i * 3 + j) % 7), 0.25 + 0.07 * ((i + j * 4) % 7)]
const stained: Drawing = { ...floor, damage: (c, x, y) => {
  const i = Math.floor(x), j = Math.floor(y), [u, v] = spot(i, j)
  return i >= 0 && j >= 0 && i < 7 && j < 7 && Math.hypot(x - i - u, y - j - v) < 0.12 ? [20, 20, 20] : c
} }
/** Brightness on the stage at a floor point, while the whole photo is shown. */
const seen = (p: Page, d: Drawing, x: number, y: number) => p.evaluate(([px, py, w, h]) => {
  const c = document.getElementById('photo') as HTMLCanvasElement, k = Math.min(c.width / w, c.height / h)
  const [r, g, b] = c.getContext('2d')!.getImageData(Math.round((c.width - w * k) / 2 + px * k), Math.round((c.height - h * k) / 2 + py * k), 1, 1).data
  return (r + g + b) / 3
}, [...d.camera(x, y), d.w, d.h])

test('the photo shows tiles as they are found, then old and new floor side by side', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.setInputFiles('#file', await photo(stained))
  await expect.poll(() => state(p)).toBe('place')
  await tap(p, stained, [[3, 4], [4, 4], [4, 5], [3, 5]])
  // Keep the moment when the last tiles have been found, and look at it in peace.
  await p.click('#go')
  await p.waitForFunction(() => Number(document.getElementById('count')!.textContent) >= 49 || document.getElementById('app')!.dataset.state !== 'run')
  if (await state(p) === 'run') {
    await p.waitForTimeout(50)
    // Found tiles are lit, the plain floor around them is dimmed.
    expect(await seen(p, stained, 0.9, 0.9)).toBeGreaterThan(170)
    expect(await seen(p, stained, 7.4, 6.5)).toBeLessThan(75)
  }
  await settled(p)
  // Left of the divider the stains are still there. Right of it they are gone.
  for (const [i, dark] of [[0, true], [1, true], [5, false], [6, false]] as const) {
    const [u, v] = spot(i, 3), level = await seen(p, stained, i + u, 3 + v)
    if (dark) expect(level).toBeLessThan(40)
    else expect(level).toBeGreaterThan(60)
  }
  // The new floor fills its strip.
  const strip = await canvas(p, 'pattern')
  expect(strip.rgba.filter((v, i) => i % 4 === 3 && v === 255).length * 4).toBe(strip.rgba.length)
}))

const answered = (p: Page) => p.waitForFunction(() => !document.querySelector('#show-proof')!.hasAttribute('aria-busy'))
/** Colour on the stage at a floor point, while the whole photo is shown. */
const colour = (p: Page, d: Drawing, x: number, y: number) => p.evaluate(([px, py, w, h]) => {
  const c = document.getElementById('photo') as HTMLCanvasElement, k = Math.min(c.width / w, c.height / h)
  return [...c.getContext('2d')!.getImageData(Math.round((c.width - w * k) / 2 + px * k), Math.round((c.height - h * k) / 2 + py * k), 1, 1).data].slice(0, 3)
}, [...d.camera(x, y), d.w, d.h])

test('proof and wear agree with a floor whose wear is known', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  const { drawing: d, rgba, lost } = wornFloor({}), png = await sharp(Buffer.from(rgba.buffer), { raw: { width: d.w, height: d.h, channels: 4 } }).png().toBuffer()
  await p.setInputFiles('#file', { name: 'worn.png', mimeType: 'image/png', buffer: png })
  await expect.poll(() => state(p)).toBe('place')
  await tap(p, d, [[4, 6], [5, 6], [5, 7], [4, 7]])
  await p.click('#go')
  await settled(p)
  expect(await state(p)).toBe('done')
  const cells = Array.from({ length: d.columns * d.rows }, (_, k): [number, number] => [k % d.columns, Math.floor(k / d.columns)])
  const kept = cells.filter(([i, j]) => lost(i, j) < 0.05), gone = cells.filter(([i, j]) => lost(i, j) > 0.97)
  expect(Math.min(kept.length, gone.length)).toBeGreaterThan(3)

  // Proof: lines cross at (0.2, 0.74). Tiles that kept them count, tiles that lost them do not.
  await p.click('#tab-proof')
  const box = (await p.locator('#pick').boundingBox())!
  await p.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.74)
  await answered(p)
  expect(await p.textContent('#fact')).toMatch(/^\d+ of \d+ real tiles still show these lines\.$/)
  const count = Number((await p.textContent('#fact'))!.split(' ')[0])
  expect(count).toBeGreaterThanOrEqual(cells.filter(([i, j]) => lost(i, j) < 0.5).length)
  expect(count).toBeLessThanOrEqual(cells.filter(([i, j]) => lost(i, j) < 0.95).length)
  expect(await p.locator('#pieces canvas').count()).toBe(12)
  // The spot is lit on the photo, the rest of the tile is dimmed.
  const level = (c: number[]) => c[0] + c[1] + c[2], [i, j] = kept[0]
  expect(level(await colour(p, d, i + 0.17, j + 0.7))).toBeGreaterThan(2 * level(await colour(p, d, i + 0.17, j + 0.5)))
  // Only the tiles that still show the lines have a yellow frame. The left side of the frame runs through (0.08, 0.74).
  const framed = async (x: number, y: number) => {
    for (let k = -3; k <= 3; k++) { const [r, g, b] = await colour(p, d, x + 0.08 + k * 0.01, y + 0.74); if (r > 190 && g > 140 && b < 130) return true }
    return false
  }
  for (const [x, y] of kept) expect(await framed(x, y)).toBe(true)
  for (const [x, y] of gone) expect(await framed(x, y)).toBe(false)

  // Wear: worn tiles are yellow, kept tiles are blue.
  await p.click('#tab-wear')
  await expect.poll(() => p.textContent('#worn')).toMatch(/^\d+ of \d+ tiles have lost more than half of their faint lines$/)
  expect(Math.abs(Number((await p.textContent('#worn'))!.split(' ')[0]) - cells.filter(([i, j]) => lost(i, j) > 0.5).length)).toBeLessThan(cells.length * 0.12)
  await p.waitForTimeout(100)
  for (const [x, y] of gone) { const [r, , b] = await colour(p, d, x + 0.5, y + 0.5); expect(r - b).toBeGreaterThan(60) }
  for (const [x, y] of kept) { const [r, , b] = await colour(p, d, x + 0.5, y + 0.5); expect(b - r).toBeGreaterThan(20) }
  // The best-kept tile shows its lines, the most worn one does not.
  const contrast = async (id: string) => {
    const { n, rgba } = await canvas(p, id), row = Array.from({ length: Math.floor(n * 0.2) }, (_, k) => rgba[(Math.floor(n * 0.66) * n + Math.floor(n * 0.1) + k) * 4])
    return Math.max(...row) - Math.min(...row)
  }
  expect(await p.isVisible('#extremes')).toBe(true)
  expect(await contrast('kept')).toBeGreaterThan(1.6 * await contrast('gone'))
}))

test('stripes mark the part of the tile on which the real tiles differ', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  // The lower right corner of the tiles has one of three colours.
  const d: Drawing = { ...floor, damage: (c, x, y) => {
    const i = Math.floor(x), j = Math.floor(y)
    return i < 0 || j < 0 || i > 6 || j > 6 || x - i < 0.8 || y - j < 0.8 ? c : ([[210, 60, 50], [60, 160, 70], [50, 70, 190]] as const)[(i + j) % 3].slice() as [number, number, number]
  } }
  await p.setInputFiles('#file', await photo(d))
  await expect.poll(() => state(p)).toBe('place')
  await tap(p, d, [[3, 4], [4, 4], [4, 5], [3, 5]])
  await p.click('#go')
  await settled(p)
  await p.click('#tab-proof')
  await answered(p)
  expect(await p.isVisible('#split')).toBe(true)
  const { n, rgba } = await canvas(p, 'stripes'), covered = (u: number, v: number) => rgba[(Math.floor(v * n) * n + Math.floor(u * n)) * 4 + 3] === 255
  expect(covered(0.9, 0.9)).toBe(true)
  expect(covered(0.4, 0.4)).toBe(false)
}))

test('an error after the tile is done does not take the tile away', async () => {
  const page = await browser.newPage()
  await page.goto(home)
  await page.waitForFunction(() => !(document.querySelector('#go') as HTMLButtonElement).disabled)
  await page.click('#go')
  await settled(page)
  await page.workers()[0].evaluate(() => { setTimeout(() => { throw new Error('out of memory') }) })
  await expect.poll(() => page.isVisible('#notice')).toBe(true)
  expect(await state(page)).toBe('done')
  expect(await page.isVisible('#tile')).toBe(true)
  await page.close()
})

test('where wear cannot be told, the page says so and shows no map', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.click('#samples [data-id="55"]')
  await expect.poll(() => p.getAttribute('#samples [data-id="55"]', 'aria-pressed')).toBe('true')
  await p.click('#go')
  await settled(p)
  await p.click('#tab-wear')
  await expect.poll(() => p.textContent('#worn')).toBe('Wear can’t be measured on this floor')
  expect(await p.isVisible('#legend')).toBe(false)
  expect(await p.isVisible('#extremes')).toBe(false)
  expect(await p.getAttribute('#stage', 'data-mode')).toBe('compare')
}))

test('the three views work with the keyboard, and a new tile starts at the first one', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.click('#go')
  await settled(p)
  await p.focus('#tab-tile')
  await p.keyboard.press('ArrowRight')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('tab-proof')
  expect(await p.isVisible('#show-proof')).toBe(true)
  expect(await p.isVisible('#show-tile')).toBe(false)
  await p.keyboard.press('Tab')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('pick')
  await expect.poll(() => p.locator('#pieces canvas').count()).toBe(12)
  const before = await canvas(p, 'rebuilt'), fact = await p.textContent('#fact')
  // Holding a key down asks for many spots. The last one must win.
  for (let i = 0; i < 12; i++) await p.keyboard.press('Shift+ArrowLeft')
  await p.keyboard.press('Shift+ArrowUp')
  await answered(p)
  expect(String((await canvas(p, 'rebuilt')).rgba)).not.toBe(String(before.rgba))
  expect(await p.textContent('#fact')).not.toBe(fact)
  expect(await p.evaluate(() => document.getElementById('ring')!.style.left)).toBe('0%')
  await expect.poll(() => p.textContent('#live')).toBe(`12% across, 30% down. ${await p.textContent('#fact')}`)
  await p.focus('#tab-proof')
  await p.keyboard.press('End')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('tab-save')
  await p.click('#samples button')
  await p.click('#go')
  await settled(p)
  expect(await p.getAttribute('#tab-tile', 'aria-selected')).toBe('true')
  expect(await p.isVisible('#show-tile')).toBe(true)
}))

/** Press a save button and read the file. */
async function saved(p: Page, id: string) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.click(id)])
  return { name: d.suggestedFilename(), file: readFileSync(await d.path()) }
}

test('the tile can be taken away at its real size, with the credit', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.click('#go')
  await settled(p)
  await p.click('#tab-save')
  let files = 0
  p.on('download', () => { files++ })
  // Nothing is assumed about the size.
  await p.click('#save-pdf')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('wide')
  expect(await p.textContent('#dots')).toContain('from 2 to 100 cm')
  // A comma is a decimal sign for many people. It must not turn 7,5 into 75.
  await p.click('#wide'); await p.keyboard.type('7,5')
  await p.click('#high'); await p.keyboard.type('7.5')
  expect(await p.textContent('#dots')).toBe('About 54 dots per inch at this size')
  expect(await p.textContent('#dots-why')).toContain('The page is 14 × 12.1 cm.')
  await p.fill('#wide', '15')
  await p.fill('#high', '30.5')
  const print = await saved(p, '#save-pdf'), text = print.file.toString('latin1')
  expect(print.name).toBe('urtile-15x30.5cm.pdf')
  const [x0, y0, x1, y1] = text.match(/TrimBox \[([^\]]+)\]/)![1].split(' ').map((v) => (Number(v) * 2.54) / 72)
  expect(x1 - x0).toBeCloseTo(15, 2)
  expect(y1 - y0).toBeCloseTo(30.5, 2)
  expect(text).toContain('J\\366rg Blobelt, CC BY-SA 4.0')
  await expect.poll(() => p.textContent('#live')).toBe('Print file saved.')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('save-pdf')
  expect(await p.textContent('#dots-why')).toContain('larger than A4')

  const tile = await saved(p, '#save-png'), { width, height } = await sharp(tile.file).metadata()
  expect(Math.abs(height! / width! - 30.5 / 15)).toBeLessThan(0.01)
  expect(tile.file.includes(Buffer.from('Jörg Blobelt, CC BY-SA 4.0'))).toBe(true)

  // Before and after: the left half is the photo, the right half has the new tiles.
  const both = await saved(p, '#save-jpg'), { data, info } = await sharp(both.file).raw().toBuffer({ resolveWithObject: true })
  expect(both.name).toBe('urtile-before-after.jpg')
  expect(info.width).toBe(1600)
  const old = await sharp('bench/floors/dresden.jpg').resize(info.width).raw().toBuffer({ resolveWithObject: true })
  // Below the labels, above the credit, left or right of the middle.
  const change = (from: number, to: number) => {
    let sum = 0, n = 0
    for (let y = 200; y < 1300; y += 3) for (let x = from; x < to; x += 3) { sum += Math.abs(data[(y * info.width + x) * 3 + 1] - old.data[(y * info.width + x) * 3 + 1]); n++ }
    return sum / n
  }
  expect(change(250, 780)).toBeLessThan(6)
  expect(change(820, 1350)).toBeGreaterThan(9)

  // The credit is in the picture: light letters on the dark band below it.
  let letters = 0
  for (let y = old.info.height + 5; y < info.height - 5; y++) for (let x = 20; x < 700; x++) if (data[(y * info.width + x) * 3] > 180) letters++
  expect(letters).toBeGreaterThan(1500)

  for (const wrong of ['0', '101', 'abc', '1e1']) {
    await p.fill('#wide', wrong)
    for (const id of ['#save-pdf', '#save-png']) {
      await p.click(id)
      expect(await p.evaluate(() => document.activeElement?.id)).toBe('wide')
    }
    expect(await p.getAttribute('#wide', 'aria-invalid')).toBe('true')
  }
  expect(await p.textContent('#dots')).toContain('from 2 to 100 cm')
  await p.waitForTimeout(300)
  expect(files).toBe(3)
}))

test('an own photo is saved without a credit that is not true, or the size of another tile', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.click('#go')
  await settled(p)
  await p.click('#tab-save')
  await p.fill('#wide', '15')
  await p.fill('#high', '30')
  await p.setInputFiles('#file', await photo(floor))
  await expect.poll(() => state(p)).toBe('place')
  await tap(p, floor, [[3, 4], [4, 4], [4, 5], [3, 5]])
  await p.click('#go')
  await settled(p)
  await p.click('#tab-save')
  expect(await p.isVisible('#terms')).toBe(false)
  expect(await p.inputValue('#wide') + await p.inputValue('#high')).toBe('')
  const { width, height } = await sharp((await saved(p, '#save-png')).file).metadata()
  expect(width).toBe(height)
  await p.fill('#wide', '20')
  await p.fill('#high', '20')
  const { file } = await saved(p, '#save-pdf')
  expect(file.toString('latin1')).not.toContain('Blobelt')
  expect(file.toString('latin1')).toContain('Rebuilt from a photo of the floor.')
}))

test('pressing save twice makes one file', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.click('#go')
  await settled(p)
  await p.click('#tab-save')
  await p.fill('#wide', '40')
  await p.fill('#high', '40')
  let files = 0
  p.on('download', () => { files++ })
  await p.evaluate(() => { const b = document.getElementById('save-pdf')!; b.click(); b.click(); document.getElementById('wide')!.dispatchEvent(new Event('input')); b.click() })
  await expect.poll(() => p.textContent('#live')).toBe('Print file saved.')
  await p.waitForTimeout(500)
  expect(files).toBe(1)
}))

test('the opening sweep gives way to the person', () => visit({}, async (p) => {
  await p.click('#go')
  await settled(p)
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('wipe')
  await p.keyboard.press('End')
  await p.waitForTimeout(2300)
  expect(await p.inputValue('#wipe')).toBe('100')
  // Dragging works too: from the right edge to a quarter of the way in.
  const box = (await p.locator('#photo').boundingBox())!
  await p.mouse.move(box.x + box.width * 0.9, box.y + 200); await p.mouse.down(); await p.mouse.move(box.x + box.width * 0.25, box.y + 200, { steps: 5 }); await p.mouse.up()
  expect(Math.abs(Number(await p.inputValue('#wipe')) - 25)).toBeLessThanOrEqual(2)
}))

test('stop really stops, and brings the start back', () => visit({}, async (p) => {
  await p.click('#adjust')
  await p.click('#go')
  await p.click('#stop')
  expect(await state(p)).toBe('ready')
  expect(await p.textContent('#hint')).toContain('Every tile in this floor')
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('go')
  await p.waitForTimeout(5500)
  expect(await state(p)).toBe('ready')
}))

const depth = (p: Page) => p.evaluate(() => history.state.depth)
const marks = (p: Page) => canvas(p, 'marked').then((c) => String(c.rgba))

test('back undoes each step, and a result survives marking another tile', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  expect(await p.isVisible('#back')).toBe(false)
  const first = await marks(p)
  // Marking can be given up, and the old mark returns.
  await p.click('#other')
  expect(await state(p)).toBe('place')
  await p.click('#back')
  expect(await state(p)).toBe('ready')
  expect(await p.isVisible('#back')).toBe(false)
  expect(await marks(p)).toBe(first)
  // So do corners that were moved.
  await p.click('#adjust')
  await p.keyboard.press('Shift+ArrowRight')
  expect(await marks(p)).not.toBe(first)
  await p.click('#back')
  expect(await marks(p)).toBe(first)

  await p.click('#go')
  await settled(p)
  const tile = String((await canvas(p, 'tile')).rgba), shown = String((await canvas(p, 'photo')).rgba)
  for (const tab of ['tile', 'proof', 'wear', 'save']) {
    await p.click(`#tab-${tab}`)
    expect(await p.isVisible('#back')).toBe(true)
    await p.locator('.again button').click({ trial: true })
  }
  await p.click('#tab-proof')
  await p.click('.again button')
  expect(await state(p)).toBe('place')
  expect(await p.textContent('#back')).toBe('Back to the result')
  await p.click('#square')
  expect(await state(p)).toBe('adjust')
  await p.click('#back')
  expect(await state(p)).toBe('done')
  // The same view is open, and it still answers.
  expect(await p.isVisible('#show-proof')).toBe(true)
  expect(await p.getAttribute('#stage', 'data-mode')).toBe('spots')
  // There is still a step behind this one, so the button stays and keeps the keyboard.
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('back')
  const fact = await p.textContent('#fact')
  await p.locator('#pick').click({ position: { x: 20, y: 20 } })
  await answered(p)
  expect(await p.textContent('#fact')).not.toBe(fact)
  await p.click('#tab-tile')
  expect(String((await canvas(p, 'tile')).rgba)).toBe(tile)
  await expect.poll(async () => String((await canvas(p, 'photo')).rgba) === shown).toBe(true)
  await p.click('#back')
  expect(await state(p)).toBe('ready')
  expect(await marks(p)).toBe(first)
  await expect.poll(() => depth(p)).toBe(0)
}))

test('the back button of the browser goes back inside the page', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  await p.click('#go')
  await settled(p)
  await p.click('.again button')
  expect(await depth(p)).toBe(2)
  await p.goBack()
  await expect.poll(() => state(p)).toBe('done')
  await p.goBack()
  await expect.poll(() => state(p)).toBe('ready')
  // The screen ahead is gone. Going forward changes nothing, and back still works afterwards.
  await p.evaluate(() => history.forward())
  await p.waitForTimeout(300)
  expect([await state(p), await depth(p)]).toEqual(['ready', 0])
  // Rebuilding from a second mark leaves one step back, not three.
  await p.click('#go'); await settled(p)
  await p.click('.again button'); await p.click('#square'); await p.click('#back')
  expect(await state(p)).toBe('done')
  // Another floor is a new start, even when the next step follows at once.
  await p.click('#samples [data-id="55"]')
  await expect.poll(() => state(p)).toBe('ready')
  await p.evaluate(() => document.getElementById('adjust')!.click())
  await expect.poll(() => depth(p)).toBe(1)
  await p.goBack()
  await expect.poll(() => state(p)).toBe('ready')
  expect(await p.getAttribute('#samples [data-id="55"]', 'aria-pressed')).toBe('true')
}))

test('back from an own photo returns to the floor before it, and back while rebuilding stops', () => visit({}, async (p) => {
  const first = await marks(p)
  await p.setInputFiles('#file', await photo(floor))
  await expect.poll(() => state(p)).toBe('place')
  expect(await p.textContent('#credit')).toBe('')
  await p.click('#back')
  expect(await state(p)).toBe('ready')
  expect(await p.textContent('#credit')).toContain('Blobelt')
  expect(await p.getAttribute('#samples [data-id="dresden"]', 'aria-pressed')).toBe('true')
  expect(await marks(p)).toBe(first)
  await p.click('#go')
  await p.click('#back')
  expect(await state(p)).toBe('ready')
  await p.waitForTimeout(5500)
  expect(await state(p)).toBe('ready')
}))

test('on a phone, back and the own photo are close at hand', () => visit({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, async (p) => {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#own-too').tap()])
  await chooser.setFiles(await photo(floor))
  await expect.poll(() => state(p)).toBe('place')
  await p.locator('#back').tap()
  await p.locator('#go').tap()
  await settled(p)
  await p.waitForTimeout(200)
  // However far down, the way back stays on the screen.
  await p.locator('.again button').scrollIntoViewIfNeeded()
  const { top, bottom } = await p.evaluate(() => { const r = document.getElementById('back')!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom } })
  expect(top).toBeGreaterThanOrEqual(0)
  expect(bottom).toBeLessThan(667)
  await p.locator('#back').tap()
  expect(await state(p)).toBe('ready')
}))

test('corners follow the mouse, and crossed corners are explained', () => visit({}, async (p) => {
  await p.click('#adjust')
  await p.waitForTimeout(500)
  const [first, , third] = await p.locator('.corner').all(), a = (await first.boundingBox())!, c = (await third.boundingBox())!, before = await canvas(p, 'marked')
  await p.mouse.move(a.x + 22, a.y + 22); await p.mouse.down(); await p.mouse.move(a.x + 52, a.y + 42, { steps: 4 })
  expect(await p.isVisible('.loupe')).toBe(true)
  await p.mouse.up()
  expect(await p.isVisible('.loupe')).toBe(false)
  expect(Math.abs((await first.boundingBox())!.x - a.x - 30)).toBeLessThan(2)
  expect(String((await canvas(p, 'marked')).rgba)).not.toBe(String(before.rgba))
  const shown = (await p.locator('#marked').boundingBox())!
  expect(Math.abs(shown.width - shown.height)).toBeLessThan(1)
  // Pull the first corner past the opposite one.
  await p.mouse.move(a.x + 52, a.y + 42); await p.mouse.down(); await p.mouse.move(c.x + 80, c.y + 80, { steps: 4 }); await p.mouse.up()
  expect(await p.isDisabled('#go')).toBe(true)
  expect(await p.textContent('#hint')).toContain('don’t go round a tile')
}))

test('zoomed in, the keyboard brings each corner into view without moving the page', () => visit({}, async (p) => {
  await p.click('#adjust')
  for (let i = 0; i < 3; i++) { await p.click('#closer'); await p.waitForTimeout(400) }
  await p.focus('.corner')
  for (let i = 0; i < 4; i++) {
    const at = await p.evaluate(() => { const r = document.activeElement!.getBoundingClientRect(), s = document.getElementById('stage')!; const o = s.getBoundingClientRect(); return { x: r.x + 22 - o.x, y: r.y + 22 - o.y, w: o.width, h: o.height, scroll: s.scrollLeft + s.scrollTop } })
    expect(at.scroll).toBe(0)
    expect(at.x > 0 && at.y > 0 && at.x < at.w && at.y < at.h).toBe(true)
    await p.keyboard.press('Tab')
  }
}))

test('on phones, nothing covers a corner', async () => {
  for (const width of [320, 390]) await visit({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true }, async (p) => {
    for (const b of await p.locator('#samples button').all()) {
      await b.click()
      await expect.poll(() => b.getAttribute('aria-pressed')).toBe('true')
      await p.locator('#adjust').click()
      // The photo comes back into view by itself, and the zoom to the tile ends.
      await expect.poll(() => p.evaluate(() => document.getElementById('stage')!.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0)
      await p.waitForTimeout(900)
      expect(await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.corner')].map((c) => { const r = c.getBoundingClientRect(); return document.elementFromPoint(r.x + 22, r.y + 22)?.className }))).toEqual(['corner', 'corner', 'corner', 'corner'])
    }
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
})

test('all sample photos are credited in one place', () => visit({}, async (p) => {
  await p.click('#credits')
  expect(await p.locator('#people li').count()).toBe(6)
  expect(await p.locator('#people a[href^="https://commons.wikimedia.org/"]').count()).toBe(6)
  expect(await p.locator('#people a[href^="https://creativecommons.org/"]').count()).toBe(6)
}))

test('works with the keyboard alone', () => visit({ reducedMotion: 'reduce' }, async (p) => {
  const reach = async (id: string) => { for (let i = 0; i < 40; i++) { if (await p.evaluate((x) => document.activeElement?.id === x, id)) return; await p.keyboard.press('Tab') } throw new Error(`cannot reach ${id}`) }
  await reach('adjust')
  await p.keyboard.press('Enter')
  expect(await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toContain('Top left corner')
  const before = await canvas(p, 'marked')
  await p.keyboard.press('Shift+ArrowRight')
  expect(String((await canvas(p, 'marked')).rgba)).not.toBe(String(before.rgba))
  await p.keyboard.press('Shift+ArrowLeft')
  expect(String((await canvas(p, 'marked')).rgba)).toBe(String(before.rgba))
  await reach('go')
  await p.keyboard.press('Enter')
  await settled(p)
  expect(await state(p)).toBe('done')
  // With reduced motion the divider stands still in the middle straight away.
  expect(await p.inputValue('#wipe')).toBe('50')
  // The button that was pressed is gone, so focus must land somewhere useful.
  expect(await p.evaluate(() => document.activeElement?.id)).toBe('wipe')
  await p.keyboard.press('ArrowRight')
  expect(await p.inputValue('#wipe')).toBe('51')
}))

test('works by touch at phone width', () => visit({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }, async (p) => {
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await p.setInputFiles('#file', await photo(floor))
  await expect.poll(() => state(p)).toBe('place')
  await p.evaluate(() => scrollTo(0, 0))
  await tap(p, floor, [[3, 4], [4, 4], [4, 5], [3, 5]], true)
  await expect.poll(() => state(p)).toBe('adjust')
  for (const c of await p.locator('.corner').all()) expect((await c.boundingBox())!.width).toBeGreaterThanOrEqual(44)
  await p.locator('#go').tap()
  await settled(p)
  // The photo comes back into view by itself.
  await expect.poll(() => p.evaluate(() => document.getElementById('stage')!.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0)
  expect(await state(p)).toBe('done')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await p.locator('#tab-proof').tap()
  await answered(p)
  const before = await canvas(p, 'rebuilt')
  await p.locator('#pick').tap({ position: { x: 30, y: 30 } })
  await answered(p)
  expect(String((await canvas(p, 'rebuilt')).rgba)).not.toBe(String(before.rgba))
  await p.locator('#tab-wear').tap()
  expect(await p.textContent('#worn')).not.toBe('')
  // Nothing sticks out of the panel, on the narrowest phones too.
  await p.locator('#tab-save').tap()
  for (const width of [320, 375]) {
    await p.setViewportSize({ width, height: 667 })
    expect(await p.evaluate(() => [...document.querySelectorAll('.panel button, .panel input, .panel p')].filter((e) => e.getBoundingClientRect().right > innerWidth - 20).length)).toBe(0)
  }
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
}))

// Other engines are tested when Playwright has them on this computer.
for (const [name, kind] of Object.entries({ chromium, firefox, webkit }))
  test.skipIf(!existsSync(kind.executablePath()))(`${name}: rebuilds a tile, and cannot send anything from the page or the worker`, async () => {
    const other = await kind.launch(), page = await other.newPage()
    await page.goto(home)
    await page.waitForFunction(() => !(document.querySelector('#go') as HTMLButtonElement).disabled)
    await page.focus('#go')
    await page.keyboard.press('Enter')
    await settled(page)
    expect(await state(page)).toBe('done')
    // By keyboard, because WebKit gets wrong mouse positions while a Mac's screen is locked.
    const press = async (id: string, key: string) => { await page.focus(id); await page.keyboard.press(key) }
    await press('#tab-tile', 'ArrowRight')
    await press('#pick', 'Shift+ArrowLeft')
    await answered(page)
    expect(await page.textContent('#fact')).toMatch(/real tiles still show these lines/)
    await press('#tab-proof', 'ArrowRight')
    await expect.poll(() => page.textContent('#worn')).toMatch(/^6\d of 90 tiles have lost more than half of their faint lines$/)
    // Even a request to the page's own address is refused, so no photo can leave.
    const send = (to: string) => fetch(to, { method: 'POST', body: 'photo' }).then(() => 'sent', () => 'blocked')
    expect(await page.evaluate(send, home)).toBe('blocked')
    expect(page.workers().length).toBe(1)
    expect(await page.workers()[0].evaluate(send, home)).toBe('blocked')
    await other.close()
  })
