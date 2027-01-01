/** Photos in, pixels out. Large photos are made smaller first, which keeps phones from running out of memory. */

export const LONGEST = 2400
const SMALLEST = 240

export interface Floor {
  w: number
  h: number
  canvas: HTMLCanvasElement
  /** How much smaller this is than the file. */
  scale: number
}

export class PhotoError extends Error {}

function shrink(source: CanvasImageSource, w: number, h: number): Floor {
  if (Math.min(w, h) < SMALLEST) throw new PhotoError('That photo is too small. Use one that is at least 240 pixels on each side.')
  const scale = Math.min(1, LONGEST / Math.max(w, h)), canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  // See-through parts would turn black, so put white behind them.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return { w: canvas.width, h: canvas.height, canvas, scale }
}

export async function openFile(file: File): Promise<Floor> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PhotoError('This browser can’t open that file. Try a JPEG or PNG photo.')
  }
  try { return shrink(bitmap, bitmap.width, bitmap.height) } finally { bitmap.close() }
}

export async function openLink(url: string): Promise<Floor> {
  const image = new Image()
  image.src = url
  try { await image.decode() } catch { throw new PhotoError('The sample photo didn’t load. Reload the page to try again.') }
  return shrink(image, image.naturalWidth, image.naturalHeight)
}

export const pixels = (f: Floor): Uint8ClampedArray<ArrayBuffer> =>
  f.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, f.w, f.h).data as Uint8ClampedArray<ArrayBuffer>
