# How matching works

Drop in your recordings and choose **Sync clips**. The reference starts at zero. A negative start means the clip began earlier.

**Auto** picks the clip with the most strong matches in the largest connected group. Longer clips win ties, then import order. Pick a reference yourself to sync a different group.

## What can sync?

- Each file needs 3 seconds to 10 minutes of browser-decodable audio and must be ≤1 GiB. Files over 32 MiB or 60 seconds need a streaming decoder.
- Two clips must share at least 3 seconds of sound or one third of the shorter clip, whichever is longer.
- A third clip can connect two that never overlap. If B starts 2 seconds after A and C starts 3 seconds after B, C starts 5 seconds after A. Errors can add up along the way.

## Review the matches

Click a score to see which clips agree, how much audio overlaps and how much the timing varies. Confidence measures the strength of the audio match. Even a high score can be a few milliseconds off. See the [benchmarks](benchmarks.md).

| Result         | What to do                                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Amber flag     | Use **Next flag** to review low scores (below 70), chains of 3 or more links and manual moves over 8 ms.                          |
| Timing warning | Listen at both ends. Syncognito adjusts starts only, so clock drift can leave the end out of sync.                                |
| 0/100          | No match to the reference. Try another reference or place the clip manually. Silence and repeated sounds can confuse the matcher. |
| Dash           | Check the file error.                                                                                                             |

<details>
<summary>How Syncognito calculates offsets and scores</summary>

The [pair estimator](../src/audio/offset.ts) compares 8 kHz mono audio in 10 ms loudness windows. It rejects weak or ambiguous correlation peaks, then checks within ±50 ms of the best delay in five sections. It skips one-sided dropouts and takes the median of at least two confirmed delays.

Waveform similarity contributes 45%, loudness correlation 20%, confirmed sections 20% and separation from competing delays 15%. Fewer than four confirmations, under 3.5 seconds of overlap or a weak peak reduce confidence.

The [session matcher](../src/audio/session.ts) favors paths with the highest product of scores and discounts conflicting evidence. The reference gets its best pair score. Indirect scores cannot exceed the weakest link and lose 2% per extra link.

Warnings appear when delays vary by more than 6 ms or a pair scoring at least 55 disagrees with the timeline by more than 8 ms.

</details>

## Editing timing

Open **Edit timing**. Unmatched clips stay silent until you drag them, enter a start or choose **Place at 0**. If nothing matched, place one clip at zero first.

| Action       | Control                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Move a track | Drag left for earlier or right for later. Select a track and use ← or → for 1 ms, or Shift with either arrow for 10 ms.     |
| Set a start  | Enter signed milliseconds, rounded to 0.125 ms. Enter applies and Escape cancels.                                           |
| Change view  | Use + or − to zoom (1× to 32×), **Pan** to scroll or click the zoom value to fit all tracks.                                |
| Revert       | **Reset** restores one track. **Reset all** restores automatic timing. Ctrl/Cmd + Z undoes and Ctrl/Cmd + Shift + Z redoes. |

Edits apply immediately. Zero and confidence scores stay tied to the original match. Syncing again, changing the reference, or changing the clip list clears edits. Refreshing clears the session.

## Playback and audio export

**Preview** plays up to four originals from zero, even without a match. **Play synced** uses the edited starts. Mute tracks individually or use master mute to preserve your choices. Switching tabs pauses the mix.

Click or drag to seek. Focus a clip waveform or the synced ruler and press Space to play or pause. Use ← or → to seek 100 ms, or hold Shift for one second.

The download icon saves a 16-bit PCM WAV at the original rate and channel count (about 4 GiB maximum). If worker decoding fails, Web Audio can export at 48 kHz for files up to 32 MiB and 60 seconds, or 2 MiB if duration is unknown.

<details>
<summary>Large batches and playback quality</summary>

Sync compares every pair, so doubling the clip count roughly quadruples the work. For clips over 30 seconds or 32 MiB, the waveform worker caches 8 kHz mono audio for retries and [synced playback](../src/media/transport.ts) (1.83 MiB per minute per track). Cancelling sync leaves waveform extraction running. Remove clips to free the cache.

The clip list shows a warning when estimated audio memory reaches 256 MiB. The estimate assumes 48 kHz stereo for short clips and excludes video and decoder memory.

Video follows the shared audio clock and may drop frames on slower devices. Use individual previews to check original quality.

</details>

## Exporting a timeline

**Export timeline** includes every placed clip, even flagged or muted ones. Check the exclusion list for missing clips. Fix file errors or place unmatched clips in **Edit timing**.

| Editor                                                                                                               | Download                     | Import                                                                         |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------ |
| [Premiere Pro](https://helpx.adobe.com/archive/en/premiere-pro/cc/2015/premiere_pro_reference.pdf#page=146)          | Final Cut Pro 7 XML (`.xml`) | Import the XML into your project and open the sequence.                        |
| [DaVinci Resolve](https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-18-Colorist-Guide.pdf#page=151) | Final Cut Pro 7 XML (`.xml`) | Choose **File → Import → Timeline**. Relink the original recordings if needed. |
| [Final Cut Pro](https://support.apple.com/guide/final-cut-pro/verdbd66ae/mac)                                        | FCPXML 1.10 (`.fcpxml`)      | Choose **File → Import → XML**. Open the project in the Syncognito event.      |

- **Timeline only** saves XML with the original filenames. Leave the folder blank and relink after import to keep your path private. Otherwise, enter the shared folder (e.g. `/Volumes/Drive/Footage` or `D:\Footage`) to include its path in the XML.
- **Include media in ZIP** starts unchecked whenever you export real recordings. It bundles originals in `Media/` with `offsets.json` (about 4 GiB maximum). Unzip before importing.

Each camera keeps its audio. Mics get separate tracks. Disable the top video to see the angle below.

<details>
<summary>Timing and sequence settings</summary>

Negative starts shift the earliest clip to zero. Video and legacy XML round to sequence frames. FCPXML preserves standalone audio timing at 8 kHz. Check the dialog for maximum rounding and XML notes for exact signed offsets.

Match the first camera's detected frame rate and dimensions (default 1920 × 1080 at 30 fps). Export assumes square pixels, progressive video, zero source timecode and the primary audio stream. Check variable-rate footage, embedded timecode and multiple audio streams after import.

</details>

## Checks

Use Node.js 24 and run `npm ci` once. Browser tests need FFmpeg on your PATH.

```sh
npm run check
npx playwright install chromium --only-shell
npm run test:browser
```

Set `CHROME_BIN` to skip the Chromium download. For WebKit, unset it and run `npx playwright install webkit` followed by `npm run test:browser -- --browser=webkit`.

The preview serves `dist/` with headers from [public/_headers](../public/_headers).
