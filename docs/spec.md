# Spec contract

A video is two JSON files in one project folder. Both engines (Godot and Three.js) render the same two files, and every tool in `tools/` reads them. This is the only thing an agent has to edit to make a new video.

```
projects/<id>/
  video.json     story: timing, narration, voice, sound effects
  scene.json     stage: objects, animation tracks, camera, labels
  build/         generated (subtitles.json, audio, geometry report). Not edited by hand.
  out/           generated (silent video, final video, stills)
```

Everything is a function of time `t` in seconds. Frame `f` is time `t = f / fps`. No wall-clock, no randomness.

## Coordinates and units

- Metres. Right-handed. +Y up. The camera looks down -Z by default (same in Godot and Three.js).
- Rotation `rot` is Euler degrees `[x, y, z]`, applied in order **YXZ**: `R = Ry * Rx * Rz` (Godot's default; in Three.js use `Euler(x, y, z, "YXZ")`).
- Colors are `#RRGGBB`.
- Portrait 1080x1920 is the default. The camera `fov` is the **vertical** field of view in degrees.

## video.json

```json
{
  "id": "ulan",
  "title": "Paano nabubuo ang ulan",
  "language": "tl",
  "format": { "width": 1080, "height": 1920, "fps": 30 },
  "duration": 24,
  "voice": {
    "voice_id": "",
    "model_id": "eleven_multilingual_v2",
    "stability": 0.5,
    "similarity_boost": 0.75
  },
  "ambience": { "prompt": "quiet outdoor wind and distant sea", "gain_db": -30 },
  "shots": [
    {
      "id": "init",
      "start": 0,
      "end": 6,
      "narration": "Una, iniinit ng araw ang tubig sa dagat.",
      "sfx": [
        { "id": "whoosh", "t": 1.2, "prompt": "soft rising steam hiss", "duration": 1.5, "gain_db": -14 }
      ]
    }
  ]
}
```

Rules (checked by `tools/spec-check.mjs`):

- Shots are contiguous: shot 1 starts at 0, each `start` equals the previous `end`, the last `end` equals `duration`.
- Every shot has an `id` (lowercase letters, digits, `-`) that is unique, and a `narration` string (may be empty for a silent shot).
- A shot's spoken narration must end at least 0.4 s before the shot's `end`. This is measured after the voice is generated (`tools/voice.mjs` writes the real duration). Narration may contain voice tags in square brackets, for example `[chuckling]`: they are for the voice model only and are removed from captions.
- Each sfx `t` lies inside its shot. `sfx.id` is unique across the video. `duration` is 0.5 to 22 seconds.
- `voice.voice_id`, `model_id`, `stability` and `similarity_boost` are used only by the optional API path. In the default workflow you pick voice and model on the ElevenLabs website and save the audio in `projects/<id>/voice/<shot-id>.mp3`. Which path runs is chosen by the `--provider` flag, or by whether `ELEVENLABS_API_KEY` is set.

## scene.json

```json
{
  "background": "#0b1020",
  "ambient": { "color": "#9aa8c8", "energy": 0.6 },
  "lights": [
    { "type": "directional", "color": "#ffffff", "energy": 1.2, "rot": [-50, 30, 0] }
  ],
  "objects": [
    { "id": "sea", "shape": "box", "size": [14, 0.5, 10], "pos": [0, -0.25, -1], "color": "#2a6fb0" },
    { "id": "sun", "shape": "sphere", "size": [1.4, 1.4, 1.4], "pos": [1.5, 6.6, -2],
      "color": "#ffcf40", "emissive": 1.0 }
  ],
  "tracks": [
    { "target": "sun", "prop": "pos",
      "keys": [ { "t": 0, "v": [1.5, 6.6, -2] }, { "t": 6, "v": [1.8, 6.9, -2], "ease": "inout" } ] }
  ],
  "camera": {
    "fov": 45,
    "keys": [
      { "t": 0, "pos": [0, 2.8, 11], "look": [0, 2.2, 0] },
      { "t": 12, "pos": [0, 4.4, 12], "look": [0, 4.2, 0], "cut": true }
    ]
  },
  "labels": [
    { "t0": 1, "t1": 5.5, "text": "Araw", "anchor": "sun", "offset": [0, 1.0, 0] }
  ]
}
```

### Objects

| Field | Meaning |
|---|---|
| `id` | Unique, lowercase letters, digits, `_`, `-`. |
| `shape` | `box`, `sphere`, `cylinder`, `cone`, `plane`, `group` (no mesh, only a transform), or `glb`. |
| `size` | `[x, y, z]` size in metres of the object's bounding box. Unit shapes: box 1x1x1; sphere diameter 1; cylinder and cone radius 0.5, height 1; plane 1x1 lying on XZ. Default `[1,1,1]`. |
| `segments` | Radial segments for sphere, cylinder, cone. Default 8. Range 5 to 12. Flat shading always (faceted look, see `docs/style-guide.md`). |
| `pos`, `rot`, `scale` | Local transform. Defaults `[0,0,0]`, `[0,0,0]`, `[1,1,1]`. |
| `parent` | Id of another object (usually a `group`). Parent must appear earlier in the list. |
| `color` | `#RRGGBB`. Default `#cccccc`. |
| `emissive` | 0 to 1. Self-lit fraction of the color. Default 0. |
| `visible` | Default `true`. |
| `src` | `glb` only: path relative to the project folder or `assets/`. |
| `cast_shadow` | Default `true`. Set `false` for small floating things (vapour, rain, sparks), glowing objects and clouds: their shadows leave dark blotches on what is below. |
| `overlap_ok` | List of object ids this object may touch or intersect (geometry gate). |
| `snap_ok` | `true` when the object may jump in one frame (rain respawn). |
| `terrain` | `true` for the ground itself: other objects may touch or sit in it without an overlap finding (their feet still must not go below y = 0). |
| `below_ground_ok` | `true` for objects that may go below y = 0 (sea floor, buried things). |
| `keep_in_frame` | `true` when the object must stay inside the camera view while visible (geometry gate). |

### Tracks

`{ "target": id, "prop": "pos" | "rot" | "scale" | "color" | "emissive" | "visible", "keys": [...] }`

- `keys` are sorted by `t`. Each key is `{ "t", "v", "ease"? }`.
- Before the first key the value is the first key's value. After the last key it holds the last key's value.
- Between key `i` and key `i+1` the value is `lerp(v_i, v_(i+1), e(u))`, where `u = (t - t_i) / (t_(i+1) - t_i)`. The ease belongs to the segment that **starts** at key `i`.
- Eases: `linear` (default), `in` (`u^2`), `out` (`1-(1-u)^2`), `inout` (`u*u*(3-2u)`), `hold` (stays at `v_i` until `t_(i+1)`, then jumps).
- `visible` is always a step: the value of the latest key with `t_key <= t`.
- `color` is lerped per channel in sRGB.
- `rot` is lerped per axis in degrees (no shortest-arc wrap).

### Camera

- `fov`: vertical field of view in degrees. Default 45.
- `keys`: `{ "t", "pos", "look", "ease"?, "cut"? }`. Same interpolation as tracks, applied to `pos` and `look`.
- `"cut": true` on a key means the camera jumps to this key at time `t`, with no interpolation from the previous key. The tools treat cut times as expected hard cuts.

### Labels

`{ "t0", "t1", "text", "anchor"?, "offset"?, "screen"? }`

- `anchor` is an object id. The label is drawn at the screen position of that object's origin plus `offset` (metres, world axes).
- Or `screen: [x, y]` in 0..1 (0,0 = top left) when there is no anchor.
- A label fades in over 0.2 s from `t0` and out over 0.2 s before `t1`.
- Labels use the same font as captions. They are drawn above the 3D picture, below the caption strip.

## Captions

Captions are the subtitles. `tools/subtitles.mjs` writes `build/subtitles.json`:

```json
[ { "start": 0.12, "end": 2.4, "lines": ["Una, iniinit ng araw", "ang tubig sa dagat."] } ]
```

- The engine draws one entry at a time in the caption strip at the **top** of the frame (house rule, `docs/style-guide.md`). Strip height 270 px at 1080x1920 (scale with height for other formats).
- Max 2 lines, each at most 28 characters. Text color `#F2F6FB` on a dark strip.
- If `build/subtitles.json` does not exist, the engine spreads each shot's `narration` evenly across the shot, so a silent preview still shows captions.
- `tools/subtitles.mjs` also writes `build/subtitles.srt` for upload to video sites.

## Engine command line

Both engines expose the same command through `tools/render.mjs`:

```
node tools/render.mjs --engine godot|three --project projects/<id> [--stills 2.0,8.5,15] [--out out/<id>-silent.mp4] [--compat]
```

- `--stills` writes 1080x1920 PNGs at those times to `<project>/out/stills/` and prints one line per file. No video is made.
- Without `--stills` it renders every frame, encodes silent H.264 yuv420p at `format.fps`, and prints the output path.
- `--compat` selects the low-spec renderer (Godot `gl_compatibility`, Three.js without shadows and without antialiasing). Use it on machines without a dedicated graphics card.
- Each engine also prints one summary line `SCENE objects=<n> tris=<n> shots=<n>` so a check can confirm the spec loaded.

## Pipeline

```
video.json + scene.json
   │ tools/spec-check.mjs       structure and timing
   │ tools/geometry-gate.mjs    overlaps, sinking, snaps, out-of-frame (no render needed)
   │ tools/voice.mjs            narration audio + word timings  -> build/voice/*.mp3, build/voice.json
   │ tools/subtitles.mjs        build/subtitles.json + .srt
   │ tools/sfx.mjs              sound effects                   -> build/sfx/*.mp3
   │ tools/render.mjs --stills  look at stills first
   │ tools/render.mjs           silent video                    -> out/<id>-silent.mp4
   │ tools/mix.mjs              voice + sfx + ambience -> build/audio.m4a (loudness normalised)
   │ tools/mux.mjs              out/<id>.mp4
   └ tools/qa-scan.mjs          pops, freezes, cut timing, loudness
```

`npm run make -- projects/<id> --engine godot` runs the whole chain in order and stops at the first failure.
