/** Pixels for files: made larger smoothly, and packed without loss. */

export interface Image {
  w: number
  h: number
  /** Red, green, blue and an unused fourth value for every pixel. */
  rgba: Uint8ClampedArray
}

/** Catmull-Rom weights for the four pixels round a point. The curve goes through every pixel, so nothing gets softer. */
const weights = (t: number) => [
  ((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, ((t - 1) * t * t) / 2,
]

/** For every target pixel along one side: the first of its four source pixels, and their weights. */
function plan(from: number, to: number) {
  return Array.from({ length: to }, (_, i) => {
    const x = ((i + 0.5) * from) / to - 0.5, at = Math.floor(x)
    return { at: [-1, 0, 1, 2].map((k) => Math.min(from - 1, Math.max(0, at + k))), by: weights(x - at) }
  })
}

/** The same picture at another size. Only for making it larger, or keeping it as it is. */
export function enlarge({ w, h, rgba }: Image, toW: number, toH: number): Image {
  if (w === toW && h === toH) return { w, h, rgba }
  const wide = new Float32Array(toW * h * 3), out = new Uint8ClampedArray(toW * toH * 4), across = plan(w, toW), down = plan(h, toH)
  for (let y = 0; y < h; y++) for (let x = 0; x < toW; x++) {
    const { at, by } = across[x]
    for (let c = 0; c < 3; c++) for (let k = 0; k < 4; k++) wide[(y * toW + x) * 3 + c] += by[k] * rgba[(y * w + at[k]) * 4 + c]
  }
  for (let y = 0; y < toH; y++) {
    const { at, by } = down[y]
    for (let x = 0; x < toW; x++) {
      const o = (y * toW + x) * 4
      for (let c = 0; c < 3; c++) out[o + c] = by.reduce((s, b, k) => s + b * wide[(at[k] * toW + x) * 3 + c], 0)
      out[o + 3] = 255
    }
  }
  return { w: toW, h: toH, rgba: out }
}

/**
 * Colour pixels, compressed without loss. Each row is stored as differences from the pixel to the left,
 * which PNG and PDF both understand.
 */
export async function pack({ w, h, rgba }: Image): Promise<Uint8Array<ArrayBuffer>> {
  const rows = new Uint8Array(h * (w * 3 + 1))
  let o = 0
  for (let y = 0; y < h; y++) {
    rows[o++] = 1
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      const p = (y * w + x) * 4 + c
      rows[o++] = rgba[p] - (x ? rgba[p - 4] : 0)
    }
  }
  return new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
}

export function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
