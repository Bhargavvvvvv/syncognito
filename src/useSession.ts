import { useReducer, useEffect, useRef, useState } from 'react'
import { decode, type Clip } from './audio/clips'
import { editHistory, initialHistory } from './media/edits'
import { useMediaInfo, syncWarning } from './media/metadata'
import type { Alignment, Report } from './audio/session'
import { sampleRate } from './audio/offset'
import type { Request, Reply } from './audio/worker'

export type Analysis = { duration: number } | { error: string }
type Job = { current: string; phase: 'Reading' | 'Matching' }

export function useSession() {
  const [clips, setClips] = useState<Clip[]>([])
  const metadata = useMediaInfo(clips)
  const [history, edit] = useReducer(editHistory, initialHistory)
  const [preferred, setPreferred] = useState('')
  const [analysis, setAnalysis] = useState<Record<string, Analysis>>({})
  const [result, setResult] = useState<Alignment | null>(null)
  const [report, setReport] = useState<Report>({})
  const [job, setJob] = useState<Job | null>(null)
  const [notice, setNotice] = useState('')
  const active = useRef<Worker | null>(null)
  useEffect(() => () => active.current?.terminate(), [])

  function stop(message = '') {
    active.current?.terminate()
    active.current = null
    setJob(null)
    setNotice(message)
  }
  function reset() {
    stop()
    setAnalysis({})
    setResult(null)
    setReport({})
    edit({ type: 'clear' })
  }
  function replace(next: Clip[]) {
    reset()
    setClips(next)
    if (!next.some((c) => c.id === preferred)) setPreferred('')
  }
  function choose(id: string) {
    reset()
    setPreferred(id)
  }

  async function sync(batch: Clip[] = clips) {
    reset()
    if (batch.length < 2) return
    try {
      const worker = new Worker(new URL('./audio/worker.ts', import.meta.url), { type: 'module' })
      active.current = worker
      const send = (request: Request, transfer: Transferable[] = []) =>
        worker.postMessage(request, transfer)
      worker.onerror = () => {
        if (active.current === worker) stop('Processing failed. Try a smaller batch.')
      }
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (active.current !== worker) return
        if (data.type === 'matching') setJob({ current: data.id, phase: 'Matching' })
        else {
          setReport(data.report)
          setResult(data.placements)
          stop()
        }
      }
      const readable = new Set<string>()
      // Decode one file at a time. Transfer the PCM buffer to the worker and
      // release the sync buffers when matching finishes. Display peaks are independent.
      for (const clip of batch) {
        const id = clip.id
        setJob({ current: id, phase: 'Reading' })
        let audio
        try {
          const warning = syncWarning(clip.source, metadata[id])
          if (warning) throw new Error(warning)
          audio = await decode(clip.source)
        } catch (error) {
          if (active.current !== worker) return
          const reason =
            error instanceof Error && error.name === 'Error'
              ? error.message
              : 'Cannot read audio. Try WAV.'
          setAnalysis((old) => ({ ...old, [id]: { error: reason } }))
          continue
        }
        if (active.current !== worker) return
        const info = { duration: audio.length / sampleRate }
        setAnalysis((old) => ({ ...old, [id]: info }))
        readable.add(id)
        send({ type: 'add', track: { id, samples: audio } }, [audio.buffer])
      }
      if (readable.size < 2) return stop('Add at least two readable clips.')
      if (preferred && !readable.has(preferred))
        return stop('Choose a readable reference or use Auto.')
      send({ type: 'align', preferred })
    } catch {
      stop('Could not start the sync worker. Reload and try again.')
    }
  }
  return {
    clips,
    metadata,
    preferred,
    analysis,
    result,
    report,
    history,
    edit,
    job,
    notice,
    replace,
    choose,
    sync,
    stop,
  }
}
