import { createExtractor } from '../audio/extract'
import type { Event, SourceInfo, Task } from '../audio/extract.worker'
import { sampleRate } from '../audio/offset'
import { videoFile, type MediaInfo } from '../media/metadata'
import type { Cue } from '../media/timeline'

// Export can start while the waveform queue is still running. Inspect sources
// independently so a mixed batch never inherits one camera's format for all.
export async function inspectSources(
  cues: Cue[],
  metadata: Record<string, MediaInfo>,
  signal: AbortSignal,
) {
  const worker = createExtractor()
  const sources: SourceInfo[] = []
  try {
    for (const { clip } of cues) {
      signal.throwIfAborted()
      const file = clip.source
      if (!(file instanceof File)) {
        sources.push({ channels: 1, sampleRate })
        continue
      }
      const data = await new Promise<SourceInfo | undefined>((resolve, reject) => {
        const finish = (info?: SourceInfo) => {
          clearTimeout(timeout)
          signal.removeEventListener('abort', cancel)
          resolve(info)
        }
        const cancel = () => finish()
        const timeout = setTimeout(() => {
          reject(new Error('Media probe timed out'))
          cancel()
        }, 10000)
        signal.addEventListener('abort', cancel, { once: true })
        worker.onmessage = ({ data }: MessageEvent<Event>) =>
          finish('info' in data ? data.info : undefined)
        worker.onerror = cancel
        worker.postMessage({ file, download: false, probe: true } satisfies Task)
      })
      signal.throwIfAborted()
      const info = metadata[clip.id]
      const [width, height] = info?.dimensions?.split('×').map(Number) ?? [1920, 1080]
      sources.push(
        data ?? {
          channels: 1,
          video: (info?.video ?? videoFile(file)) ? { width, height } : undefined,
        },
      )
    }
    return sources
  } finally {
    worker.terminate()
  }
}
