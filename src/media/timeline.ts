import type { Clip } from '../audio/clips'
import type { Alignment } from '../audio/session'
import type { Analysis } from '../useSession'

export type Cue = {
  clip: Clip
  index: number
  start: number
  end: number
  reference: boolean
}

export function timeline(
  clips: Clip[],
  analysis: Record<string, Analysis>,
  result: Alignment | null,
) {
  const cues: Cue[] = []
  let first = 0,
    last = 0
  clips.forEach((clip, index) => {
    const placement = result?.[clip.id]
    const data = analysis[clip.id]
    if (!placement || !data || 'error' in data) return
    const start = placement.seconds
    const end = start + data.duration
    cues.push({ clip, index, start, end, reference: placement.via === null })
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
