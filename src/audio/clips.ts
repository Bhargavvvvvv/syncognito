import { sampleRate, minSeconds } from './offset'
import { scene, samplePair } from './samples'

export type Clip = { id: string; name: string; source: File | Float32Array }
export const maxSeconds = 600
export const maxMiB = 1024
export const bufferMiB = 32
export const streamClip = (file: File, seconds: number) =>
  file.size > bufferMiB * 1024 ** 2 || seconds > 30
export const makeClip = (source: File | Float32Array, name: string): Clip => ({
  id: crypto.randomUUID(),
  source,
  name,
})

export function demoClips() {
  const [a, b] = samplePair()
  const shared = scene(17, 18)
  // Same event, with a noisy camera and a mic dropout to inspect in the demo.
  const background = scene(81, 10)
  const camera = shared
    .slice(3 * sampleRate, 13 * sampleRate)
    .map((v, i) => v + 0.85 * background[i])
  const mic = shared.slice(4.5 * sampleRate, 13.5 * sampleRate)
  mic.fill(0, 2 * sampleRate, 6.4 * sampleRate)
  return [
    makeClip(a, 'Camera A.wav'),
    makeClip(b, 'Camera B.wav'),
    makeClip(camera, 'Camera C.wav'),
    makeClip(mic, 'Field mic.wav'),
  ]
}

export async function decode(source: Clip['source']) {
  if (!(source instanceof File)) return source.slice()
  if (source.size > bufferMiB * 1024 ** 2) throw new Error('Streaming decoder unavailable')
  const context = new OfflineAudioContext(1, 1, sampleRate)
  const audio = await context.decodeAudioData(await source.arrayBuffer())
  if (audio.duration < minSeconds || audio.duration > maxSeconds)
    throw new Error('Use 3 s–10 min of audio')
  const mono = new Float32Array(audio.length)
  let strongest = 0,
    power = 0
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    let energy = 0
    for (let i = 0; i < mono.length; i++) {
      mono[i] += channel[i] / audio.numberOfChannels
      energy += channel[i] ** 2
    }
    if (energy > power) {
      power = energy
      strongest = c
    }
  }
  // Opposite stereo phases can cancel when folded down to mono.
  if (audio.numberOfChannels > 1 && mono.reduce((sum, v) => sum + v * v, 0) < power * 0.01)
    return audio.getChannelData(strongest).slice()
  return mono
}
