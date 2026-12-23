import { sampleRate } from './offset'

// Average source frames over each 8 kHz interval, splitting a frame's
// contribution at fractional boundaries (e.g. 44.1 kHz). Index by the
// source clock, not the decoder packet count, to avoid accumulating drift.
export class SyncPcm {
  readonly samples: Float32Array
  constructor(seconds: number) {
    const length = Math.round(seconds * sampleRate)
    this.samples =
      typeof SharedArrayBuffer === 'undefined'
        ? new Float32Array(length)
        : new Float32Array(new SharedArrayBuffer(length * 4))
  }
  add(data: Float32Array, channels: number, rate: number, start: number) {
    const ratio = sampleRate / rate
    // Pick a single channel for the packet only when a stereo downmix
    // would cancel most of its energy. Keep ordinary stereo centered.
    let inverted = false
    if (channels === 2) {
      let left = 0,
        mixed = 0
      for (let i = 0; i < data.length; i += 2) {
        left += data[i] ** 2
        mixed += (data[i] + data[i + 1]) ** 2
      }
      inverted = mixed < 0.04 * left
    }
    let at = start * sampleRate
    for (let i = 0; i < data.length; i += channels, at += sampleRate) {
      let sum = data[i]
      for (let c = 1; c < channels; c++) sum += data[i + c]
      const value = inverted ? data[i] : sum / channels
      const bin = Math.floor(at / rate)
      if (bin >= this.samples.length) break
      const remaining = ((bin + 1) * rate - at) / rate
      if (remaining >= ratio) this.samples[bin] += value * ratio
      else {
        this.samples[bin] += value * remaining
        const end = (at + sampleRate) / rate
        for (let j = bin + 1; j < end && j < this.samples.length; j++)
          this.samples[j] += value * Math.min(1, end - j)
      }
    }
  }
}
