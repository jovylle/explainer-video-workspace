# Godot 4.8 renderer

Renders a `video.json` + `scene.json` project folder (see `docs/spec.md`) to PNG stills or a silent
H.264 MP4 with Godot's Movie Maker (Forward Plus, flat-shaded low-poly look).

## What you need

- **Godot 4.8** (standard build, not the .NET build). Found via the `GODOT` environment variable, then
  `godot` on `PATH` (on macOS `/opt/homebrew/bin` and `/usr/local/bin` are also searched).
- **Node.js 18+** (any recent version; the wrapper uses only built-in modules, no `npm install`).
- **ffmpeg** (with libx264). Found via the `FFMPEG` environment variable, then `ffmpeg` on `PATH`.

No fonts or other assets need installing: the Lato font ships in `engines/godot/fonts/`.

## How to run

From the repository root:

```bash
# stills first (one PNG per time -> <project>/out/stills/s_<t>.png)
node engines/godot/render.mjs --project projects/ulan --stills 1.0,3.0,8.0,14.0,22.0

# full silent video -> <project>/out/<id>-silent.mp4
node engines/godot/render.mjs --project projects/ulan

# custom output path
node engines/godot/render.mjs --project projects/ulan --out out/ulan-godot.mp4

# low-spec machines (no dedicated graphics card)
node engines/godot/render.mjs --project projects/ulan --stills 14.0 --compat
node engines/godot/render.mjs --project projects/ulan --compat
```

- The wrapper prints the `SCENE objects=<n> tris=<n> shots=<n>` line read from the engine, then one
  path per still (or the final MP4 path). It exits non-zero on any failure.
- The full run records every frame with Godot Movie Maker into a temporary AVI
  (`--write-movie`, `--fixed-fps <fps>`, `--quit-after <duration*fps>`), transcodes it to silent
  H.264 yuv420p (libx264, crf 16, faststart) and deletes the AVI.
- Godot opens a real window while rendering (Movie Maker does not work headless). **Keep the machine
  awake and unlocked during renders** (on macOS: `caffeinate -dimsu &` before, kill it afterwards);
  a locked or sleeping screen stalls or blacks out the recorded frames.
- Run only one render at a time.

## `--compat`

`--compat` is for machines without a dedicated graphics card. It switches Godot to the
`gl_compatibility` renderer, disables directional-light shadows and turns MSAA off. Output is the same
composition without cast shadows; use it for previews on low-spec laptops, not for final renders when a
GPU is available.

## Windows

- Install Godot 4.8 with winget: `winget install GodotEngine.GodotEngine` (or download the standard
  build from godotengine.org), and install ffmpeg (for example `winget install Gyan.FFmpeg`).
- Open a new terminal so `godot.exe` / `ffmpeg.exe` are on `PATH`, or set `GODOT` and `FFMPEG` to the
  full `.exe` paths. The wrapper uses `path`, `spawn` with argument arrays and no shell, so the same
  command line works: `node engines\godot\render.mjs --project projects\ulan`.
- **The Windows path is untested** — it was written to be portable but only macOS was exercised.
