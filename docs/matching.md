# How matching works

The browser reads one file at a time, mixes its audio to mono at 8 kHz, and transfers the samples to a worker. The UI keeps the original files in memory and draws compact waveforms. The worker releases its audio when the run finishes or is cancelled. Refreshing clears the session.

## Aligning a batch

**Auto** tries the longest readable clip first. If nothing matches it, the next longest clip gets a turn. Selecting a specific reference keeps that clip at zero. A negative offset means the recording started earlier.

The [session matcher](../src/audio/session.ts) compares unplaced clips to the reference, then tries the remaining clips against newly matched recordings. If B starts 2 seconds after A and C starts 3 seconds after B, C starts 5 seconds after A. This works even if A and C never overlap.

One run shows one connected group. Choose another reference to explore a separate group. A clip marked **No match** has no clear connection to the selected group. A read error means that the file could not be decoded or exceeded the preview limits.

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

The first command checks formatting, lint, unit tests, TypeScript and the production build. Browser tests exercise the production preview. Set `CHROME_BIN` to an installed Chromium-compatible browser to skip the download.

The static build lives in `dist/`. The preview reads the isolation and content security headers from [public/_headers](../public/_headers). The GitHub workflow runs checks only.
