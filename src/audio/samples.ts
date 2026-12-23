import { sampleRate } from './offset'

// A repeatable sequence of uneven bursts with a shared sound source.
// The second mic is quieter, has independent noise and picks up a short echo.
export function scene(seed: number, seconds: number) {
  let state = seed
  function noise() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2147483648 - 1
  }
  let level = 0,
    source = 0
  return Float32Array.from({ length: seconds * sampleRate }, (_, i) => {
    if (i % 800 === 0 && noise() > 0) level = 0.2 + 0.6 * Math.abs(noise())
    level *= 0.999
    source = 0.7 * source + 0.3 * noise()
    return source * level
  })
}

export function samplePair() {
  const shared = scene(17, 15)
  const background = scene(91, 12)
  const a = shared.slice(0, 12 * sampleRate)
  const b = background.map((noise, i) => {
    const t = i + 1.375 * sampleRate
    return 0.45 * shared[t] + 0.09 * shared[t - 97] + 0.05 * noise
  })
  return [a, b]
}
