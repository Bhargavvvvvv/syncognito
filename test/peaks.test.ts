import { describe, expect, it } from 'vitest'
import { PeakEnvelope, peakBars } from '../src/audio/peaks'
import { pcmWav } from '../src/media/pcm'

describe('waveform peaks', () => {
  it('keeps silence flat and pads the time after audio ends', () => {
    const wave = new PeakEnvelope()
    wave.add(new Float32Array(2), 1)
    expect([...wave.finish(5)]).toEqual([0, 0, 0, 0, 0])
  })

  it('preserves opposite-phase stereo and places packets at their timestamps', () => {
    const wave = new PeakEnvelope()
    wave.add(new Float32Array([0.5, -0.5, -0.25, 0.25]), 2, 1)
    wave.add(new Float32Array([0, -0.5]), 2, 4)
    expect([...wave.finish()]).toEqual([0, 1, 0.5, 0, 1])
  })

  it('keeps short transients across buffer merges and display resizing', () => {
    const wave = new PeakEnvelope()
    wave.add(new Float32Array([1]), 1)
    wave.add(new Float32Array([-0.5]), 1, 8191)
    wave.add(new Float32Array([0.25]), 1, 16383)
    const peaks = wave.finish()
    expect(peaks.length).toBeLessThanOrEqual(4096)
    expect([...peakBars(peaks, 4)]).toEqual([1, 0.5, 0, 0.25])
  })
})

it('writes interleaved stereo PCM16 with the correct byte counts and rate', async () => {
  const blob = pcmWav(new Float32Array([1, -1, 0, 0]), 44100, 2)
  const data = new DataView(await blob.arrayBuffer())
  expect(data.byteLength).toBe(52)
  expect(data.getUint32(4, true)).toBe(44)
  expect(data.getUint16(22, true)).toBe(2)
  expect(data.getUint32(24, true)).toBe(44100)
  expect(data.getUint32(28, true)).toBe(176400)
  expect(data.getUint32(40, true)).toBe(8)
  expect(data.getInt16(44, true)).toBe(32767)
  expect(data.getInt16(46, true)).toBe(-32767)
})
