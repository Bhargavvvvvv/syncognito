import { memo, useState, type CSSProperties } from 'react'
import { AudioLines, Check, Play, LayoutGrid, Plus, Trash2, X } from 'lucide-react'
import type { useSession, Analysis } from './useSession'
import type { Alignment, Placement } from './audio/session'
import type { Clip } from './audio/clips'
import { Preview } from './media/Preview'
import { describe, syncWarning, type MediaInfo } from './media/metadata'

type Session = ReturnType<typeof useSession>
function bounds(result: Alignment | null, analysis: Record<string, Analysis>) {
  let first = 0,
    last = 0
  for (const [id, placement] of Object.entries(result ?? {})) {
    const track = analysis[id]
    if (!track || 'error' in track) continue
    first = Math.min(first, placement.seconds)
    last = Math.max(last, placement.seconds + track.duration)
  }
  return { first, span: last - first }
}

const Wave = memo(function Wave({
  peaks,
  left,
  width,
}: {
  peaks: number[]
  left: number
  width: number
}) {
  return (
    <div className="wave">
      <svg
        viewBox="0 0 720 60"
        preserveAspectRatio="none"
        style={{ marginLeft: left * 100 + '%', width: width * 100 + '%' }}
        aria-hidden="true"
      >
        <path
          stroke="currentColor"
          strokeWidth="2"
          d={peaks
            .map((v, k) => 'M' + (k * 3 + 1) + ' ' + (29 - 27 * v) + 'v' + (2 + 54 * v))
            .join(' ')}
        />
      </svg>
    </div>
  )
})

function TrackRow({
  clip,
  info,
  preview,
  index,
  data,
  placement,
  phase,
  finished,
  busy,
  remove,
  first,
  span,
}: {
  clip: Clip
  info?: MediaInfo
  preview: () => void
  index: number
  data?: Analysis
  placement?: Placement
  phase?: string
  finished: boolean
  busy: boolean
  remove: () => void
  first: number
  span: number
}) {
  const { name, source } = clip
  const warning = syncWarning(source, info)
  const audio = data && 'duration' in data ? data : null
  const error = data && 'error' in data ? warning || data.error : ''
  const size = audio
    ? audio.duration.toFixed(2) + ' s'
    : source instanceof File
      ? (source.size / 1024 ** 2).toFixed(2) + ' MiB'
      : 'Demo'
  let status = phase
    ? phase + '…'
    : audio
      ? 'Ready'
      : warning || (info?.failed ? 'Cannot preview' : 'Queued')
  if (finished) status = 'No match'
  if (placement)
    status =
      placement.via === null
        ? 'Reference'
        : (placement.seconds > 0 ? '+' : '') + placement.seconds.toFixed(4) + ' s'
  return (
    <div className="row" style={{ '--track': 'var(--track-' + (index % 4) + ')' } as CSSProperties}>
      <button
        className="track-icon"
        onClick={preview}
        aria-label={'Preview ' + name}
        title={'Preview ' + name}
      >
        {info?.thumbnail && <img src={info.thumbnail} alt="" />}
        <Play size={16} fill="currentColor" />
      </button>
      <div className="clip-label">
        <span className="truncate" title={name}>
          {name}
        </span>
        <small className="truncate" title={describe(info)}>
          {info && !info.failed ? describe(info, false) : size}
        </small>
      </div>
      {span > 0 &&
        (placement && audio ? (
          <Wave
            peaks={audio.peaks}
            left={(placement.seconds - first) / span}
            width={audio.duration / span}
          />
        ) : (
          <div className="gap" aria-hidden="true" />
        ))}
      <span
        className={
          'status ' +
          (error || (!placement && (warning || info?.failed)) ? 'bad' : placement ? 'good' : '')
        }
      >
        {error || status}
      </span>
      <button className="icon" disabled={busy} aria-label={'Remove ' + name} onClick={remove}>
        <X size={17} />
      </button>
    </div>
  )
}

export function Workspace({
  session,
  browse,
  dragging,
}: {
  session: Session
  browse: () => void
  dragging: boolean
}) {
  const { clips, job, analysis, result, preferred, notice, replace, choose, sync, stop } = session
  const info = session.metadata
  const [preview, setPreview] = useState<number | 'grid' | null>(null)
  const { first, span } = bounds(result, analysis)
  const count = clips.length
  const matched = Object.keys(result ?? {}).length
  const busy = !!job
  const current = job && clips.find((c) => c.id === job.current)
  const summary =
    notice ||
    (job
      ? job.phase + ' ' + current?.name + '…'
      : result
        ? matched
          ? matched + ' of ' + count + ' clips aligned'
          : 'No clear match. Try clips with more shared sound.'
        : count === 1
          ? 'Add another clip to sync.'
          : count + ' clips imported')
  const allDemo = clips.every((c) => !(c.source instanceof File))
  return (
    <div className="workspace">
      <div className="toolbar">
        <div>
          <h1>
            {busy ? (
              <>
                Listening <em>closely…</em>
              </>
            ) : matched === count ? (
              <>
                Case <em>closed.</em>
              </>
            ) : result && !matched ? (
              <>
                No <em>leads.</em>
              </>
            ) : (
              <>
                Your <em>clips.</em>
              </>
            )}
          </h1>
          <p className="summary" role="status">
            {!!matched && <Check size={17} />} {summary}
          </p>
        </div>
        <div className="tools">
          <button
            className="icon"
            disabled={busy}
            onClick={() => replace([])}
            aria-label="Clear all clips"
            title="Clear all clips"
          >
            <Trash2 size={18} />
          </button>
          <button className="secondary" onClick={() => setPreview('grid')}>
            <LayoutGrid size={17} />
            Preview
          </button>
          <button className="secondary" onClick={browse} disabled={busy}>
            <Plus size={18} />
            Add clips
          </button>
        </div>
      </div>
      <section className={'queue' + (span ? ' aligned' : '')} aria-label="Clip queue">
        <div className="columns" aria-hidden="true">
          <span>
            {allDemo ? 'Demo clips' : 'Clips'} ({count})
          </span>
          {span > 0 && (
            <div className="ruler">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <span key={t}>{(first + t * span).toFixed(2)}s</span>
              ))}
            </div>
          )}
          <span>{span ? 'Offset' : 'Status'}</span>
        </div>
        <div className="rows">
          {clips.map((clip, i) => (
            <TrackRow
              key={clip.id}
              clip={clip}
              info={info[clip.id]}
              preview={() => setPreview(i)}
              index={i}
              data={analysis[clip.id]}
              placement={result?.[clip.id]}
              phase={job?.current === clip.id ? job.phase : undefined}
              finished={!!result}
              busy={busy}
              remove={() => replace(clips.filter((c) => c.id !== clip.id))}
              first={first}
              span={span}
            />
          ))}
        </div>
        <div className="settings">
          <label>
            Reference
            <select value={preferred} disabled={busy} onChange={(e) => choose(e.target.value)}>
              <option value="">Auto</option>
              {clips.map((c, i) => (
                <option key={c.id} value={c.id}>
                  {i + 1}. {c.name}
                </option>
              ))}
            </select>
          </label>
          {busy ? (
            <button className="secondary" onClick={() => stop('Sync cancelled.')}>
              <X size={17} />
              Cancel
            </button>
          ) : (
            <button className="primary" disabled={count < 2} onClick={() => void sync()}>
              <AudioLines size={19} />
              Sync clips
            </button>
          )}
        </div>
      </section>
      {preview !== null && (
        <Preview
          clips={clips}
          initial={preview}
          close={() => setPreview(null)}
          info={info}
          analysis={analysis}
        />
      )}
      <div className="hint">
        {dragging
          ? 'Release to add more clips'
          : matched
            ? 'Offsets show when each clip starts relative to the reference.'
            : 'Drop more files here · Sync needs 3–30 seconds of audio and up to 32 MiB per clip'}
        {allDemo && (
          <button onClick={() => replace([])} disabled={busy}>
            Exit demo
          </button>
        )}
      </div>
    </div>
  )
}
