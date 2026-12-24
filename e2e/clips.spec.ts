import { test, expect } from '@playwright/test'
import { scene } from '../src/audio/samples'
import { sampleRate } from '../src/audio/offset'

// PCM WAV in memory keeps private footage and binary fixtures out of CI.
function wav(start: number, seed = 17) {
  const samples = scene(seed, 12).slice(start * sampleRate, (start + 8) * sampleRate)
  const buffer = Buffer.alloc(44 + 2 * samples.length)
  buffer.write('RIFF')
  buffer.writeUInt32LE(buffer.length - 8, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(buffer.length - 44, 40)
  samples.forEach((value, i) => buffer.writeInt16LE(Math.round(value * 32767), 44 + i * 2))
  return { name: 'take.wav', mimeType: 'audio/wav', buffer }
}

test('demo, reference override, remove and reset on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const unexpected: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET' || !req.url().startsWith('http://127.0.0.1:4189/'))
      unexpected.push(req.url())
  })
  await page.goto('/')
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
  await page.getByText('Try demo').click()
  await expect(page.getByRole('status')).toHaveText('4 of 4 clips aligned')
  await expect(page.getByText('+1.3750 s')).toBeVisible()
  await expect(page.locator('.wave')).toHaveCount(4)
  await page.getByRole('combobox').selectOption({ label: '2. Camera B.wav' })
  await page.getByRole('button', { name: 'Sync clips' }).click()
  await expect(page.getByText('-1.3750 s')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByLabel('Remove Camera B.wav').click()
  await expect(page.getByRole('combobox')).toHaveValue('')
  await expect(page.locator('.row')).toHaveCount(3)
  await expect(page.locator('.wave')).toHaveCount(3)
  await page.getByLabel('Clear all clips').click()
  await expect(page.getByText('Browse files')).toBeVisible()
  expect(unexpected).toEqual([])
})

test('accepts multiple identical names, isolates failed files and keeps matching', async ({
  page,
}) => {
  await page.goto('/')
  const chooser = page.locator('input[type=file]')
  await chooser.setInputFiles(wav(0))
  const sync = page.getByRole('button', { name: 'Sync clips' })
  await expect(sync).toBeDisabled()
  await chooser.setInputFiles([
    wav(1.375),
    { name: 'bad.wav', mimeType: 'audio/wav', buffer: Buffer.from('bad') },
    wav(2),
    wav(0, 93),
  ])
  await sync.click()
  await expect(page.getByRole('status')).toHaveText('3 of 5 clips aligned')
  await expect(page.getByText('No match')).toBeVisible()
  await expect(page.locator('.row .wave')).toHaveCount(4)
  await expect(page.getByText('Cannot read audio. Try WAV.')).toBeVisible()
  await expect(page.getByText('+1.3750 s')).toBeVisible()
  await expect(page.getByText('+2.0000 s')).toBeVisible()
})

test('drop a batch, cancel and retry', async ({ page }) => {
  await page.goto('/')
  const files = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer()
      for (let i = 0; i < 20; i++)
        data.items.add(new File([new Uint8Array(bytes)], i + '.wav', { type: 'audio/wav' }))
      return data
    },
    Array.from(wav(0).buffer),
  )
  await page.locator('main').dispatchEvent('drop', { dataTransfer: files })
  await expect(page.locator('.row')).toHaveCount(20)
  const sync = page.getByRole('button', { name: 'Sync clips' })
  await sync.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('status')).toHaveText('Sync cancelled.')
  await sync.click()
  await expect(page.getByRole('status')).toHaveText('20 of 20 clips aligned')
  await expect(page.locator('.row .wave')).toHaveCount(20)
})

test('theme survives a reload and help and privacy keep the session intact', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Switch to light mode').click()
  await page.reload()
  await expect(page.getByLabel('Switch to dark mode')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByText('Try demo').click()
  await expect(page.getByRole('status')).toHaveText('4 of 4 clips aligned')
  await page.getByText('How it works', { exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'How it works' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByText('Privacy', { exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Your clips stay on this device')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('.wave')).toHaveCount(4)
  await page.getByText('Exit demo').click()
  await expect(page.getByText('Browse files')).toBeVisible()
})

test('narrow screens and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await expect(page.locator('.eyes')).toHaveCSS('animation-name', 'none')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByText('Try demo').click()
  await expect(page.getByRole('status')).toHaveText('4 of 4 clips aligned')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(page.locator('.row .wave')).toHaveCount(4)
})

test('places clips manually when automatic sync finds no match', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles([
    { ...wav(0), name: 'studio.wav' },
    { ...wav(0, 93), name: 'phone.wav' },
  ])
  await page.getByText('Sync clips', { exact: true }).click()
  await expect(page.getByRole('status')).toContainText('No clear match')
  await page.getByText('Edit timing', { exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Synced playback' })
  await expect(dialog.getByText('Unplaced')).toHaveCount(2)
  await dialog.getByText('Place at 0').click()
  await dialog.getByRole('button', { name: 'Select phone.wav' }).click()
  await dialog.getByRole('spinbutton').fill('-150')
  await dialog.getByRole('spinbutton').press('Enter')
  await expect(dialog.getByText('Unplaced')).toHaveCount(0)
  await dialog.getByLabel('Close synced playback').click()
  await expect(page.getByRole('status')).toHaveText('2 of 2 clips aligned')
  await expect(page.getByText('-0.1500 s')).toBeVisible()
  await page.getByText('Play synced', { exact: true }).click()
  await expect(dialog.getByLabel('Pause synced clips')).toBeVisible()
  await expect(dialog.getByLabel('Shared playhead')).toHaveAttribute('min', '-0.15')
})

test('the full import card opens a multi-file picker and modal drops preserve the session', async ({
  page,
}) => {
  await page.goto('/')
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('region', { name: 'Import clips' }).click({ position: { x: 40, y: 40 } })
  const chooser = await picker
  expect(chooser.isMultiple()).toBe(true)
  await chooser.setFiles([wav(0), wav(1)])
  await expect(page.locator('.row')).toHaveCount(2)
  const files = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['sample'], 'extra.wav', { type: 'audio/wav' }))
    return data
  })
  await page.getByRole('link', { name: 'Privacy' }).click()
  const modal = page.getByRole('dialog', { name: 'No witnesses.' })
  await expect(modal).toBeVisible()
  await modal.dispatchEvent('drop', { dataTransfer: files })
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
  await expect(page.locator('.row')).toHaveCount(2)
  const header = page.getByRole('banner')
  await header.dispatchEvent('dragover', { dataTransfer: files })
  await expect(page.getByText('Release to add more clips')).toBeVisible()
  await header.dispatchEvent('drop', { dataTransfer: files })
  await expect(page.locator('.row')).toHaveCount(3)
  await expect(page.getByText('Release to add more clips')).toHaveCount(0)
})

test('keyboard import and help remain usable on a short screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 540 })
  await page.goto('/')
  const help = page.getByRole('link', { name: 'How it works' })
  await help.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'How it works' })
  await expect(dialog).toBeVisible()
  await dialog.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const close = dialog.getByRole('button', { name: 'Close', exact: true })
  await expect(close).toBeInViewport()
  await close.click()
  await expect(dialog).toBeHidden()
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Browse files' }).press('Enter')
  await (await picker).setFiles([wav(0), wav(1.375)])
  await page.getByRole('button', { name: 'Sync clips' }).press('Enter')
  await expect(page.getByRole('status')).toHaveText('2 of 2 clips aligned')
  await expect(page.getByText('+1.3750 s')).toBeVisible()
})
