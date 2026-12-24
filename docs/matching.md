# How matching works

On import, a worker reads the primary audio track of each clip with Mediabunny. It keeps up to 4,096 peaks per clip for display. It measures each channel separately so opposite stereo phases remain visible. Refreshing clears the session.

## Previewing files

Import as many clips as your device can handle. The browser reads metadata and captures small thumbnails one at a time. Video without audio can still play. Waveforms and audio export work independently of the sync limits.

Click or drag a waveform to seek. With the waveform focused, press **Space** to play or pause and **←** or **→** to move 100 ms. Hold **Shift** to move a second. Waveform times are local to each clip. After sync, only matched clips follow the shared ruler.

The download icon extracts one clip’s audio as a 16-bit PCM WAV. The worker preserves the source sample rate and channels. When the browser lacks a compatible worker decoder, files up to 32 MiB and 60 seconds can use Web Audio at 48 kHz. When the browser cannot determine the duration, Syncognito only tries this fallback for files up to 2 MiB. Codec support, available memory and the WAV size limit of about 4 GiB apply.

Select a thumbnail for one recording or **Preview** to browse groups of four. **Play together** starts the current group at zero and unmutes the first available audio track. Use the individual players to seek or change volume. This preview plays the original recordings without applying offsets.

Closing the preview releases its temporary media URLs. Preview supports longer files than sync, depending on browser codecs and device resources.

## Aligning a batch

**Sync clips** compares 8 kHz mono audio. For files over 30 seconds or 32 MiB, the waveform worker also builds a compact mono copy as it reads audio packets. Sync waits for that work and reuses the result on retries. In isolated browsers the two workers can share the same samples. Each minute of cached audio costs about 1.83 MiB per track. Removing clips or clearing the session releases the cache.

The matcher compares every pair once. It uses an FFT to calculate all candidate delays together and reuses each recording’s spectrum across comparisons. Cancelling stops the matcher while waveform extraction continues.

**Auto** picks the largest connected group, then the recording with the most strong matches in that group. Ties favor longer recordings, then import order. Choose a specific reference to keep that clip at zero or explore a different group. A negative start means the recording began earlier.

The [session matcher](../src/audio/session.ts) compares direct matches with routes through other clips. If B starts 2 seconds after A and C starts 3 seconds after B, C starts 5 seconds after A, even if A and C never overlap. The matcher favors paths with a higher product of link scores. Extra steps reduce the score, and contradictory evidence from other recordings can lower a link’s ranking.

## Reading confidence

Select any score for the comparison clip, overlap, timing spread and number of agreeing clips. Use **Next flag** to move between questionable results and **Edit timing** to jump to that track.

The [pair estimator](../src/audio/offset.ts) compares loudness in 10 ms windows using normalized cross-correlation. It rejects weak peaks and close rivals, then searches within ±50 ms of the best offset in five sections of shared audio. Each section is checked using a passage audible in both clips. Sections dominated by a one-sided dropout are skipped. At least two sections must confirm a match. Their median delay sets the start.

The 0–100 score measures evidence strength. It combines waveform similarity (45%), loudness correlation (20%), confirmed sections (20%) and separation from competing offsets (15%). The reference gets its strongest pair score. Indirect scores are capped by the weakest step and reduced by 2% per extra link. A score of 90 does not imply 90% accuracy.

- Amber flags call out scores below 70, chains of three or more links and manual moves over 8 ms. Scores always refer to the automatic result.
- Strong warnings include a delay spread over 6 ms across sections or a comparison scoring at least 55 that disagrees with the timeline by more than 8 ms. Check both ends of those clips. Syncognito adjusts starts and leaves playback duration unchanged.
- Fewer than four confirmed sections, under 3.5 seconds of overlap or a weak peak also lower confidence.
- **0/100** means no accepted path to the reference. Silence, repeated sounds, unrelated audio and separate groups can all cause this. A dash means the file could not be scored. Check the file error alongside it.

## Editing timing

After **Sync clips**, open **Edit timing** for a paused view of every readable clip. An unmatched clip stays silent until you drag it, set its start or choose **Place at 0**. If none matched, place one at zero and line up the others by ear and waveform.

- Drag a waveform left to start earlier or right to start later. Every track moves independently. Zero stays at the original reference start even if you move that clip.
- Use **+** and **−** to zoom from 1× to 32× around the playhead. **Pan** moves the view. Click the zoom value to fit all tracks.
- Select a track name or waveform. Press **←** or **→** to move 1 ms, or hold **Shift** to move 10 ms. The start field takes signed milliseconds, rounded to the nearest 0.125 ms at the matcher's 8 kHz resolution. Press **Enter** to apply or **Escape** to discard your entry.
- **Reset** restores the selected track. **Reset all** restores the automatic result. Undo with **Ctrl/Cmd + Z** and redo with **Ctrl/Cmd + Shift + Z**.

Edits apply to playback immediately and stay when you close the editor. Syncing again, changing the reference, adding or removing clips, and refreshing clear the edits.

## Playing the result

**Play synced** opens all placed clips together. A negative start plays before zero. Click a waveform or scrub the ruler to seek. With the ruler focused, press **Space** to play or pause and **←** or **→** to seek 100 ms. Hold **Shift** to seek one second. Each speaker button mutes one track. The master mute preserves those choices.

The [player](../src/media/transport.ts) uses the cached 8 kHz mono audio for large clips and decodes shorter clips at playback quality. Individual previews and media exports keep the original files. It schedules every track against one Web Audio clock and reschedules from the new position after a seek. Muted video elements follow that clock, temporarily changing speed to catch up after decoding delays. They seek on explicit jumps or when more than 750 ms behind or ahead. A slow video decoder may drop frames. Available memory and decoder capacity limit how many clips a device can play smoothly.

Switching tabs pauses the mix. Closing the player stops playback and releases the audio context and video URLs.

## Exporting a timeline

Choose **Export timeline** after syncing or editing. Every placed clip is included, even if it has a warning. Expand the exclusion list to check missing clips. Place readable clips in **Edit timing** and fix any file errors before exporting.

| Editor                                                                                                               | Download                     | Import                                                                         |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------ |
| [Premiere Pro](https://helpx.adobe.com/archive/en/premiere-pro/cc/2015/premiere_pro_reference.pdf#page=146)          | Final Cut Pro 7 XML (`.xml`) | Import the XML into your project and open the sequence.                        |
| [DaVinci Resolve](https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-18-Colorist-Guide.pdf#page=151) | Final Cut Pro 7 XML (`.xml`) | Choose **File → Import → Timeline**. Relink the original recordings if needed. |
| [Final Cut Pro](https://support.apple.com/guide/final-cut-pro/verdbd66ae/mac)                                        | FCPXML 1.10 (`.fcpxml`)      | Choose **File → Import → XML**. Open the project in the Syncognito event.      |

The result is a layered sequence. Each camera keeps its audio, and standalone mics have separate tracks. The top video can cover lower cameras. Disable it in the editor to see the angle below. Preview mute settings have no effect on export.

- **Timeline only** downloads an XML file. Browsers hide absolute paths. If the originals share a folder, enter its path, such as `/Volumes/Drive/Footage` or `D:\Footage`. Otherwise, relink in the editor. The path you enter appears in the XML.
- **Include media in ZIP** adds original files under `Media/` and an `offsets.json` manifest. Unzip first and relink to that folder if prompted. Duplicate names get unique copies. The demo includes generated WAV files. Available memory and the classic ZIP limit of about 4 GiB apply.
- **Timing** follows the latest edits. A negative start shifts the whole sequence forward to keep the earliest clip at zero. Video and legacy XML placements round to the nearest sequence frame. FCPXML writes standalone audio starts at 8 kHz precision. The dialog shows the largest rounding change. Both formats store exact signed offsets in the XML notes.
- **Settings** use the first camera’s dimensions and a supported frame rate when detected. Defaults are 1920 × 1080 and 30 fps. Use the same rate in your editor. The exporter assumes square pixels, progressive video, zero source timecode and the primary audio stream. Check variable-rate footage, embedded timecode and multi-stream sources after import. Editors may require transcoding for unsupported codecs.

## Assumptions and limits

- Each clip needs 3 seconds to 10 minutes of browser-decodable audio and a file size of at most 1 GiB. Files over 32 MiB or 60 seconds require a streaming decoder for the audio codec. Large batches still depend on device memory. Doubling the batch size roughly quadruples the number of comparisons.
- Each pair needs at least 3 seconds of shared audio or one third of the shorter clip, whichever is longer.
- Offsets use a 0.125 ms sample grid. Actual accuracy depends on the shared sound. Errors can accumulate through indirect matches.
- Repeating music, silence, different microphones and clock drift can cause missed or incorrect matches. See [public recording tests and limitations](benchmarks.md) for measured accuracy.

## Checks

Use Node.js 24 and run `npm ci` once. Then run

```sh
npm run check
npx playwright install chromium --only-shell
npm run test:browser
```

The first command checks formatting, lint, unit tests, TypeScript and the production build. Browser tests exercise the production preview and require FFmpeg on your PATH to generate small test videos. The app itself runs without FFmpeg. Set `CHROME_BIN` to an installed Chromium-compatible browser to skip the download.

To repeat the suite in WebKit, run `npx playwright install webkit` and `npm run test:browser -- --browser=webkit` with `CHROME_BIN` unset.

The static build lives in `dist/`. The preview reads the isolation and content security headers from [public/_headers](../public/_headers). The GitHub workflow runs checks only.
