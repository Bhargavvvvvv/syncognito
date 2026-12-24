import { expect, test } from 'vitest'
import { makeClip } from '../src/audio/clips'
import { playbackMiB, type MediaInfo } from '../src/media/metadata'

test('estimates aggregate playback buffers and drops removed or ineligible clips', () => {
  const clips = Array.from({ length: 8 }, () => makeClip(new File([], 'mic.wav'), 'mic.wav'))
  const metadata: Record<string, MediaInfo> = Object.fromEntries(
    clips.map(({ id }) => [id, { video: false, duration: 600 }]),
  )
  expect(playbackMiB(clips, metadata)).toBeCloseTo(292.97)
  expect(playbackMiB(clips.slice(1), metadata)).toBeCloseTo(256.35)
  metadata[clips[0].id].audio = false
  metadata[clips[1].id].duration = 601
  expect(playbackMiB(clips, metadata)).toBeCloseTo(219.73)
  metadata[clips[2].id].duration = 30
  expect(playbackMiB([clips[2]], metadata)).toBeCloseTo(10.99)
  expect(playbackMiB(clips, {})).toBe(0)
})
