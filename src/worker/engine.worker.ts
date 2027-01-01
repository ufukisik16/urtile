/** Runs the engine away from the page, so the page never freezes. */

import { paint } from '../engine/combine.ts'
import { agreeing, inspect, SPOTS, windowAt } from '../engine/evidence.ts'
import { corners } from '../engine/geometry.ts'
import type { Matrix } from '../engine/geometry.ts'
import { read } from '../engine/grid.ts'
import { openPhoto, rebuild, SOLID } from '../engine/index.ts'
import type { Judged, Outcome, Photo } from '../engine/index.ts'
import { layFloor, whole } from '../engine/lay.ts'
import { sortDesign } from '../engine/wear.ts'
import type { Sorted } from '../engine/wear.ts'
import type { FromWorker, Picture, ToWorker } from './messages.ts'

/** How many real pieces to show for a spot. */
const PIECES = 12

const send = (m: FromWorker, move: Transferable[] = []) => self.postMessage(m, { transfer: move })

let photo: Photo
let result: Extract<Outcome, { ok: true }>
let real: Judged[] = []
/** Where each used copy stands among all copies. */
let places: number[] = []
let agree: Float32Array | undefined
let design: Sorted | undefined

const picture = (from: Photo, m: Matrix, n: number): Picture => ({ n, rgba: paint(read(from, m, n)) })

function start({ rgba, w, h, mark }: Extract<ToWorker, { type: 'rebuild' }>) {
  const began = performance.now()
  photo = openPhoto(rgba, w, h)
  const out = rebuild(photo, mark, { progress: (p) => send(p) })
  if (!out.ok) return send({ type: 'failed', reason: out.reason, found: out.found })
  result = out
  real = [...out.used].sort((a, b) => b.detail - a.detail)
  places = out.used.map((c) => out.copies.indexOf(c))
  const laid = layFloor(photo, out.copies, out.tile)
  const pieces = out.copies.map(({ i, j, turn, matrix }) => ({ i, j, turn, quad: corners(matrix, 0, 0) }))
  // The tile is copied, not moved: it is needed again below.
  send({ type: 'done', tile: { n: out.tile.n, rgba: out.tile.rgba }, side: out.side, laid, pieces, used: places, seconds: (performance.now() - began) / 1000, doubt: out.solid < SOLID, wear: out.wear }, [laid.buffer])
}

function spot(u: number, v: number, n: number) {
  // The numbers come from the plain mean, and the picture from the finished tile.
  const { used, tile, mean } = result, { shows, order } = inspect(photo, used, mean, design ??= sortDesign(mean), u, v), at = (x: number) => Math.min(SPOTS - 1, Math.floor(x * SPOTS))
  if (!agree) send({ type: 'agree', map: agree = agreeing(photo, used, mean).data })
  // Evenly spread from the tile that shows this spot best to the one that shows it worst.
  const some = Math.min(PIECES, order.length), chosen = Array.from({ length: some }, (_, k) => used[order[Math.round((k * (order.length - 1)) / (some - 1))]])
  send({
    type: 'spot', shows: shows && places.filter((_, k) => shows[k]), same: Math.round(agree[at(v) * SPOTS + at(u)] * used.length),
    rebuilt: picture(openPhoto(tile.rgba, tile.n, tile.n), windowAt(whole(tile.n), u, v), n),
    real: chosen.map((c) => picture(photo, windowAt(c.matrix, u, v), n)),
  })
}

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'rebuild') start(data)
  else if (data.type === 'spot') spot(data.u, data.v, data.n)
  else send({ type: 'tile', at: data.at, tile: picture(photo, real[data.at].matrix, data.n) })
}
