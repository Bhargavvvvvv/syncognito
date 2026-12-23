import {
  Input,
  BlobSource,
  MP4,
  QTFF,
  WEBM,
  MATROSKA,
  OGG,
  MP3,
  WAVE,
  FLAC,
  ADTS,
  MPEG_TS,
  AudioSampleSink,
} from 'mediabunny'
import { maxSeconds, maxMiB, streamClip } from './clips'
import { SyncPcm } from './stream'
import { PeakEnvelope } from './peaks'
import { wavFile } from '../media/pcm'

export type Task = { file: File; duration?: number; download: boolean; probe?: boolean }
export type SourceInfo = {
  channels: number
  sampleRate?: number
  video?: { width: number; height: number; fps?: number; duration?: number }
}
export type Extraction = { peaks: Float32Array; seconds: number; pcm?: Float32Array }
export type Event =
  | { progress: number }
  | { info: SourceInfo }
  | Extraction
  | { file: Blob }
  | { error: 'silent' | 'unsupported' | 'too-large' }

function send(message: Event) {
  const pcm = 'pcm' in message ? message.pcm : undefined
  self.postMessage(message, { transfer: pcm?.buffer instanceof ArrayBuffer ? [pcm.buffer] : [] })
}
async function run({ file, duration, download, probe }: Task) {
  const input = new Input({
    source: new BlobSource(file),
    formats: [MP4, QTFF, WEBM, MATROSKA, OGG, MP3, WAVE, FLAC, ADTS, MPEG_TS],
  })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (probe) {
      // Read container metadata even if the browser lacks a decoder for this codec.
      const video = await input.getPrimaryVideoTrack()
      const info: SourceInfo = {
        channels: track ? await track.getNumberOfChannels() : 1,
        sampleRate: await track?.getSampleRate(),
      }
      if (video) {
        const metrics = await video.computeFrameRateMetrics().catch(() => undefined)
        info.video = {
          width: await video.getDisplayWidth(),
          height: await video.getDisplayHeight(),
          fps: metrics?.bestGuessFrameRate,
          duration: await video.computeDuration().catch(() => undefined),
        }
      }
      return send({ info })
    }
    // An unrecognized audio-only stream (e.g. FLAC in Ogg) can still be
    // decodable by Web Audio. Reserve 'silent' for confirmed video files.
    if (!track)
      return send({ error: (await input.getPrimaryVideoTrack()) ? 'silent' : 'unsupported' })
    if (!duration && !download) {
      const seconds = await track.computeDuration().catch(() => 0)
      if (Number.isFinite(seconds) && seconds > 0) duration = seconds
    }
    const sink = new AudioSampleSink(track)
    const envelope = new PeakEnvelope()
    const pcm =
      !download &&
      duration &&
      duration <= maxSeconds &&
      file.size <= maxMiB * 1024 ** 2 &&
      streamClip(file, duration)
        ? new SyncPcm(duration)
        : undefined
    const chunks: Blob[] = []
    const blocks: BlobPart[] = []
    let buffered = 0
    function append(block: Int16Array<ArrayBuffer>) {
      blocks.push(block)
      buffered += block.byteLength
      if (buffered >= 1024 ** 2) {
        chunks.push(new Blob(blocks))
        blocks.length = 0
        buffered = 0
      }
    }
    let bytes = 0,
      rate = 0,
      channels = 0,
      end = 0,
      progress = 0
    for await (const sample of sink.samples()) {
      try {
        if (rate && (sample.sampleRate !== rate || sample.numberOfChannels !== channels))
          throw new Error('Audio format changed')
        rate = sample.sampleRate
        channels = sample.numberOfChannels
        const start = Math.round(sample.timestamp * rate)
        if (!Number.isSafeInteger(start)) throw new Error('Invalid timestamp')
        // Decoder priming can precede zero and the last packet can extend past
        // the end of the clip. Respect both boundaries of the media timeline.
        const limit = duration ? Math.round(duration * rate) : Infinity
        const written = download ? bytes / (2 * channels) : Math.round(end * rate)
        // Ignore small timestamp rounding errors in millisecond containers.
        const offset = written && Math.abs(start - written) <= rate * 0.002 ? written : start
        const skip = Math.max(0, written - offset)
        const at = offset + skip
        const frames = Math.min(sample.numberOfFrames - skip, limit - at)
        if (frames <= 0) continue
        const size = frames * channels
        const range = { planeIndex: 0, frameOffset: skip, frameCount: frames }
        if (download) {
          const total = (at + frames) * channels * 2
          if (total > 0xffffffff - 36) return send({ error: 'too-large' })
          // Preserve leading silence and gaps between packets.
          for (let gap = (at - written) * channels; gap > 0; gap -= 65536)
            append(new Int16Array(Math.min(gap, 65536)))
          const block = new Int16Array(size)
          sample.copyTo(block, { ...range, format: 's16' })
          append(block)
          bytes = total
        } else {
          const data = new Float32Array(size)
          sample.copyTo(data, { ...range, format: 'f32' })
          envelope.add(data, channels, at)
          pcm?.add(data, channels, rate, at)
        }
        end = Math.max(end, (at + frames) / rate)
        const percent = duration ? Math.min(99, Math.floor((end / duration) * 100)) : 0
        if (percent >= progress + 5) {
          progress = percent
          send({ progress })
        }
      } finally {
        sample.close()
      }
    }
    if (!end) throw new Error('Empty track')
    if (download) {
      if (blocks.length) chunks.push(new Blob(blocks))
      send({ file: wavFile(chunks, bytes, rate, channels) })
    } else {
      send({
        peaks: envelope.finish(Math.round((duration || end) * rate)),
        seconds: end,
        pcm: pcm?.samples,
      })
    }
  } finally {
    input.dispose()
  }
}

self.onmessage = ({ data }: MessageEvent<Task>) => {
  void run(data).catch(() => send({ error: 'unsupported' }))
}
