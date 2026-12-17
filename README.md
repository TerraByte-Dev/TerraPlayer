<p align="center">
  <img src="docs/assets/terraplayer-wordmark.png" alt="TerraPlayer" width="680" />
</p>

<p align="center">
  <strong>An offline music player like no other.</strong><br/>
  A local-first desktop player with a y2k phosphor-CRT soul — your folders, your files, no internet required.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-00FF88.svg"></a>
  <a href="https://github.com/TerraByte-Dev/TerraPlayer/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/TerraByte-Dev/TerraPlayer?color=00FF88&label=release"></a>
  <a href="https://github.com/TerraByte-Dev/TerraPlayer/releases/latest"><img alt="Download for Windows" src="https://img.shields.io/badge/download-Windows-00FF88?logo=windows"></a>
  <img alt="100% offline" src="https://img.shields.io/badge/100%25-offline-00FF88">
  <img alt="Electron 45 · React 18 · TypeScript" src="https://img.shields.io/badge/Electron%2045-React%2018%20%C2%B7%20TypeScript-00FF88">
</p>

<p align="center">
  <a href="#get-started">Get started</a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="LICENSE">License</a>
</p>

<p align="center">
  <sub>brought to you by</sub><br/>
  <a href="https://github.com/TerraByte-Dev"><img src="docs/assets/terrabyte-logo.png" alt="TerraByte Solutions LLC" width="84" /></a>
</p>

---

TerraPlayer points at folders of music you already own, indexes them into a local **SQLite** library, and plays
them directly from disk in a green-phosphor interface with a visualizer built for a
second monitor. It's **genuinely offline**: no account, no telemetry, no open ports, fonts bundled — a fresh
launch makes **zero** network requests. The downloader and update checker go online only when you ask.

## Get started

### Just want to listen? (no setup)

1. **[Download the latest release](https://github.com/TerraByte-Dev/TerraPlayer/releases/latest)** and run the
   installer.
2. **Drag music onto the window** — that's the whole setup. Drop a folder and it scans on the spot and adopts
   it as your library; drop a handful of songs and they're indexed on their own, no folder required. (Prefer a
   button? **Add folder** does the same.) Hit play.

That's it — no account, no command line, nothing to configure. The app installs and opens straight into your
library, and you can **check for updates** from GitHub Releases in one click (Settings → Updates). Everything
else (EQ, crossfade, themes, the fullscreen visualizer) lives behind the gear icon and the player bar.

> **🎵 Want to download music from inside the app?** That single optional feature needs **[Python 3](https://www.python.org/)**
> on your system (plus `yt-dlp` and `ffmpeg`). You don't have to set this up by hand — TerraPlayer checks what's
> missing and offers a one-click **"Fix it for me"**. **The player itself needs none of this**; it's only for the
> downloader. Details: [`DOWNLOADER.md`](DOWNLOADER.md).

## Features

- **Your library, your files** — **drag songs or a folder onto the window** (or use the picker) and a recursive scan indexes your `.mp3` / `.m4a` into SQLite. Individually dropped songs are indexed without adopting their folder, so they don't show up under Settings → Library → Folders. Tracks list in **the order you added them** by default (click any column to re-sort). Instant search, playlists, a genre / mood / custom **tag** system, and a built-in metadata + cover-art editor (procedural cover art for files without embedded art). **Rename** any playlist or tag in place (double-click it in the sidebar) and **add the selected song to a playlist** — existing or brand-new — right from the side panel. **Delete a song** from the right-click menu — it goes to the **Recycle Bin** (reversible), never silently nuked. Right-click a tag → **Swipe** to fill it while you listen: swipe right (or click **#tag**) to tag the playing song and keep listening, left to pass and jump to the next song you haven't judged — passes are remembered per tag, with a reset.
- **A queue you can actually edit** — drag to reorder anything ahead of you, move songs between **Up Next** and **Coming Up**, and **X out** any song you don't want to hear — from the side panel or from the fullscreen visualizer's queue drawer. It leaves the queue; the file is never touched.
- **A real audio chain** — a **10-band graphic EQ** with a dozen presets, pre-amp, true mono downmix, **crossfade between songs**, and pitch-preserved **playback speed** — all native Web Audio ([`AUDIO.md`](AUDIO.md)).
- **A visualizer for your second monitor** — open it from the library or player bar. Pick one of six scenes (Eclipse, Silk, Ridge, Spectrum, Caustic, Atlas) or four scopes (Waveform, Radial, Spectrogram, Waterfall) on keys **1**–**0**, or let an offline classifier match one of the first four scenes to the sound. Adjust motion, sensitivity and color live. Eco mode caps rendering at 30 fps ([`VISUALIZER.md`](VISUALIZER.md)).
- **100% offline & private** — no account, no telemetry, no listening sockets; fonts are vendored locally. Your data is a local SQLite database that never leaves your machine.
- **Optional in-app downloader** — paste `Artist - Track` (or a URL) and pull new songs straight into your library, preferring the original/explicit master. Wraps `yt-dlp`, previews each match, and lets you swap the exact version before downloading. New grabs land in a **Downloaded** playlist, and the downloader **docks to the side** so it keeps running in the background while you keep browsing. The *only* networked feature — opt-in; see [`DOWNLOADER.md`](DOWNLOADER.md).
- **It's hiding more than music** — poke around and you'll turn up a little dock of tools… and an **arcade** that floats over the app while your library keeps playing, with a spectrum glowing under the game in fullscreen. Half the fun is finding them. _(Spoilers in [`TOOLS.md`](TOOLS.md), if you really must.)_
- **12 themes, whole-app** — a CRT phosphor-green default plus 11 recolors (Matrix, Ice, Aqua, Ultraviolet, Synthwave, Vapor, Crimson, Tangerine…) that recolor the entire UI **and the visualizer**, applied **before first paint** so there's no flash; plus scanline + reduced-motion toggles ([`SETTINGS.md`](SETTINGS.md)).
- **Keyboard-first, with a built-in updater** — global transport shortcuts (space · seek · prev/next · volume · mute), and a one-click in-app updater that pulls new versions from GitHub Releases on demand.

## How the library thinks about your music

Worth knowing up front, because it's deliberately different from most players:

**A song is in your library. A folder is just where some of them came from.**

- **Drop anything** — folders *or* individual songs. A folder becomes a watched source and names a
  playlist after itself. Individual songs are indexed on their own; they don't drag their whole
  containing folder in with them.
- **Removing a folder asks what you meant.** **KEEP SONGS** stops watching the folder but leaves its
  music in your library, tags and playlists intact. **DROP SONGS** takes them out with it. Either way
  **the files on disk are never touched** — the only thing that deletes a file is *Delete song*, which
  goes to the Recycle Bin.
- **Songs list in the order you added them** by default, and the `id` column is that position. It's
  each song's permanent place in line, so it stays meaningful when you sort by artist or album. Click
  any column to re-sort; your choice is remembered.
- **Remove from library** (right-click) takes a song out without deleting the file. It's offered only
  for songs no folder is watching — for the rest, the way out is to stop watching the folder, since a
  scan would otherwise just pull the song straight back in.

Nothing is ever silently deleted from disk, and your tags and playlists follow a song across renames
and moves — they're bound to the file's content, not its path.

## Screenshots

![Eclipse and its live scene, color, response and layer controls](docs/assets/screenshots/eclipse.png)

**Eclipse playing Night Circuit.** Press **V** to adjust the visuals while listening.
Press **5** for Caustic or **6** for Atlas. Keys **7**, **8**, **9** and **0** isolate each scope.
Keys **1–4** select the classic scenes. **Match scene to music** chooses among those four.
Leave the pointer still for three seconds to hide the fullscreen transport and cursor.
[See how each scene responds](VISUALIZER.md).

![Library with cover art, search, quick actions and a scene preview](docs/assets/screenshots/library-scenes.png)

**The library with sample tracks.** Search by track, artist or album, play the results
and open the visualizer from the banner. Select a track to edit its metadata and tags.

<details>
<summary>Theme and downloader screenshots from the previous version</summary>

![Theme picker](docs/assets/screenshots/themes.png)
![Optional music downloader](docs/assets/screenshots/downloader.png)

</details>

## Architecture

Electron **main** ↔ **preload** (`contextBridge` → `window.hub`) ↔ a React **renderer**. The library is a local
SQLite database (`better-sqlite3`, stored under `%APPDATA%/TerraPlayer`), and the installed player streams indexed
MP3 and M4A files directly from Windows drives. Development and non-drive paths use the in-process
**`hub://`** protocol with support for range requests.

- `electron/main.ts` — IPC handlers, the popout-visualizer window + the electron-updater wiring.
- `electron/ipc/*` — `library` (scan → SQLite), `stream` (the `hub://` protocol), `metadata`, `downloader` + `ytauth`.
- `src/store/*` — zustand stores (player, library, settings, visualizer, …).
- `src/lib/*` — the Web Audio graph (`audio.ts`), pure audio math (`audio-math.ts`), the theme system (`theme.ts`), audio analysis (`viz-audio.ts`) and scene rendering (`viz-draw.ts`).
- `src/components/*` — the UI; `settings/*` is modular and `tools/*` is the utilities dock.

Deeper notes: [`AUDIO.md`](AUDIO.md) (the audio chain), [`VISUALIZER.md`](VISUALIZER.md) (the visualizer),
[`DOWNLOADER.md`](DOWNLOADER.md) (the in-app downloader), [`SETTINGS.md`](SETTINGS.md) (themes + settings),
[`TOOLS.md`](TOOLS.md) (the utilities dock), and [`PERFORMANCE.md`](PERFORMANCE.md) (the perf model). Audio
files are never modified except when you explicitly save metadata.

## Build from source

For development or to build your own installer. Requires [Node.js](https://nodejs.org/) 20.19+ or 22.12+:

```bash
git clone https://github.com/TerraByte-Dev/TerraPlayer.git
cd TerraPlayer
npm install
npm run dev          # dev app with hot reload (electron-vite)
```

Other scripts:

```bash
npm test             # unit tests (node --test): audio math, visualizer palette, queue, settings, tools
npm run typecheck    # tsc --noEmit for the renderer + the electron main/preload
npm run compile      # production build (electron-vite, no installer)
npm run release      # build + publish a GitHub Release (needs GH_TOKEN)
```

> The in-app downloader is a thin UI over a separate Python backend; the player builds and runs without it.

## License

[MIT](LICENSE) © TerraByte Solutions LLC.

<p align="center">
  <a href="https://github.com/TerraByte-Dev"><img src="docs/assets/terrabyte-logo.png" alt="TerraByte Solutions LLC" width="64" /></a><br/>
  <sub>An open-source project by <strong>TerraByte Solutions LLC</strong></sub>
</p>
