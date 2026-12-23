# How matching works

On import, a worker reads the primary audio track of each clip with Mediabunny. It keeps up to 4,096 peaks per clip for display. It measures each channel separately so opposite stereo phases remain visible. Refreshing clears the session.

## Previewing files

Import as many clips as your device can handle. The browser reads metadata and captures small thumbnails one at a time. Video without audio can still play. Waveforms and audio export work independently of the sync limits.

Click or drag a waveform to seek. With the waveform focused, press **Space** to play or pause and **←** or **→** to move 100 ms. Hold **Shift** to move a second. Waveform times are local to each clip. After sync, only matched clips follow the shared ruler.

The download icon extracts one clip’s audio as a 16-bit PCM WAV. The worker preserves the source sample rate and channels. When the browser lacks a compatible worker decoder, files up to 32 MiB and 60 seconds can use Web Audio at 48 kHz. Codec support, available memory and the WAV size limit of about 4 GiB apply.

Select a thumbnail for one recording or **Preview** to browse groups of four. **Play together** starts the current group at zero and unmutes the first available audio track. Use the individual players to seek or change volume. These are original recordings. Group playback does not apply the estimated offsets or guarantee frame-accurate timing.

Closing the preview releases its temporary media URLs. Preview supports longer files than sync, depending on browser codecs and device resources.

## Aligning a batch

Selecting **Sync clips** decodes each eligible file to 8 kHz mono for comparison in a separate worker. The worker releases its audio when the run finishes or is cancelled.

**Auto** tries the longest readable clip first. If nothing matches it, the next longest clip gets a turn. Selecting a specific reference keeps that clip at zero. A negative offset means the recording started earlier.

The [session matcher](../src/audio/session.ts) compares unplaced clips to the reference, then tries the remaining clips against newly matched recordings. If B starts 2 seconds after A and C starts 3 seconds after B, C starts 5 seconds after A. This works even if A and C never overlap.

One run shows one connected group. Choose another reference to explore a separate group. A clip marked **No match** has no clear connection to the selected group. A read error means that the file could not be decoded or exceeded the sync limits.

## Playing the result

**Play synced** opens all matched clips together. The clock reads zero when the reference starts. If another recording starts earlier, playback begins at a negative time. The shared playhead spans the first start through the final end. Click or drag anywhere on the waveforms to seek, or use the same keyboard controls as in preview. Each speaker button mutes one track. The master mute preserves those choices.

The [player](../src/media/transport.ts) decodes audio from the original files for the mix. It schedules every track against one Web Audio clock and reschedules from the new position after a seek. Muted video elements follow that clock, adjusting their speed slightly or seeking when they drift. A slow video decoder may drop frames. Available memory and decoder capacity limit how many clips a device can play smoothly.

Switching tabs pauses the mix. Closing the player stops playback and releases the audio context and video URLs.

## Assumptions and limits

- Each clip needs 3–30 seconds of browser-decodable audio and a file size of at most 32 MiB. Duration is checked after decoding. Large batches still depend on device memory. Unrelated clips can require a quadratic number of comparisons.
- The [pair estimator](../src/audio/offset.ts) compares 10 ms RMS loudness windows using normalized cross-correlation. It needs at least 3 seconds of shared audio or one third of the shorter clip, whichever is longer.
- It rejects weak and ambiguous peaks, then checks the original waveforms within ±20 ms of the best candidate. It uses the first accepted path between recordings. Errors can accumulate through indirect matches.
- Repeating music, silence, different microphones and clock drift can cause missed or incorrect matches. The demo and automated tests use generated samples. Accuracy on independent cameras is still unverified.

## Checks

Use Node.js 24 and run `npm ci` once. Then run

```sh
npm run check
npx playwright install chromium --only-shell
npm run test:browser
```

The first command checks formatting, lint, unit tests, TypeScript and the production build. Browser tests exercise the production preview and require FFmpeg on your PATH to generate small test videos. The app itself runs without FFmpeg. Set `CHROME_BIN` to an installed Chromium-compatible browser to skip the download.

The static build lives in `dist/`. The preview reads the isolation and content security headers from [public/_headers](../public/_headers). The GitHub workflow runs checks only.
