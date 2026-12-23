# Syncognito

**Forgot to clap?** Drop in recordings from multiple cameras and mics. Syncognito matches their sound and shows where each clip starts on a shared timeline.

**Local processing** · **No uploads** · **No account**

## Try it

With Node.js 24 and npm installed, run

```sh
npm ci
npm run dev
```

Choose **Try demo** or drop in recordings and hit **Sync clips**. Click a confidence score to see why a track was flagged. Use **Edit timing** to nudge it by 1 ms, then **Play synced** to check the mix.

**Sync limits** · 3–30 seconds and up to 32 MiB per clip. Playback depends on browser codecs and device resources.

[How matching works](docs/matching.md) · [Run the checks](docs/matching.md#checks)
