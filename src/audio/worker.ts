import { analyze, type Report, type Alignment, type Track } from './session'

export type Request = { type: 'add'; track: Track } | { type: 'align'; preferred?: string }
export type Reply =
  { type: 'matching'; id: string } | { type: 'done'; placements: Alignment; report: Report }
const tracks: Track[] = []
const send = (event: Reply) => self.postMessage(event)
self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.type === 'add') tracks.push(data.track)
  else {
    const result = analyze(tracks, data.preferred, (id) => send({ type: 'matching', id }))
    send({ type: 'done', ...result })
  }
}
