# Syncognito

**Forgot to clap?** Drop in recordings from multiple cameras and mics. Syncognito matches their sound and shows where each clip starts on a shared timeline.

**Local processing** · **No uploads** · **No account**

## Try it

With Node.js 24 and npm installed, run

```sh
npm ci
npm run dev
```

Drop in audio and video files, or select **Try demo**. Play one clip from its row or open **Preview** to compare up to four at once. **Sync clips** calculates offsets.

**Sync limits** · 3–30 seconds and up to 32 MiB per clip. Playback uses your browser’s codecs and starts from the original files, without sync offsets.

[How matching works](docs/matching.md) · [Run the checks](docs/matching.md#checks)
