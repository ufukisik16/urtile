import type { Quad } from '../engine/geometry.ts'
import type { Step } from '../engine/index.ts'
import type { Wear } from '../engine/wear.ts'

export interface Piece {
  i: number
  j: number
  /** Quarter turns clockwise from the marked tile. */
  turn: number
  quad: Quad
}

export interface Picture {
  n: number
  rgba: Uint8ClampedArray<ArrayBuffer>
}

export type ToWorker =
  | { type: 'rebuild'; rgba: Uint8ClampedArray<ArrayBuffer>; w: number; h: number; mark: Quad }
  /** Ask for one real tile from the photo, counted from best kept (0) to most worn. */
  | { type: 'tile'; at: number; n: number }
  /** Ask what the real tiles show at one spot of the rebuilt tile. */
  | { type: 'spot'; u: number; v: number; n: number }

export type FromWorker =
  | { type: 'found'; i: number; j: number; quad: Quad }
  | { type: 'step'; step: Step; share: number }
  | { type: 'failed'; reason: 'mark' | 'few'; found: number }
  /** side: how large the tiles are in the photo, in pixels. used: the pieces, by number, that the tile was made from. wear goes with the pieces. */
  | { type: 'done'; tile: Picture; side: number; laid: Uint8ClampedArray<ArrayBuffer>; pieces: Piece[]; used: number[]; seconds: number; doubt: boolean; wear: Wear }
  | { type: 'tile'; at: number; tile: Picture }
  /** A square map: the share of real tiles that look like the rebuilt one there. Comes before the first 'spot'. */
  | { type: 'agree'; map: Float32Array }
  /** shows: the pieces, by number, that still show the lines here, or null if there are none. same: how many have the same colours here. */
  | { type: 'spot'; shows: number[] | null; same: number; rebuilt: Picture; real: Picture[] }
