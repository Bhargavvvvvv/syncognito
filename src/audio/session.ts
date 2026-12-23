import { compare, profile, sampleRate, type Match, type Warning, type Failure } from './offset'

export type Track = { id: string; samples: Float32Array }
export type Placement = { seconds: number; via: string | null; score: number }
export type Alignment = Record<string, Placement>
export type Issue = Warning | Failure | 'separate' | 'indirect'
export type Assessment = {
  score: number
  issues: Issue[]
  peer?: string
  hops?: number
  overlap?: number
  checked?: number
  spreadMs?: number
  agreements?: number
  conflicts?: number
}
export type Report = Record<string, Assessment>
type Edge = Match & { to: string }
type Graph = Map<string, Map<string, Edge>>
export const disagrees = (seconds: number) =>
  Math.round(Math.abs(seconds) * sampleRate) > 0.008 * sampleRate
const round = (seconds: number) => Math.round(seconds * sampleRate) / sampleRate

// Prefer the largest connected group. Inside it, favor anchors with many
// strong neighbors, then the longest recording, preserving import order on ties.
function anchorFor(tracks: Track[], graph: Graph) {
  const visited = new Set<string>()
  let largest = new Set<string>()
  for (const { id } of tracks) {
    if (visited.has(id)) continue
    const group = new Set([id])
    for (const node of group) {
      visited.add(node)
      for (const to of graph.get(node)!.keys()) group.add(to)
    }
    if (group.size > largest.size) largest = group
  }
  let best = '',
    support = -1,
    duration = -1
  for (const { id, samples } of tracks) {
    if (!largest.has(id)) continue
    let strong = 0
    for (const edge of graph.get(id)!.values()) if (edge.score >= 0.7) strong++
    if (strong > support || (strong === support && samples.length > duration)) {
      best = id
      support = strong
      duration = samples.length
    }
  }
  return best
}

// Downweight a link when other cameras independently contradict it. A
// single weaker alternate path cannot overrule a strong direct measurement.
function reliability(from: string, edge: Edge, graph: Graph) {
  let agree = 0,
    disagree = 0
  for (const via of graph.get(from)!.values()) {
    const second = graph.get(via.to)!.get(edge.to)
    if (!second) continue
    const support = Math.min(via.score, second.score)
    if (support < 0.6) continue
    if (!disagrees(via.seconds + second.seconds - edge.seconds)) agree++
    else if (support > edge.score + 0.04) disagree += 2
    else if (support >= 0.7) disagree++
  }
  return edge.score * (disagree >= 2 && disagree > agree ? 0.5 : 1)
}

type Path = { seconds: number; rank: number; via: string | null; edge?: Edge; hops: number }

// Highest product of link reliabilities wins. Round only to the 8 kHz grid.
// Scores in the report are computed separately from this route ranking.
function pathsFrom(anchor: string, graph: Graph) {
  const paths = new Map<string, Path>()
  const pending = new Map<string, Path>([[anchor, { seconds: 0, rank: 1, via: null, hops: 0 }]])
  while (pending.size) {
    let id = '',
      rank = -1
    for (const [key, path] of pending) {
      if (path.rank > rank) {
        rank = path.rank
        id = key
      }
    }
    const base = pending.get(id)!
    pending.delete(id)
    paths.set(id, base)
    for (const edge of graph.get(id)!.values()) {
      if (paths.has(edge.to)) continue
      const next = base.rank * reliability(id, edge, graph) * (base.hops ? 0.98 : 1)
      if (next <= (pending.get(edge.to)?.rank ?? 0)) continue
      pending.set(edge.to, {
        seconds: round(base.seconds + edge.seconds),
        rank: next,
        via: id,
        edge,
        hops: base.hops + 1,
      })
    }
  }
  return paths
}

export function analyze(tracks: Track[], preferred?: string, progress?: (id: string) => void) {
  const graph: Graph = new Map()
  const reasons = new Map<string, Failure>()
  const profiles = tracks.map(({ id, samples }) => {
    graph.set(id, new Map())
    const data = profile(samples)
    if (data.quiet) reasons.set(id, 'quiet')
    return data
  })
  if (preferred && !graph.has(preferred)) throw new Error('Choose a readable reference clip.')
  for (let i = 0; i < tracks.length; i++) {
    const a = tracks[i].id
    progress?.(a)
    for (let j = i + 1; j < tracks.length; j++) {
      const b = tracks[j].id
      const pair = compare(profiles[i], profiles[j])
      if (typeof pair === 'string') {
        if (pair === 'ambiguous' || pair === 'sparse') {
          for (const id of [a, b]) if (reasons.get(id) !== 'ambiguous') reasons.set(id, pair)
        }
        continue
      }
      graph.get(a)!.set(b, { ...pair, to: b })
      graph.get(b)!.set(a, { ...pair, to: a, seconds: -pair.seconds })
    }
  }
  const placements: Alignment = {}
  const report: Report = {}
  const anchor = preferred || anchorFor(tracks, graph)
  const paths =
    anchor && graph.get(anchor)?.size ? pathsFrom(anchor, graph) : new Map<string, Path>()
  for (const { id } of tracks) {
    if (paths.has(id)) continue
    const reason = graph.get(id)!.size ? 'separate' : (reasons.get(id) ?? 'unrelated')
    report[id] = { score: 0, issues: [reason] }
  }
  for (const [id, path] of paths) {
    const peers = graph.get(id)!
    const strongest = Array.from(peers.values()).reduce((a, b) => (a.score >= b.score ? a : b))
    const link = path.edge ?? strongest
    const issues: Issue[] = [...link.warnings]
    let agreements = 0,
      conflicts = 0
    for (const edge of peers.values()) {
      const residual = Math.abs(path.seconds + edge.seconds - paths.get(edge.to)!.seconds)
      if (!disagrees(residual)) agreements++
      else if (edge.score >= 0.55) conflicts++
    }
    let score = link.score
    if (path.hops > 1) {
      // A child cannot be more trustworthy than its weakest upstream link.
      score = Math.min(score, placements[path.via!].score) * 0.98
      if (score < 0.7 || path.hops >= 3) issues.push('indirect')
    }
    if (conflicts) {
      issues.push('conflict')
      score = Math.min(score, 0.59)
    }
    if (score < 0.7 && !issues.length) issues.push('weak')
    placements[id] = { seconds: path.seconds, via: path.via, score }
    report[id] = {
      score: Math.round(score * 100),
      issues,
      peer: path.via ?? strongest.to,
      hops: path.hops,
      overlap: link.overlap,
      checked: link.checked,
      spreadMs: link.spreadMs,
      agreements,
      conflicts,
    }
  }
  return { placements, report }
}

export function align(
  tracks: Track[],
  preferred?: string,
  progress?: (id: string) => void,
): Alignment {
  return analyze(tracks, preferred, progress).placements
}
