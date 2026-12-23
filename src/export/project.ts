import type { SourceInfo } from '../audio/extract.worker'
import type { Cue } from '../media/timeline'
import { snap } from '../media/edits'

export const editors = ['Premiere Pro', 'DaVinci Resolve', 'Final Cut Pro'] as const
export type Editor = (typeof editors)[number]
export const rates = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60] as const
export function fps(rate: number) {
  return Number.isInteger(rate) ? rate : (Math.round(rate) * 1000) / 1001
}
export function cameraRate(rate?: number) {
  if (!rate || !Number.isFinite(rate)) return
  const whole = Math.round(rate)
  if (whole < 1 || whole > 240) return
  const ntsc = (whole * 1000) / 1001
  return Math.abs(ntsc - rate) < Math.abs(whole - rate) ? Number(ntsc.toFixed(3)) : whole
}
export function defaultRate(info: SourceInfo[]) {
  const first = cameraRate(info.find((i) => i.video)?.video?.fps)
  return rates.find((rate) => rate === first) ?? 30
}

export type Options = {
  editor: Editor
  rate: number
  name: string
  folder: string
  bundle: boolean
}

export function safeName(name: string) {
  return (
    Array.from(name, (c) => (c.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(c) ? '_' : c))
      .join('')
      .trim()
      .replace(/[. ]+$/, '') || 'Syncognito'
  )
}

const key = (name: string) => name.normalize('NFC').toLowerCase()
export function repeatedNames(cues: Cue[]) {
  return new Set(cues.map((c) => key(c.clip.name))).size !== cues.length
}

function uniqueName(name: string, used: Set<string>) {
  const base = safeName(name)
  const dot = base.lastIndexOf('.')
  const stem = dot > 0 ? base.slice(0, dot) : base
  const ext = dot > 0 ? base.slice(dot) : ''
  let next = base
  for (let n = 2; used.has(key(next)); n++) next = `${stem} (${n})${ext}`
  used.add(key(next))
  return next
}

export function folderUrl(folder: string) {
  const path = folder.trim().replaceAll('\\', '/')
  if (!path) return ''
  const drive = /^[A-Za-z]:\//.test(path)
  if (!drive && !path.startsWith('/'))
    throw new Error('Enter an absolute folder path or leave it blank.')
  const parts = path
    .slice(drive ? 3 : 1)
    .split('/')
    .filter(Boolean)
  if (parts.some((p) => p === '.' || p === '..')) throw new Error('Use the full media folder path.')
  return (
    'file://localhost/' +
    (drive ? path.slice(0, 3) : '') +
    parts.map((p) => encodeURIComponent(p) + '/').join('')
  )
}

export function projectFor(cues: Cue[], info: SourceInfo[], options: Options) {
  const { editor, rate, bundle } = options
  const modern = editor === 'Final Cut Pro'
  const folder = bundle ? '' : folderUrl(options.folder)
  const used = new Set<string>()
  const size = info.find((i) => i.video)?.video
  const width = size?.width || 1920,
    height = size?.height || 1080
  // Shift every start by the same amount. Preserve intentional leading
  // space, even if a manual edit moves every track later than zero.
  const shift = -Math.min(0, ...cues.map((c) => c.start))
  const tracks = cues.map((cue, i) => {
    const source = info[i]
    const { video } = source
    const name = cue.clip.name
    const filename = bundle ? uniqueName(name, used) : name
    const duplicate = !bundle && used.has(key(filename))
    used.add(key(filename))
    // Legacy pathurl must be an absolute file URL. Browsers hide the real
    // path, so use a relink target unless a local folder was supplied.
    const root =
      folder || (modern ? (bundle ? './Media/' : './') : 'file://localhost/Syncognito/Media/')
    const url = root + (duplicate ? `take-${i + 1}/` : '') + encodeURIComponent(filename)
    const seconds = snap(cue.start + shift)
    const length =
      video?.duration && Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : snap(cue.end - cue.start)
    const start = Math.round(seconds * fps(rate))
    const frames = Math.max(1, Math.round(length * fps(rate)))
    const nativeRate = cameraRate(video?.fps) ?? rate
    const sourceFrames = Math.max(1, Math.round(length * fps(nativeRate)))
    const precise = modern && !video
    const end = precise ? Math.ceil((seconds + length) * fps(rate)) : start + frames
    if (!Number.isSafeInteger(end) || end > 2147483647)
      throw new Error('Move the tracks closer together to fit the editor timeline.')
    return {
      id: i + 1,
      name,
      filename,
      url,
      source,
      nativeRate,
      sourceFrames,
      start,
      frames,
      end,
      offset: cue.start,
      seconds,
      length,
      edited: cue.edited,
      reference: cue.reference,
      roundingMs: precise ? 0 : (start / fps(rate) - seconds) * 1000,
    }
  })
  return {
    editor,
    modern,
    rate,
    width,
    height,
    shift,
    tracks,
    name: options.name.trim() || 'Syncognito',
    frames: Math.max(...tracks.map((t) => t.end)),
  }
}
export type Project = ReturnType<typeof projectFor>
export type Track = Project['tracks'][number]
