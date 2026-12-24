# Syncognito

**Forgot to clap?** Drop in recordings from multiple cameras and mics. Syncognito matches their sound and shows where each clip starts on a shared timeline.

[**Try Syncognito ↗**](https://trysyncognito.pages.dev/) · **No uploads** · **No account**

## Try it

With Node.js 24 and npm installed, run

```sh
npm ci
npm run dev
```

Choose **Try demo** or drop in recordings and hit **Sync clips**. Check flagged tracks, fine-tune by 1 ms, then **Play synced** to hear the mix.

[**Export timeline**](docs/matching.md#exporting-a-timeline) for Premiere Pro, DaVinci Resolve or Final Cut Pro. Include the originals in a ZIP for a portable project.

**Sync limits** · 3 seconds to 10 minutes · up to 1 GiB per clip. Large files need a compatible streaming decoder.

[Benchmarks](docs/benchmarks.md) · [How matching works](docs/matching.md) · [Run the checks](docs/matching.md#checks)
