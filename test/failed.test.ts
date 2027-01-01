import { expect, test, vi } from 'vitest'
import { openPhoto, rebuild } from '../src/engine/index.ts'
import { cornersOf, wornFloor } from './drawn-floor.ts'

vi.mock('../src/engine/wear.ts', async (original) => ({
  ...(await original<object>()),
  measureWear: () => { throw new RangeError('Array buffer allocation failed') },
}))

test('a device that cannot measure the wear still gets its tile', () => {
  const { drawing, rgba } = wornFloor(), out = rebuild(openPhoto(rgba, drawing.w, drawing.h), cornersOf(drawing, 4, 6))
  if (!out.ok) throw new Error(out.reason)
  expect(out.tile).toBe(out.mean)
  expect(out.wear.doubt).toBe('failed')
  expect(out.wear.kept.length).toBe(out.copies.length)
})
