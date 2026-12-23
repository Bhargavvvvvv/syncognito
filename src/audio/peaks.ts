// Fixed memory peak envelope. Merge adjacent bins as the track grows.
// Measure channels separately so opposite stereo phases don't erase the display.
export class PeakEnvelope {
  private bins = new Float32Array(4096)
  private stride = 1
  private frames = 0
  private peak = 0

  add(samples: Float32Array, channels: number, start = this.frames) {
    const end = start + samples.length / channels
    while (end > this.stride * this.bins.length) {
      for (let i = 0; i < this.bins.length / 2; i++)
        this.bins[i] = Math.max(this.bins[2 * i], this.bins[2 * i + 1])
      this.bins.fill(0, this.bins.length / 2)
      this.stride *= 2
    }
    for (let i = Math.max(0, -start * channels); i < samples.length; i++) {
      const bin = Math.floor((start + Math.floor(i / channels)) / this.stride)
      const value = Math.abs(samples[i])
      if (value > this.bins[bin]) this.bins[bin] = value
      if (value > this.peak) this.peak = value
    }
    this.frames = Math.max(this.frames, end)
  }

  finish(frames = this.frames) {
    // Preserve the time scale if a video's audio ends before its last frame.
    if (frames > this.frames) this.add(new Float32Array(0), 1, frames)
    const bins = this.bins.slice(0, Math.ceil(this.frames / this.stride))
    if (this.peak) for (let i = 0; i < bins.length; i++) bins[i] /= this.peak
    return bins
  }
}

// Downsample to the display resolution without losing short transients.
export function peakBars(peaks: Float32Array, count: number) {
  const bars = new Float32Array(count)
  for (let i = 0; i < peaks.length; i++) {
    const bin = Math.floor((i * count) / peaks.length)
    bars[bin] = Math.max(bars[bin], peaks[i])
  }
  return bars
}
