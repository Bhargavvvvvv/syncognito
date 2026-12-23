import { useEffect, useState } from 'react'
import { type Clip, maxMiB, maxSeconds } from '../audio/clips'
import { minSeconds, sampleRate } from '../audio/offset'

export type MediaInfo = {
  video: boolean
  duration?: number
  dimensions?: string
  thumbnail?: string
  audio?: boolean
  failed?: boolean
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
  if (source instanceof File && source.size > maxMiB * 1024 ** 2) return 'Over 32 MiB'
  if (info?.duration != null && (info.duration < minSeconds || info.duration > maxSeconds))
    return 'Outside 3–30 s'
  return ''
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
      if (Number.isFinite(media.duration)) info.duration = media.duration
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

async function probe(source: Clip['source'], signal: AbortSignal): Promise<MediaInfo> {
  if (!(source instanceof File))
    return { video: false, duration: source.length / sampleRate, audio: true }
  const info = await inspect(source, signal)
  if (info.video && !info.failed && !signal.aborted) {
    try {
      const { hasAudio } = await import('./videoTracks')
      info.audio = await hasAudio(source, signal)
    } catch {
      // An unknown container can still be playable by the browser.
    }
  }
  return info
}

export function useMediaInfo(clips: Clip[]) {
  const [details, setDetails] = useState<Record<string, MediaInfo>>({})
  useEffect(() => {
    // Start a new queue only when the file list changes, not after every measurement.
    const controller = new AbortController()
    const { signal } = controller
    const ids = new Set(clips.map((c) => c.id))
    setDetails((old) => Object.fromEntries(Object.entries(old).filter(([id]) => ids.has(id))))
    async function read() {
      for (const { id, source } of clips) {
        if (details[id]) continue
        const info = await probe(source, signal)
        if (signal.aborted) return
        setDetails((old) => ({ ...old, [id]: info }))
      }
    }
    void read()
    return () => controller.abort()
  }, [clips])
  return details
}
