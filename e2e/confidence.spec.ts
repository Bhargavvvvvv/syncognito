import { test, expect } from '@playwright/test'
import { scene } from '../src/audio/samples'
import { sampleRate as hz } from '../src/audio/offset'
import { pcmWav } from '../src/media/pcm'

test('inspect a flag on mobile and edit the selected track directly', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/')
  await page.getByText('Try demo').click()
  const scores = page.getByRole('button', { name: /Confidence for / })
  await expect(scores).toHaveCount(4)
  await expect(scores.first()).toHaveAccessibleName(/Camera A.wav: 9\d\/100$/)
  await expect(scores.last()).toContainText('Limited audio')
  await page.getByText('1 to review').click()
  const details = page.getByRole('dialog', { name: 'Sync confidence' })
  await expect(details).toContainText('Only 2 of 5 sections')
  await expect(details).toContainText('Field mic.wav')
  expect(await details.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await details.getByText('Edit timing').click()
  await expect(page.getByLabel('Start in milliseconds for Field mic.wav')).toHaveValue('4500')
  await page.getByLabel('Close synced playback').click()
  await scores.nth(1).click()
  await expect(details).toContainText('Strong match')
  await details.getByText('Edit timing').click()
  const start = page.getByLabel('Start in milliseconds for Camera B.wav')
  await start.fill('1390')
  await start.press('Enter')
  await page.getByLabel('Close synced playback').click()
  await expect(scores.nth(1)).toContainText('Moved')
  await page.getByText('2 to review').click()
  await expect(details).toContainText('Manually placed at 1.3900 s')
  await details.getByText('Next flag').click()
  await expect(details).toContainText('Field mic.wav')
  await page.keyboard.press('Escape')
  await page.getByRole('combobox').selectOption({ label: '2. Camera B.wav' })
  await expect(scores).toHaveCount(0)
})

async function wav(name: string, samples: Float32Array, channels = 1) {
  const blob = pcmWav(samples, hz, channels)
  return { name, mimeType: blob.type, buffer: Buffer.from(await blob.arrayBuffer()) }
}

test('sync opposite-phase stereo and identify clock drift and silent audio', async ({ page }) => {
  const s = scene(17, 16)
  const base = s.slice(0, 12 * hz)
  const stereo = Float32Array.from(
    { length: base.length * 2 },
    (_, i) => s[Math.floor(i / 2) + hz] * (i % 2 ? -1 : 1),
  )
  const drifting = base.map((_, i) => s[Math.round(i + 1.375 * hz + (i * 0.04) / 12)])
  await page.goto('/')
  await page
    .locator('input[type=file]')
    .setInputFiles([
      await wav('main.wav', base),
      await wav('stereo.wav', stereo, 2),
      await wav('slow.wav', drifting),
      await wav('silent.wav', new Float32Array(base.length)),
    ])
  await page.getByText('Sync clips', { exact: true }).click()
  await expect(page.getByText('3 of 4 clips aligned')).toBeVisible()
  await expect(page.getByText('+1.0000 s')).toBeVisible()
  await expect(
    page.getByRole('button', {
      name: /Confidence for silent.wav: 0\/100 Silent audio, review needed/,
    }),
  ).toBeVisible()
  await page.getByText('2 to review').click()
  const detail = page.getByRole('dialog', { name: 'Sync confidence' })
  await expect(detail).toContainText('clock drift')
  await detail.getByText('Next flag').click()
  await expect(detail).toContainText('too little audible signal')
  await detail.getByText('Edit timing').click()
  await expect(page.getByLabel('Start in milliseconds for silent.wav')).toBeVisible()
})
