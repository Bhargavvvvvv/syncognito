import { BlobSource, Input, MP4, QTFF, WEBM, MATROSKA } from 'mediabunny'

// Video playback alone doesn't tell us whether the container has an audio track.
// Only inspect local containers. No playlists or external sources.
export async function hasAudio(file: File, signal: AbortSignal) {
  signal.throwIfAborted()
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
  const dispose = () => input.dispose()
  signal.addEventListener('abort', dispose, { once: true })
  try {
    return (await input.getAudioTracks()).length > 0
  } finally {
    signal.removeEventListener('abort', dispose)
    if (!input.disposed) dispose()
  }
}
