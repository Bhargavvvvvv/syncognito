import { sampleRate } from '../audio/offset'

// Give generated demo tracks the same native transport as imported WAV files.
export function pcmWav(samples: Float32Array) {
  const data = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(data)
  const tag = (at: number, name: string) =>
    new Uint8Array(data, at, name.length).set(new TextEncoder().encode(name))
  tag(0, 'RIFF')
  view.setUint32(4, data.byteLength - 8, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, data.byteLength - 44, true)
  samples.forEach((value, i) =>
    view.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true),
  )
  return new Blob([data], { type: 'audio/wav' })
}
