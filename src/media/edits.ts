import { sampleRate } from '../audio/offset'

// Store absolute starts separately from the matcher's immutable estimates.
// A missing key follows automatic sync. Zero is a valid manual placement.
export type Starts = Record<string, number>
export type Edit =
  { type: 'place'; id: string; seconds?: number } | { type: 'undo' | 'redo' | 'reset' | 'clear' }

export type History = { past: Starts[]; current: Starts; future: Starts[] }
export const initialHistory: History = { past: [], current: {}, future: [] }

export function snap(seconds: number) {
  return Math.round(seconds * sampleRate) / sampleRate
}

export function editHistory(state: History, edit: Edit): History {
  const { past, current, future } = state
  switch (edit.type) {
    case 'clear':
      return initialHistory
    case 'undo':
      return past.length
        ? { past: past.slice(0, -1), current: past[past.length - 1], future: [current, ...future] }
        : state
    case 'redo':
      return future.length
        ? { past: [...past, current], current: future[0], future: future.slice(1) }
        : state
    case 'reset':
      if (!Object.keys(current).length) return state
      return { past: [...past.slice(-99), current], current: {}, future: [] }
    case 'place': {
      const next = { ...current }
      if (edit.seconds === undefined) delete next[edit.id]
      else {
        if (!Number.isSafeInteger(Math.round(edit.seconds * sampleRate))) return state
        next[edit.id] = snap(edit.seconds)
      }
      if (next[edit.id] === current[edit.id]) return state
      return { past: [...past.slice(-99), current], current: next, future: [] }
    }
  }
}
