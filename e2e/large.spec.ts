import { test, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { pcmWav } from '../src/media/pcm'
import { scene } from '../src/audio/samples'
import { sampleRate } from '../src/audio/offset'

test('long recordings reuse the streamed audio through sync, playback and export', async ({
  page,
}, testInfo) => {
  const shared = scene(61, 74)
  const files = []
  for (const start of [0, 1.375, 4.125]) {
    const file = testInfo.outputPath('mic-' + start + '.wav')
    const data = shared.slice(start * sampleRate, (start + 65) * sampleRate)
    writeFileSync(file, Buffer.from(await pcmWav(data).arrayBuffer()))
    files.push(file)
  }
  await page.addInitScript(() => {
    // A whole-file read on the UI thread is a regression, even for this small fixture.
    File.prototype.arrayBuffer = async () => {
      throw new Error('Unexpected full file read')
    }
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(files)
  for (let i = 0; i < 2; i++) {
    await button('Sync clips').click()
    await expect(page.getByRole('status')).toHaveText('3 of 3 clips aligned')
    await expect(page.getByText('+1.3750 s')).toBeVisible()
    await expect(page.getByText('+4.1250 s')).toBeVisible()
  }
  await expect(page.locator('.wave')).toHaveCount(3)
  await button('Edit timing').click()
  await expect(button('Play synced clips')).toBeEnabled()
  await button('Play synced clips').click()
  await expect(button('Pause synced clips')).toBeVisible()
  await expect(page.getByText('Audio unavailable')).toHaveCount(0)
  await button('Close synced playback').click()
  await button('Export timeline').click()
  await expect(page.getByRole('dialog')).toContainText('2074 frames')
  await button('Close export').click()
  await button('Remove mic-1.375.wav').click()
  await button('Sync clips').click()
  await expect(page.getByRole('status')).toHaveText('2 of 2 clips aligned')
  await expect(page.getByText('+4.1250 s')).toBeVisible()
})
