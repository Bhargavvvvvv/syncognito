import { sampleRate } from '../audio/offset'

// PCM16 WAV. Keep only the header contiguous, so a long export doesn't need a
// second copy of the complete decoded recording.
export function wavFile(chunks: BlobPart[], bytes: number, rate: number, channels: number) {
  if (bytes > 0xffffffff - 36) throw new RangeError('This track is too large for a WAV file.')
  const header = new ArrayBuffer(44)
  const view = new DataView(header)
  const tag = (at: number, name: string) =>
    new Uint8Array(header, at, name.length).set(new TextEncoder().encode(name))
  tag(0, 'RIFF')
  view.setUint32(4, bytes + 36, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, bytes, true)
  return new Blob([header, ...chunks], { type: 'audio/wav' })
}

export function pcmWav(samples: Float32Array, rate = sampleRate, channels = 1) {
  const pcm = new Int16Array(samples.length)
  samples.forEach((value, i) => (pcm[i] = Math.round(Math.max(-1, Math.min(1, value)) * 32767)))
  return wavFile([pcm], pcm.byteLength, rate, channels)
}
