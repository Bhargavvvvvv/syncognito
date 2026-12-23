import { describe, expect, it } from 'vitest'
import { atTime, timeline } from '../src/media/timeline'

const clips = ['camera', 'unmatched', 'mic', 'late'].map((id) => ({
  id,
  name: 'take.wav',
  source: new Float32Array(0),
}))
const analysis = {
  camera: { duration: 6 },
  unmatched: { duration: 30 },
  mic: { duration: 7 },
  late: { duration: 8 },
}
const result = {
  camera: { seconds: -1.375, via: 'mic', score: 1 },
  mic: { seconds: 0, via: null, score: 1 },
  late: { seconds: 3, via: 'camera', score: 1 },
}
const mix = timeline(clips, analysis, result)

describe('shared playback timeline', () => {
  it('uses the entire matched range and preserves row order and colour indices', () => {
    expect(mix.first).toBe(-1.375)
    expect(mix.last).toBe(11)
    expect(mix.span).toBe(12.375)
    expect(mix.cues.map((c) => c.index)).toEqual([0, 2, 3])
    expect(mix.cues.filter((c) => c.reference).map((c) => c.clip.id)).toEqual(['mic'])
    expect(timeline(clips, analysis, null).cues).toHaveLength(0)
  })
  it('schedules late audio and skips the elapsed part of overlapping clips', () => {
    const [camera, mic, late] = mix.cues
    expect(atTime(mic, mix.first)).toEqual({ active: false, offset: 0, delay: 1.375, remaining: 7 })
    expect(atTime(camera, 0)).toEqual({ active: true, offset: 1.375, delay: 0, remaining: 4.625 })
    expect(atTime(late, 4)).toEqual({ active: true, offset: 1, delay: 0, remaining: 7 })
  })
  it('includes the first sample and excludes a clip at its end', () => {
    for (const cue of mix.cues) {
      expect(atTime(cue, cue.start).active).toBe(true)
      expect(atTime(cue, cue.end).active).toBe(false)
      expect(atTime(cue, mix.last)).toEqual({
        active: false,
        offset: cue.end - cue.start,
        delay: 0,
        remaining: 0,
      })
    }
  })
})
