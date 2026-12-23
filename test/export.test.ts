import { expect, test } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { defaultRate, folderUrl, fps, projectFor, rates, type Options } from '../src/export/project'
import { packageFiles } from '../src/export/download'
import { timelineXml } from '../src/export/xml'
import type { Cue } from '../src/media/timeline'

const options: Options = {
  name: 'Ann & <Lee>',
  editor: 'Premiere Pro',
  rate: 24,
  folder: '/Volumes/Drive A/Show #1',
  bundle: false,
}
const cues: Cue[] = [-1.375, 0, 1.000125].map((start, index) => ({
  index,
  start,
  end: start + 8,
  reference: index === 1,
  edited: index === 2,
  unplaced: false,
  clip: {
    id: String(index),
    name: index === 1 ? 'boom.wav' : '#1 & "B".mov',
    source: new File([new Uint8Array([index, 3, 7])], 'clip'),
  },
}))
const camera = {
  channels: 2,
  sampleRate: 48000,
  video: { width: 1920, height: 1080, fps: 30000 / 1001 },
}
const sources = [
  camera,
  { channels: 1, sampleRate: 44100 },
  { ...camera, video: { ...camera.video, fps: 60 } },
]

test('frame rates use rational NTSC timing and the first known camera rate', () => {
  expect(defaultRate(sources)).toBe(29.97)
  expect(defaultRate([{ channels: 1 }])).toBe(30)
  expect(fps(23.976)).toBe(24000 / 1001)
  expect(fps(59.94)).toBe(60000 / 1001)
  for (const rate of rates) {
    const p = projectFor(cues, sources, { ...options, rate })
    expect(p.shift).toBe(1.375)
    for (const t of p.tracks)
      expect(Math.abs(t.start / fps(rate) - t.seconds)).toBeLessThanOrEqual(0.5 / fps(rate))
    expect(p.frames).toBe(p.tracks[2].end)
  }
})

test('filenames are URL encoded separately from XML and support Windows and Mac folders', () => {
  expect(folderUrl('D:\\Movie Clips\\day #2')).toBe('file://localhost/D:/Movie%20Clips/day%20%232/')
  expect(folderUrl('/Volumes/SSD 2/')).toBe('file://localhost/Volumes/SSD%202/')
  expect(() => folderUrl('https://example.com/')).toThrow()
  const xml = timelineXml(projectFor(cues, sources, options))
  expect(xml).toContain('<name>Ann &amp; &lt;Lee&gt;</name>')
  expect(xml).toContain('file://localhost/Volumes/Drive%20A/Show%20%231/%231%20%26%20%22B%22.mov')
  expect(xml).toContain('/take-3/%231%20%26%20%22B%22.mov')
})

for (const editor of ['Premiere Pro', 'DaVinci Resolve'] as const) {
  test(editor + ' has one video per angle, linked source channels and separate time bases', () => {
    const p = projectFor(cues, sources, { ...options, editor })
    const xml = timelineXml(p)
    expect(xml).toContain('<xmeml version="5">')
    expect(xml.match(/<track>/g)).toHaveLength(7)
    expect(xml.match(/<file id="file-1"/g)).toHaveLength(3)
    expect(xml.match(/<linkclipref>v-1<\/linkclipref>/g)).toHaveLength(3)
    expect(xml).toContain('<start>33</start><end>225</end>')
    expect(xml).toContain('<start>57</start><end>249</end><in>0</in><out>480</out>')
    expect(xml).toContain('<timebase>30</timebase><ntsc>TRUE</ntsc>')
    expect(xml).toContain('Syncognito offset +1.000125 s (manual)')
  })
}

test('connected Final Cut lanes use frame-aligned pictures and precise audio', () => {
  const edited = cues.map((cue, i) => (i === 1 ? { ...cue, start: 0.000125, end: 8.000125 } : cue))
  const p = projectFor(edited, sources, { ...options, editor: 'Final Cut Pro', rate: 23.976 })
  const xml = timelineXml(p)
  expect(xml).toContain('<fcpxml version="1.10">')
  expect(xml).toContain('frameDuration="1001/24000s"')
  expect(xml).toContain('lane="-1" offset="11001/8000s"')
  expect(xml).toContain('lane="2" offset="57057/24000s"')
  expect(xml.match(/<asset-clip /g)).toHaveLength(3)
  expect(xml).toContain('audioChannels="2"')
  expect(xml).toContain('Syncognito offset -1.375000 s')
})

test('ZIP keeps duplicate media distinct, preserves bytes and records exact editable offsets', async () => {
  const p = projectFor(cues, sources, { ...options, bundle: true, editor: 'Final Cut Pro' })
  const result = await packageFiles(p, cues, new AbortController().signal, () => {})
  const entries = unzipSync(new Uint8Array(await result.arrayBuffer()))
  expect(Object.keys(entries)).toHaveLength(5)
  const xml = strFromU8(entries['Ann & _Lee_.fcpxml'])
  expect(xml).toContain('./Media/%231%20%26%20_B_%20(2).mov')
  const manifest = JSON.parse(strFromU8(entries['offsets.json']))
  expect(manifest.clips[2]).toMatchObject({
    offsetSeconds: 1.000125,
    timelineSeconds: 2.375125,
    manuallyEdited: true,
  })
  for (const [i, t] of manifest.clips.entries())
    expect(Array.from(entries[t.media])).toEqual([i, 3, 7])
})

test('a later manual placement retains leading space and extreme values fail clearly', () => {
  const later = [{ ...cues[0], start: 5, end: 13 }]
  expect(projectFor(later, [camera], options).tracks[0].start).toBe(120)
  expect(() =>
    projectFor([{ ...later[0], start: 1e10, end: 1e10 + 8 }], [camera], options),
  ).toThrow('closer together')
})
