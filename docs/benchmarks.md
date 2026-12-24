# Sync benchmarks

Syncognito aligned **12 full HD videos (522 MiB) in 5.96 seconds** on an Apple M4 with 16 GB of RAM. A retry with cached audio took **215 ms**.

All 23 measured starts fell within one frame at 30 fps. The videos came from one recording and the microphones shared a clock. Independent camera clocks remain untested.

| Test                                    | Offsets recovered | Mean absolute error | Worst error |
| --------------------------------------- | ----------------: | ------------------: | ----------: |
| 12 overlapping 1080p MP4s, 270 s each   |          11 of 11 |                0 ms |        0 ms |
| 8 separate microphones, 17 s each       |            7 of 7 |            0.179 ms |    0.375 ms |
| BBC speech with clean and noisy edits   |            2 of 2 |                4 ms |        8 ms |
| 4 ten-minute stereo WAVs, 439 MiB total |            3 of 3 |                0 ms |        0 ms |

The noisy BBC clip scored 98/100 despite an 8 ms error. In a separate test, both related videos matched and all four unrelated clips stayed out of the group.

## Run a benchmark

Run `npm run benchmark` for generated clips with known offsets, noise, silence and unrelated audio. Each case reports the median of five runs after one warmup, excluding file reads and decoding.

For your own clips, install FFmpeg and save `recordings/batch.json`. Use paths relative to the manifest and measured starts in seconds. Negative values mean earlier than the reference. Use `null` for unrelated clips.

```json
[
  { "file": "reference.mp4", "expected": 0 },
  { "file": "early.mov", "expected": -0.75 },
  { "file": "mic.wav", "expected": 1.375 },
  { "file": "different-event.wav", "expected": null }
]
```

Run `npm run benchmark -- recordings/batch.json`. A missed match, a placed unrelated clip or an error over one frame at 30 fps fails the run. Error averages exclude the reference and missed matches. Git ignores `recordings/`.

<details>
<summary>Public recordings and cut points</summary>

FFmpeg decoded the first audio stream to 8 kHz mono for the browser's matching algorithm. The first clip sets zero.

- **Video** [W3C Web Accessibility Perspectives](https://www.w3.org/WAI/perspective-videos/), [compilation MP4](https://media.w3.org/wai/perspective-videos/compilation.mp4). Cut at keyframes 0, 5, 6.64, 10.28, 15.36, 18.80, 20.48, 22.12, 25.64, 28.16, 30.08 and 34.72 seconds. Use 270 seconds per cut. Re-encode AAC at 128 kbps, 48 kHz for cuts 1, 2, 4, 6, 10 and 12 and 44.1 kHz for the others.
- **Microphones** Robin Scheibler’s [Pyramic raw recordings](https://zenodo.org/records/1209005), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). From `pyramic_spkr0_all_samples_0.wav`, extract channels 0, 6, 12, 18, 24, 30, 36 and 42, starting at 5 seconds and adding 321 ms per channel in that list. Sound travel time can affect offsets.
- **Speech** [BBC audio-offset-finder test recordings](https://github.com/bbc/audio-offset-finder/tree/master/tests/audio) of Tim Berners-Lee on BBC Radio 4, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Use the three timbl MP3s in order. Compare against the [documented cut points](https://github.com/bbc/audio-offset-finder/blob/master/tests/audio_offset_finder_test.py) of 12.254 and 12.223 seconds. The browser measured 12.2540 and 12.2309 seconds.
- **Capacity** Loop the W3C source once for length. Export 48 kHz, 16-bit stereo WAVs starting at 0, 1.375, 15.627 and 30.815 seconds. The largest individual file tested was about 110 MiB, below the 1 GiB input limit.

</details>

<details>
<summary>Speed and playback measurements</summary>

In headless Brave, the production preview took 5.956, 6.397 and 5.900 seconds from file selection to alignment. Cached time is the median of nine retries. Neither sync nor playback read whole files on the main thread.

Matching alone took 35 ms versus 3,189 ms at `ff45e23` (three-run medians, Node 25). Both used eight predecoded 120-second W3C excerpts starting at 22 seconds, staggered by 1.375 seconds. The old browser UI limited clips to 30 seconds.

After a jump to the midpoint, the old player made 128 extra seeks in seven seconds. The current player made none in three trials. Slow decoders can still drop frames.

</details>
