import {
  memo,
  useEffect,
  useLayoutEffect,
  type Dispatch,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { Pause, Play, SkipBack, Volume2, VolumeX, X } from 'lucide-react'
import { TimelineEditor } from './TimelineEditor'
import type { Edit, History } from './edits'
import { clock } from './Waveform'
import { videoFile, type MediaInfo } from './metadata'
import { type Cue, type Timeline } from './timeline'
import { Transport } from './transport'
import './synced.css'

type Props = {
  timeline: Timeline
  edit: Dispatch<Edit>
  history: History
  autoplay: boolean
  selected?: string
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

export function SyncedPlayer({ timeline, info, close, autoplay, history, edit, selected }: Props) {
  const { cues, first, last } = timeline
  const [initial] = useState(timeline)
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
  const playable = cues.some((cue) => !cue.unplaced)

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.focus()
    let player: Transport
    try {
      player = new Transport(initial, videos, {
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
    void player.prepare(autoplay).catch(() => {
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
  }, [initial, videos, autoplay])

  useLayoutEffect(() => {
    transport.current?.retime(timeline)
  }, [timeline])

  // Reset and undo can disable the focused button, moving focus to the
  // document. Keep history shortcuts working until the editor closes.
  useEffect(() => {
    if (!ready) return
    function shortcut(event: KeyboardEvent) {
      if (
        !event.defaultPrevented &&
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'z'
      ) {
        event.preventDefault()
        edit({ type: event.shiftKey ? 'redo' : 'undo' })
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [edit, ready])

  function toggle() {
    if (!playable) return
    if (playing) transport.current?.pause()
    else transport.current?.play()
  }
  function mute(cue: Cue) {
    const id = cue.clip.id
    transport.current?.mute(id, !muted[id])
    setMuted({ ...muted, [id]: !muted[id] })
  }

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
          {autoplay ? (
            <>
              In <em>sync.</em>
            </>
          ) : (
            <>
              Fine<em>-tune.</em>
            </>
          )}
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
                cue.unplaced
                  ? 'Unplaced'
                  : failed[cue.clip.id] === 'video'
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
          disabled={!ready || !playable}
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
      <TimelineEditor
        initialSelection={selected}
        timeline={timeline}
        time={time}
        playing={playing}
        ready={ready}
        info={info}
        edit={edit}
        history={history}
        mute={mute}
        muted={muted}
        quiet={quiet}
        failed={failed}
        seek={(value) => transport.current?.seek(value)}
      />
    </dialog>
  )
}
