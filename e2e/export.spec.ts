import { test, expect, type Page } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { strFromU8, unzipSync } from 'fflate'
import { scene } from '../src/audio/samples'
import { sampleRate } from '../src/audio/offset'
import { pcmWav } from '../src/media/pcm'

async function save(page: Page, format: string) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download ' + format, exact: true }).click()
  const file = await download
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) }
}

test('download XML for all three editors with early video, manual edits and a separate mic', async ({
  page,
}, testInfo) => {
  const shared = scene(51, 10)
  const files: string[] = []
  for (const [name, start] of [
    ['angle & B.webm', 0],
    ['reference.wav', 1],
    ['boom.wav', 1.375],
    ['other.wav', 0],
  ] as const) {
    const file = testInfo.outputPath(name)
    const source = name === 'other.wav' ? scene(27, 10) : shared
    const input = Buffer.from(
      await pcmWav(source.slice(start * sampleRate, (start + 6) * sampleRate)).arrayBuffer(),
    )
    if (name.endsWith('.webm')) {
      execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=160x90:rate=25:duration=6',
          '-i',
          'pipe:0',
          '-c:v',
          'libvpx',
          '-speed',
          '8',
          '-threads',
          '1',
          '-c:a',
          'libopus',
          file,
        ],
        { input },
      )
    } else writeFileSync(file, input)
    files.push(file)
  }
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.locator('input[type=file]').setInputFiles(files)
  await expect(button('Export timeline')).toHaveCount(0)
  await page.getByRole('combobox').selectOption({ index: 2 })
  await button('Sync clips').click()
  await expect(page.getByRole('status')).toHaveText('3 of 4 clips aligned')
  await button('Export timeline').click()
  const dialog = page.getByRole('dialog', { name: 'Export timeline' })
  await expect(dialog.getByLabel('Frame rate')).toHaveValue('25')
  await dialog.getByText('1 unplaced', { exact: false }).click()
  await expect(dialog).toContainText('other.wav')
  await dialog.getByText('Edit timing').click()
  const start = page.getByLabel('Start in milliseconds for other.wav')
  await start.fill('1100.125')
  await start.press('Enter')
  // Opus decoder padding varies. Give the early camera an exact manual
  // start so the output frame and sample assertions have a fixed origin.
  await page.getByRole('button', { name: 'Select angle & B.webm' }).click()
  const early = page.getByLabel('Start in milliseconds for angle & B.webm')
  await early.fill('-1000')
  await early.press('Enter')
  await button('Close synced playback').click()
  await button('Export timeline').click()
  await expect(dialog).toContainText('4 clips')
  await expect(dialog).toContainText('All starts shifted +1 s')
  await dialog.getByLabel('Timeline name').fill('Case & Cut')
  await dialog.getByLabel('Media folder').fill('bad path')
  await expect(button('Download XML')).toBeDisabled()
  await dialog.getByLabel('Media folder').fill('/Shots/Day 1')
  for (const editor of ['Premiere Pro', 'DaVinci Resolve', 'Final Cut Pro']) {
    await dialog.getByText(editor, { exact: true }).click()
    const modern = editor === 'Final Cut Pro'
    const { name, bytes } = await save(page, modern ? 'FCPXML' : 'XML')
    expect(name).toBe('Case & Cut.' + (modern ? 'fcpxml' : 'xml'))
    const text = bytes.toString()
    expect(text).toContain('file://localhost/Shots/Day%201/angle%20%26%20B.webm')
    expect(text).toContain('Syncognito offset +1.100125 s (manual)')
    const parsed = await page.evaluate((text) => {
      const xml = new DOMParser().parseFromString(text, 'application/xml')
      return {
        root: xml.documentElement.nodeName,
        paths: xml.querySelectorAll('pathurl, media-rep').length,
        video: Array.from(
          xml.querySelectorAll('video > track > clipitem > start'),
          (x) => x.textContent,
        ),
        audio: Array.from(
          xml.querySelectorAll('audio > track > clipitem > start'),
          (x) => x.textContent,
        ),
        lanes: Array.from(xml.querySelectorAll('asset-clip'), (x) => [
          x.getAttribute('lane'),
          x.getAttribute('offset'),
        ]),
      }
    }, text)
    expect(parsed.paths).toBe(4)
    if (modern) {
      expect(parsed.root).toBe('fcpxml')
      expect(parsed.lanes).toEqual([
        ['1', '0s'],
        ['-1', '8000/8000s'],
        ['-2', '11000/8000s'],
        ['-3', '16801/8000s'],
      ])
    } else {
      expect(parsed.root).toBe('xmeml')
      expect(parsed.video).toEqual(['0'])
      expect(parsed.audio).toEqual(['0', '25', '34', '53'])
    }
  }
})

test('the mobile demo downloads a self-contained archive with four playable WAVs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/')
  await page.getByText('Try demo').click()
  await page.getByText('Export timeline').click()
  const dialog = page.getByRole('dialog', { name: 'Export timeline' })
  await dialog.getByText('Final Cut Pro', { exact: true }).click()
  await expect(dialog.getByLabel('Include media')).toBeChecked()
  const { name, bytes } = await save(page, 'ZIP')
  expect(name).toBe('Syncognito.zip')
  const entries = unzipSync(bytes)
  const xml = strFromU8(entries['Syncognito.fcpxml'])
  const manifest = JSON.parse(strFromU8(entries['offsets.json']))
  expect(manifest.clips.map((c: { offsetSeconds: number }) => c.offsetSeconds)).toEqual([
    0, 1.375, 3, 4.5,
  ])
  for (const c of manifest.clips) {
    expect(xml).toContain('./' + c.media.replaceAll(' ', '%20'))
    const wav = Buffer.from(entries[c.media])
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44)
  }
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByLabel('Close export').click()
  await expect(page.getByText('4 of 4 clips aligned')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('real clips stay local through playback and export, even with repeated names', async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  const file = testInfo.outputPath('private-take.wav')
  const original = Buffer.from(await pcmWav(scene(12, 6)).arrayBuffer())
  writeFileSync(file, original)
  const assets = new Set(readdirSync('dist/assets').map((name) => '/assets/' + name))
  const unexpected: string[] = []
  await page.goto('/')
  await context.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (
      url.protocol === 'blob:' ||
      (url.origin === baseURL &&
        req.method() === 'GET' &&
        !url.search &&
        (assets.has(url.pathname) || url.pathname === '/mark.svg'))
    )
      return route.continue()
    unexpected.push(req.method() + ' ' + url.href)
    return route.abort()
  })
  page.on('websocket', (socket) => unexpected.push(socket.url()))
  await page.evaluate(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      document.body.dataset.blocked = event.violatedDirective
    })
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const input = page.locator('input[type=file]')
  await input.setInputFiles(file)
  await input.setInputFiles(file)
  await button('Sync clips').click()
  await expect(page.getByRole('status')).toHaveText('2 of 2 clips aligned')
  await button('Play synced').click()
  await expect(button('Pause synced clips')).toBeVisible()
  await button('Close synced playback').click()
  await button('Export timeline').click()
  const dialog = page.getByRole('dialog')
  const include = dialog.getByLabel('Include media')
  await expect(include).not.toBeChecked()
  await expect(dialog).toContainText('The XML includes filenames')
  await dialog.getByLabel('Media folder').fill('/Shots/Private')
  await expect(dialog).toContainText('Clear the path before sharing')
  await dialog.getByLabel('Media folder').clear()
  const xml = (await save(page, 'XML')).bytes.toString()
  expect(xml).toContain('private-take.wav')
  expect(xml).not.toContain('/Shots/Private')
  await include.check()
  await expect(dialog).toContainText('original recordings and their metadata')
  const archive = unzipSync((await save(page, 'ZIP')).bytes)
  for (const name of ['private-take.wav', 'private-take (2).wav'])
    expect(Buffer.from(archive['Media/' + name]).equals(original)).toBe(true)
  await button('Close export').click()
  await button('Export timeline').click()
  await expect(include).not.toBeChecked()
  expect(unexpected).toEqual([])
  expect(await page.evaluate(() => document.body.dataset.blocked)).toBeUndefined()
  expect(
    await page.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage)]),
  ).toEqual([[], []])
})

test('adding a real recording to the demo requires explicit ZIP consent', async ({ page }) => {
  await page.goto('/')
  await page.getByText('Try demo').click()
  await expect(page.getByRole('status')).toHaveText('4 of 4 clips aligned')
  await page.locator('input[type=file]').setInputFiles({
    name: 'personal.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await pcmWav(scene(29, 6)).arrayBuffer()),
  })
  await page.getByRole('button', { name: 'Sync clips', exact: true }).click()
  await page.getByRole('button', { name: 'Edit timing', exact: true }).click()
  await page.getByRole('button', { name: 'Select personal.wav' }).click()
  const field = page.getByLabel('Start in milliseconds for personal.wav')
  await field.fill('100')
  await field.press('Enter')
  await page.getByLabel('Close synced playback').click()
  await page.getByRole('button', { name: 'Export timeline' }).click()
  await expect(page.getByRole('dialog')).toContainText('5 clips')
  await expect(page.getByLabel('Include media')).not.toBeChecked()
})
