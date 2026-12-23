// Inputs are mono PCM at 8 kHz. A positive offset places B after A.
export const sampleRate = 8000
const hop = sampleRate / 100 // 10 ms
export const minSeconds = 3

function envelope(samples: Float32Array) {
  const levels = new Float32Array(Math.floor(samples.length / hop))
  for (let frame = 0; frame < levels.length; frame++) {
    let power = 0
    for (let i = frame * hop; i < (frame + 1) * hop; i++) {
      power += samples[i] ** 2
    }
    levels[frame] = Math.sqrt(power / hop)
  }
  return levels
}

// Compare only the shared interval. Center and normalise it independently
// for each lag so changes in microphone gain and DC level don't shift the peak.
function correlation(a: Float32Array, b: Float32Array, lag: number) {
  const startA = Math.max(0, lag)
  const startB = Math.max(0, -lag)
  const n = Math.min(a.length - startA, b.length - startB)
  let sumA = 0,
    sumB = 0,
    aa = 0,
    bb = 0,
    ab = 0
  for (let i = 0; i < n; i++) {
    const x = a[startA + i]
    const y = b[startB + i]
    sumA += x
    sumB += y
    aa += x * x
    bb += y * y
    ab += x * y
  }
  const varianceA = aa - (sumA * sumA) / n
  const varianceB = bb - (sumB * sumB) / n
  if (varianceA < n * 1e-10 || varianceB < n * 1e-10) return 0
  return (ab - (sumA * sumB) / n) / Math.sqrt(varianceA * varianceB)
}

export function estimateOffset(a: Float32Array, b: Float32Array) {
  const shorter = Math.min(a.length, b.length)
  if (shorter < minSeconds * sampleRate) {
    throw new RangeError('Each clip needs at least 3 seconds of audio.')
  }
  const required = Math.max(minSeconds * sampleRate, Math.ceil(shorter / 3))
  const first = required - b.length
  const last = a.length - required
  const levelsA = envelope(a)
  const levelsB = envelope(b)
  const peaks = []
  for (let i = Math.ceil(first / hop); i <= Math.floor(last / hop); i++) {
    peaks.push({ lag: i * hop, score: correlation(levelsA, levelsB, i) })
  }
  peaks.sort((x, y) => y.score - x.score)
  const best = peaks[0]
  const rival = peaks.find((p) => Math.abs(p.lag - best.lag) > 10 * hop)
  // Conservative prototype thresholds. Repeated rhythms can yield several
  // equally good placements, so don't invent an offset in that case.
  if (best.score < 0.45 || (rival && best.score - rival.score < 0.06)) return null

  // Refine the coarse peak at sample resolution, allowing inverted polarity.
  let score = 0,
    offset = 0
  const start = Math.max(first, best.lag - 2 * hop)
  const end = Math.min(last, best.lag + 2 * hop)
  for (let lag = start; lag <= end; lag++) {
    const value = Math.abs(correlation(a, b, lag))
    if (value > score) {
      score = value
      offset = lag
    }
  }
  if (score < 0.18) return null
  return { seconds: offset / sampleRate, score }
}
