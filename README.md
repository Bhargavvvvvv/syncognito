[![Syncognito](.github/assets/syncognito.png)](https://trysyncognito.pages.dev/)

<p align="center">
  <strong>Forgot to clap?</strong> Sync your cameras and mics using the sound they recorded.<br>
  Everything runs in your browser. No uploads, accounts or analytics.
</p>

<p align="center">
  <a href="https://trysyncognito.pages.dev/"><strong>Open Syncognito ↗</strong></a> &nbsp; · &nbsp;
  <a href="docs/matching.md">How it works</a> &nbsp; · &nbsp;
  <a href="docs/benchmarks.md">Benchmarks</a>
</p>

## From recordings to a timeline

Choose **Try demo** to load four sample tracks, or drop in your own recordings and hit **Sync clips**.

![Syncognito’s timing editor showing three cameras and a field mic, with Camera B selected at +1,375 ms](.github/assets/timeline.png)

Use **Play synced** to check the mix. If a track sounds off, open **Edit timing** and drag its waveform or use the arrow keys to nudge it by 1 ms.
https://palakonweb.in/
[**Export timeline**](docs/matching.md#exporting-a-timeline) for Premiere Pro, DaVinci Resolve or Final Cut Pro. Choose ZIP to include the original media.

Clips need overlapping sound and 3 seconds to 10 minutes of audio each. The file limit is 1 GiB per clip. Large files need a compatible streaming decoder.

## Run locally

With Node.js 24 and npm installed, run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. See [Run the checks](docs/matching.md#checks) for test instructions.
