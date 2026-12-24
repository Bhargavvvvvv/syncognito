import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, CircleHelp, LockKeyhole, Moon, Sun, X } from 'lucide-react'
import { maxMiB, maxSeconds } from './audio/clips'

const repo = 'https://github.com/Bhargavvvvvv/syncognito'
const panels = {
  'how-it-works': {
    title: 'How it works',
    copy: (
      <>
        <ol>
          <li>
            <b>Bring the evidence.</b> Preview clips individually or in groups of four. For sync,
            each needs 3 seconds to {maxSeconds / 60} minutes of audio and a file size up to{' '}
            {maxMiB / 1024} GiB. Large files need a compatible streaming decoder.
          </li>
          <li>
            <b>Listen in.</b> Drag a waveform in the clip list to seek. Press Space to play or pause
            and use the arrow keys to step through the audio. The download icon saves a WAV.
          </li>
          <li>
            <b>Find the overlap.</b> Select <b>Sync clips</b>. Auto picks a well-connected recording
            in the largest group. Pick a reference yourself if you want a specific clip to start at
            zero.
          </li>
          <li>
            <b>Read the offsets.</b> A plus means the clip starts later than the reference. A minus
            means it starts earlier. Recordings can also match through other clips.
          </li>
          <li>
            <b>Check the clues.</b> Select a confidence score to see which sounds line up. Amber
            flags mark timing worth a second listen.
          </li>
          <li>
            <b>Fine-tune.</b> Open <b>Edit timing</b> after sync. Drag a track, zoom with + or −, or
            enter its start in milliseconds. With a track selected, use ← or → for 1 ms and hold
            Shift for 10 ms. Use the ruler to seek.
          </li>
          <li>
            <b>Take it to the edit.</b> Choose <b>Export timeline</b> for Premiere Pro, DaVinci
            Resolve or Final Cut Pro. Select ZIP to include your media and exact offsets.
          </li>
        </ol>
        <p>
          Allow at least three seconds of distinctive shared sound, or a third of the shorter clip
          if longer. Each run shows one connected group. Try a different reference for unmatched
          clips.
        </p>
        <p>
          <b>Play synced</b> uses your edits. <b>Preview</b> plays the original files from their own
          start times.
        </p>
      </>
    ),
  },
  privacy: {
    title: 'No witnesses.',
    copy: (
      <>
        <p>
          <b>Your clips stay on this device.</b> Syncognito reads the files you select and compares
          their sound inside your browser. It sends no recordings, filenames or sync results to a
          server.
        </p>
        <p>
          <b>Closing the tab or refreshing clears the session.</b> The app saves your colour theme
          in this browser when you change it. It has no accounts or analytics.
        </p>
        <p>
          The host receives normal page requests for the app and its fonts. Following the GitHub
          link opens a separate website.
        </p>
      </>
    ),
  },
}

function ThemeSwitch() {
  const [light, setLight] = useState(() => document.documentElement.dataset.theme === 'light')
  function toggle() {
    const theme = light ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', theme === 'light' ? '#f7f6ed' : '#141513')
    setLight(!light)
    try {
      localStorage.setItem('syncognito-theme', theme)
    } catch {
      /* Storage is optional. */
    }
  }
  const label = light ? 'Switch to dark mode' : 'Switch to light mode'
  return (
    <button aria-label={label} title={label} onClick={toggle} className="icon theme">
      {light ? <Moon size={19} /> : <Sun size={20} />}
    </button>
  )
}

function currentPanel(): keyof typeof panels | null {
  const hash = location.hash.slice(1)
  return hash === 'privacy' || hash === 'how-it-works' ? hash : null
}

export function Shell({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [panel, setPanel] = useState(currentPanel)
  useEffect(() => {
    const update = () => setPanel(currentPanel())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    if (panel) dialog.current?.showModal()
    else dialog.current?.close()
  }, [panel])
  function close() {
    history.replaceState(null, '', location.pathname + location.search)
    setPanel(null)
  }
  return (
    <>
      <header className="bar">
        <div className="brand">
          <img src="/mark.svg" width="42" alt="" />
          syncognito
        </div>
        <nav className="flex items-center">
          <a href="#how-it-works" aria-haspopup="dialog">
            <CircleHelp size={17} />
            How it works
          </a>
          <ThemeSwitch />
        </nav>
      </header>
      {children}
      <footer className="bar">
        <span>
          <LockKeyhole size={15} />
          No uploads. No accounts. No witnesses.
        </span>
        <nav className="flex items-center">
          <a href="#privacy" aria-haspopup="dialog">
            Privacy
          </a>
          <a href={repo} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={15} />
          </a>
        </nav>
      </footer>
      <dialog
        ref={dialog}
        onCancel={close}
        aria-labelledby="panel-title"
        onClick={(e) => {
          if (e.target === dialog.current) close()
        }}
      >
        <article className="help-panel">
          <div className="flex justify-between items-center">
            <h2 id="panel-title">{panel && panels[panel].title}</h2>
            <button className="icon" aria-label="Close" onClick={close}>
              <X size={21} />
            </button>
          </div>
          {panel && panels[panel].copy}
        </article>
      </dialog>
    </>
  )
}
