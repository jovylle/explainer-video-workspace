# Engines

Both engines render the same `video.json` + `scene.json` through the same command (`docs/spec.md`, "Engine command line"). Pick one per video. The look is the same style, not pixel-identical.

```
node tools/render.mjs --engine godot|three --project projects/<id> [--stills 2,8] [--compat]
```

## Which one on which machine

| Machine | Engine | Flag | Why |
|---|---|---|---|
| Windows or Linux with a dedicated graphics card (NVIDIA, AMD Radeon RX, Intel Arc) | Godot | none | best look and control, fast |
| Apple Silicon Mac | Godot (main), Three.js (second) | none | both measured on an M1 Pro, see numbers below |
| Windows or Linux with integrated graphics only (Intel UHD or Iris, AMD APU) | Three.js | `--compat` | runs in a browser, no driver setup |
| Same, if you want Godot | Godot | `--compat` | uses the low-spec renderer; speed on integrated graphics is untested |

`npm run env` reads your graphics card and prints this recommendation.

Not supported: Bevy (fast, but its API changes every few months and the build is heavy), Blender (slow when scripted), Raea (young). Notes on them are in `docs/lessons.md`.

## Godot 4.8 (Movie Maker)

- Needs a real window: never pass `--headless`. Keep the machine awake and unlocked while it renders. On a laptop, plug in the charger.
- Install: macOS `brew install --cask godot`; Windows `winget install GodotEngine.GodotEngine`. The tool also reads `GODOT` (full path) from `.env` or the environment.
- `--compat` selects Godot's `gl_compatibility` renderer (works on old and integrated GPUs, no shadows).
- Time comes from the frame counter, never the wall clock, so renders are repeatable.
- Gotchas learned: a spatial shader that writes `ALPHA` moves the material into the transparent pipeline and can hide inner layers; floating effects can cast dark blotches, turn their shadows off.

## Three.js (headless browser)

- Needs Node, ffmpeg, and Chrome or Edge. `cd engines/three && npm install` once. Windows 11 already has Edge, and the renderer finds it. Override with `CHROME_PATH`.
- Frames are drawn at twice the size and downscaled for clean edges (`--compat` draws at 1x).
- On macOS the browser must use the GPU (Metal). If it says SwiftShader it is rendering in software, which is far slower: use `--compat` only if you accept that.
- Time is set per frame (`setTime(t)`), no animation loop.

## Speed numbers (Apple M1 Pro, earlier 27 s Mang Ben video, worker-measured)

| Engine | Render |
|---|---|
| Godot | 16.6 s picture, plus about 8 s ffmpeg |
| Three.js | 48.7 s |

Windows and integrated-graphics times have not been measured. Record yours in `docs/lessons.md`.

## ffmpeg notes

- Contact sheet: `ffmpeg -y -i in.mp4 -vf "fps=1/2,scale=270:480,tile=6x2" -frames:v 1 contact.png`
- Software encode used by the engines: `libx264 -preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart`.
- Some builds lack `drawtext`: captions are drawn inside the engines, not by ffmpeg.
