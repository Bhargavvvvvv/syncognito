# Sync benchmarks

On an Apple M4 with 16 GB of RAM, Syncognito imported and aligned **12 full HD videos totaling 522 MiB in 5.96 seconds**. Running sync again took **215 ms** with the audio cached. The clips are staggered cuts of one real video. Independent cameras with separate clocks still need field testing.

## Accuracy on public recordings

The first recording defines zero. Errors below compare all other start times to known cuts. The command-line test used FFmpeg to decode the first audio stream to mono at 8 kHz, then ran the same matcher as the browser.

| Test                                    | Offsets recovered | Mean absolute error | Worst error |
| --------------------------------------- | ----------------: | ------------------: | ----------: |
| 12 overlapping 1080p MP4s, 270 s each   |          11 of 11 |                0 ms |        0 ms |
| 8 separate microphones, 17 s each       |            7 of 7 |            0.179 ms |    0.375 ms |
| BBC speech with clean and noisy edits   |            2 of 2 |                4 ms |        8 ms |
| 4 ten-minute stereo WAVs, 439 MiB total |            3 of 3 |                0 ms |        0 ms |

All 23 measured starts were within one frame at 30 fps. In a separate mixed batch, the second video matched the reference and all four unrelated microphone and speech clips stayed out of that group. The noisy BBC file scored 98/100 despite an 8 ms difference. Confidence describes audio evidence, and a high score can still warrant a timing check.

### Sources and preparation

- **Video** — [W3C Web Accessibility Perspectives](https://www.w3.org/WAI/perspective-videos/), [compilation MP4](https://media.w3.org/wai/perspective-videos/compilation.mp4). Copy the video stream from keyframes at 0, 5, 6.64, 10.28, 15.36, 18.80, 20.48, 22.12, 25.64, 28.16, 30.08 and 34.72 seconds. Use 270 seconds per cut. Re-encode AAC at 128 kbps, 48 kHz for cuts 1, 2, 4, 6, 10 and 12 and 44.1 kHz for the others.
- **Microphones** — Robin Scheibler’s [Pyramic raw recordings](https://zenodo.org/records/1209005), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use the recording named `pyramic_spkr0_all_samples_0.wav`. Extract channels 0, 6, 12, 18, 24, 30, 36 and 42, starting at 5 seconds and adding 321 ms per channel in that list. These microphones share a recording clock. Acoustic travel time can affect the measurements.
- **Speech** — [BBC audio-offset-finder test recordings](https://github.com/bbc/audio-offset-finder/tree/master/tests/audio) of Tim Berners-Lee on BBC Radio 4, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Use the three timbl MP3s in order. Compare against the [documented cut points](https://github.com/bbc/audio-offset-finder/blob/master/tests/audio_offset_finder_test.py) of 12.254 and 12.223 seconds. The browser measured 12.2540 and 12.2309 seconds.
- **Capacity** — Loop the W3C source once for length. Export 48 kHz, 16-bit stereo WAVs starting at 0, 1.375, 15.627 and 30.815 seconds. This checks the duration boundary. The largest individual file tested was about 110 MiB, below the 1 GiB input limit.

## Speed and playback

The production preview ran in headless Brave. For the 12-video batch, the three runs from file selection through alignment took 5.956, 6.397 and 5.900 seconds. The cached figure is the median of nine retries. No whole-file reads occurred on the main thread during sync or synced playback. Browser codec support and available memory affect results.

The matcher alone took **35 ms** for eight 120-second excerpts, down from **3,189 ms** with the matcher at commit `ff45e23`. Both ran in Node 25 on identical predecoded W3C audio, starting at 22 seconds with 1.375 seconds between cuts. Times are medians of three runs. This compares the two algorithms directly. The old browser interface limited clips to 30 seconds.

After seeking to the middle of the 12-video timeline, the previous playback logic triggered 128 additional seeks in seven seconds in one run. The updated player lets muted videos catch up to the shared audio clock. It triggered no additional seeks in three seven-second runs. Decoder delays and dropped video frames can still affect the preview. The offset measurements above describe placements, not displayed frame timing.

## Run a benchmark

Run `npm run benchmark` for generated cases with known offsets, noise, silence and unrelated audio. Each case warms up once, then reports median matching time over five runs. Reading files and decoding audio are outside the timer.

For local recordings, install FFmpeg and put a manifest like this in `recordings/batch.json`. Paths are relative to the manifest. Use independently measured offsets in seconds. A negative value starts earlier than the reference. Use `null` for unrelated clips.

```json
[
  { "file": "reference.mp4", "expected": 0 },
  { "file": "early.mov", "expected": -0.75 },
  { "file": "mic.wav", "expected": 1.375 },
  { "file": "different-event.wav", "expected": null }
]
```

Run `npm run benchmark -- recordings/batch.json`. The process exits with a failure if a match is missing, a negative control is placed, or any error exceeds one frame at 30 fps. Metrics exclude the reference and count missed matches separately. Recordings and manifests under `recordings/` stay out of version control.
