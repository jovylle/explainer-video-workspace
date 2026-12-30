# evw — Three.js renderer

Spec-driven renderer: reads `video.json` + `scene.json` (contract in `docs/spec.md`) and writes
PNG stills or a silent H.264 (`yuv420p`) video. Frames are rendered deterministically in headless
Chrome/Edge/Chromium (Three.js r187, WebGL2, flat-shaded low-poly), captured as PNG and encoded with
ffmpeg. Only the time `t` drives the picture.

## Requirements

- Node.js 20 or newer (tested on 22).
- `ffmpeg` on `PATH` (or set `FFMPEG=/path/to/ffmpeg`). On macOS `/opt/homebrew/bin/ffmpeg` is used
  automatically when `ffmpeg` is not on `PATH`.
- Google Chrome, Microsoft Edge or Chromium installed, or set `CHROME_PATH` to a browser executable.
- A GPU with WebGL2 (or use `--compat` on machines without one).

## Install

```
cd engines/three
npm install
```

Dependencies are pinned: `three@0.187.0`, `playwright-core@1.66.1`. Nothing is downloaded at render
time; the page is served from a local `127.0.0.1` server on a random port.

## Run

```
node engines/three/render.mjs --project projects/ulan --stills 1.0,3.0,8.0
node engines/three/render.mjs --project projects/ulan
node engines/three/render.mjs --project projects/ulan --out projects/ulan/out/ulan-three-silent.mp4
```

- `--project <dir>`: folder with `video.json` and `scene.json` (and optional `build/subtitles.json`).
- `--stills 2.0,8.5`: writes `<project>/out/stills/s_<t>_three.png` at the exact `format` size and
  prints one line per file. No video is made.
- Without `--stills`: renders every frame `f` at `t = f / fps` and encodes H.264 yuv420p, silent.
  Default output: `<project>/out/<video.id>-silent.mp4`.
- `--out <file.mp4>`: output path (relative to the current folder).
- `--compat`: low-spec mode — no shadows, no antialiasing, 1x internal resolution, and
  `--enable-unsafe-swiftshader` so Chrome can fall back to software WebGL.

Normal mode renders internally at 2x (2160x3840 for a 1080x1920 format) and downscales with ffmpeg
(lanczos) to the exact format size for clean edges. `--compat` renders at 1x.

`glb` objects: `src` may be absolute or relative to the project folder, `<project>/assets/` or the
repo `assets/`.

## GPU check

The script prints the WebGL renderer string once, e.g.
`GL renderer: ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)`.
If it contains `SwiftShader` and `--compat` was not given, the script stops with an error: fix the
GPU/driver or pass `--compat`. On macOS the browser is launched with `--use-angle=metal`.

## Windows notes (untested)

- The script uses `path` and argv arrays for every spawn (no shell). Browser lookup: `CHROME_PATH`,
  then Google Chrome in `Program Files` / `Program Files (x86)` / `%LOCALAPPDATA%`, then Microsoft Edge
  (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, `C:\Program Files\Microsoft\Edge\Application\msedge.exe`),
  then Chromium. Edge is preinstalled on Windows 11, so it is found automatically with no GPU flags
  other than `--enable-unsafe-swiftshader` in `--compat`.
- ffmpeg must be on `PATH` (or set `FFMPEG` to `ffmpeg.exe`).
- The Windows code path has not been run on a Windows machine.

## Files

- `render.mjs` — CLI, local http server, browser driver, ffmpeg pipe.
- `src/index.html` — page shell + import map (`three` → `node_modules`).
- `src/main.js` — scene builder, camera, tracks, overlay (caption strip + labels), `window.loadSpec` / `window.setTime`.
- `src/eval.js` — pure time evaluation: eases, tracks, camera keys/cuts, sRGB colour lerp, caption wrapping/fallback.
- `Lato-Regular.ttf` — caption/label font (served to the page; `fonts/Lato-Regular.ttf` is also accepted).
- `NOTES.md` — spec questions and the readings chosen.
