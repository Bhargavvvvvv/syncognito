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

describe('manual timing', () => {
  it('moves one track without rewriting the reference or dependent matches', () => {
    const moved = timeline(clips, analysis, result, { camera: 2.001 })
    expect(moved.cues.map((c) => c.start)).toEqual([2.001, 0, 3])
    expect(moved.cues[0].automatic).toBe(-1.375)
    expect(moved.cues[0].end).toBe(8.001)
    expect(moved.first).toBe(0)
    expect(result.camera.seconds).toBe(-1.375)
    const earlier = timeline(clips, analysis, result, { mic: -3.125 })
    expect(earlier.first).toBe(-3.125)
    expect(earlier.last).toBe(11)
    expect(earlier.span).toBe(14.125)
    expect(earlier.cues[1]).toMatchObject({ reference: true, edited: true })
  })

  it('distinguishes unplaced clips from manual starts at zero and skips unreadable files', () => {
    const empty = timeline(clips, analysis, {}, {}, true)
    expect(empty.cues.every((c) => c.unplaced)).toBe(true)
    const manual = timeline(clips, analysis, {}, { camera: 0, late: 2 })
    expect(manual.cues.map((c) => c.start)).toEqual([0, 2])
    expect(manual.cues.every((c) => c.edited && !c.unplaced)).toBe(true)
    expect(timeline(clips, { camera: { error: 'Bad file' } }, {}, {}, true).cues).toHaveLength(0)
  })
})
