import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { MediaInfo } from './metadata'
import { type Edit, type History, snap } from './edits'
import type { Cue, Timeline } from './timeline'
import { Bars } from './Waveform'
import './editor.css'

type Props = {
  initialSelection?: string
  timeline: Timeline
  history: History
  edit: Dispatch<Edit>
  info: Record<string, MediaInfo>
  time: number
  playing: boolean
  ready: boolean
  muted: Record<string, boolean>
  quiet: boolean
  failed: Record<string, string>
  mute: (cue: Cue) => void
  seek: (time: number) => void
}

type Drag = {
  id: string
  origin: number
  secondsPerPixel: number
  scroll: number
  start: number
  moved: boolean
}

const color = (index: number) =>
  ({ '--track': 'var(--track-' + (index % 4) + ')' }) as CSSProperties
const ms = (seconds: number) => Number((seconds * 1000).toFixed(3))
const offset = (seconds: number) => (seconds > 0 ? '+' : '') + ms(seconds) + ' ms'

function StartField({
  cue,
  place,
  ready,
}: {
  cue: Cue
  ready: boolean
  place: (seconds: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  function submit() {
    if (draft !== null && draft.trim() && Number.isFinite(Number(draft))) {
      place(Number(draft) / 1000)
    }
    setDraft(null)
  }
  return (
    <label className="start-field">
      <input
        title="Start time in milliseconds"
        type="number"
        disabled={!ready}
        step="any"
        value={draft ?? ms(cue.start)}
        aria-label={'Start in milliseconds for ' + cue.clip.name}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={submit}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            event.preventDefault()
            setDraft(null)
          }
        }}
      />{' '}
      ms
    </label>
  )
}

export function TimelineEditor({
  initialSelection,
  timeline,
  history,
  edit,
  info,
  time,
  playing,
  ready,
  muted,
  quiet,
  failed,
  mute,
  seek,
}: Props) {
  const { cues, first, last, span } = timeline
  const [pan, setPan] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [selected, setSelected] = useState(
    () =>
      initialSelection ??
      (cues.find((c) => c.unplaced) ?? cues.find((c) => !c.reference) ?? cues[0]).clip.id,
  )
  const current = cues.find((c) => c.clip.id === selected) ?? cues[0]
  const scroll = useRef<HTMLDivElement>(null)
  const score = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const position = (time - first) / span
  const view = useRef({ zoom, first, span, time })
  const windowStart = pan * (1 - 1 / zoom)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => windowStart + t / zoom)
  const hasTrack = cues.some((cue) => !cue.unplaced)
  function updatePan(box: HTMLDivElement) {
    setPan(box.scrollLeft / Math.max(1, box.scrollWidth - box.clientWidth))
  }

  useLayoutEffect(() => {
    const box = scroll.current!
    // Wait until the parent dialog is open before revealing a flagged track.
    const frame = requestAnimationFrame(() => {
      if (initialSelection)
        box.querySelector('[data-selected=true]')?.scrollIntoView({ block: 'nearest' })
    })
    const resize = new ResizeObserver(() => updatePan(box))
    resize.observe(box)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
    }
  }, [initialSelection])

  // Keep the playhead visible as the scale changes. In playback, advance the
  // window only when the playhead reaches an edge so the tracks stay legible.
  useLayoutEffect(() => {
    const box = scroll.current!
    const width = score.current!.getBoundingClientRect().width
    const visible = width / zoom
    const x = position * width
    const prev = view.current
    view.current = { zoom, first, span, time }
    if (zoom !== prev.zoom) {
      box.scrollLeft = x - visible / 2
      updatePan(box)
    } else if (first !== prev.first || span !== prev.span) {
      const centre = prev.first + ((box.scrollLeft + visible / 2) / width) * prev.span
      box.scrollLeft = ((centre - first) / span) * width - visible / 2
      updatePan(box)
    } else if (!drag.current && prev.time !== time) {
      const inView = (pixel: number) => pixel >= box.scrollLeft && pixel <= box.scrollLeft + visible
      const wasVisible = inView(((prev.time - first) / span) * width)
      const jumped = !playing || Math.abs(time - prev.time) > 0.1
      if (!inView(x) && (wasVisible || jumped)) box.scrollLeft = x - visible / 5
    }
  }, [position, zoom, first, span, playing, time])

  function place(cue: Cue, seconds: number) {
    const start = snap(seconds)
    edit({ type: 'place', id: cue.clip.id, seconds: start === cue.automatic ? undefined : start })
  }
  function select(cue: Cue) {
    setSelected(cue.clip.id)
    const box = scroll.current!
    const width = score.current!.getBoundingClientRect().width
    const x = ((cue.start - first) / span) * width
    if (x > box.scrollLeft + width / zoom || ((cue.end - first) / span) * width < box.scrollLeft)
      box.scrollLeft = x - width / zoom / 4
  }
  function begin(e: PointerEvent<HTMLButtonElement>, cue: Cue) {
    if (!ready || e.button !== 0 || !e.isPrimary || drag.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setSelected(cue.clip.id)
    drag.current = {
      id: cue.clip.id,
      origin: e.clientX,
      secondsPerPixel: span / score.current!.getBoundingClientRect().width,
      scroll: scroll.current!.scrollLeft,
      start: cue.start,
      moved: false,
    }
  }
  function move(e: PointerEvent<HTMLButtonElement>, cue: Cue) {
    const data = drag.current
    if (!data || data.id !== cue.clip.id || !e.isPrimary) return
    const dx = e.clientX - data.origin + scroll.current!.scrollLeft - data.scroll
    if (!data.moved && Math.abs(dx) < 3) return
    data.moved = true
    data.start = snap(cue.start + dx * data.secondsPerPixel)
    setPreview(data.start)
  }
  function cancel() {
    drag.current = null
    setPreview(null)
  }
  function finish(e: PointerEvent<HTMLButtonElement>, cue: Cue) {
    const data = drag.current
    if (!data || data.id !== cue.clip.id || !e.isPrimary) return
    move(e, cue)
    if (data.moved) place(cue, data.start)
    else seekAt(e.clientX)
    cancel()
  }
  function seekAt(x: number) {
    const rect = score.current!.getBoundingClientRect()
    if (ready) seek(first + ((x - rect.left) / rect.width) * span)
  }
  function nudge(event: KeyboardEvent, cue: Cue) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    event.stopPropagation()
    setSelected(cue.clip.id)
    place(cue, cue.start + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 0.01 : 0.001))
  }
  return (
    <>
      <div className="edit-tools">
        <button
          className="icon"
          title="Undo"
          aria-label="Undo timing edit"
          disabled={!ready || !history.past.length}
          onClick={() => edit({ type: 'undo' })}
        >
          <Undo2 size={16} />
        </button>
        <button
          className="icon"
          title="Redo"
          aria-label="Redo timing edit"
          disabled={!ready || !history.future.length}
          onClick={() => edit({ type: 'redo' })}
        >
          <Redo2 size={16} />
        </button>
        <button
          className="reset-all"
          disabled={!ready || !Object.keys(history.current).length}
          onClick={() => edit({ type: 'reset' })}
        >
          Reset all
        </button>
        {zoom === 1 ? (
          <span className="edit-tip">
            {!hasTrack
              ? 'Place a track at zero, then drag the others into sync.'
              : current.unplaced
                ? 'Drag to place this track or start it at zero.'
                : 'Drag a track or use ← → for 1 ms. Hold Shift for 10 ms.'}
          </span>
        ) : (
          <label className="pan">
            Pan
            <input
              type="range"
              min={0}
              max={1}
              step="any"
              value={pan}
              aria-label="Pan timeline"
              style={{ '--thumb': 100 / zoom + '%' } as CSSProperties}
              onKeyDown={(e) => e.stopPropagation()}
              onChange={(event) => {
                const box = scroll.current!
                const fraction = event.currentTarget.valueAsNumber
                // Keep the controlled input in sync before the native change
                // event fires. The scroll event arrives on the next frame.
                setPan(fraction)
                box.scrollLeft = fraction * (box.scrollWidth - box.clientWidth)
              }}
            />
          </label>
        )}
        <div className="zoom">
          <button
            className="icon"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={zoom === 1}
            onClick={() => setZoom(zoom / 2)}
          >
            <Minus size={16} />
          </button>
          <button
            className="fit"
            title="Fit timeline"
            aria-label={'Fit timeline ' + zoom + '×'}
            onClick={() => setZoom(1)}
          >
            {zoom}×
          </button>
          <button
            className="icon"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={zoom === 32}
            onClick={() => setZoom(zoom * 2)}
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      <div
        className="arrangement"
        ref={scroll}
        onScroll={(e) => updatePan(e.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && drag.current) {
            event.preventDefault()
            cancel()
          }
        }}
      >
        <div className="sheet" style={{ '--zoom': zoom } as CSSProperties}>
          <div className="channel-names">
            <small>Tracks</small>
            {cues.map((cue) => {
              const { id, name } = cue.clip
              const label = (muted[id] ? 'Unmute ' : 'Mute ') + name
              const active = selected === id
              return (
                <div key={id} style={color(cue.index)} data-selected={active}>
                  <button
                    className="icon"
                    aria-label={label}
                    title={label}
                    disabled={!ready || failed[id] === 'audio' || cue.unplaced}
                    onClick={() => mute(cue)}
                  >
                    {muted[id] || failed[id] === 'audio' || cue.unplaced ? (
                      <VolumeX size={16} />
                    ) : (
                      <Volume2 size={16} />
                    )}
                  </button>
                  <button
                    className="pick"
                    aria-pressed={active}
                    disabled={!ready}
                    onClick={() => select(cue)}
                    onKeyDown={(e) => nudge(e, cue)}
                  >
                    <span className="sr-only">Select </span>
                    <strong className="truncate" title={name}>
                      {name}
                    </strong>
                    <small className="truncate">
                      {active && preview !== null
                        ? offset(preview)
                        : failed[id] === 'audio'
                          ? 'Audio unavailable'
                          : cue.unplaced
                            ? 'Unplaced'
                            : cue.reference && !cue.edited
                              ? 'Reference'
                              : offset(cue.start)}
                    </small>
                  </button>
                </div>
              )
            })}
          </div>
          <div className="score" ref={score}>
            {ticks.slice(0, -1).map((t, i) => (
              <div className="guide" key={i} style={{ left: t * 100 + '%' }} />
            ))}
            <div className="scale">
              {ticks.map((t, i) => (
                <small key={i} style={{ left: t * 100 + '%' }}>
                  {(first + span * t).toFixed(zoom >= 8 ? 3 : 2)}s
                </small>
              ))}
              <input
                type="range"
                aria-label="Shared playhead"
                aria-valuetext={offset(time)}
                min={first}
                max={last}
                step="0.000125"
                value={time}
                disabled={!ready}
                onChange={(e) => seek(e.currentTarget.valueAsNumber)}
              />
            </div>
            {cues.map((cue) => {
              const { clip, start, end, index } = cue
              const peaks = info[clip.id]?.peaks
              const active = selected === clip.id
              const shown = active && preview !== null ? preview : start
              return (
                <div
                  key={clip.id}
                  className="lane"
                  style={color(index)}
                  data-muted={
                    muted[clip.id] || quiet || failed[clip.id] === 'audio' || cue.unplaced
                  }
                  onClick={(e) => {
                    if (e.target === e.currentTarget) seekAt(e.clientX)
                  }}
                >
                  <button
                    className="signal"
                    aria-label={'Move ' + clip.name}
                    aria-pressed={active}
                    title={'Drag ' + clip.name + ' or use ← / → to nudge'}
                    disabled={!ready}
                    style={{
                      left: ((shown - first) / span) * 100 + '%',
                      width: ((end - start) / span) * 100 + '%',
                    }}
                    onPointerDown={(e) => begin(e, cue)}
                    onPointerMove={(e) => move(e, cue)}
                    onPointerUp={(e) => finish(e, cue)}
                    onLostPointerCapture={cancel}
                    onPointerCancel={cancel}
                    onKeyDown={(e) => nudge(e, cue)}
                    onClick={(e) => {
                      if (e.detail === 0) select(cue)
                    }}
                  >
                    {peaks && <Bars peaks={peaks} resolution={240 * zoom} />}
                  </button>
                </div>
              )
            })}
            {first < 0 && <div className="zero" style={{ left: (-first / span) * 100 + '%' }} />}
            <div className="needle" style={{ left: position * 100 + '%' }} />
          </div>
        </div>
      </div>
      <div className="fine-tune" style={color(current.index)}>
        <strong className="truncate" title={current.clip.name}>
          {current.clip.name}
        </strong>
        <div className="nudge">
          <button
            aria-label="Move earlier by 1 ms"
            disabled={!ready}
            onClick={() => place(current, current.start - 0.001)}
          >
            <ArrowLeft size={14} />1 ms
          </button>
          {preview === null ? (
            <StartField
              ready={ready}
              key={current.clip.id}
              cue={current}
              place={(v) => place(current, v)}
            />
          ) : (
            <span className="start-field">{ms(preview)} ms</span>
          )}
          <button
            aria-label="Move later by 1 ms"
            disabled={!ready}
            onClick={() => place(current, current.start + 0.001)}
          >
            1 ms
            <ArrowRight size={14} />
          </button>
        </div>
        {current.unplaced ? (
          <button disabled={!ready} onClick={() => place(current, 0)}>
            Place at 0
          </button>
        ) : (
          <button
            aria-label="Reset selected track"
            title="Reset selected track"
            disabled={!ready || !current.edited}
            onClick={() => edit({ type: 'place', id: current.clip.id })}
          >
            <RotateCcw size={14} />
            Reset
          </button>
        )}
      </div>
    </>
  )
}
