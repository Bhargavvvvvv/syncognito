import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Clip } from '../audio/clips'
import { peakBars } from '../audio/peaks'
import { pcmWav } from './pcm'
import './waveform.css'

export const Bars = memo(function Bars({
  peaks,
  resolution = 240,
}: {
  peaks: Float32Array
  resolution?: number
}) {
  const bars = peakBars(peaks, Math.min(peaks.length, resolution))
  return (
    <svg viewBox={'0 0 ' + bars.length * 3 + ' 100'} preserveAspectRatio="none" aria-hidden="true">
      <path
        stroke="currentColor"
        strokeWidth="2"
        d={Array.from(
          bars,
          (v, i) => 'M' + (3 * i + 1) + ' ' + (49 - 46 * v) + 'v' + (2 + 92 * v),
        ).join(' ')}
      />
    </svg>
  )
})

export function clock(seconds: number) {
  const units = Math.floor(seconds * 100)
  return (
    Math.floor(units / 6000) +
    ':' +
    String(Math.floor(units / 100) % 60).padStart(2, '0') +
    '.' +
    String(units % 100).padStart(2, '0')
  )
}

type WaveProps = {
  clip: Clip
  peaks: Float32Array
  duration: number
  left?: number
  width?: number
  player?: RefObject<HTMLMediaElement | null>
}

// The slider always uses clip-local time, even when drawn at a timeline offset.
export function Waveform({ clip, peaks, duration, left = 0, width = 1, player }: WaveProps) {
  const [position, setPosition] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const media = player ?? audio
  useEffect(() => {
    const el = media.current
    if (!el) return
    let frame = 0
    const tick = () => {
      setPosition(el.currentTime)
      if (!el.paused) frame = requestAnimationFrame(tick)
    }
    const refresh = () => {
      cancelAnimationFrame(frame)
      setPlaying(!el.paused)
      tick()
    }
    const events = ['play', 'pause', 'ended', 'seeked', 'loadedmetadata']
    for (const event of events) el.addEventListener(event, refresh)
    refresh()
    return () => {
      cancelAnimationFrame(frame)
      for (const event of events) el.removeEventListener(event, refresh)
      if (!player) release(el)
    }
  }, [media, player])

  function release(el: HTMLMediaElement) {
    if (!el.hasAttribute('src')) return
    el.pause()
    URL.revokeObjectURL(el.src)
    el.removeAttribute('src')
    el.load()
  }
  function seek(seconds: number) {
    const el = media.current
    setPosition(seconds)
    if (el?.hasAttribute('src')) el.currentTime = seconds
  }
  function toggle() {
    const el = media.current
    if (!el) return
    if (!el.paused) {
      el.pause()
      return
    }
    if (!player) {
      document.querySelectorAll<HTMLAudioElement>('audio.audition[src]').forEach((other) => {
        if (other !== el) release(other)
      })
      if (!el.hasAttribute('src')) {
        el.src = URL.createObjectURL(
          clip.source instanceof File ? clip.source : pcmWav(clip.source),
        )
        el.currentTime = position >= duration ? 0 : position
      }
    }
    setError(false)
    void el.play().catch((reason) => {
      if (reason.name !== 'AbortError') setError(true)
    })
  }
  const percent = Math.min(100, (position / duration) * 100)
  const positionLabel = playing ? position : (hover ?? position)
  return (
    <div className={player ? 'preview-wave' : 'wave'}>
      {!player && (
        <>
          <audio ref={audio} className="audition" hidden preload="none" />
          <button
            className="audition-button"
            onClick={toggle}
            aria-label={(playing ? 'Pause audio ' : 'Play audio ') + clip.name}
          >
            {playing ? (
              <Pause size={15} fill="currentColor" />
            ) : (
              <Play size={14} fill="currentColor" />
            )}
          </button>
        </>
      )}
      <div className="wave-lane">
        <div className="signal" style={{ marginLeft: left * 100 + '%', width: width * 100 + '%' }}>
          <Bars peaks={peaks} />
          <span className="elapsed" style={{ width: percent + '%' }} />
          {hover !== null && (
            <span className="locator" style={{ left: (hover / duration) * 100 + '%' }} />
          )}
          <input
            type="range"
            min={0}
            max={duration}
            step="0.001"
            value={Math.min(duration, position)}
            aria-label={'Seek ' + clip.name}
            aria-valuetext={clock(position) + ' of ' + clock(duration)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            onPointerMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              setHover(
                Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration,
              )
            }}
            onPointerLeave={() => setHover(null)}
            onKeyDown={(event) => {
              setHover(null)
              if (event.key === ' ') {
                event.preventDefault()
                toggle()
              }
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault()
                const delta = (event.shiftKey ? 1 : 0.1) * (event.key === 'ArrowRight' ? 1 : -1)
                seek(Math.max(0, Math.min(duration, position + delta)))
              }
            }}
          />
        </div>
        <span className="wave-time" data-show={hover !== null || playing || position > 0 || error}>
          {error ? 'Playback unavailable' : clock(positionLabel)}
        </span>
      </div>
    </div>
  )
}
