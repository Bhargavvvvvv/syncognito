import { useEffect, useRef, useState } from 'react'
import { type Clip, maxMiB, maxSeconds, streamClip } from '../audio/clips'
import { minSeconds, sampleRate } from '../audio/offset'
import { createExtractor, extract } from '../audio/extract'

export type MediaInfo = {
  video: boolean
  duration?: number
  dimensions?: string
  thumbnail?: string
  audio?: boolean
  failed?: boolean
  peaks?: Float32Array
  pcm?: Float32Array
  progress?: number
  extractionError?: string
}

export function videoFile(source: Clip['source']) {
  return (
    source instanceof File &&
    (source.type.startsWith('video/') ||
      (!source.type && /\.(webm|mov|mp4|m4v|mkv)$/i.test(source.name)))
  )
}

export function syncWarning(source: Clip['source'], info?: MediaInfo) {
  if (info?.audio === false) return 'No audio track'
  if (source instanceof File && source.size > maxMiB * 1024 ** 2) return 'Over 1 GiB'
  if (info?.duration != null && (info.duration < minSeconds || info.duration > maxSeconds))
    return 'Outside 3 s–10 min'
  return ''
}

// Estimate retained audio for the editor, which can load even unplaced tracks.
// Long clips keep a mono cache plus a playback copy. Short clips decode at
// device quality, estimated here as 48 kHz stereo. Video memory varies separately.
export function playbackMiB(clips: Clip[], metadata: Record<string, MediaInfo>) {
  let samples = 0
  for (const { id, source } of clips) {
    const info = metadata[id]
    if (!info?.duration || syncWarning(source, info)) continue
    const mono = !(source instanceof File) || info.pcm || streamClip(source, info.duration)
    samples += info.duration * (mono ? 2 * sampleRate : 2 * 48000)
  }
  return (samples * Float32Array.BYTES_PER_ELEMENT) / 1024 ** 2
}

export function describe(info?: MediaInfo, includeAudio = true) {
  if (!info) return ''
  return [
    info.dimensions ?? (info.video ? 'Video' : 'Audio'),
    info.duration != null ? info.duration.toFixed(2) + ' s' : '',
    includeAudio && info.video && info.audio != null
      ? info.audio
        ? 'With audio'
        : 'No audio track'
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

// Capture one small still, then immediately release the decoder and blob URL.
function inspect(file: File, signal: AbortSignal): Promise<MediaInfo> {
  return new Promise((resolve) => {
    const media = document.createElement('video')
    const url = URL.createObjectURL(file)
    const info: MediaInfo = { video: videoFile(file) }
    const timeout = setTimeout(() => finish(), 7000)
    const abort = () => finish()
    function finish() {
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      media.onloadedmetadata = media.onerror = media.onseeked = null
      media.removeAttribute('src')
      media.load()
      URL.revokeObjectURL(url)
      resolve(info)
    }
    signal.addEventListener('abort', abort, { once: true })
    media.muted = true
    media.playsInline = true
    media.preload = 'metadata'
    media.onloadedmetadata = () => {
      if (Number.isFinite(media.duration) && media.duration > 0) info.duration = media.duration
      info.video = media.videoWidth > 0
      if (!info.video) {
        finish()
        return
      }
      info.dimensions = media.videoWidth + '×' + media.videoHeight
      media.preload = 'auto'
      // Wait for a decoded frame beyond the often-blank opening frame.
      media.currentTime = Math.min(0.25, (info.duration ?? 1) / 2)
    }
    media.onseeked = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 160
        canvas.height = 90
        const scale = Math.max(canvas.width / media.videoWidth, canvas.height / media.videoHeight)
        const w = media.videoWidth * scale,
          h = media.videoHeight * scale
        canvas
          .getContext('2d')
          ?.drawImage(media, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
        info.thumbnail = canvas.toDataURL('image/jpeg', 0.78)
      } catch {
        // A missing thumbnail shouldn't prevent playback.
      } finally {
        finish()
      }
    }
    media.onerror = () => {
      info.failed = true
      finish()
    }
    media.src = url
  })
}

export function useMediaInfo(clips: Clip[]) {
  const [details, setDetails] = useState<Record<string, MediaInfo>>({})
  // Sync may begin before inspection finishes. Wait for the same worker
  // instead of reading large camera files twice.
  const pending = useRef(new Map<string, Promise<MediaInfo | undefined>>())
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const ids = new Set(clips.map((c) => c.id))
    setDetails((old) => Object.fromEntries(Object.entries(old).filter(([id]) => ids.has(id))))
    if (!clips.length) return
    const worker = createExtractor()
    const finish = new Map<string, (info?: MediaInfo) => void>()
    for (const { id } of clips) {
      if (details[id]?.peaks || details[id]?.extractionError) continue
      pending.current.set(id, new Promise((resolve) => finish.set(id, resolve)))
    }
    async function read() {
      for (const { id, source } of clips) {
        if (details[id]?.peaks || details[id]?.extractionError) continue
        const update = (info: MediaInfo) => {
          if (signal.aborted) return
          if (info.peaks || info.extractionError || syncWarning(source, info))
            finish.get(id)?.(info)
          setDetails((old) => ({ ...old, [id]: info }))
        }
        const info =
          details[id] ??
          (source instanceof File
            ? await inspect(source, signal)
            : { video: false, duration: source.length / sampleRate, audio: true })
        if (signal.aborted) return
        update({ ...info, progress: 0 })
        const result = await extract(worker, source, info.duration, false, (progress) =>
          update({ ...info, progress }),
        )
        if (signal.aborted) return
        if ('peaks' in result) {
          update({
            ...info,
            audio: true,
            duration: info.duration ?? result.seconds,
            peaks: result.peaks,
            pcm: result.pcm,
            progress: undefined,
          })
        } else if ('error' in result) {
          update({
            ...info,
            extractionError: result.error,
            audio: result.error === 'No audio track' ? false : undefined,
            progress: undefined,
          })
        }
      }
      worker.terminate()
    }
    void read()
    return () => {
      controller.abort()
      finish.forEach((resolve) => resolve())
      pending.current.clear()
      worker.terminate()
    }
  }, [clips])
  return { metadata: details, ready: (id: string) => pending.current.get(id) ?? details[id] }
}
