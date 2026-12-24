import { bufferMiB, type Clip } from './clips'
import { sampleRate } from './offset'
import { PeakEnvelope } from './peaks'
import { pcmWav } from '../media/pcm'
import type { Task, Event, Extraction } from './extract.worker'

type Result = Extraction | { file: Blob } | { error: string }

export function createExtractor() {
  return new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' })
}

// A worker handles one request at a time. The owner terminates it on cancellation.
export async function extract(
  worker: Worker,
  source: Clip['source'],
  duration: number | undefined,
  download: boolean,
  onProgress: (value: number) => void,
): Promise<Result> {
  if (!(source instanceof File)) {
    if (download) return { file: pcmWav(source) }
    const envelope = new PeakEnvelope()
    envelope.add(source, 1)
    return { peaks: envelope.finish(), seconds: source.length / sampleRate }
  }
  const result = await new Promise<Result>((resolve) => {
    worker.onmessage = ({ data }: MessageEvent<Event>) => {
      if ('progress' in data) onProgress(data.progress)
      else if (!('info' in data)) resolve(data)
    }
    worker.onerror = () => resolve({ error: 'unsupported' })
    worker.postMessage({ file: source, duration, download } satisfies Task)
  })
  if (!('error' in result)) return result
  if (result.error === 'silent') return { error: 'No audio track' }
  if (result.error === 'too-large') return { error: 'Exceeds WAV size limit' }

  // Some browsers support more codecs in Web Audio than in WebCodecs. Only
  // use whole-file decoding for small inputs; never load a large video into RAM.
  // WebKit can report no duration for decodable Ogg audio. Only try a
  // small file in that case, and check its actual duration before copying.
  const small = duration
    ? duration <= 60 && source.size <= bufferMiB * 1024 ** 2
    : source.size <= 2 * 1024 ** 2
  if (small) {
    try {
      const context = new OfflineAudioContext(1, 1, 48000)
      const audio = await context.decodeAudioData(await source.arrayBuffer())
      const channels = audio.numberOfChannels
      if (!duration && audio.duration > 60) return { error: 'Cannot read audio. Try WAV.' }
      const frames = Math.min(
        audio.length,
        Math.round((duration ?? audio.duration) * audio.sampleRate),
      )
      const samples = new Float32Array(frames * channels)
      for (let c = 0; c < channels; c++) {
        const plane = audio.getChannelData(c)
        for (let i = 0; i < frames; i++) samples[i * channels + c] = plane[i]
      }
      if (download) return { file: pcmWav(samples, audio.sampleRate, channels) }
      const envelope = new PeakEnvelope()
      envelope.add(samples, channels)
      return {
        peaks: envelope.finish(frames),
        seconds: audio.duration,
      }
    } catch {
      /* Report the failure for this clip without interrupting the queue. */
    }
  }
  return { error: 'Cannot read audio. Try WAV.' }
}
