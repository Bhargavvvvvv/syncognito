import { sampleRate } from '../audio/offset'
import { atTime, type Cue, type Timeline } from './timeline'

type Channel = { cue: Cue; audio: AudioBuffer; gain: GainNode; source?: AudioBufferSourceNode }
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

  async prepare(autoplay: boolean) {
    // Unlock the device during the opening gesture, before decoding files.
    void this.context.resume().catch(() => {})
    for (const cue of this.timeline.cues) {
      const { id } = cue.clip
      const source = cue.pcm ?? cue.clip.source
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
    // In-memory clips can finish preparing before WebKit resumes the clock.
    if (autoplay && !document.hidden) this.play()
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
          if (this.context.state === 'running' && !document.hidden) this.play()
        })
        .catch(() => this.pause())
      return
    }
    if (this.position >= this.timeline.last) this.position = this.timeline.first
    this.playing = true
    this.anchor = this.context.currentTime + 0.025
    this.channels.forEach((channel) => this.schedule(channel))
    this.render(true)
  }

  private schedule(channel: Channel) {
    const { cue, audio, gain } = channel
    const when = Math.max(this.anchor, this.context.currentTime)
    const { offset, delay, remaining } = atTime(cue, this.position + (when - this.anchor))
    if (cue.unplaced || !remaining || offset >= audio.duration) return
    const source = this.context.createBufferSource()
    source.buffer = audio
    source.connect(gain)
    source.start(when + delay, offset, remaining)
    channel.source = source
  }

  private unschedule(channel: Channel) {
    channel.source?.stop()
    channel.source?.disconnect()
    channel.source = undefined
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

  // Keep the original clock and all unaffected sources running during a nudge.
  retime(next: Timeline) {
    if (this.timeline === next || this.closed) return
    const time = this.time
    const atStart = !this.playing && time === this.timeline.first
    this.timeline = next
    const byId = new Map(next.cues.map((cue) => [cue.clip.id, cue]))
    const changed = new Set<string>()
    for (const channel of this.channels) {
      const cue = byId.get(channel.cue.clip.id)
      if (!cue || (cue.start === channel.cue.start && cue.unplaced === channel.cue.unplaced))
        continue
      channel.cue = cue
      changed.add(cue.clip.id)
    }
    if (!next.cues.some((cue) => !cue.unplaced)) this.stop()
    if (!this.playing || time < next.first || time >= next.last) {
      this.seek(atStart ? next.first : time)
      return
    }
    for (const channel of this.channels) {
      if (!changed.has(channel.cue.clip.id)) continue
      this.unschedule(channel)
      this.schedule(channel)
    }
    for (const cue of next.cues) {
      const video = this.videos.get(cue.clip.id)
      if (video?.readyState && changed.has(cue.clip.id))
        video.currentTime = atTime(cue, time).offset
    }
  }

  // A large video may finish loading after the user has already paused and sought.
  videoReady() {
    if (!this.closed && !this.playing) this.render(true)
  }

  private stop() {
    this.playing = false
    cancelAnimationFrame(this.frame)
    this.channels.forEach((channel) => this.unschedule(channel))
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
      const run = this.playing && !cue.unplaced && active && offset < video.duration
      const target = Math.min(offset, video.duration)
      const drift = target - video.currentTime
      if (!run && !video.paused) video.pause()
      // Decoding a long GOP after a seek can itself take hundreds of ms
      // with many cameras. A second seek would discard those decoded frames.
      // Let the muted follower catch up before considering another jump.
      const distance = Math.abs(drift)
      if ((force && distance > 0.001) || (!video.seeking && distance > (run ? 0.75 : 0.01))) {
        video.currentTime = target
        video.playbackRate = 1
      } else if (run && !video.seeking) {
        const correction =
          distance > 0.2 ? 0.5 : distance > 0.075 ? 0.2 : distance > 0.02 ? 0.05 : 0
        const rate = 1 + Math.sign(drift) * correction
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
