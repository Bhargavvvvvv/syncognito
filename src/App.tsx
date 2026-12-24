import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { FolderOpen, Play } from 'lucide-react'
import { Artwork } from './Artwork'
import { Shell } from './Shell'
import { Workspace } from './Workspace'
import { demoClips, makeClip, maxMiB, maxSeconds } from './audio/clips'
import { useSession } from './useSession'

function App() {
  const session = useSession()
  const { clips, job, replace, sync } = session
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const browse = () => input.current?.click()
  function add(files: FileList | null) {
    if (!files?.length || job) return
    replace([...clips, ...Array.from(files, (file) => makeClip(file, file.name))])
  }
  const importDrop = useEffectEvent(add)
  // Catch file drops over the header, footer and modal backdrops too. Otherwise
  // the browser can navigate away from an unsaved session to show the file.
  useEffect(() => {
    const blocked = () => !!job || !!document.querySelector('dialog[open]')
    function over(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      const allowed = !blocked()
      event.dataTransfer.dropEffect = allowed ? 'copy' : 'none'
      setDragging(allowed)
    }
    function leave(event: DragEvent) {
      if (!event.relatedTarget) setDragging(false)
    }
    function drop(event: DragEvent) {
      setDragging(false)
      if (!event.dataTransfer?.files.length) return
      event.preventDefault()
      if (!blocked()) importDrop(event.dataTransfer.files)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [job])

  function demo() {
    const batch = demoClips()
    replace(batch)
    void sync(batch)
  }

  return (
    <Shell>
      <main className={dragging ? 'dragging' : ''}>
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
        {clips.length ? (
          <Workspace session={session} browse={browse} dragging={dragging} />
        ) : (
          <div className="intro">
            <h1>
              Forgot to <em>clap?</em>
            </h1>
            <p className="subtitle">Sync your cameras and mics by matching their audio.</p>
            <section className="dropzone" aria-label="Import clips">
              <Artwork />
              <h2>{dragging ? 'Let go. I’ve got them.' : 'Drop your clips here'}</h2>
              <p>Two or more audio or video files from the same event</p>
              <div className="flex actions items-center justify-center">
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
                Sync limits · 3 sec–{maxSeconds / 60} min · {maxMiB / 1024} GiB per clip
              </small>
            </section>
            <p className="destinations">
              <span>Export to </span>
              <b>Premiere Pro</b> · <b>DaVinci Resolve</b> · <b>Final Cut Pro</b>
            </p>
          </div>
        )}
      </main>
    </Shell>
  )
}
export default App
