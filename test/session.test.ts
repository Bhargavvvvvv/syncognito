import { describe, it, expect } from 'vitest'
import { scene } from '../src/audio/samples'
import { sampleRate as hz } from '../src/audio/offset'
import { align, waveform } from '../src/audio/session'
const sound = scene(7, 28)
const cut = (id: string, start: number, duration: number) => ({
  id,
  samples: sound.slice(start * hz, (start + duration) * hz),
})
const clips = [cut('left', 0, 8), cut('middle', 4, 10), cut('right', 10, 7), cut('last', 13, 8)]
describe('multi-clip timeline', () => {
  it('starts with the longest clip and follows indirect overlaps', () => {
    const r = align(clips)
    expect(clips.map((t) => r[t.id].seconds)).toEqual([-4, 0, 6, 9])
    expect(r.last.via).toBe('right')
  })
  it('supports a manual reference and does not change import order', () => {
    const r = align(clips, 'last')
    expect(clips.map((t) => r[t.id].seconds)).toEqual([-13, -9, -3, 0])
  })
  it('skips an isolated longest clip unless it is explicitly selected', () => {
    const batch = [{ id: 'noise', samples: scene(65, 20) }, ...clips]
    const r = align(batch)
    expect(Object.keys(r)).toHaveLength(4)
    expect(r.noise).toBeUndefined()
    expect(align(batch, 'noise')).toEqual({})
  })
  it('returns no invented placement for a singleton or unrelated recordings', () => {
    expect(align([])).toEqual({})
    expect(align([clips[0]])).toEqual({})
    expect(align([clips[0], clips[3]])).toEqual({})
  })
  it('keeps quiet waveform bins finite', () => {
    expect(waveform(new Float32Array(400), 3)).toEqual([0, 0, 0])
  })
})
