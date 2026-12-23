import { sampleRate } from '../audio/offset'
import { atTime, type Cue, type Timeline } from './timeline'

type Channel = { cue: Cue; audio: AudioBuffer; gain: GainNode }
export type Playback = { time: number; playing: boolean }
type View = {
  update: (state: Playback) => void
  loaded: () => void
  failed: (id: string, kind: 'audio' | 'video') => void
}

// Schedule the entire mix against a single audio clock. Video elements are
// silent followers, so a late frame never changes the timing of the mix.
export class Transport {
  private context = new AudioContext()
  private mix = this.context.createGain()
  private channels: Channel[] = []
  private sources: AudioBufferSourceNode[] = []
  private frame = 0
  private playing = false
  private closed = false
  private anchor = 0
  private position: number

  constructor(
    private timeline: Timeline,
    private videos: Map<string, HTMLVideoElement>,
    private view: View,
  ) {
    this.position = timeline.first
    const limiter = this.context.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 6
    this.mix.connect(limiter).connect(this.context.destination)
  }

  async prepare() {
    // Unlock the device during the opening gesture, before decoding files.
    void this.context.resume().catch(() => {})
    for (const cue of this.timeline.cues) {
      const { source, id } = cue.clip
      try {
        let audio: AudioBuffer
        if (source instanceof File) {
          const bytes = await source.arrayBuffer()
          if (this.closed) return
          audio = await this.context.decodeAudioData(bytes)
        } else {
          audio = this.context.createBuffer(1, source.length, sampleRate)
          audio.getChannelData(0).set(source)
        }
        if (this.closed) return
        const gain = this.context.createGain()
        gain.connect(this.mix)
        this.channels.push({ cue, audio, gain })
      } catch {
        if (this.closed) return
        this.view.failed(id, 'audio')
      }
      this.view.loaded()
    }
    this.mix.gain.value = this.volume
    if (this.context.state === 'running' && !document.hidden) this.play()
    else this.render(true)
  }

  private get volume() {
    return 1 / Math.sqrt(Math.max(1, this.channels.length))
  }

  mute(id: string | null, muted: boolean) {
    const gain = id === null ? this.mix : this.channels.find((c) => c.cue.clip.id === id)?.gain
    const value = id === null ? this.volume : 1
    gain?.gain.setTargetAtTime(muted ? 0 : value, this.context.currentTime, 0.005)
  }

  private get time() {
    if (!this.playing) return this.position
    return Math.min(
      this.timeline.last,
      this.position + Math.max(0, this.context.currentTime - this.anchor),
    )
  }

  play() {
    if (this.closed || this.playing) return
    if (this.context.state !== 'running') {
      void this.context
        .resume()
        .then(() => {
          if (this.context.state === 'running') this.play()
        })
        .catch(() => this.pause())
      return
    }
    if (this.position >= this.timeline.last) this.position = this.timeline.first
    this.playing = true
    this.anchor = this.context.currentTime + 0.025
    for (const { cue, audio, gain } of this.channels) {
      const { offset, delay, remaining } = atTime(cue, this.position)
      if (!remaining || offset >= audio.duration) continue
      const source = this.context.createBufferSource()
      source.buffer = audio
      source.connect(gain)
      source.start(this.anchor + delay, offset, remaining)
      this.sources.push(source)
    }
    this.render(true)
  }

  pause() {
    if (this.closed) return
    this.position = this.time
    this.stop()
    this.render(true)
  }

  seek(time: number) {
    const resume = this.playing
    this.stop()
    this.position = Math.max(this.timeline.first, Math.min(time, this.timeline.last))
    if (resume && this.position < this.timeline.last) this.play()
    else this.render(true)
  }

  // A large video may finish loading after the user has already paused and sought.
  videoReady() {
    if (!this.closed && !this.playing) this.render(true)
  }

  private stop() {
    this.playing = false
    cancelAnimationFrame(this.frame)
    for (const source of this.sources) {
      source.stop()
      source.disconnect()
    }
    this.sources = []
  }

  private render(force = false) {
    const time = this.time
    if (time >= this.timeline.last) {
      this.position = this.timeline.last
      this.stop()
    }
    for (const cue of this.timeline.cues) {
      const video = this.videos.get(cue.clip.id)
      if (!video || video.error || !video.readyState || Number.isNaN(video.duration)) continue
      const { active, offset } = atTime(cue, time)
      const run = this.playing && active && offset < video.duration
      const target = Math.min(offset, video.duration)
      const drift = target - video.currentTime
      if (!run && !video.paused) video.pause()
      if ((force && drift !== 0) || (!video.seeking && Math.abs(drift) > (run ? 0.1 : 0.01))) {
        video.currentTime = target
        video.playbackRate = 1
      } else if (run) {
        const rate = Math.abs(drift) > 0.025 ? 1 + Math.sign(drift) * 0.05 : 1
        if (video.playbackRate !== rate) video.playbackRate = rate
      }
      if (run && video.paused) {
        void video.play().catch((error) => {
          if (!this.closed && error.name !== 'AbortError') {
            this.videos.delete(cue.clip.id)
            this.view.failed(cue.clip.id, 'video')
          }
        })
      }
    }
    this.view.update({ time, playing: this.playing })
    if (this.playing) this.frame = requestAnimationFrame(() => this.render())
  }

  close() {
    this.closed = true
    this.stop()
    this.channels = []
    for (const video of this.videos.values()) video.pause()
    void this.context.close()
  }
}
