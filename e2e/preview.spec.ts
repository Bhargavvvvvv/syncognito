import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { test, expect } from '@playwright/test'

// Use royalty-free test patterns generated in the test output directory.
function generate(path: string, source: string, audio?: string) {
  const input = (signal: string) => ['-f', 'lavfi', '-i', signal]
  const args = [...input(source), ...(audio ? input(audio) : [])]
  if (path.endsWith('.webm')) args.push('-c:v', 'libvpx', '-speed', '8', '-threads', '1')
  if (audio) args.push('-c:a', 'libopus')
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, path])
  return path
}

test('mixed imports, four-player preview, navigation and cleanup', async ({ page }, testInfo) => {
  const pattern = 'testsrc2=size=240x160:rate=10:duration=6'
  const tone = 'sine=frequency=330:duration=6'
  const clips = [
    generate(testInfo.outputPath('main.webm'), pattern, tone),
    generate(testInfo.outputPath('silent.webm'), pattern),
    generate(testInfo.outputPath('left.wav'), tone),
    generate(testInfo.outputPath('right.wav'), 'sine=frequency=440:duration=6'),
    generate(testInfo.outputPath('long.wav'), 'sine=duration=32'),
  ]
  await page.addInitScript(() => {
    const live = new Set<string>()
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (source) => {
      const url = create(source)
      live.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      live.delete(url)
      revoke(url)
    }
    Object.defineProperty(window, 'activeClipURLs', { get: () => live.size })
  })
  const active = () => page.evaluate(() => Reflect.get(window, 'activeClipURLs'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const outgoing: string[] = []
  page.on('request', (req) => {
    if (
      req.method() !== 'GET' ||
      (!req.url().startsWith('blob:') && !req.url().startsWith('http://127.0.0.1:4189/'))
    )
      outgoing.push(req.url())
  })
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(clips)
  await expect(page.getByText('No audio track', { exact: true })).toBeVisible()
  await expect(page.getByText('Outside 3–30 s')).toBeVisible()
  await expect(page.locator('.track-icon img')).toHaveCount(2)
  await expect(page.locator('.row .wave')).toHaveCount(4)
  await expect(page.getByRole('slider', { name: 'Seek long.wav' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Seek silent.webm' })).toHaveCount(0)
  await expect.poll(active).toBe(0)
  const bright = await page
    .locator('.track-icon img')
    .first()
    .evaluate(async (el: HTMLImageElement) => {
      await el.decode()
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(el, 0, 0)
      return ctx.getImageData(0, 0, 160, 90).data.some((v, i) => i % 4 !== 3 && v > 150)
    })
  expect(bright).toBe(true)
  await button('Preview').click()
  const dialog = page.getByRole('dialog', { name: 'Clip previews' })
  await expect(dialog.locator('video')).toHaveCount(2)
  await expect(dialog.locator('audio')).toHaveCount(2)
  await expect(dialog.getByText(/240×160.*With audio/)).toBeVisible()
  await expect.poll(active).toBe(4)
  await dialog.getByRole('slider', { name: 'Seek main.webm' }).click()
  await expect
    .poll(() =>
      dialog
        .locator('video')
        .first()
        .evaluate((el: HTMLVideoElement) => el.currentTime),
    )
    .toBeCloseTo(3, 1)
  await button('Play together').click()
  const players = dialog.locator('video,audio')
  await expect
    .poll(() =>
      players.evaluateAll(
        (els: HTMLMediaElement[]) => els.filter((el) => el.currentTime > 0 && !el.paused).length,
      ),
    )
    .toBe(4)
  expect(
    await players.evaluateAll((els: HTMLMediaElement[]) => els.filter((el) => !el.muted).length),
  ).toBe(1)
  await button('Pause all').click()
  await expect
    .poll(() => players.evaluateAll((els: HTMLMediaElement[]) => els.every((el) => el.paused)))
    .toBe(true)
  await button('Next group').click()
  await expect.poll(active).toBe(1)
  await expect(dialog.locator('audio')).toHaveJSProperty('duration', 32)
  await button('Previous group').click()
  await button('Focus silent.webm').click()
  await expect(dialog.locator('video')).toHaveCount(1)
  await button('Next clip').click()
  await expect(dialog.locator('audio')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect.poll(active).toBe(0)
  await button('Preview main.webm').click()
  const solo = dialog.locator('video')
  await expect(solo).toHaveJSProperty('videoWidth', 240)
  await solo.evaluate((el: HTMLVideoElement) => {
    el.currentTime = 2
  })
  await expect.poll(() => solo.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeCloseTo(2)
  await button('Close preview').click()
  await button('Remove long.wav').click()
  await button('Sync clips').click()
  await expect(page.getByRole('status')).toContainText(/aligned|No clear match/)
  await expect(page.getByText('No audio track', { exact: true })).toBeVisible()
  await button('Clear all clips').click()
  await expect.poll(active).toBe(0)
  expect(outgoing).toEqual([])
})

test('demo audio plays on mobile and preview preserves alignment', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/')
  await page.getByText('Try demo').click()
  await expect(page.locator('.wave')).toHaveCount(4)
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Clip previews' })
  await expect(dialog.locator('audio')).toHaveCount(4)
  await expect(dialog.locator('.preview-wave')).toHaveCount(4)
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByText('Play together').click()
  await expect
    .poll(() =>
      dialog
        .locator('audio')
        .first()
        .evaluate((el: HTMLAudioElement) => el.currentTime),
    )
    .toBeGreaterThan(0)
  await page.getByLabel('Close preview').click()
  await expect(page.getByRole('status')).toHaveText('4 of 4 clips aligned')
})

test('scrub, audition and extract a video soundtrack before sync', async ({ page }, testInfo) => {
  const tone = 'sine=frequency=480:duration=6'
  const video = generate(
    testInfo.outputPath('take.webm'),
    'testsrc2=size=160x90:rate=10:duration=6',
    tone,
  )
  const mic = generate(testInfo.outputPath('mic.wav'), tone)
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles([video, mic])
  const slider = page.getByRole('slider', { name: 'Seek take.webm' })
  await expect(slider).toBeVisible()
  const box = (await slider.boundingBox())!
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  expect(Number(await slider.inputValue())).toBeCloseTo(3, 1)
  await slider.press('ArrowRight')
  expect(Number(await slider.inputValue())).toBeCloseTo(3.1, 1)
  await slider.press('Shift+ArrowLeft')
  expect(Number(await slider.inputValue())).toBeCloseTo(2.1, 1)
  await slider.press('Space')
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(2.2)
  await page.getByRole('button', { name: 'Play audio mic.wav' }).click()
  await expect(page.getByRole('button', { name: 'Pause audio mic.wav' })).toBeVisible()
  await expect(page.locator('.audition[src]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Pause audio mic.wav' }).click()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download WAV take.webm' }).click()
  const file = await saved
  expect(file.suggestedFilename()).toBe('take-audio.wav')
  const wav = await readFile(await file.path())
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
  expect(wav.toString('ascii', 8, 12)).toBe('WAVE')
  expect(wav.readUInt16LE(20)).toBe(1)
  expect(wav.readUInt16LE(34)).toBe(16)
  expect(wav.readUInt32LE(40)).toBe(wav.length - 44)
  expect((wav.length - 44) / wav.readUInt32LE(28)).toBeCloseTo(6, 1)
  expect(wav.subarray(44).some((value) => value !== 0)).toBe(true)
})

test('audio-only containers can fall back to the browser decoder', async ({ page }, testInfo) => {
  const ogg = testInfo.outputPath('microphone.ogg')
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=3',
    '-c:a',
    'flac',
    ogg,
  ])
  await page.goto('/')
  const data = await readFile(ogg)
  const supported = await page.evaluate(async (bytes) => {
    const context = new OfflineAudioContext(1, 1, 48000)
    return context.decodeAudioData(new Uint8Array(bytes).buffer).then(
      () => true,
      () => false,
    )
  }, Array.from(data))
  await page.locator('input[type=file]').setInputFiles(ogg)
  await expect(page.locator('.row .pending-wave progress')).toHaveCount(0)
  await expect(page.getByText('No audio track', { exact: true })).toHaveCount(0)
  if (supported)
    await expect(page.getByRole('slider', { name: 'Seek microphone.ogg' })).toBeVisible()
})
