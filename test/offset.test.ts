import { test } from 'vitest'
import assert from 'node:assert/strict'
import { scene, samplePair } from '../src/audio/samples'
import { estimateOffset, sampleRate } from '../src/audio/offset'

const [a, b] = samplePair()

test('a later start for B is positive, despite noise, gain and echo', () => {
  assert.equal(estimateOffset(a, b)?.seconds, 1.375)
})
test('swapping the clips reverses the timeline offset', () => {
  assert.equal(estimateOffset(b, a)?.seconds, -1.375)
})
test('aligned tracks with opposite polarity', () => {
  assert.equal(
    estimateOffset(
      a,
      a.map((x) => -x),
    )?.seconds,
    0,
  )
})
test('unequal durations and an offset between envelope frames', () => {
  const start = 21437
  assert.equal(
    estimateOffset(a, a.slice(start, start + 5 * sampleRate))?.seconds,
    start / sampleRate,
  )
})
test('rejects silence, unrelated audio and insufficient overlap', () => {
  assert.equal(estimateOffset(a, new Float32Array(a.length)), null)
  assert.equal(estimateOffset(a, scene(73, 12)), null)
  assert.equal(estimateOffset(a, scene(17, 18).slice(11 * sampleRate)), null)
})
test('rejects an ambiguous repeating pattern', () => {
  const loop = a.map((_, i) => a[i % sampleRate])
  assert.equal(estimateOffset(loop, loop), null)
})
test('reports clips below minimum length', () => {
  assert.throws(() => estimateOffset(a, b.slice(0, sampleRate)), RangeError)
})
