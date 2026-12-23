import { expect, test } from 'vitest'
import { lagProducts } from '../src/audio/correlation'
import { SyncPcm } from '../src/audio/stream'
import { scene } from '../src/audio/samples'
import { estimateOffset, sampleRate } from '../src/audio/offset'
import { syncWarning } from '../src/media/metadata'

test('FFT dot products agree with direct overlaps at both ends and after changes in size', () => {
  const a = scene(34, 1).slice(0, 86)
  for (const length of [20, 134, 64, 1025, 20]) {
    const b = scene(71, 1).slice(0, length)
    const product = lagProducts(a, b)
    for (let i = 1 - b.length; i < a.length; i++) {
      let dot = 0
      for (let j = Math.max(0, i); j < Math.min(a.length, b.length + i); j++) dot += a[j] * b[j - i]
      expect(product(i)).toBeCloseTo(dot, 10)
    }
  }
})

test('streamed PCM keeps fractional boundaries, timestamp gaps and stereo phase', () => {
  const whole = new SyncPcm(2),
    chunks = new SyncPcm(2)
  const data = scene(91, 6).slice(0, 44100)
  whole.add(data, 1, 44100, 0)
  for (let i = 0; i < data.length; i += 977) chunks.add(data.subarray(i, i + 977), 1, 44100, i)
  expect(chunks.samples).toEqual(whole.samples)
  const stereo = Float32Array.from({ length: 9600 }, (_, i) => (i % 2 ? -0.5 : 0.5))
  chunks.add(stereo, 2, 48000, 72000)
  expect(chunks.samples.length).toBe(16000)
  expect(chunks.samples.slice(8000, 12000).every((v) => v === 0)).toBe(true)
  expect(chunks.samples.slice(12000, 12800).every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true)
  expect(chunks.samples[12800]).toBe(0)
})

test('long cuts retain signed subframe starts across minute boundaries', () => {
  const shared = scene(16, 177)
  const late = 61 * sampleRate + 2019
  const a = shared.slice(0, 150 * sampleRate)
  const b = shared.slice(late)
  expect(estimateOffset(a, b)?.seconds).toBe(late / sampleRate)
  expect(estimateOffset(b, a)?.seconds).toBe(-late / sampleRate)
})

test('eligible media includes 10-minute clips and files through one GiB', () => {
  const file = new File([], 'camera.mp4')
  Object.defineProperty(file, 'size', { value: 1024 ** 3, configurable: true })
  expect(syncWarning(file, { video: true, duration: 600 })).toBe('')
  expect(syncWarning(file, { video: true, duration: 600.01 })).toContain('Outside')
  Object.defineProperty(file, 'size', { value: 1024 ** 3 + 1 })
  expect(syncWarning(file, { video: true, duration: 40 })).toContain('Over')
})
