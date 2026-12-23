import type { Clip } from '../audio/clips'
import type { Alignment } from '../audio/session'
import { snap, type Starts } from './edits'
import type { Analysis } from '../useSession'

export type Cue = {
  clip: Clip
  index: number
  start: number
  end: number
  reference: boolean
  automatic?: number
  pcm?: Float32Array
  edited: boolean
  unplaced: boolean
}

export function timeline(
  clips: Clip[],
  analysis: Record<string, Analysis>,
  result: Alignment | null,
  starts: Starts = {},
  includeUnplaced: boolean | Set<string> = false,
) {
  const cues: Cue[] = []
  let first = 0,
    last = 0
  clips.forEach((clip, index) => {
    const placement = result?.[clip.id]
    const data = analysis[clip.id]
    const edited = starts[clip.id] !== undefined
    const unplaced = !placement && !edited
    if (!result || !data || 'error' in data) return
    // Keep the open player's channels stable, including a manual track
    // that returns to the unplaced state after a reset.
    if (
      includeUnplaced instanceof Set ? !includeUnplaced.has(clip.id) : unplaced && !includeUnplaced
    )
      return
    const start = starts[clip.id] ?? placement?.seconds ?? 0
    const end = snap(start + data.duration)
    cues.push({
      clip,
      index,
      start,
      end,
      reference: placement?.via === null,
      automatic: placement?.seconds,
      pcm: data.pcm,
      edited,
      unplaced,
    })
    first = Math.min(first, start)
    last = Math.max(last, end)
  })
  return { cues, first, last, span: last - first }
}

export type Timeline = ReturnType<typeof timeline>

// Timeline seconds are relative to the reference, so the first can be negative.
export function atTime({ start, end }: Cue, time: number) {
  return {
    active: time >= start && time < end,
    offset: Math.max(0, Math.min(time, end) - start),
    delay: Math.max(0, start - time),
    remaining: Math.max(0, end - Math.max(start, time)),
  }
}
