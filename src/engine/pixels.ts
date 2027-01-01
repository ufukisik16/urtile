/** Plain pixel work on float planes. No browser APIs. */

export interface Plane {
  w: number
  h: number
  data: Float32Array
}

/** A photo as three planes: light, red against green, yellow against blue. */
export type Planes = [Plane, Plane, Plane]

export const plane = (w: number, h: number, data = new Float32Array(w * h)): Plane => ({ w, h, data })

/** Split RGBA bytes into light and two colour differences. */
export function toPlanes(rgba: ArrayLike<number>, w: number, h: number): Planes {
  const light = plane(w, h), red = plane(w, h), yellow = plane(w, h)
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2]
    light.data[i] = 0.299 * r + 0.587 * g + 0.114 * b
    red.data[i] = r - g
    yellow.data[i] = (r + g) / 2 - b
  }
  return [light, red, yellow]
}

/** Undo toPlanes for one pixel. */
export function toRgb(light: number, red: number, yellow: number): [number, number, number] {
  // r = g + red, b = (r + g) / 2 - yellow = g + red / 2 - yellow
  const g = light - 0.299 * red - 0.114 * (red / 2 - yellow)
  return [g + red, g, g + red / 2 - yellow]
}

const kernels = new Map<number, Float32Array>()

function kernel(sigma: number): Float32Array {
  const key = Math.round(sigma * 1000)
  const known = kernels.get(key)
  if (known) return known
  const r = Math.max(1, Math.ceil(sigma * 3))
  const k = new Float32Array(2 * r + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= sum
  kernels.set(key, k)
  return k
}

/** Gaussian blur. Edges repeat the border pixel. */
export function blur(src: Plane, sigma: number): Plane {
  const { w, h } = src
  const k = kernel(sigma), r = (k.length - 1) / 2
  const mid = new Float32Array(w * h), out = plane(w, h)
  const line = new Float32Array(Math.max(w, h) + 2 * r)
  for (let y = 0; y < h; y++) {
    const o = y * w
    for (let i = 0; i < w + 2 * r; i++) line[i] = src.data[o + Math.min(w - 1, Math.max(0, i - r))]
    for (let x = 0; x < w; x++) {
      // Both sides of the kernel are the same, so each weight serves two pixels.
      let s = k[r] * line[x + r]
      for (let i = 1; i <= r; i++) s += k[r + i] * (line[x + r - i] + line[x + r + i])
      mid[o + x] = s
    }
  }
  for (let y = 0; y < h; y++) {
    const o = y * w
    const sum = out.data, middle = k[r]
    for (let x = 0; x < w; x++) sum[o + x] = middle * mid[o + x]
    for (let i = 1; i <= r; i++) {
      const p = Math.max(0, y - i) * w, q = Math.min(h - 1, y + i) * w, f = k[r + i]
      for (let x = 0; x < w; x++) sum[o + x] += f * (mid[p + x] + mid[q + x])
    }
  }
  return out
}

/** Read a small, smooth plane at a larger size. Each small pixel covers `block` large ones; by default the plane is filled exactly. */
export function stretch(p: Plane, w: number, h: number, block?: number): Plane {
  const out = plane(w, h), sx = block ? 1 / block : p.w / w, sy = block ? 1 / block : p.h / h
  for (let y = 0; y < h; y++) {
    const fy = Math.min(p.h - 1.001, Math.max(0, (y + 0.5) * sy - 0.5)), y0 = fy | 0, ay = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(p.w - 1.001, Math.max(0, (x + 0.5) * sx - 0.5)), x0 = fx | 0, ax = fx - x0, q = y0 * p.w + x0
      out.data[y * w + x] = (p.data[q] * (1 - ax) + p.data[q + 1] * ax) * (1 - ay) + (p.data[q + p.w] * (1 - ax) + p.data[q + p.w + 1] * ax) * ay
    }
  }
  return out
}

/** A very wide blur, worked out at a small size because nothing sharp survives it. */
export function haze(src: Plane, sigma: number): Plane {
  const f = Math.max(1, Math.min(Math.floor(sigma / 3), Math.floor(Math.min(src.w, src.h) / 6)))
  if (f === 1) return blur(src, sigma)
  const w = Math.ceil(src.w / f), h = Math.ceil(src.h / f), small = plane(w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0, c = 0
      for (let v = y * f; v < Math.min(src.h, (y + 1) * f); v++) for (let u = x * f; u < Math.min(src.w, (x + 1) * f); u++) { s += src.data[v * src.w + u]; c++ }
      small.data[y * w + x] = s / c
    }
  return stretch(blur(small, sigma / f), src.w, src.h, f)
}

/** Halve the size by averaging 2 x 2 blocks. */
export function halve(src: Plane): Plane {
  const w = src.w >> 1, h = src.h >> 1, out = plane(w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = 2 * y * src.w + 2 * x
      out.data[y * w + x] = (src.data[p] + src.data[p + 1] + src.data[p + src.w] + src.data[p + src.w + 1]) / 4
    }
  return out
}

/**
 * Remove uneven light and contrast from a square patch, so that a tile in shadow
 * compares fairly with one in sun. All planes share one divisor, so strong colour stays strong.
 */
export function level(patch: Plane[]): Plane[] {
  const n = patch[0].w
  const flat = patch.map((p) => {
    const low = haze(p, n / 4), d = plane(p.w, p.h)
    for (let i = 0; i < d.data.length; i++) d.data[i] = p.data[i] - low.data[i]
    return d
  })
  const power = plane(n, patch[0].h)
  for (const d of flat) for (let i = 0; i < d.data.length; i++) power.data[i] += d.data[i] * d.data[i]
  const spread = haze(power, n / 3)
  for (const d of flat) for (let i = 0; i < d.data.length; i++) d.data[i] /= Math.sqrt(spread.data[i]) + 4
  return flat
}

/** Keep only fine detail. The scale follows the tile size `n`, which differs from the plane's when it shows part of a tile. */
export function fine(tile: Plane, n = tile.w): Plane {
  const a = blur(tile, n * 0.0045), b = blur(tile, n * 0.022)
  for (let i = 0; i < a.data.length; i++) a.data[i] -= b.data[i]
  return a
}

/** Turn a square plane by quarter turns, anticlockwise. */
export function turn(src: Plane, quarters: number): Plane {
  const q = ((quarters % 4) + 4) % 4, n = src.w
  if (q === 0) return src
  const out = plane(n, n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const from = q === 1 ? x * n + (n - 1 - y) : q === 2 ? (n - 1 - y) * n + (n - 1 - x) : (n - 1 - x) * n + y
      out.data[y * n + x] = src.data[from]
    }
  return out
}

/** Correlation of two square planes inside a margin, with b read at a small offset. 1 is identical. */
export function likeness(a: Plane, b: Plane, margin = 0, dx = 0, dy = 0): number {
  const n = a.w
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, count = 0
  for (let y = margin; y < n - margin; y++) {
    const p = y * n, q = (y + dy) * n + dx
    for (let x = margin; x < n - margin; x++) {
      const u = a.data[p + x], v = b.data[q + x]
      sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; count++
    }
  }
  const va = saa - (sa * sa) / count, vb = sbb - (sb * sb) / count
  return (sab - (sa * sb) / count) / Math.sqrt(va * vb + 1e-9)
}
