import { useEffect, useRef, useState } from 'react'
import { Download, X } from 'lucide-react'
import type { Clip } from '../audio/clips'
import { createExtractor, extract } from '../audio/extract'

export function DownloadAudio({ clip, duration }: { clip: Clip; duration: number }) {
  const active = useRef<Worker | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  useEffect(
    () => () => {
      active.current?.terminate()
      active.current = null
    },
    [],
  )
  async function save() {
    if (active.current) {
      active.current.terminate()
      active.current = null
      setProgress(null)
      return
    }
    setError('')
    const worker = createExtractor()
    active.current = worker
    setProgress(0)
    try {
      const result = await extract(worker, clip.source, duration, true, setProgress)
      if (active.current !== worker) return
      if (!('file' in result)) {
        setError('error' in result ? result.error : 'Cannot create WAV')
        return
      }
      const link = document.createElement('a')
      link.href = URL.createObjectURL(result.file)
      link.download = clip.name.replace(/\.[^.]+$/, '') + '-audio.wav'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch {
      setError('Could not export WAV')
    } finally {
      worker.terminate()
      if (active.current === worker) {
        active.current = null
        setProgress(null)
      }
    }
  }
  const label = progress === null ? 'Download WAV' : 'Cancel export'
  return (
    <button
      className="icon save-wav"
      aria-label={label + ' ' + clip.name}
      title={error || label}
      onClick={save}
    >
      {progress === null ? (
        <Download size={16} />
      ) : (
        <>
          <X size={14} />
          <small>{progress}%</small>
        </>
      )}
      {error && <span role="alert">{error}</span>}
    </button>
  )
}
