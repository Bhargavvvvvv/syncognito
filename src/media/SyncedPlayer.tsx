import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Pause, Play, SkipBack, Volume2, VolumeX, X } from 'lucide-react'
import { Bars, clock } from './Waveform'
import { videoFile, type MediaInfo } from './metadata'
import { type Cue, type Timeline } from './timeline'
import { Transport } from './transport'
import './synced.css'

type Props = {
  timeline: Timeline
  info: Record<string, MediaInfo>
  close: () => void
}

function color(index: number) {
  return { '--track': 'var(--track-' + (index % 4) + ')' } as CSSProperties
}

const stamp = (value: number) => (value < 0 ? '−' : '') + clock(Math.abs(value))

const Camera = memo(function Camera({
  cue,
  videos,
  state,
}: {
  cue: Cue
  videos: Map<string, HTMLVideoElement>
  state: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const { id, source, name } = cue.clip
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !(source instanceof File)) return
    const url = URL.createObjectURL(source)
    videos.set(id, el)
    el.src = url
    return () => {
      videos.delete(id)
      el.pause()
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
    }
  }, [id, source, videos])
  return (
    <div className="camera" style={color(cue.index)}>
      <video
        muted
        playsInline
        preload="auto"
        ref={ref}
        aria-label={name}
        onError={() => setFailed(true)}
      />
      <strong className="truncate">{name}</strong>
      {(failed || state) && <span>{failed ? 'Video unavailable' : state}</span>}
    </div>
  )
})

export function SyncedPlayer({ timeline, info, close }: Props) {
  const { cues, first, last, span } = timeline
  const cameras = cues.filter(({ clip }) => info[clip.id]?.video ?? videoFile(clip.source))
  const dialog = useRef<HTMLDialogElement>(null)
  const transport = useRef<Transport | null>(null)
  const [videos] = useState(() => new Map<string, HTMLVideoElement>())
  const [loaded, setLoaded] = useState(0)
  const [unavailable, setUnavailable] = useState(false)
  const [failed, setFailed] = useState<Record<string, string>>({})
  const [muted, setMuted] = useState<Record<string, boolean>>({})
  const [quiet, setQuiet] = useState(false)
  const [{ time, playing }, update] = useState({ time: first, playing: false })
  const ready = !unavailable && loaded === cues.length

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.focus()
    let player: Transport
    try {
      player = new Transport(timeline, videos, {
        update,
        loaded: () => setLoaded((count) => count + 1),
        failed: (id, kind) => setFailed((old) => ({ ...old, [id]: kind })),
      })
    } catch {
      setUnavailable(true)
      return () => el.close()
    }
    transport.current = player
    setLoaded(0)
    void player.prepare().catch(() => {
      if (transport.current === player) setUnavailable(true)
    })
    const hide = () => {
      if (document.hidden) player.pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      transport.current = null
      player.close()
      el.close()
    }
  }, [timeline, videos])

  function toggle() {
    if (playing) transport.current?.pause()
    else transport.current?.play()
  }
  function mute(cue: Cue) {
    const id = cue.clip.id
    transport.current?.mute(id, !muted[id])
    setMuted({ ...muted, [id]: !muted[id] })
  }
  const position = ((time - first) / span) * 100
  return (
    <dialog
      className="synced"
      ref={dialog}
      aria-label="Synced playback"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      onKeyDown={(e) => {
        if (!ready) return
        if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault()
          if (!e.repeat) toggle()
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          transport.current?.seek(time + (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowRight' ? 1 : -1))
        }
      }}
    >
      <div className="preview-head">
        <h2>
          In <em>sync.</em>
        </h2>
        <small>{cues.length} clips</small>
        <button className="icon" aria-label="Close synced playback" onClick={close}>
          <X size={21} />
        </button>
      </div>
      {cameras.length > 0 && (
        <div
          className="cameras"
          data-count={cameras.length}
          onLoadedMetadata={() => transport.current?.videoReady()}
        >
          {cameras.map((cue) => (
            <Camera
              key={cue.clip.id}
              cue={cue}
              videos={videos}
              state={
                failed[cue.clip.id] === 'video'
                  ? 'Video unavailable'
                  : time < cue.start
                    ? 'Waiting'
                    : time >= cue.end
                      ? 'Ended'
                      : ''
              }
            />
          ))}
        </div>
      )}
      <div className="controls">
        <button
          className="icon"
          disabled={!ready}
          aria-label="Jump to start"
          title="Jump to start"
          onClick={() => transport.current?.seek(first)}
        >
          <SkipBack size={17} fill="currentColor" />
        </button>
        <button
          className="primary"
          disabled={!ready}
          aria-label={playing ? 'Pause synced clips' : 'Play synced clips'}
          onClick={toggle}
        >
          {playing ? (
            <Pause size={17} fill="currentColor" />
          ) : (
            <Play size={17} fill="currentColor" />
          )}
        </button>
        <span className="counter">
          {unavailable ? (
            'Playback unavailable'
          ) : ready ? (
            <>
              {stamp(time)} <small>/ {stamp(last)}</small>
            </>
          ) : (
            'Loading ' + loaded + ' / ' + cues.length
          )}
        </span>
        <button
          className="icon"
          disabled={!ready}
          title={quiet ? 'Unmute mix' : 'Mute mix'}
          aria-label={quiet ? 'Unmute mix' : 'Mute mix'}
          onClick={() => {
            transport.current?.mute(null, !quiet)
            setQuiet(!quiet)
          }}
        >
          {quiet ? <VolumeX size={19} /> : <Volume2 size={19} />}
        </button>
      </div>
      <div className="arrangement">
        <div className="channel-names">
          <small>Tracks</small>
          {cues.map((cue) => {
            const { id, name } = cue.clip
            const label = (muted[id] ? 'Unmute ' : 'Mute ') + name
            return (
              <div key={id} style={color(cue.index)}>
                <button
                  className="icon"
                  aria-label={label}
                  title={label}
                  disabled={!ready || failed[id] === 'audio'}
                  onClick={() => mute(cue)}
                >
                  {muted[id] || failed[id] === 'audio' ? (
                    <VolumeX size={16} />
                  ) : (
                    <Volume2 size={16} />
                  )}
                </button>
                <div>
                  <strong className="truncate" title={name}>
                    {name}
                  </strong>
                  <small>
                    {failed[id] === 'audio'
                      ? 'Audio unavailable'
                      : cue.reference
                        ? 'Reference'
                        : (cue.start > 0 ? '+' : '') + cue.start.toFixed(3) + ' s'}
                  </small>
                </div>
              </div>
            )
          })}
        </div>
        <div className="score">
          <div className="scale">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <small key={t}>{(first + span * t).toFixed(2)}s</small>
            ))}
          </div>
          {cues.map(({ clip, index, start, end }) => {
            const peaks = info[clip.id]?.peaks
            return (
              <div
                key={clip.id}
                className="lane"
                style={color(index)}
                data-muted={muted[clip.id] || quiet || failed[clip.id] === 'audio'}
              >
                <div
                  className="signal"
                  style={{
                    marginLeft: ((start - first) / span) * 100 + '%',
                    width: ((end - start) / span) * 100 + '%',
                  }}
                >
                  {peaks && <Bars peaks={peaks} />}
                </div>
              </div>
            )
          })}
          {first < 0 && <div className="zero" style={{ left: (-first / span) * 100 + '%' }} />}
          <div className="needle" style={{ left: position + '%' }} />
          <input
            type="range"
            aria-label="Shared playhead"
            aria-valuetext={stamp(time)}
            min={first}
            max={last}
            step="0.000125"
            value={time}
            disabled={!ready}
            onChange={(event) => transport.current?.seek(event.currentTarget.valueAsNumber)}
          />
        </div>
      </div>
    </dialog>
  )
}
