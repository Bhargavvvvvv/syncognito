import { sampleRate, minSeconds } from './offset'
import { scene, samplePair } from './samples'

export type Clip = { id: string; name: string; source: File | Float32Array }
export const maxSeconds = 30
export const maxMiB = 32
export const makeClip = (source: File | Float32Array, name: string): Clip => ({
  id: crypto.randomUUID(),
  source,
  name,
})

export function demoClips() {
  const [a, b] = samplePair()
  const shared = scene(17, 18)
  return [
    makeClip(a, 'Camera A.wav'),
    makeClip(b, 'Camera B.wav'),
    makeClip(shared.slice(3 * sampleRate, 13 * sampleRate), 'Camera C.wav'),
    makeClip(shared.slice(4.5 * sampleRate, 13.5 * sampleRate), 'Field mic.wav'),
  ]
}

export async function decode(source: Clip['source']) {
  if (!(source instanceof File)) return source.slice()
  if (source.size > maxMiB * 1024 ** 2) throw new Error('Exceeds 32 MiB')
  const context = new OfflineAudioContext(1, 1, sampleRate)
  const audio = await context.decodeAudioData(await source.arrayBuffer())
  if (audio.duration < minSeconds || audio.duration > maxSeconds)
    throw new Error('Use 3–30 seconds of audio')
  const mono = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels
  }
  return mono
}
