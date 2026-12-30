# engines/three — notes

## Spec questions

Points where `docs/spec.md` is ambiguous or silent; the simplest reading was chosen and is
implemented in `src/eval.js` / `src/main.js`.

1. **Camera `cut`** — "`cut: true` on a key means the camera jumps to this key at time `t`, with no
   interpolation from the previous key." Reading: the segment *ending* at a cut key does not
   interpolate toward it; the camera holds the previous key's value until `t_cut` and then jumps to
   the cut key. The segment that *starts* at the cut key interpolates normally (its `ease` is used).
   This makes the example's `t=11.9` key meaningful (it pins the camera just before the `t=12` cut).
   An alternative reading (interpolate toward the cut key and snap at `t_cut`) was rejected because
   it would interpolate *into* the cut key.
2. **`visible` track before its first key** — spec says both "before the first key the value is the
   first key's value" (tracks) and "visible is the value of the latest key with `t_key <= t`"
   (no such key exists before the first key). Reading: hold the first key's value, uniform with
   every other track. The object's own `visible` field is therefore only used when there is no
   `visible` track (or the track has no keys).
3. **Odd `segments` on a sphere** (range 5..12, "segments/2 height segments") — height segments are
   rounded to the nearest integer, minimum 2: 5→3, 6→3, 7→4, 8→4, 9→5, 10→5, 11→6, 12→6.
4. **`plane` `size`** — a plane has no thickness; `size[0]` and `size[2]` are the extents of the 1×1
   XZ plane, `size[1]` is ignored. Drawn double-sided, single mesh.
5. **`glb` "scaled to size bounds"** — uniform scale `min(size.x/bbox.x, size.y/bbox.y, size.z/bbox.z)`
   so the model fits inside `size` without distortion, with the bounding-box centre placed on the
   object's origin. Lit glb materials get `flatShading = true` (faceted look kept); unlit materials
   are untouched. A glb keeps its own material colours unless the object sets `color`/`emissive` or a
   `color`/`emissive` track targets it.
6. **Light `rot`** — directional lights use Euler YXZ, light travels along `R·(0,0,−1)` (Godot's
   `DirectionalLight3` convention). Extra light types supported beyond the spec's `directional`:
   `point` (`pos`), `spot` (`pos`, `angle`, `penumbra`), `ambient`, `hemisphere`. If a scene has
   neither `ambient` nor `lights`, a white 0.6 ambient is added so it is not black.
7. **`emissive`** — Godot's rule: albedo `color * (1 - e)` and emission `color * e` (0..1).
   `material.color = col * (1 - clamp(e, 0, 1))` (converted from sRGB), `material.emissive = col`,
   `material.emissiveIntensity = max(e, 0)`. A `color` track updates the base colour and the
   emissive colour together.
8. **Tracks with duplicate key times** — the later key wins. Extra keys after the last are ignored
   (last key holds), keys before the first hold the first key. `rot` values are degrees (YXZ).
9. **Caption fallback** — narration is word-wrapped to ≤28 chars per line, ≤2 lines per caption;
   line groups are spread evenly over `[shot.start, shot.end]`; empty narration → no caption.
   `build/subtitles.json` entries with `text` instead of `lines` are wrapped, extra lines beyond 2
   are dropped. If several entries cover `t`, the one with the latest `start` is shown.
10. **Missing files referenced by the spec** — `docs/style-guide.md`, `tools/spec-check.mjs`,
    `tools/subtitles.mjs` and `fonts/Lato-Regular.ttf` do not exist in this copy. The font present is
    `engines/three/Lato-Regular.ttf` (byte-identical to `engines/godot/fonts/Lato-Regular.ttf`);
    `render.mjs` serves `fonts/Lato-Regular.ttf` if present, else `Lato-Regular.ttf`.
    `engines/three/render.mjs` implements the "Engine command line" section directly.
11. **`SCENE objects=<n> tris=<n> shots=<n>`** — `objects` = number of entries in `scene.objects`
    (groups included, no mesh), `tris` = total triangles of every built mesh (primitives + glb
    meshes, including objects whose initial `visible` is false), `shots` = `video.shots.length`.
12. **`--compat`** — spec: Three.js "without shadows and without antialiasing". Therefore the normal
    renderer enables a PCF shadow map (directional lights) and MSAA, and renders at 2x internal
    resolution; `--compat` disables shadows and MSAA, renders at 1x, and passes
    `--enable-unsafe-swiftshader` (a SwiftShader renderer string is only accepted with `--compat`).
13. **Overlay order** — 3D picture, then labels, then the caption strip (so a label that drifts
    under the strip is covered by it). The strip is drawn for the whole video, also in caption gaps.
14. **Colour management** — colours are authored in sRGB (`#RRGGBB`); colour tracks lerp per channel
    in sRGB (0..255), then convert to Three's linear working space. `renderer.outputColorSpace` is
    sRGB, no tone mapping (Godot uses `TONE_MAPPER_LINEAR`, i.e. identity), so `background` and flat
    colours reproduce the authored hex values.
15. **Lighting units** — Three's physically-based lights evaluate `albedo * irradiance / π`, Godot
    returns `albedo * energy * N·L`. To match Godot for the same spec `energy`, the Three.js engine
    scales every light energy (directional/point/spot/ambient/hemisphere and the default 0.6
    ambient) by `LIGHT_UNIT = Math.PI` inside `src/main.js`; `energy` in the scene file is unchanged.
    No extra lights are invented. `--compat` uses the same lighting.

## Styling choices (no style guide in this copy)

- Caption strip: height `270 * H / 1920` px at the top, fill `rgba(5,9,18,0.88)`, 2 px hairline
  `rgba(242,246,251,0.10)` at its bottom edge. Text `#F2F6FB`, Lato Regular, 0.215 × strip height
  (58 px at 1080×1920), line height 1.2, centred horizontally and vertically in the strip, auto-shrunk
  if wider than 92.5 % of the frame width.
- Labels: pill `rgba(8,13,26,0.78)` with `rgba(242,246,251,0.22)` border, text `#F2F6FB` Lato Regular
  0.19 × strip height (51 px), centred on the projected anchor point (or `screen` point); 0.2 s
  linear fade-in from `t0` and fade-out before `t1`. Labels whose anchor projects behind the camera
  are skipped.

## Environment notes

- For testing, `engines/three/node_modules` was a symlink to an existing install
  (three 0.187.0, playwright-core 1.66.1). It was a local test link only; `package.json` pins those
  exact versions and `npm install` would recreate a real folder (`npm install` was not run).
- `projects/ulan/` was copied from `examples/ulan/` with `cp -n`; the stills `s_*_three.png`, the MP4
  `ulan-three-silent.mp4` and `ulan-three-render.log` in `projects/ulan/out/` are from this engine.
  Other files in that folder (`s_*.png` without `_three`, etc.) belong to the Godot worker.

## Lighting parity with Godot (`projects/ulan`)

Measured with `node engines/three/scripts/compare.mjs` (ffmpeg `crop=W:H:X:Y,scale=1:1:flags=area`
mean RGB). Patches: `whole` = 1080x1920, `sea` = 200x200 centred (540,1500), `cloud` = 150x150
centred (380,700) at t=17. Target: each Three.js channel within 12 % of the Godot value.

### Lighting parity: before

```
engine  still  patch   R   G   B   within12%
godot       2  whole   35  66  94  no
three       2  whole   27  43  62  no
godot       2  sea     66 137 195  no
three       2  sea     43  79 114  no
godot       5  whole   35  64  92  no
three       5  whole   27  42  61  no
godot       5  sea     61 134 192  no
three       5  sea     38  75 110  no
godot       9  whole   34  62  89  no
three       9  whole   26  41  60  no
godot       9  sea     55 131 202  no
three       9  sea     32  70 111  no
godot      13  whole   34  62  90  no
three      13  whole   25  41  60  no
godot      13  sea     56 132 196  no
three      13  sea     33  71 109  no
godot      17  whole   40  71 101  no
three      17  whole   29  45  65  no
godot      17  sea     57 132 190  no
three      17  sea     34  71 106  no
godot      17  cloud  172 181 202  no
three      17  cloud   98 104 118  no
godot      20  whole   38  71 103  no
three      20  whole   28  45  66  no
godot      20  sea     55 131 203  no
three      20  sea     33  71 113  no
patches within 12%: 0/13
```

### Lighting parity: after

Changes: `LIGHT_UNIT = Math.PI` applied to every light energy in `src/main.js` (`addLight`, ambient and
the 0.6 default ambient); Godot's emissive rule (`color*(1-e)` albedo + `emissive = color`,
`emissiveIntensity = e`) in `applyMaterialColor`. Output colour space sRGB, no tone mapping (matches
Godot `TONE_MAPPER_LINEAR`).

```
engine  still  patch   R   G   B   within12%
godot       2  whole   35  66  94  yes
three       2  whole   38  64  90  yes
godot       2  sea     66 137 195  yes
three       2  sea     71 130 184  yes
godot       5  whole   35  64  92  yes
three       5  whole   38  62  88  yes
godot       5  sea     61 134 192  yes
three       5  sea     66 126 181  yes
godot       9  whole   34  62  89  yes
three       9  whole   37  60  86  yes
godot       9  sea     55 131 202  yes
three       9  sea     60 123 187  yes
godot      13  whole   34  62  90  yes
three      13  whole   37  60  87  yes
godot      13  sea     56 132 196  yes
three      13  sea     61 123 184  yes
godot      17  whole   40  71 101  yes
three      17  whole   43  69  97  yes
godot      17  sea     57 132 190  yes
three      17  sea     62 124 180  yes
godot      17  cloud  172 181 202  yes
three      17  cloud  166 176 197  yes
godot      20  whole   38  71 103  yes
three      20  whole   42  68  99  yes
godot      20  sea     55 131 203  yes
three      20  sea     61 124 190  yes
patches within 12%: 13/13
```

`--compat` still at t=2: mean RGB (39, 64, 91), not black.
