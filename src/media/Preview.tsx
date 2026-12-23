import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Maximize2,
  Pause,
  Play,
  X,
} from 'lucide-react'
import { Waveform } from './Waveform'
import type { Clip } from '../audio/clips'
import { describe, videoFile, type MediaInfo } from './metadata'
import { pcmWav } from './pcm'
import './preview.css'

const groupSize = 4

type PlayerProps = {
  clip: Clip
  info?: MediaInfo
  index: number
  focus?: () => void
}
function Player({ clip, info, index, focus }: PlayerProps) {
  const media = useRef<HTMLMediaElement | null>(null)
  const [failed, setFailed] = useState(false)
  const { source, name } = clip
  const video = info?.video ?? videoFile(source)
  useEffect(() => {
    const el = media.current
    if (!el) return
    const url = URL.createObjectURL(source instanceof File ? source : pcmWav(source))
    el.src = url
    const error = () => setFailed(true)
    el.addEventListener('error', error)
    return () => {
      el.removeEventListener('error', error)
      el.pause()
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
    }
  }, [source, video, failed])
  const wave =
    info?.peaks && info.duration ? (
      <Waveform clip={clip} peaks={info.peaks} duration={info.duration} player={media} />
    ) : null
  const props = {
    controls: true,
    'data-silent': info?.audio === false ? '' : undefined,
    preload: 'auto',
    'aria-label': name,
    ref: (node: HTMLMediaElement | null) => {
      media.current = node
    },
  }
  return (
    <div
      className="player"
      style={{ '--track': 'var(--track-' + (index % 4) + ')' } as CSSProperties}
    >
      <div className="player-name">
        <small>{String(index + 1).padStart(2, '0')}</small>
        <div>
          <strong title={name}>{name}</strong>
          <small>{describe(info) || 'Reading clip…'}</small>
        </div>
        {focus && (
          <button
            className="icon"
            aria-label={'Focus ' + name}
            onClick={focus}
            title="View this clip"
          >
            <Maximize2 size={16} />
          </button>
        )}
      </div>
      {failed ? (
        <div className="unplayable">
          This browser can’t play this clip. Try MP4 with H.264 and AAC, WebM or WAV.
        </div>
      ) : video ? (
        <>
          <video {...props} playsInline />
          {wave}
        </>
      ) : (
        <div className="audio-preview">
          <div className="audio-art">{wave ?? <AudioLines size={42} />}</div>
          <audio {...props} />
        </div>
      )}
    </div>
  )
}

type PreviewProps = {
  clips: Clip[]
  info: Record<string, MediaInfo>
  initial: number | 'grid'
  close: () => void
}
export function Preview({ clips, info, initial, close }: PreviewProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [grid, setGrid] = useState(initial === 'grid' && clips.length > 1)
  const [first, setFirst] = useState(initial === 'grid' ? 0 : initial)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const step = grid ? groupSize : 1
  const page = clips.slice(first, first + step)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  function move(index: number, group = grid) {
    setFirst(index)
    setGrid(group)
    setPlaying(false)
    setMessage('')
    dialog.current?.scrollTo(0, 0)
  }
  function players() {
    return Array.from(dialog.current?.querySelectorAll<HTMLMediaElement>('video,audio') ?? [])
  }
  function playGroup() {
    const items = players()
    if (playing) {
      items.forEach((el) => el.pause())
      return
    }
    if (!items.length) {
      setMessage('None of these files can play in this browser.')
      return
    }
    const audible = items.find((el) => !el.hasAttribute('data-silent'))
    setMessage('Use the volume controls to switch which clips you hear.')
    for (const el of items) {
      el.muted = el !== audible
      el.currentTime = 0
      el.play().catch((error) => {
        if (error.name !== 'AbortError')
          setMessage('Start playback on each clip individually in this browser.')
      })
    }
  }
  return (
    <dialog
      ref={dialog}
      className={'preview' + (grid ? ' grid-view' : '')}
      aria-label="Clip previews"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="preview-head">
        <h2>{grid ? 'Previews' : 'Preview'}</h2>
        <div className="flex items-center gap-1">
          {!grid && clips.length > 1 && (
            <button
              className="icon"
              aria-label="Grid view"
              title="Grid view"
              onClick={() => move(first - (first % groupSize), true)}
            >
              <LayoutGrid size={18} />
            </button>
          )}
          {clips.length > step && (
            <>
              <button
                className="icon"
                aria-label={grid ? 'Previous group' : 'Previous clip'}
                disabled={!first}
                onClick={() => move(first - step)}
              >
                <ChevronLeft size={20} />
              </button>
              <small>
                {first + 1}
                {page.length > 1 ? '–' + (first + page.length) : ''} / {clips.length}
              </small>
              <button
                className="icon"
                aria-label={grid ? 'Next group' : 'Next clip'}
                disabled={first + step >= clips.length}
                onClick={() => move(first + step)}
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}
          <button className="icon" aria-label="Close preview" onClick={close}>
            <X size={21} />
          </button>
        </div>
      </div>
      <div
        className="players"
        key={first + '-' + grid}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(players().some((p) => !p.paused))}
        onEnded={() => setPlaying(players().some((p) => !p.paused))}
      >
        {page.map((clip, i) => (
          <Player
            key={clip.id}
            clip={clip}
            info={info[clip.id]}
            index={first + i}
            focus={grid ? () => move(first + i, false) : undefined}
          />
        ))}
      </div>
      {page.length > 1 && page.filter((c) => !info[c.id]?.failed).length > 1 && (
        <div className="group-controls">
          <button className="secondary" onClick={playGroup}>
            {playing ? (
              <>
                <Pause size={15} />
                Pause all
              </>
            ) : (
              <>
                <Play size={15} />
                Play together
              </>
            )}
          </button>
          <p>
            {message ||
              'Starts each original at zero, with the first available audio track unmuted.'}
          </p>
        </div>
      )}
    </dialog>
  )
}
