import { useMemo, useState, type CSSProperties } from 'react'
import {
  TriangleAlert,
  FileOutput,
  AudioLines,
  Check,
  Play,
  Maximize2,
  LayoutGrid,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import type { useSession, Analysis } from './useSession'
import type { Cue } from './media/timeline'
import { ExportDialog } from './export/ExportDialog'
import { Confidence, Evidence, needsReview } from './Confidence'
import type { Assessment } from './audio/session'
import type { Clip } from './audio/clips'
import { timeline } from './media/timeline'
import { SyncedPlayer } from './media/SyncedPlayer'
import { Waveform } from './media/Waveform'
import { DownloadAudio } from './media/Download'
import { Preview } from './media/Preview'
import { describe, playbackMiB, syncWarning, type MediaInfo } from './media/metadata'

type Session = ReturnType<typeof useSession>
function TrackRow({
  clip,
  info,
  preview,
  index,
  data,
  placement,
  check,
  inspect,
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
  placement?: Cue
  check?: Assessment
  inspect: () => void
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
  const error = data && 'error' in data ? warning || data.error : (info?.extractionError ?? '')
  const duration = info?.duration ?? audio?.duration ?? 0
  const size = audio
    ? audio.duration.toFixed(2) + ' s'
    : source instanceof File
      ? (source.size / 1024 ** 2).toFixed(2) + ' MiB'
      : 'Demo'
  let status = phase
    ? phase + '…'
    : audio
      ? 'Ready'
      : warning || (info?.peaks ? 'Ready' : 'Extracting…')
  if (finished) status = warning || 'No match'
  if (placement)
    status =
      placement.reference && !placement.edited
        ? 'Reference'
        : (placement.start > 0 ? '+' : '') + placement.start.toFixed(4) + ' s'
  return (
    <div className="row" style={{ '--track': 'var(--track-' + (index % 4) + ')' } as CSSProperties}>
      <button
        className="track-icon"
        onClick={preview}
        aria-label={'Preview ' + name}
        title={'Preview ' + name}
      >
        {info?.thumbnail && <img src={info.thumbnail} alt="" />}
        <Maximize2 size={16} />
      </button>
      <div className="clip-label">
        <span className="truncate" title={name}>
          {name}
        </span>
        <small className="truncate" title={describe(info)}>
          {info && !info.failed ? describe(info, false) : size}
        </small>
      </div>
      {info?.peaks && duration > 0 ? (
        <Waveform
          clip={clip}
          peaks={info.peaks}
          duration={duration}
          left={placement && span ? (placement.start - first) / span : 0}
          width={placement && span ? Math.min(1, (audio?.duration ?? duration) / span) : 1}
        />
      ) : (
        <div className="pending-wave">
          {info?.extractionError ? (
            '—'
          ) : (
            <progress
              aria-label={'Extracting audio ' + name}
              value={info?.progress || undefined}
              max={100}
            />
          )}
        </div>
      )}
      {finished && <Confidence check={check} name={name} cue={placement} open={inspect} />}
      <span
        className={
          'status ' +
          (error || (!placement && (warning || info?.failed)) ? 'bad' : placement ? 'good' : '')
        }
      >
        {!error && placement?.edited && <small className="manual-tag">Manual</small>}
        {error || status}
      </span>
      <div className="row-actions">
        {info?.peaks && <DownloadAudio clip={clip} duration={duration} />}
        <button className="icon" disabled={busy} aria-label={'Remove ' + name} onClick={remove}>
          <X size={17} />
        </button>
      </div>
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
  const { history, edit, report } = session
  const [exporting, setExporting] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  type PreviewMode =
    number | 'grid' | { autoplay: boolean; include: true | Set<string>; selected?: string }
  const [preview, setPreview] = useState<PreviewMode | null>(null)
  function pauseAuditions() {
    document.querySelectorAll<HTMLAudioElement>('audio.audition').forEach((el) => el.pause())
  }
  function openPreview(value: PreviewMode) {
    pauseAuditions()
    setPreview(value)
  }
  const aligned = useMemo(
    () => timeline(clips, analysis, result, history.current),
    [clips, analysis, result, history],
  )
  const placed = new Map(aligned.cues.map((c) => [c.clip.id, c]))
  const flagged = clips.filter(({ id }) => report[id] && needsReview(report[id], placed.get(id)))
  const inspected = clips.find((c) => c.id === detail && report[c.id])
  const nextFlag = flagged.length
    ? flagged[(flagged.findIndex((c) => c.id === detail) + 1) % flagged.length]
    : undefined
  function inspect(id: string) {
    pauseAuditions()
    setDetail(id)
  }
  const player = preview && typeof preview === 'object' ? preview : null
  const tracks = useMemo(
    () => (player ? timeline(clips, analysis, result, history.current, player.include) : null),
    [clips, analysis, result, history, player],
  )
  const canEdit = result && Object.values(analysis).filter((data) => 'duration' in data).length >= 2
  const { first, span } = aligned
  const count = clips.length
  const matched = aligned.cues.length
  const busy = !!job
  const current = job && clips.find((c) => c.id === job.current)
  const progress = current && info[current.id]?.progress
  const summary =
    notice ||
    (job
      ? job.phase +
        ' ' +
        current?.name +
        '… ' +
        (clips.findIndex((c) => c.id === job.current) + 1) +
        '/' +
        count +
        (progress ? ' · ' + progress + '%' : '')
      : result
        ? matched
          ? matched + ' of ' + count + ' clips aligned'
          : 'No clear match. Use Edit timing to align clips manually.'
        : count === 1
          ? 'Add another clip to sync.'
          : count + ' clips imported')
  const audioMiB = playbackMiB(clips, info)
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
            ) : matched && flagged.length ? (
              <>
                Check the <em>clues.</em>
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
          <div className="summary-line">
            <p className="summary" role="status">
              {!!matched && !flagged.length && <Check size={17} />} {summary}
            </p>
            {flagged.length > 0 && (
              <button className="review-flags" onClick={() => inspect(flagged[0].id)}>
                <TriangleAlert size={15} />
                {flagged.length} to review
              </button>
            )}
          </div>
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
          <button className="secondary" onClick={() => openPreview('grid')}>
            <LayoutGrid size={17} />
            Preview
          </button>
          <button className="secondary" onClick={browse} disabled={busy}>
            <Plus size={18} />
            Add clips
          </button>
        </div>
      </div>
      {audioMiB >= 256 && (
        <p className="memory-warning">
          Editing this batch may use about {Math.round(audioMiB)} MiB for audio alone. Try smaller
          batches if playback slows down.
        </p>
      )}
      <section
        className={'queue' + (span ? ' aligned' : '') + (result ? ' scored' : '')}
        aria-label="Clip queue"
      >
        <div className="columns" aria-hidden="true">
          <span>
            {allDemo ? 'Demo clips' : 'Clips'} ({count})
          </span>
          {span > 0 ? (
            <div className="ruler">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <span key={t}>{(first + t * span).toFixed(2)}s</span>
              ))}
            </div>
          ) : (
            <span className="wave-label">Audio waveform</span>
          )}
          {result && <span className="confidence-title">Confidence</span>}
          <span>{span ? 'Offset' : 'Status'}</span>
        </div>
        <div className="rows">
          {clips.map((clip, i) => (
            <TrackRow
              key={clip.id}
              clip={clip}
              info={info[clip.id]}
              preview={() => openPreview(i)}
              index={i}
              data={analysis[clip.id]}
              placement={placed.get(clip.id)}
              check={report[clip.id]}
              inspect={() => inspect(clip.id)}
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
            <div className="transport-actions">
              <button
                className={matched ? 'secondary' : 'primary'}
                disabled={count < 2}
                onClick={() => void sync()}
              >
                <AudioLines size={19} />
                Sync clips
              </button>
              {canEdit && (
                <button
                  className="secondary"
                  onClick={() => openPreview({ autoplay: false, include: true })}
                >
                  Edit timing
                </button>
              )}
              {!!matched && (
                <button
                  className="primary"
                  onClick={() => openPreview({ autoplay: true, include: new Set(placed.keys()) })}
                >
                  <Play size={16} fill="currentColor" /> Play synced
                </button>
              )}
              {!!matched && (
                <button
                  className="secondary"
                  onClick={() => {
                    pauseAuditions()
                    setExporting(true)
                  }}
                >
                  <FileOutput size={17} />
                  Export timeline
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      {exporting && matched > 0 && (
        <ExportDialog
          cues={aligned.cues}
          metadata={info}
          excluded={clips.filter((c) => !placed.has(c.id))}
          flagged={flagged.filter((c) => placed.has(c.id)).length}
          close={() => setExporting(false)}
          edit={() => {
            setExporting(false)
            openPreview({ autoplay: false, include: true })
          }}
        />
      )}
      {inspected && (
        <Evidence
          key={inspected.id}
          clip={inspected}
          cue={placed.get(inspected.id)}
          check={report[inspected.id]}
          peer={clips.find((c) => c.id === report[inspected.id].peer)}
          close={() => setDetail(null)}
          next={nextFlag && nextFlag.id !== inspected.id ? () => setDetail(nextFlag.id) : undefined}
          edit={() => {
            setDetail(null)
            openPreview({ autoplay: false, include: true, selected: inspected.id })
          }}
        />
      )}
      {player && tracks && tracks.cues.length > 0 && (
        <SyncedPlayer
          timeline={tracks}
          info={info}
          close={() => setPreview(null)}
          autoplay={player.autoplay}
          selected={player.selected}
          history={history}
          edit={edit}
        />
      )}
      {preview !== null && typeof preview !== 'object' && (
        <Preview clips={clips} initial={preview} close={() => setPreview(null)} info={info} />
      )}
      <div className="hint">
        {dragging
          ? 'Release to add more clips'
          : result && !matched
            ? 'Choose a different reference to retry automatic sync.'
            : Object.keys(history.current).length
              ? 'Timing edits stay until you sync again, change the reference or change the clip list.'
              : matched
                ? matched < count
                  ? 'Use Edit timing to place unmatched clips.'
                  : aligned.cues.some((c) => c.pcm)
                    ? 'Large clips use 8 kHz mono in synced playback. Exports keep the originals.'
                    : 'Drag waveforms in Edit timing to adjust the sync.'
                : 'Drag a waveform to seek. Use the download icon to save audio as WAV.'}
        {allDemo && (
          <button onClick={() => replace([])} disabled={busy}>
            Exit demo
          </button>
        )}
      </div>
    </div>
  )
}
