import { expect, it } from 'vitest'
import { editHistory, initialHistory, snap } from '../src/media/edits'

it('rounds to the matching sample grid and avoids accumulating nudge errors', () => {
  let t = -0.164375
  for (let i = 0; i < 1000; i++) t = snap(t + 0.001)
  expect(t).toBe(0.835625)
  expect(snap(1.234567)).toBe(1.234625)
})
it('can undo and redo a reset without losing the previous placements', () => {
  const a = editHistory(initialHistory, { type: 'place', id: 'a', seconds: 0 })
  const b = editHistory(a, { type: 'place', id: 'b', seconds: -2 })
  const reset = editHistory(b, { type: 'reset' })
  expect(reset.current).toEqual({})
  const undone = editHistory(reset, { type: 'undo' })
  expect(undone.current).toEqual({ a: 0, b: -2 })
  expect(editHistory(undone, { type: 'redo' })).toEqual(reset)
  const branch = editHistory(undone, { type: 'place', id: 'a' })
  expect(branch.current).toEqual({ b: -2 })
  expect(branch.future).toEqual([])
  expect(editHistory(branch, { type: 'clear' })).toEqual(initialHistory)
})
it('rejects invalid numbers and ignores unchanged starts', () => {
  const a = editHistory(initialHistory, { type: 'place', id: 'a', seconds: 0 })
  for (const seconds of [Infinity, NaN, 0, 0.00001])
    expect(editHistory(a, { type: 'place', id: 'a', seconds })).toBe(a)
})
