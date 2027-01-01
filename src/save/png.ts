/** A PNG file that knows how large the tile really is, and where its photo comes from. */

import { join, pack } from './pixels.ts'
import type { Image } from './pixels.ts'

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
const sum = (bytes: Uint8Array) => {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const number = (v: number) => new Uint8Array([v >>> 24, v >>> 16, v >>> 8, v])
const text = new TextEncoder()

function chunk(name: string, data: Uint8Array): Uint8Array {
  const body = join([text.encode(name), data])
  return join([number(data.length), body, number(sum(body))])
}

/** `width` is the real width of the tile in centimetres, if it is known. */
export async function png(image: Image, width: number | null, about: string): Promise<Uint8Array<ArrayBuffer>> {
  const perMetre = width ? number(Math.round((image.w * 100) / width)) : null
  return join([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', join([number(image.w), number(image.h), new Uint8Array([8, 2, 0, 0, 0])])),
    chunk('sRGB', new Uint8Array([0])),
    ...(perMetre ? [chunk('pHYs', join([perMetre, perMetre, new Uint8Array([1])]))] : []),
    chunk('iTXt', join([text.encode('Description'), new Uint8Array(5), text.encode(about)])),
    chunk('IDAT', await pack(image)),
    chunk('IEND', new Uint8Array()),
  ])
}
