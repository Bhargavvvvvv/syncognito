import { useRef, useState, type DragEvent } from 'react'
import {
  ArrowUpRight,
  AudioLines,
  Check,
  CircleHelp,
  FileAudio2,
  FileVideo2,
  FolderOpen,
  LockKeyhole,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { demoClips, makeClip, maxMiB, maxSeconds, type Clip } from './audio/clips'
import { useSession, type Analysis } from './useSession'
import type { Alignment } from './audio/session'

const repo = 'https://github.com/Bhargavvvvvv/syncognito'

function Header() {
  const help = useRef<HTMLDialogElement>(null)
  return (
    <header className="flex items-center justify-between">
      <div className="flex items-center gap-2.5 font-extrabold brand">
        <img src="/mark.svg" width="36" alt="" />
        Syncognito
      </div>
      <nav className="flex items-center">
        <button onClick={() => help.current?.showModal()}>
          <CircleHelp size={17} />
          How it works
        </button>
        <a href={repo} target="_blank" rel="noreferrer">
          GitHub <ArrowUpRight size={17} />
        </a>
      </nav>
      <dialog ref={help} aria-labelledby="help-title">
        <div className="flex justify-between items-center">
          <h2 id="help-title">How it works</h2>
          <button className="icon" aria-label="Close" onClick={() => help.current?.close()}>
            <X />
          </button>
        </div>
        <ol className="list-decimal pl-5">
          <li>
            Choose two or more clips from the same event. Keep each clip between 3 and {maxSeconds}{' '}
            seconds and at most {maxMiB} MiB.
          </li>
          <li>
            Select <b>Sync clips</b>. Auto starts with the longest readable clip and looks for
            shared audio. You can also pick a reference.
          </li>
          <li>
            Read the start times relative to the reference. A negative offset starts earlier. Clips
            can also match through other recordings.
          </li>
        </ol>
        <p>
          Include at least 3 seconds of distinctive shared sound, or a third of the shorter clip if
          longer. The current version shows one connected group. Try a different reference for
          unmatched clips.
        </p>
        <p>
          WAV is recommended. MP4, MOV, WebM and other formats depend on your browser’s audio
          decoder. Files stay on this device. Refreshing clears the session.
        </p>
      </dialog>
    </header>
  )
}

function Timeline({
  clips,
  result,
  analysis,
}: {
  clips: Clip[]
  result: Alignment
  analysis: Record<string, Analysis>
}) {
  const tracks = clips.flatMap(({ id, name }) => {
    const data = analysis[id],
      placement = result[id]
    if (!placement || !data || 'error' in data) return []
    return [{ id, name, ...data, ...placement }]
  })
  if (!tracks.length) return null
  const first = Math.min(...tracks.map((t) => t.seconds))
  const span = Math.max(...tracks.map((t) => t.seconds + t.duration)) - first
  return (
    <section className="timeline" aria-label="Aligned waveforms">
      <div className="flex items-center justify-between mb-5">
        <h2>Aligned waveforms</h2>
        <small>{span.toFixed(3)} s</small>
      </div>
      {tracks.map(({ id, name, seconds, duration, peaks }, i) => (
        <div key={id} className="wave">
          <span className="truncate" title={name}>
            {name}
          </span>
          <div className="lane">
            <svg
              viewBox="0 0 720 60"
              preserveAspectRatio="none"
              style={{
                marginLeft: (100 * (seconds - first)) / span + '%',
                width: (100 * duration) / span + '%',
                color: ['#c1fc69', '#b8a2ff', '#80d7fe', '#ffba86'][i % 4],
              }}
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
        </div>
      ))}
    </section>
  )
}

function App() {
  const { clips, job, analysis, result, preferred, notice, replace, choose, sync, stop } =
    useSession()
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const browse = () => input.current?.click()
  const count = clips.length
  const matched = Object.keys(result ?? {}).length
  const busy = !!job
  function add(files: FileList | null) {
    if (!files?.length || busy) return
    replace([...clips, ...Array.from(files, (file) => makeClip(file, file.name))])
  }
  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    add(event.dataTransfer.files)
  }
  function demo() {
    const batch = demoClips()
    replace(batch)
    void sync(batch)
  }
  const summary =
    notice ||
    (job
      ? job.phase + ' ' + clips.find((c) => c.id === job.current)?.name + '…'
      : result
        ? matched
          ? matched + ' of ' + count + ' clips aligned'
          : 'No clear match. Try clips with more shared sound.'
        : count === 1
          ? 'Add another clip to sync.'
          : count + ' clips ready')
  return (
    <>
      <Header />
      <main
        className={dragging ? 'dragging' : ''}
        onDragOver={(e) => {
          e.preventDefault()
          if (!busy) setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
            setDragging(false)
        }}
        onDrop={drop}
      >
        <input
          aria-label="Choose clips"
          ref={input}
          hidden
          multiple
          type="file"
          accept="audio/*,video/*,.mov,.wav,.mp4,.webm"
          onChange={(e) => {
            add(e.target.files)
            e.target.value = ''
          }}
        />
        {!count ? (
          <div className="intro">
            <h1>
              Get your clips in <em>sync.</em>
            </h1>
            <p className="subtitle">
              Align multiple video and audio clips using the sound they share.
            </p>
            <section className="dropzone" aria-label="Import clips">
              <Artwork />
              <h2>{dragging ? 'Release to add your clips' : 'Drop your clips here'}</h2>
              <p>Choose two or more recordings of the same event.</p>
              <div className="flex actions items-center justify-center gap-3">
                <button className="primary" onClick={browse}>
                  <FolderOpen size={19} />
                  Browse files
                </button>
                <button className="secondary" onClick={demo}>
                  <Play size={16} fill="currentColor" />
                  Try demo
                </button>
              </div>
              <small>
                3–{maxSeconds} sec per clip <span>·</span> {maxMiB} MiB max each
              </small>
            </section>
          </div>
        ) : (
          <div className="workspace">
            <div className="toolbar flex items-center justify-between gap-4 flex-wrap">
              <h1>
                Clips <sup>{count}</sup>
              </h1>
              <div className="flex gap-2">
                <button
                  className="icon"
                  disabled={busy}
                  onClick={() => replace([])}
                  aria-label="Clear all clips"
                  title="Clear all clips"
                >
                  <Trash2 size={18} />
                </button>
                <button className="secondary" onClick={browse} disabled={busy}>
                  <Plus size={18} />
                  Add clips
                </button>
              </div>
            </div>
            <section className="queue" aria-label="Clip queue">
              <div className="rows">
                {clips.map((clip, i) => {
                  const { id, name, source } = clip
                  const data = analysis[id],
                    placement = result?.[id]
                  const Icon =
                    source instanceof File && source.type.startsWith('video')
                      ? FileVideo2
                      : FileAudio2
                  const error = data && 'error' in data ? data.error : ''
                  return (
                    <div className="row" key={id}>
                      <span className="index">{String(i + 1).padStart(2, '0')}</span>
                      <Icon size={20} className="file-icon" />
                      <span className="name truncate" title={name}>
                        {name}
                      </span>
                      <small>
                        {data && 'duration' in data
                          ? data.duration.toFixed(2) + ' s'
                          : source instanceof File
                            ? (source.size / 1024 ** 2).toFixed(2) + ' MiB'
                            : 'Demo'}
                      </small>
                      <span className={error ? 'status bad' : placement ? 'status good' : 'status'}>
                        {error ||
                          (placement
                            ? placement.via === null
                              ? 'Reference'
                              : (placement.seconds > 0 ? '+' : '') +
                                placement.seconds.toFixed(4) +
                                ' s'
                            : result
                              ? 'No match'
                              : job?.current === id
                                ? job.phase + '…'
                                : data
                                  ? 'Read'
                                  : 'Queued')}
                      </span>
                      <button
                        className="icon"
                        disabled={busy}
                        aria-label={'Remove ' + name}
                        onClick={() => replace(clips.filter((c) => c.id !== id))}
                      >
                        <X size={17} />
                      </button>
                    </div>
                  )
                })}
              </div>
              <div className="settings flex flex-wrap items-center justify-between gap-4">
                <label className="flex items-center gap-3">
                  Reference
                  <select
                    value={preferred}
                    disabled={busy}
                    onChange={(e) => choose(e.target.value)}
                  >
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
            <p className="summary" role="status">
              {!!matched && <Check size={17} />} {summary}
            </p>
            {result && <Timeline clips={clips} analysis={analysis} result={result} />}
            <p className="hint">Drop more files here · 3–30 seconds and up to 32 MiB per clip</p>
          </div>
        )}
        <footer className="flex gap-2 justify-center items-center">
          <LockKeyhole size={15} />
          Processed in your browser. No files uploaded.
        </footer>
      </main>
    </>
  )
}
export default App
