import { useRef, useState, type DragEvent } from 'react'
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

  return (
    <Shell>
      <main
        className={dragging ? 'dragging' : ''}
        onDragOver={(e) => {
          e.preventDefault()
          if (!job && e.dataTransfer.types.includes('Files')) setDragging(true)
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
          </div>
        )}
      </main>
    </Shell>
  )
}
export default App
