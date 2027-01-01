/** Taking the result away: a print file at the real size, the tile itself, and a picture to share. */

import { pageSize, pdf } from '../save/pdf.ts'
import { enlarge } from '../save/pixels.ts'
import { png } from '../save/png.ts'
import { about, caption, sharesAlike } from '../save/words.ts'
import type { Origin } from '../save/words.ts'
import type { Picture } from '../worker/messages.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const wide = $<HTMLInputElement>('wide'), high = $<HTMLInputElement>('high')
const forPrint = $<HTMLButtonElement>('save-pdf'), forScreen = $<HTMLButtonElement>('save-png'), forShow = $<HTMLButtonElement>('save-jpg')
/** The print file is made larger smoothly to this many dots per inch, so that a printer shows no steps. */
const FINE = 200, MOST = 3000
/** No side of a saved tile gets longer than this. Only long, narrow strips come near it. */
const LONGEST = 8000
const INCH = 2.54
/** Tiles this large in the photo, in pixels, cannot get much larger: twelve of them must fit. */
const NEAR = 450
const SMALLEST = 2, LARGEST = 100
const plain = (v: number) => String(Math.round(v * 100) / 100)
/** Both a point and a comma can start the decimals. */
const read = (input: HTMLInputElement) => (/^\s*\d+([.,]\d+)?\s*$/.test(input.value) ? Number(input.value.replace(',', '.')) : NaN)
const fits = (v: number) => v >= SMALLEST && v <= LARGEST

function download(parts: BlobPart, type: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([parts], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

export class Saving {
  private tile: Picture | null = null
  /** How large the tiles are in the photo, in pixels. */
  private side = 0
  private origin: Origin = { doubt: false }
  private busy = new Set<HTMLButtonElement>()
  private halves: () => HTMLCanvasElement

  constructor(halves: () => HTMLCanvasElement, notice: (text?: string) => void, say: (text: string) => void) {
    this.halves = halves
    for (const input of [wide, high]) input.addEventListener('input', () => this.weigh())
    const save = (button: HTMLButtonElement, make: () => Promise<string>) => button.addEventListener('click', async () => {
      // The button stays in place and keeps the keyboard, and ignores a second press.
      if (this.busy.has(button)) return
      notice()
      // A size is needed to print. For a picture it may be left out, but not be wrong.
      if (!this.size() && (button === forPrint || (button === forScreen && (wide.value || high.value)))) return this.askSize()
      this.busy.add(button)
      button.setAttribute('aria-disabled', 'true')
      try { say(`${await make()} saved.`) } catch { notice('That file could not be made on this device.') }
      this.busy.delete(button)
      button.removeAttribute('aria-disabled')
    })
    save(forPrint, () => this.print())
    save(forScreen, () => this.picture())
    save(forShow, () => this.share())
  }

  start(tile: Picture, side: number, origin: Origin) {
    this.tile = tile
    this.side = side
    this.origin = origin
    // The size of another tile must not end up in this one's file.
    wide.value = high.value = ''
    const p = origin.photo
    $('terms').hidden = !p
    $('terms').textContent = p ? `The photo is by ${p.author}, ${p.licence}.${sharesAlike(p.licence) ? ' What you save from it is under the same licence.' : ''}` : ''
    this.weigh()
  }

  private size(): [number, number] | null {
    const size: [number, number] = [read(wide), read(high)]
    return size.every(fits) ? size : null
  }

  /** Point at the field that still needs a size. */
  private askSize() {
    const input = fits(read(wide)) ? high : wide
    input.setAttribute('aria-invalid', 'true')
    $('dots').textContent = `Fill in a width and a height from ${SMALLEST} to ${LARGEST} cm`
    input.focus()
  }

  /** Say how sharp the print will be at the size that is filled in. */
  private weigh() {
    const size = this.size(), empty = !wide.value && !high.value
    for (const input of [wide, high]) input.setAttribute('aria-invalid', String(!!input.value && !fits(read(input))))
    if (!size || !this.tile) {
      $('dots').textContent = empty ? '' : `Fill in a width and a height from ${SMALLEST} to ${LARGEST} cm`
      $('dots-why').textContent = ''
      return
    }
    const dots = Math.round((Math.min(this.side, this.tile.n) * INCH) / Math.max(...size)), [w, h] = pageSize(...size)
    const sharp = dots >= 150 ? 'The print will be sharp up close.' : dots >= 75 ? 'The print will look good from a step away, and a little soft up close.'
      : `The print will look soft up close.${this.side < NEAR ? ' For a sharper one, take a photo in which the tiles are larger.' : ''}`
    $('dots').textContent = `About ${dots} dots per inch at this size`
    $('dots-why').textContent = `${sharp} The page is ${plain(w)} × ${plain(h)} cm${Math.min(w, h) > 21 || Math.max(w, h) > 29.7 ? ', which is larger than A4 paper' : ''}.`
  }

  /** The tile in its real proportions, with this many dots in a centimetre. */
  private drawn(width: number, height: number, dots: number) {
    const { n, rgba } = this.tile!, most = LONGEST / Math.max(width, height), d = Math.min(most, Math.max(dots, n / Math.min(width, height)))
    // Never fewer dots than the photo gave, except on a strip that would become too long.
    return enlarge({ w: n, h: n, rgba }, Math.max(n, Math.round(width * d)), Math.max(n, Math.round(height * d)))
  }

  private async print(): Promise<string> {
    const [width, height] = this.size()!, size = `${plain(width)} × ${plain(height)} cm`, image = this.drawn(width, height, Math.min(FINE / INCH, MOST / Math.max(width, height)))
    const file = await pdf({ image, width, height, title: `Floor tile, ${size}`, notes: [`Tile: ${size}. Print at 100%, not "fit to page". Made with Urtile.`, about(this.origin)] })
    download(file, 'application/pdf', `urtile-${plain(width)}x${plain(height)}cm.pdf`)
    return 'Print file'
  }

  private async picture(): Promise<string> {
    const size = this.size(), { n, rgba } = this.tile!
    download(await png(size ? this.drawn(...size, 0) : { w: n, h: n, rgba }, size && size[0], about(this.origin)), 'image/png', 'urtile-tile.png')
    return 'Tile'
  }

  /** The floor today and as it was laid, with the credit in the picture, because pictures travel without their page. */
  private async share(): Promise<string> {
    const photo = this.halves(), u = photo.width / 100, bar = Math.round(Math.max(5 * u, 40)), c = document.createElement('canvas'), ctx = c.getContext('2d')!
    c.width = photo.width; c.height = photo.height + bar
    ctx.fillStyle = '#0f1728'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(photo, 0, 0)
    const face = (weight: number, px: number) => { ctx.font = `${weight} ${px}px 'Bricolage Grotesque Variable', sans-serif` }
    ctx.textBaseline = 'middle'
    const tag = (text: string, right: boolean, back: string, front: string) => {
      face(600, bar * 0.5)
      const w = ctx.measureText(text).width + bar * 0.7, x = right ? c.width - w : 0
      ctx.fillStyle = back; ctx.fillRect(x, 0, w, bar)
      ctx.fillStyle = front; ctx.fillText(text, x + bar * 0.35, bar * 0.52)
    }
    tag('Today', false, '#0f1728', '#eef0ec')
    tag(this.origin.doubt ? 'As laid?' : 'As laid', true, '#f0bb4f', '#0f1728')
    face(700, bar * 0.5)
    ctx.fillStyle = '#f0bb4f'
    const name = ctx.measureText('Urtile').width
    ctx.fillText('Urtile', c.width - name - bar * 0.35, photo.height + bar * 0.52)
    face(500, bar * 0.3)
    ctx.fillStyle = '#eef0ec'
    caption(this.origin).forEach((line, i) => ctx.fillText(line, bar * 0.35, photo.height + bar * (0.32 + 0.38 * i), c.width - name - bar * 1.4))
    const blob = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.9))
    if (!blob) throw new Error('no picture')
    download(blob, 'image/jpeg', 'urtile-before-after.jpg')
    return 'Picture'
  }
}
