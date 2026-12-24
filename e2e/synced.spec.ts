import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { scene } from '../src/audio/samples'
import { sampleRate } from '../src/audio/offset'
import { pcmWav } from '../src/media/pcm'

test('plays all matched recordings on one clock, with waiting and ending cameras', async ({
  page,
}, testInfo) => {
  const shared = scene(51, 12)
  const files: string[] = []
  async function recording(name: string, start: number, samples = shared) {
    const file = testInfo.outputPath(name)
    const wav = pcmWav(samples.slice(start * sampleRate, (start + 6) * sampleRate))
    const bytes = Buffer.from(await wav.arrayBuffer())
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
          'testsrc2=size=160x90:rate=15:duration=6',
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
        { input: bytes },
      )
    } else writeFileSync(file, bytes)
    files.push(file)
  }
  await recording('early.webm', 0)
  await recording('ref.wav', 1)
  await recording('other.wav', 0, scene(27, 8))
  await recording('boom.wav', 1.375)
  await recording('late.webm', 2.5)
  await recording('desk.wav', 3)
  await page.addInitScript(() => {
    // Observe real Web Audio nodes without replacing playback.
    const starts: number[][] = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration) {
      starts.push([when, offset])
      start.call(this, when, offset, duration)
    }
    Object.defineProperty(window, 'scheduledAudio', { value: starts })
  })
  const starts = () => page.evaluate(() => Reflect.get(window, 'scheduledAudio') as number[][])
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(files)
  await page.getByRole('combobox').selectOption({ index: 2 })
  await button('Sync clips').click()
  await expect(page.getByRole('status')).toHaveText('5 of 6 clips aligned')
  await button('Play synced').click()
  const dialog = page.getByRole('dialog', { name: 'Synced playback' })
  const playhead = dialog.getByRole('slider', { name: 'Shared playhead' })
  const videos = dialog.locator('video')
  const times = () =>
    videos.evaluateAll((els: HTMLVideoElement[]) => els.map((el) => el.currentTime))
  await expect(dialog.locator('.lane')).toHaveCount(5)
  await expect(dialog.getByText('other.wav')).toHaveCount(0)
  await expect(videos).toHaveCount(2)
  await expect(button('Pause synced clips')).toBeVisible()
  const schedule = await starts()
  expect(schedule).toHaveLength(5)
  for (const [i, t] of [0, 1, 1.375, 2.5, 3].entries()) {
    expect(schedule[i][0] - schedule[0][0]).toBeCloseTo(t, 1)
  }
  await expect.poll(async () => (await times())[0]).toBeGreaterThan(0.1)
  await button('Pause synced clips').click()
  await button('Jump to start').click()
  await expect(videos.last()).toHaveJSProperty('paused', true)
  expect(Number(await playhead.inputValue())).toBeCloseTo(-1, 1)
  await expect(dialog.getByText('Waiting')).toBeVisible()
  await playhead.click()
  const t = Number(await playhead.inputValue())
  expect(t).toBeCloseTo(3.5, 1)
  await expect.poll(async () => (await times())[0]).toBeCloseTo(t + 1, 1)
  await expect.poll(async () => (await times())[1]).toBeCloseTo(t - 1.5, 1)
  await playhead.press('Space')
  await expect.poll(async () => Number(await playhead.inputValue())).toBeGreaterThan(t + 0.2)
  const scheduled = (await starts()).slice(5)
  expect(scheduled).toHaveLength(5)
  expect(new Set(scheduled.map(([when]) => when)).size).toBe(1)
  expect(scheduled[0][1]).toBeCloseTo(t + 1, 1)
  expect(scheduled[3][1]).toBeCloseTo(t - 1.5, 1)
  await expect
    .poll(() =>
      videos.evaluateAll((els: HTMLVideoElement[]) => els.every((el) => el.muted && !el.paused)),
    )
    .toBe(true)
  // A live seek into the lead-in stops the later camera until its start.
  await playhead.press('Home')
  await expect(videos.last()).toHaveJSProperty('paused', true)
  await expect(dialog.getByText('Waiting')).toBeVisible()
  await expect(button('Pause synced clips')).toBeVisible()
  await playhead.click()
  await expect.poll(async () => (await times())[1]).toBeGreaterThan(1.9)
  await button('Mute ref.wav').click()
  await expect(button('Unmute ref.wav')).toBeVisible()
  await button('Mute mix').click()
  await expect(dialog.locator('.lane[data-muted=true]')).toHaveCount(5)
  await button('Unmute mix').click()
  await expect(dialog.locator('.lane[data-muted=true]')).toHaveCount(1)
  await button('Pause synced clips').click()
  await playhead.press('End')
  await expect(dialog.getByText('Ended')).toHaveCount(2)
  await playhead.press('ArrowLeft')
  await playhead.press('Space')
  await expect(button('Play synced clips')).toBeVisible()
  expect(Number(await playhead.inputValue())).toBeCloseTo(8, 1)
  await button('Play synced clips').click()
  await expect.poll(async () => Number(await playhead.inputValue())).toBeLessThan(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('5 of 6 clips aligned')

  await button('Edit timing').click()
  await expect(dialog.locator('.lane')).toHaveCount(6)
  await expect(dialog.getByText('Unplaced')).toBeVisible()
  await button('Place at 0').click()
  await page.getByRole('button', { name: 'Select early.webm' }).click()
  const field = dialog.getByRole('spinbutton')
  await field.fill('250')
  await field.press('Enter')
  await playhead.click()
  const newTime = Number(await playhead.inputValue())
  await expect.poll(async () => (await times())[0]).toBeCloseTo(newTime - 0.25, 2)
  await expect.poll(async () => (await times())[1]).toBeCloseTo(newTime - 1.5, 1)
  const initialCount = (await starts()).length
  await button('Play synced clips').click()
  await expect.poll(async () => (await starts()).length).toBe(initialCount + 6)
  const [when, offset] = (await starts())[initialCount]
  await button('Move later by 1 ms').click()
  await expect(field).toHaveValue('251')
  const added = (await starts()).slice(initialCount + 6)
  expect(added).toHaveLength(1)
  expect(added[0][0] - added[0][1] - (when - offset)).toBeCloseTo(0.001, 5)
  await button('Close synced playback').click()
  await expect(page.getByRole('status')).toHaveText('6 of 6 clips aligned')
  await button('Play synced').click()
  await expect(dialog.locator('.lane')).toHaveCount(6)
  await expect(button('Pause synced clips')).toBeVisible()
  await button('Reset all').click()
  await expect(dialog.getByText('Unplaced')).toBeVisible()
  await button('Close synced playback').click()
  await expect(page.getByRole('status')).toHaveText('5 of 6 clips aligned')
})

test('the mobile demo supports shared seeking and releases the mix on close', async ({ page }) => {
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createDynamicsCompressor
    AudioContext.prototype.createDynamicsCompressor = function () {
      const output = create.call(this)
      const meter = this.createAnalyser()
      output.connect(meter)
      const samples = new Float32Array(meter.fftSize)
      Object.defineProperty(window, 'mixState', {
        get: () => {
          if (this.state === 'closed') return 'closed'
          meter.getFloatTimeDomainData(samples)
          return samples.some((value) => Math.abs(value) > 0.001) ? 'audible' : 'silent'
        },
      })
      return output
    }
  })
  const mix = () => page.evaluate(() => Reflect.get(window, 'mixState'))
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.getByText('Try demo').click()
  await page.getByText('Play synced', { exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Synced playback' })
  const slider = dialog.getByLabel('Shared playhead')
  await expect(dialog.locator('.lane')).toHaveCount(4)
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect.poll(mix).toBe('audible')
  await page.keyboard.press('Space')
  await expect(dialog.getByLabel('Play synced clips')).toBeVisible()
  await slider.click()
  expect(Number(await slider.inputValue())).toBeCloseTo(6.75, 1)
  await slider.press('Shift+ArrowLeft')
  expect(Number(await slider.inputValue())).toBeCloseTo(5.75, 1)
  await dialog.getByLabel('Play synced clips').click()
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(5.8)
  await expect.poll(mix).toBe('audible')
  await dialog.getByLabel('Mute mix', { exact: true }).click()
  await expect.poll(mix).toBe('silent')
  await dialog.getByLabel('Unmute mix').click()
  await expect.poll(mix).toBe('audible')
  await dialog.getByLabel('Close synced playback').click()
  await expect.poll(mix).toBe('closed')
  await expect(dialog).toHaveCount(0)
  await page.getByLabel('Remove Camera A.wav').click()
  await expect(page.getByText('Play synced', { exact: true })).toHaveCount(0)
})
