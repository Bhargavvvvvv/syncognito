import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { analyze, type Track } from '../src/audio/session'
import { sampleRate } from '../src/audio/offset'
import { scene } from '../src/audio/samples'
import { maxSeconds } from '../src/audio/clips'

type Take = Track & { expected: number | null }
type Input = { file: string; expected: number | null }

function recorded(path: string): Take[] {
  const entries: Input[] = JSON.parse(readFileSync(path, 'utf8'))
  if (!Array.isArray(entries) || entries.length < 2 || entries[0]?.expected !== 0)
    throw new Error('Provide at least two recordings with the reference first at 0 seconds.')
  return entries.map(({ file, expected }, i) => {
    if (typeof file !== 'string' || (expected !== null && !Number.isFinite(expected)))
      throw new Error(
        'Provide a local file and expected offset in seconds, or null for a negative control.',
      )
    const input = realpathSync(resolve(dirname(path), file))
    const bytes = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-nostdin',
        '-protocol_whitelist',
        'file,pipe',
        '-i',
        input,
        '-map',
        '0:a:0',
        '-vn',
        '-t',
        String(maxSeconds + 1),
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        'f32le',
        'pipe:1',
      ],
      { maxBuffer: (maxSeconds + 2) * sampleRate * 4 },
    )
    const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
    if (samples.length > maxSeconds * sampleRate)
      throw new Error('Recording exceeds sync duration limit.')
    return { id: String(i), samples, expected }
  })
}

function generated(count: number, seconds: number): Take[] {
  const shared = scene(17, seconds + count)
  return Array.from({ length: count }, (_, i) => {
    const start = i * 4179
    const noise = scene(100 + i, seconds)
    const samples = shared.slice(start, start + noise.length)
    for (let n = 0; n < samples.length; n++) samples[n] = 0.7 * samples[n] + 0.12 * noise[n]
    return { id: String(i), samples, expected: start / sampleRate }
  })
}

function benchmark(name: string, tracks: Take[]) {
  const ms = []
  const run = () => analyze(tracks, tracks[0].id)
  run() // Warm up the JS engine. Each run builds new profiles.
  let result
  for (let i = 0; i < 5; i++) {
    const start = performance.now()
    result = run()
    ms.push(performance.now() - start)
  }
  const { placements, report } = result!
  const errors: number[] = []
  let missing = 0,
    falseMatches = 0,
    controls = 0
  const rows = tracks.slice(1).map(({ id, expected }) => {
    const measured = placements[id]?.seconds ?? null
    let errorMs = null
    if (expected === null) {
      controls++
      if (measured !== null) falseMatches++
    } else if (measured === null) missing++
    else {
      errorMs = Number(((measured - expected) * 1000).toFixed(4))
      errors.push(Math.abs(errorMs))
    }
    return {
      id,
      expected,
      measured,
      errorMs,
      confidence: report[id].score,
      flags: report[id].issues.join(', '),
    }
  })
  errors.sort((a, b) => a - b)
  const mean = errors.length
    ? Number((errors.reduce((a, b) => a + b) / errors.length).toFixed(4))
    : null
  console.log(name)
  console.table(rows)
  console.log({
    clips: tracks.length,
    comparisons: (tracks.length * (tracks.length - 1)) / 2,
    medianMatchMs: Number(ms.sort((a, b) => a - b)[2].toFixed(2)),
    measured: errors.length,
    missing,
    controls,
    falseMatches,
    meanAbsoluteMs: mean,
    p95AbsoluteMs: errors[Math.ceil(0.95 * errors.length) - 1] ?? null,
    maxAbsoluteMs: errors.at(-1) ?? null,
    withinOneFrameAt30fps: errors.filter((e) => e <= 1000 / 30).length,
  })
  if (missing || falseMatches || errors.some((e) => e > 1000 / 30)) process.exitCode = 1
}

if (process.argv[2]) benchmark('Local recordings', recorded(process.argv[2]))
else {
  for (const [count, seconds] of [
    [12, 30],
    [8, 120],
    [6, 270],
  ])
    benchmark('Generated · ' + seconds + ' seconds each', generated(count, seconds))
  const controls = generated(3, 30)
  controls.push(
    { id: '3', samples: scene(300, 30), expected: null },
    { id: '4', samples: new Float32Array(30 * sampleRate), expected: null },
  )
  benchmark('Generated · unrelated and silent controls', controls)
}
