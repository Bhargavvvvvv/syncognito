import { useEffect, useRef, useState } from 'react'
import { Archive, Check, Download, X } from 'lucide-react'
import type { SourceInfo } from '../audio/extract.worker'
import type { MediaInfo } from '../media/metadata'
import type { Cue } from '../media/timeline'
import type { Clip } from '../audio/clips'
import {
  editors,
  rates,
  defaultRate,
  repeatedNames,
  projectFor,
  type Editor,
  type Project,
} from './project'
import { download, mediaBytes, packageFiles, timelineFile } from './download'
import { inspectSources } from './probe'
import './export.css'

type Props = {
  cues: Cue[]
  excluded: Clip[]
  flagged: number
  metadata: Record<string, MediaInfo>
  close: () => void
  edit: () => void
}

const advice: Record<Editor, string> = {
  'Premiere Pro': 'Import the XML into your project, then open the sequence.',
  'DaVinci Resolve': 'Choose File → Import → Timeline and select the XML.',
  'Final Cut Pro': 'Choose File → Import → XML and select the FCPXML.',
}

export function ExportDialog({ cues, excluded, flagged, metadata, close, edit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const job = useRef<AbortController | null>(null)
  const [snapshot] = useState(metadata)
  const [info, setInfo] = useState<SourceInfo[]>([])
  const [editor, setEditor] = useState<Editor>('Premiere Pro')
  const [name, setName] = useState('Syncognito')
  const [override, setOverride] = useState<number>()
  const [folder, setFolder] = useState('')
  const duplicate = repeatedNames(cues)
  const demo = cues.some((c) => !(c.clip.source instanceof File))
  const bytes = mediaBytes(cues)
  // Classic ZIP uses 32-bit sizes and a 16-bit file count.
  const canBundle = bytes + cues.length * 8192 + 1024 ** 2 < 2 ** 32 && cues.length < 65533
  const demoOnly = cues.every((c) => !(c.clip.source instanceof File))
  const [bundle, setBundle] = useState(canBundle && demoOnly)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const rate = override ?? defaultRate(info)
  const modern = editor === 'Final Cut Pro'
  const format = modern ? 'FCPXML' : 'XML'
  const busy = progress !== null
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    const controller = new AbortController()
    void inspectSources(cues, snapshot, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setInfo(result)
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not inspect the clips. Close this window and try again.')
      })
    return () => {
      controller.abort()
      job.current?.abort()
      el.close()
    }
  }, [cues, snapshot])
  let project: Project | undefined
  let invalid = ''
  if (info.length) {
    try {
      project = projectFor(cues, info, { editor, name, rate, bundle, folder })
    } catch (e) {
      invalid = e instanceof Error ? e.message : 'Check the export settings.'
    }
  }

  async function save() {
    if (!project || job.current) return
    const controller = new AbortController()
    job.current = controller
    setError('')
    setSaved('')
    setProgress(0)
    try {
      const file = bundle
        ? await packageFiles(project, cues, controller.signal, setProgress)
        : timelineFile(project)
      if (!controller.signal.aborted) {
        download(file)
        setSaved(file.name)
      }
    } catch {
      if (!controller.signal.aborted)
        setError('Download failed. Check that the source files are still available.')
    } finally {
      job.current = null
      setProgress(null)
    }
  }
  const drift = project ? Math.max(...project.tracks.map((t) => Math.abs(t.roundingMs))) : 0
  return (
    <dialog
      ref={dialog}
      className="export-dialog"
      aria-label="Export timeline"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <article>
        <header>
          <h2>Export timeline</h2>
          <button className="icon" aria-label="Close export" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div className="export-summary">
          {cues.length} {cues.length === 1 ? 'clip' : 'clips'}
          {project
            ? ` · ${project.width} × ${project.height} · ${project.frames} frames`
            : info.length || error
              ? ''
              : ' · Reading media…'}
          {!!flagged && <span> · {flagged} to review</span>}
        </div>
        {excluded.length > 0 && (
          <details className="export-excluded">
            <summary>{excluded.length} unplaced · excluded from export</summary>
            <p>{excluded.map((c) => c.name).join(', ')}</p>
            <button className="secondary" onClick={edit} disabled={busy}>
              Edit timing
            </button>
          </details>
        )}
        <fieldset disabled={busy} onChange={() => setSaved('')}>
          <legend>Editing app</legend>
          <div className="editor-options">
            {editors.map((app) => (
              <label key={app}>
                <input
                  className="sr-only"
                  type="radio"
                  name="editor"
                  checked={app === editor}
                  onChange={() => setEditor(app)}
                />
                {app}
              </label>
            ))}
          </div>
          <div className="export-fields">
            <label>
              Timeline name
              <input
                value={name}
                maxLength={54}
                placeholder="Syncognito"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Frame rate
              <select value={rate} onChange={(e) => setOverride(Number(e.target.value))}>
                {rates.map((r) => (
                  <option key={r} value={r}>
                    {r} fps
                  </option>
                ))}
              </select>
            </label>
          </div>
          {project && (
            <p className="export-precision">
              {!!project.shift && (
                <>All starts shifted +{Number(project.shift.toFixed(6))} s to keep early clips. </>
              )}
              {drift > 0.0001
                ? `Frame rounding changes starts by up to ${Math.ceil(drift * 100) / 100} ms. `
                : 'Starts align exactly. '}
              Exact offsets stay in clip notes.
            </p>
          )}
          <label className="package-toggle">
            <Archive size={18} />
            <span>
              Include media in ZIP <small>· {(bytes / 1024 ** 2).toFixed(1)} MiB</small>
            </span>
            <input
              type="checkbox"
              checked={bundle}
              disabled={!canBundle}
              onChange={(e) => setBundle(e.target.checked)}
            />
          </label>
          {!canBundle && (
            <p>
              This batch exceeds the ZIP size limit. Download the timeline and relink your
              originals.
            </p>
          )}
          {!bundle && (
            <label>
              Media folder (optional)
              <input
                aria-describedby="export-privacy"
                placeholder="/Volumes/Drive/Footage"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              />
            </label>
          )}
          {!bundle && (
            <p id="export-privacy" className={folder.trim() ? 'export-warning' : undefined}>
              {folder.trim()
                ? 'The XML includes filenames and your folder path. Clear the path before sharing to keep it private.'
                : 'The XML includes filenames. Leave this blank to keep your folder path private.'}
            </p>
          )}
          {bundle && !demoOnly && (
            <p className="export-warning">
              The ZIP includes original recordings and their metadata.
            </p>
          )}
          {duplicate && (
            <p className="export-warning">
              {bundle
                ? 'Duplicate filenames get unique copies in the ZIP.'
                : 'Repeated filenames need separate relinking. Use ZIP for unique copies.'}
            </p>
          )}
          {!bundle && canBundle && demo && (
            <p className="export-warning">Select ZIP to keep the generated demo audio.</p>
          )}
          {info.some((i) => !i.sampleRate || (i.video && !i.video.fps)) && (
            <p className="export-warning">
              Some source settings are unavailable. Check frame rates and audio channels after
              import.
            </p>
          )}
        </fieldset>
        <p className="export-advice">
          {bundle ? 'Unzip the timeline, media and offsets.json first. ' : ''}
          {advice[editor]}{' '}
          {bundle
            ? 'Relink to the Media folder if prompted.'
            : folder.trim()
              ? 'Relink missing files if prompted.'
              : 'Relink your original files if prompted.'}
        </p>
        {(invalid || error) && <p role="alert">{invalid || error}</p>}
        <div className="export-actions">
          {saved ? (
            <span role="status">
              <Check size={16} /> {saved}
            </span>
          ) : (
            <small>{modern ? 'FCPXML 1.10' : 'Final Cut Pro 7 XML'}</small>
          )}
          <button className="primary" disabled={!project || busy} onClick={() => void save()}>
            <Download size={18} />
            {busy ? `Packing ${progress}%` : `Download ${bundle ? 'ZIP' : format}`}
          </button>
        </div>
      </article>
    </dialog>
  )
}
