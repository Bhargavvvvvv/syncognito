import { estimateOffset, sampleRate } from './offset'

export type Track = { id: string; samples: Float32Array }
export type Placement = { seconds: number; via: string | null; score: number }
export type Alignment = Record<string, Placement>

export function waveform(samples: Float32Array, bins = 240) {
  const peaks = Array<number>(bins).fill(0)
  let max = 0
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor((i * bins) / samples.length)
    peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]))
    max = Math.max(max, peaks[bin])
  }
  return peaks.map((value) => (max ? value / max : 0))
}

// Compare against the reference first. Only misses need to be tried against
// the newly placed clips. Offsets compose along the path back to the reference.
export function align(
  tracks: Track[],
  preferred?: string,
  progress?: (id: string) => void,
): Alignment {
  const pending = new Map(tracks.map((track) => [track.id, track]))
  const placed: Alignment = {}
  const ordered = [...tracks].sort((a, b) => b.samples.length - a.samples.length)
  if (preferred && !pending.has(preferred)) throw new Error('Choose a readable reference clip.')
  for (const candidate of ordered) {
    const anchor = (preferred && pending.get(preferred)) || candidate
    if (!pending.has(anchor.id)) continue
    pending.delete(anchor.id)
    placed[anchor.id] = { seconds: 0, via: null, score: 1 }
    const queue = [anchor]
    for (const base of queue) {
      for (const [id, clip] of pending) {
        progress?.(id)
        const match = estimateOffset(base.samples, clip.samples)
        if (!match) continue
        const seconds =
          Math.round((placed[base.id].seconds + match.seconds) * sampleRate) / sampleRate
        placed[id] = { seconds, via: base.id, score: match.score }
        pending.delete(id)
        queue.push(clip)
      }
    }
    if (queue.length > 1) return placed
    delete placed[anchor.id]
    if (preferred) break
    // An isolated longest clip should not block the rest of the session.
  }
  return {}
}
