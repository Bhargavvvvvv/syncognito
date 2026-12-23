import { expect, test } from 'vitest'
import { demoClips } from '../src/audio/clips'
import { estimateOffset, sampleRate as hz } from '../src/audio/offset'
import { scene } from '../src/audio/samples'
import { analyze } from '../src/audio/session'

const tracks = (...sources: Float32Array[]) =>
  sources.map((samples, i) => ({ id: String(i), samples }))

test('separates reliable cameras from a mic with missing sections', () => {
  const clips = demoClips().map(({ id, source }) => ({ id, samples: source as Float32Array }))
  const { placements, report } = analyze(clips)
  expect(clips.map(({ id }) => placements[id].seconds)).toEqual([0, 1.375, 3, 4.5])
  for (const { id } of clips.slice(0, 3)) {
    expect(report[id].issues).toEqual([])
    expect(report[id].score).toBeGreaterThanOrEqual(85)
    expect(report[id].agreements).toBeGreaterThanOrEqual(2)
  }
  expect(report[clips[3].id]).toMatchObject({ checked: 2, issues: ['limited'] })
  expect(report[clips[3].id].score).toBeLessThan(70)
})

test('finds the same dropout when the microphone is imported first', () => {
  const clips = demoClips()
    .reverse()
    .map(({ id, source }) => ({ id, samples: source as Float32Array }))
  const mic = clips[0].id
  for (const reference of [undefined, clips[3].id]) {
    const { placements, report } = analyze(clips, reference)
    expect(placements[mic].seconds - placements[clips[3].id].seconds).toBe(4.5)
    expect(report[mic]).toMatchObject({ checked: 2, issues: ['limited'] })
  }
})

test('cross-checks signed offsets on multiple cameras independent of the selected reference', () => {
  const s = scene(17, 18)
  const starts = [0, 31023, 11201, 617, 24006, 40567]
  const batch = tracks(
    ...starts.map((start, i) => {
      const noise = scene(73 + i, 12)
      return s
        .slice(start, start + noise.length)
        .map((v, j) => (i % 2 ? -0.5 : 1) * v + 0.07 * noise[j])
    }),
  )
  for (const reference of [0, 1, 5]) {
    const { placements, report } = analyze(batch, String(reference))
    for (const { id } of batch) {
      expect(placements[id].seconds).toBe((starts[Number(id)] - starts[reference]) / hz)
      expect(report[id].agreements).toBe(batch.length - 1)
      expect(report[id].issues).toEqual([])
    }
  }
})

test('flags changing delay and noisy audio even if a plausible offset exists', () => {
  const s = scene(17, 16)
  const a = s.slice(0, 12 * hz)
  const drifting = a.map((_, i) => s[Math.round(i + 1.375 * hz + (i * 0.04) / 12)])
  const noisy = scene(81, 12).map((n, i) => s[i + 1.375 * hz] + 1.5 * n)
  const { report, placements } = analyze(tracks(a, drifting), '0')
  expect(placements[1].seconds).toBeCloseTo(1.395, 2)
  expect(report[1].spreadMs).toBeGreaterThan(6)
  expect(report[1].issues).toContain('drift')
  expect(report[1].score).toBeLessThanOrEqual(54)
  expect(report[0].score).toBe(report[1].score)
  expect(analyze(tracks(a, noisy), '0').report[1].issues).toContain('weak')
})

test('a stronger path overrides a misleading sound and flags the disagreement', () => {
  // A and C hear Y at different times. Both share better cues with B.
  const x = scene(3, 13),
    y = scene(303, 13),
    z = scene(603, 13)
  const mix = (s: Float32Array, t: Float32Array, shift = 0) =>
    s.slice(0, 12 * hz).map((v, i) => v + t[i + shift])
  const a = mix(x, y),
    b = mix(x, z),
    c = mix(z, y, 1600)
  expect(estimateOffset(a, c)?.seconds).toBe(0.2)
  const { placements, report } = analyze(tracks(a, b, c), '0')
  expect(placements[2]).toMatchObject({ seconds: 0, via: '1' })
  expect(report[1].agreements).toBe(2)
  for (const id of [0, 2]) {
    expect(report[id].issues).toContain('conflict')
    expect(report[id].score).toBeLessThan(60)
  }
})

test('indirect matches carry uncertainty through the chain', () => {
  const s = scene(7, 28)
  const { report, placements } = analyze(
    tracks(...[0, 4, 8, 12].map((i) => s.slice(i * hz, (i + 8) * hz))),
    '0',
  )
  expect(placements[3].seconds).toBe(12)
  expect(report[3]).toMatchObject({ peer: '2', hops: 3, issues: ['indirect'] })
  expect(report[3].score).toBeLessThan(report[2].score)
})

test('auto selects the larger group and allows switching groups', () => {
  const a = scene(9, 24),
    b = scene(7, 13)
  const batch = tracks(a, a.slice(hz), b, b.slice(hz), b.slice(2 * hz))
  const { placements, report } = analyze(batch)
  expect(Object.keys(placements)).toEqual(['2', '3', '4'])
  expect(report[0]).toEqual({ score: 0, issues: ['separate'] })
  expect(analyze(batch, '1').placements[0].seconds).toBe(-1)
})

test('leaves silent, ambiguous and unrelated clips unplaced with reasons', () => {
  const s = scene(17, 12)
  const loop = s.map((_, i) => s[i % hz])
  const { placements, report } = analyze(tracks(loop, loop, new Float32Array(s.length)))
  expect(placements).toEqual({})
  expect(report[0]).toEqual({ score: 0, issues: ['ambiguous'] })
  expect(report[2]).toEqual({ score: 0, issues: ['quiet'] })
  expect(analyze(tracks(s, scene(1, 12))).report[1]).toEqual({ score: 0, issues: ['unrelated'] })
})
