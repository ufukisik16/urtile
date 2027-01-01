/** The floor as it would look new, seen from straight above. */

import type { Piece } from '../worker/messages.ts'

/** How the tile at (i, j) is turned. Places the photo does not show follow the rhythm of those it does. */
export function turnsOf(pieces: Pick<Piece, 'i' | 'j' | 'turn'>[]): (i: number, j: number) => number {
  const known = new Map(pieces.map((p) => [`${p.i},${p.j}`, p.turn])), votes = new Map<string, number[]>()
  const beat = (i: number, j: number) => `${i & 1},${j & 1}`
  for (const p of pieces) {
    const v = votes.get(beat(p.i, p.j)) ?? [0, 0, 0, 0]
    v[p.turn]++
    votes.set(beat(p.i, p.j), v)
  }
  return (i, j) => {
    const v = votes.get(beat(i, j))
    return known.get(`${i},${j}`) ?? (v ? v.indexOf(Math.max(...v)) : 0)
  }
}

export function drawPattern(canvas: HTMLCanvasElement, tile: CanvasImageSource, pieces: Piece[]) {
  const { width, height } = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), ctx = canvas.getContext('2d')!
  if (!width || !height) return
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
  const rows = Math.max(2, Math.round(height / 104)), size = Math.ceil(canvas.height / rows), turn = turnsOf(pieces)
  const left = Math.min(...pieces.map((p) => p.i)), top = Math.min(...pieces.map((p) => p.j))
  ctx.imageSmoothingQuality = 'high'
  for (let y = 0; y < rows; y++)
    for (let x = 0; x * size < canvas.width; x++) {
      ctx.setTransform(1, 0, 0, 1, (x + 0.5) * size, (y + 0.5) * size)
      ctx.rotate((turn(left + x, top + y) * Math.PI) / 2)
      ctx.drawImage(tile, -size / 2, -size / 2, size, size)
    }
}
