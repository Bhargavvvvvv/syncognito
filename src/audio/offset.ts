import { lagProducts } from './correlation'

// Inputs are mono PCM at 8 kHz. A positive offset places B after A.
export const sampleRate = 8000
export const minSeconds = 3
const hop = sampleRate / 100
const windows = 5
const block = 12 * hop
const radius = 5 * hop

export type Failure = 'quiet' | 'ambiguous' | 'unrelated' | 'sparse'
export type Warning = 'drift' | 'limited' | 'weak' | 'conflict'
export type Match = {
  seconds: number
  score: number
  overlap: number
  checked: number
  spreadMs: number
  warnings: Warning[]
}

// Cache the envelope and its running sums once per recording. A pair then
// needs only the cross product for each candidate lag.
export function profile(samples: Float32Array) {
  const levels = new Float32Array(Math.floor(samples.length / hop))
  const sums = new Float64Array(levels.length + 1)
  const squares = new Float64Array(levels.length + 1)
  for (let frame = 0; frame < levels.length; frame++) {
    let power = 0
    for (let i = frame * hop; i < (frame + 1) * hop; i++) power += samples[i] ** 2
    levels[frame] = Math.sqrt(power / hop)
    sums[frame + 1] = sums[frame] + levels[frame]
    squares[frame + 1] = squares[frame] + levels[frame] ** 2
  }
  return { samples, levels, sums, squares, quiet: squares[levels.length] < 1e-10 * levels.length }
}
type Profile = ReturnType<typeof profile>

function correlation(a: Profile, b: Profile, lag: number, dot: number) {
  const x = Math.max(0, lag),
    y = Math.max(0, -lag)
  const n = Math.min(a.levels.length - x, b.levels.length - y)
  const sx = a.sums[x + n] - a.sums[x],
    sy = b.sums[y + n] - b.sums[y]
  const vx = a.squares[x + n] - a.squares[x] - (sx * sx) / n
  const vy = b.squares[y + n] - b.squares[y] - (sy * sy) / n
  if (vx < 1e-10 * n || vy < 1e-10 * n) return 0
  return (dot - (sx * sy) / n) / Math.sqrt(vx * vy)
}

// Pick a passage with energy in both tracks so swapping the recordings
// tests the same sound. Ignore sections dominated by one-sided dropouts.
function localPeak(a: Profile, b: Profile, lag: number, from: number, to: number) {
  let loudest = 0,
    x = from
  let sharedFrames = 0,
    audibleFrames = 0
  for (let i = from; i + hop <= to; i += hop) {
    const frame = Math.floor(i / hop)
    const other = frame - lag / hop
    const leftActive = a.levels[frame] > 1e-5
    const rightActive = b.levels[other] > 1e-5
    if (leftActive || rightActive) audibleFrames++
    if (leftActive && rightActive) sharedFrames++
    if (i + block > to) continue
    const powerA = a.squares[frame + block / hop] - a.squares[frame]
    const powerB = b.squares[other + block / hop] - b.squares[other]
    const shared = powerA * powerB
    if (shared > loudest) {
      loudest = shared
      x = i
    }
  }
  if (loudest < 1e-18 || sharedFrames * 2 < audibleFrames) return null
  const y = x - lag
  const left = a.samples,
    right = b.samples
  // Use a strided scan for speed, then verify the peak at full resolution.
  // Normalizing each block tolerates changes in gain and reversed polarity.
  function strength(shift: number, step: number) {
    let sx = 0,
      sy = 0,
      xx = 0,
      yy = 0,
      xy = 0
    for (let i = 0; i < block; i += step) {
      const u = left[x + i],
        v = right[y + i - shift]
      sx += u
      sy += v
      xx += u * u
      yy += v * v
      xy += u * v
    }
    const n = block / step
    const variance = (xx - (sx * sx) / n) * (yy - (sy * sy) / n)
    return variance > 1e-16 ? Math.min(1, Math.abs(xy - (sx * sy) / n) / Math.sqrt(variance)) : 0
  }
  let best = strength(0, 1),
    shift = 0
  if (best < 0.999) {
    best = 0
    for (let d = -radius; d <= radius; d++) {
      const score = strength(d, 4)
      if (score > best) {
        best = score
        shift = d
      }
    }
    best = strength(shift, 1)
  }
  return best >= 0.26 ? { offset: lag + shift, strength: best } : null
}

export function compare(a: Profile, b: Profile): Match | Failure {
  const shorter = Math.min(a.samples.length, b.samples.length)
  if (shorter < minSeconds * sampleRate)
    throw new RangeError('Each clip needs at least 3 seconds of audio.')
  if (a.quiet || b.quiet) return 'quiet'
  const required = Math.max(minSeconds * sampleRate, Math.ceil(shorter / 3))
  const first = required - b.samples.length,
    last = a.samples.length - required
  const low = Math.ceil(first / hop),
    high = Math.floor(last / hop)
  let peak = 0,
    lag = 0
  const product = lagProducts(a.levels, b.levels)
  const scores = new Float32Array(high - low + 1)
  for (let i = low; i <= high; i++) {
    const value = correlation(a, b, i, product(i))
    scores[i - low] = value
    if (value > peak) {
      peak = value
      lag = i * hop
    }
  }
  if (peak < 0.38) return 'unrelated'
  let rival = 0
  for (let i = low; i <= high; i++) {
    if (Math.abs(i * hop - lag) > 10 * hop) rival = Math.max(rival, scores[i - low])
  }
  const margin = peak - rival
  if (margin < 0.06) return 'ambiguous'

  const start = Math.max(0, lag) + radius
  const stop = Math.min(a.samples.length, b.samples.length + lag) - radius
  const hits = []
  for (let i = 0; i < windows; i++) {
    const lo = start + Math.floor(((stop - start) * i) / windows)
    const hi = start + Math.floor(((stop - start) * (i + 1)) / windows)
    const hit = localPeak(a, b, lag, lo, hi)
    if (hit) hits.push(hit)
  }
  if (hits.length < 2) return 'sparse'
  hits.sort((x, y) => x.offset - y.offset)
  const mid = Math.floor(hits.length / 2)
  const offset = Math.round((hits[mid].offset + hits[Math.floor((hits.length - 1) / 2)].offset) / 2)
  if (offset < first || offset > last) return 'unrelated'
  const spreadMs = ((hits[hits.length - 1].offset - hits[0].offset) * 1000) / sampleRate
  const overlap =
    (Math.min(a.samples.length, b.samples.length + offset) - Math.max(0, offset)) / sampleRate
  const waveform = hits.reduce((sum, h) => sum + h.strength, 0) / hits.length
  // Evidence index, not a calibrated probability. Keep risk flags visible
  // even when a strong peak masks a changing delay or sparse confirmation.
  const warnings: Warning[] = []
  let score =
    0.45 * waveform +
    0.2 * Math.min(1, peak) +
    (0.2 * hits.length) / windows +
    0.15 * Math.min(1, margin / 0.4)
  if (spreadMs > 6) {
    warnings.push('drift')
    score = Math.min(score, 0.54)
  }
  if (hits.length < 4 || overlap < 3.5) {
    warnings.push('limited')
    score = Math.min(score, 0.69)
  }
  if (margin < 0.12 || waveform < 0.52 || peak < 0.5) {
    warnings.push('weak')
    score = Math.min(score, 0.64)
  }
  return { seconds: offset / sampleRate, score, overlap, checked: hits.length, spreadMs, warnings }
}

export function estimateOffset(a: Float32Array, b: Float32Array) {
  const result = compare(profile(a), profile(b))
  return typeof result === 'string' ? null : result
}
