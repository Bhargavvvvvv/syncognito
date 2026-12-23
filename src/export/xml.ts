import type { Project, Track } from './project'
import { sampleRate } from '../audio/offset'

function xml(value: string) {
  return Array.from(value, (c) =>
    c.charCodeAt(0) < 32 || c === '\uFFFE' || c === '\uFFFF' ? ' ' : c,
  )
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function note(t: Track) {
  return `Syncognito offset ${t.offset > 0 ? '+' : ''}${t.offset.toFixed(6)} s${t.edited ? ' (manual)' : ''}${t.reference ? ' (reference)' : ''}`
}

// Final Cut Pro 7 interchange XML. Each camera and its audio channels
// share one file ID. Track indices refer to the destination in links and
// the channel inside the original file in sourcetrack.
function rate(r: number) {
  return `<rate><timebase>${Math.round(r)}</timebase><ntsc>${Number.isInteger(r) ? 'FALSE' : 'TRUE'}</ntsc></rate>`
}
function picture(r: number, width: number, height: number) {
  return `<samplecharacteristics>${rate(r)}<width>${width}</width><height>${height}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics>`
}
function sound(hz: number) {
  return `<samplecharacteristics><samplerate>${hz}</samplerate></samplecharacteristics>`
}
function timecode(r: number) {
  return `<timecode>${rate(r)}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>`
}
function legacy(p: Project) {
  const video: string[] = [],
    audio: string[] = []
  for (const t of p.tracks) {
    const { id, nativeRate: r, source } = t
    const name = xml(t.filename)
    const v = source.video
    const channels = source.channels
    const file = `<file id="file-${id}"><name>${name}</name><pathurl>${xml(t.url)}</pathurl>${rate(r)}<duration>${t.sourceFrames}</duration>${timecode(r)}
<media>${v ? `<video>${picture(r, v.width, v.height)}</video>` : ''}<audio>${source.sampleRate ? sound(source.sampleRate) : ''}<channelcount>${channels}</channelcount></audio></media></file>`
    const items = Array.from({ length: channels }, (_, i) => ({
      id: `a-${id}-${i + 1}`,
      type: 'audio',
      index: audio.length + i + 1,
      channel: i + 1,
    }))
    if (v) items.unshift({ id: `v-${id}`, type: 'video', index: video.length + 1, channel: 1 })
    const links =
      items.length === 1
        ? ''
        : items
            .map(
              (item) =>
                `<link><linkclipref>${item.id}</linkclipref><mediatype>${item.type}</mediatype><trackindex>${item.index}</trackindex><clipindex>1</clipindex>${channels === 2 && item.type === 'audio' ? '<groupindex>1</groupindex>' : ''}</link>`,
            )
            .join('')
    items.forEach((item, index) => {
      const tracks = item.type === 'video' ? video : audio
      tracks.push(`<track><clipitem id="${item.id}">
<name>${name}</name><enabled>TRUE</enabled><duration>${t.sourceFrames}</duration>${rate(r)}
<start>${t.start}</start><end>${t.end}</end><in>0</in><out>${t.sourceFrames}</out>
${index === 0 ? file : `<file id="file-${id}"/>`}
<sourcetrack><mediatype>${item.type}</mediatype><trackindex>${item.channel}</trackindex></sourcetrack>
${links}<logginginfo><lognote>${note(t)}</lognote></logginginfo>
</clipitem><enabled>TRUE</enabled><locked>FALSE</locked></track>`)
    })
  }
  return `<!DOCTYPE xmeml>
<xmeml version="5">
<sequence id="syncognito"><name>${xml(p.name)}</name><duration>${p.frames}</duration>${rate(p.rate)}${timecode(p.rate)}
<media><video><format>${picture(p.rate, p.width, p.height)}</format>
${video.join('\n')}
</video><audio><format>${sound(48000)}</format>
${audio.join('\n')}
</audio></media></sequence>
</xmeml>`
}

// Modern FCPXML uses rational seconds. Connect each camera above a
// full-length primary gap and each standalone recording below it.
function time(frames: number, r: number) {
  if (!frames) return '0s'
  return Number.isInteger(r) ? `${frames}/${r}s` : `${frames * 1001}/${Math.round(r) * 1000}s`
}
function exact(seconds: number) {
  return time(Math.round(seconds * sampleRate), sampleRate)
}
function modern(p: Project) {
  const formats: string[] = [],
    assets: string[] = [],
    clips: string[] = []
  function format(id: string, r: number, width: number, height: number) {
    formats.push(
      `<format id="${id}" frameDuration="${time(1, r)}" width="${width}" height="${height}"/>`,
    )
  }
  format('sequence-format', p.rate, p.width, p.height)
  let above = 0,
    below = 0
  for (const t of p.tracks) {
    const { source, id } = t
    const v = source.video
    const name = xml(t.filename)
    if (v) format(`format-${id}`, t.nativeRate, v.width, v.height)
    const duration = v ? time(t.sourceFrames, t.nativeRate) : exact(t.length)
    const video = v ? ` hasVideo="1" videoSources="1" format="format-${id}"` : ''
    const hz = source.sampleRate ? ` audioRate="${source.sampleRate}"` : ''
    assets.push(`<asset id="asset-${id}" name="${name}" start="0s" duration="${duration}"${video} hasAudio="1" audioSources="1" audioChannels="${source.channels}"${hz}>
<media-rep kind="original-media" src="${xml(t.url)}"/></asset>`)
    const start = v ? time(t.start, p.rate) : exact(t.seconds)
    const length = v ? time(t.frames, p.rate) : duration
    clips.push(
      `<asset-clip name="${name}" ref="asset-${id}" lane="${v ? ++above : --below}" offset="${start}" start="0s" duration="${length}"><note>${note(t)}</note></asset-clip>`,
    )
  }
  const span = time(p.frames, p.rate)
  return `<!DOCTYPE fcpxml>
<fcpxml version="1.10">
<resources>
${formats.join('\n')}
${assets.join('\n')}
</resources>
<library><event name="Syncognito"><project name="${xml(p.name)}">
<sequence format="sequence-format" duration="${span}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
<spine><gap name="Syncognito" offset="0s" start="0s" duration="${span}">
${clips.join('\n')}
</gap></spine>
</sequence></project></event></library>
</fcpxml>`
}

export function timelineXml(project: Project) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    (project.modern ? modern(project) : legacy(project)) +
    '\n'
  )
}
