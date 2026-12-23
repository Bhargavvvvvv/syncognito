import type { Cue } from '../media/timeline'
import { pcmWav } from '../media/pcm'
import { safeName, type Project } from './project'
import { timelineXml } from './xml'

export function mediaBytes(cues: Cue[]) {
  return cues.reduce(
    (total, { clip: { source } }) =>
      total + (source instanceof File ? source.size : 44 + 2 * source.length),
    0,
  )
}

export function timelineFile(project: Project) {
  const name = safeName(project.name) + (project.modern ? '.fcpxml' : '.xml')
  return new File([timelineXml(project)], name, { type: 'application/xml' })
}

export async function packageFiles(
  project: Project,
  cues: Cue[],
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const { Zip, ZipPassThrough } = await import('fflate')
  const parts: Blob[] = []
  const total = mediaBytes(cues)
  let written = 0
  // File data is already compressed for many camera codecs. Store unchanged
  // bytes and let the browser back the archive with Blobs as it grows.
  const zip = new Zip((error, data) => {
    if (error) throw error
    parts.push(new Blob([data as Uint8Array<ArrayBuffer>]))
  })
  async function add(name: string, blob: Blob, media = false) {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    for (let i = 0; i < blob.size; i += 1024 ** 2) {
      signal.throwIfAborted()
      const block = await blob.slice(i, i + 1024 ** 2).arrayBuffer()
      entry.push(new Uint8Array(block))
      if (media) {
        written += block.byteLength
        progress(Math.floor((100 * written) / total))
      }
    }
    entry.push(new Uint8Array(), true)
  }
  const file = timelineFile(project)
  const offsets = {
    name: project.name,
    editor: project.editor,
    frameRate: project.rate,
    timelineShiftSeconds: project.shift,
    clips: project.tracks.map((t) => ({
      source: t.name,
      media: 'Media/' + t.filename,
      reference: t.reference,
      manuallyEdited: t.edited,
      offsetSeconds: t.offset,
      timelineSeconds: t.seconds,
      durationSeconds: t.length,
      roundingMs: t.roundingMs,
    })),
  }
  await add(file.name, file)
  await add('offsets.json', new Blob([JSON.stringify(offsets, null, 2)]))
  for (const [i, { clip }] of cues.entries()) {
    const media = clip.source instanceof File ? clip.source : pcmWav(clip.source)
    await add('Media/' + project.tracks[i].filename, media, true)
  }
  zip.end()
  return new File(parts, safeName(project.name) + '.zip', { type: 'application/zip' })
}

export function download(file: File) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
