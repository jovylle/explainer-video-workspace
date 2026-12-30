# Godot engine notes

## Spec questions

Points where `docs/spec.md` is silent or ambiguous, and the simplest reading this engine implements.

1. **Light types.** The spec only shows `"type": "directional"` with `color`, `energy`, `rot`. Implemented:
   `directional` (casts shadows unless `--compat`), `point` (omni light, no shadows, `distance`/`decay`
   optional), `spot` (no shadows, `distance`/`angle`/`decay` optional). `pos` is read if present.
   Unknown types are ignored with a warning.
2. **GLB fitting.** "scaled to `size` bounds" does not say uniform vs per-axis, nor where the object
   origin sits. Chosen: uniform scale (smallest of `size / bbox` per axis, proportions kept) so the
   scaled bounding box fits inside `size`; the bounding box is centred on the object origin (same
   convention as box/sphere/cylinder/cone). GLBs keep their own materials; `color`/`emissive` are
   ignored for `glb` objects. `src` is tried as an absolute path first, then `<project>/<src>`, then
   `<project>/assets/<src>`.
3. **`emissive` = "self-lit fraction of the color".** Implemented as `final = color*(1-emissive)*lighting
   + color*emissive`: the albedo is scaled by `(1 - emissive)` and the colour is emitted at energy
   `emissive`, so `emissive: 1.0` shows the pure colour independent of lights (the sun stays `#ffcf40`
   instead of clipping to white) and `0` is fully lit.
4. **Caption fallback wrapping.** With no `build/subtitles.json`, each shot's `narration` is word-wrapped
   at <= 28 characters per line (balanced: the narrowest width that keeps the minimal line count) and
   shown for the whole shot. A narration that needs more than 2 lines is split into consecutive 2-line
   entries spread evenly across the shot. Same `start`/`end` rule as subtitles: shown while
   `start <= t < end`, no fade.
5. **Label `offset`.** `offset` is added to the anchor object's world origin (world axes, metres) and
   the sum is projected to screen; the label pill is centred on that point. `screen` is `[x, y]` in
   0..1 of the frame with (0,0) top-left. Labels fade over 0.2 s in from `t0` and over 0.2 s out before
   `t1`; they are hidden when the point is behind the camera.
6. **SCENE line counts.** `objects` = number of entries in `scene.objects` (groups included),
   `tris` = triangles of all built meshes (glb meshes included), `shots` = number of `video.shots`.
7. **`plane`** is single-sided, facing +Y (invisible from below), like Godot's PlaneMesh / three's
   PlaneGeometry.
8. **`--compat`** sets `--rendering-method gl_compatibility` (done by `render.mjs`), and the script
   additionally turns MSAA off and disables directional-light shadows (point/spot lights never cast
   shadows in any mode).
9. **`emissive` track values** that are booleans are read as 1/0.
10. **`--out`** relative paths are resolved against the current working directory; the default is
    `<project>/out/<video.id>-silent.mp4`.
11. **Still file names** use the time token exactly as typed: `--stills 2.0,8.5` writes
    `out/stills/s_2.0.png` and `out/stills/s_8.5.png`.
12. **Formats other than 1080x1920.** The window and content scale are set to `format.width` x
    `format.height`; the caption strip height, accent line and font sizes scale with `height / 1920`.
    Only 1080x1920 was rendered and inspected.
13. **Camera `cut`.** For a key with `"cut": true`, the previous key's pose is held without
    interpolation until the cut key's `t`, where the camera jumps to the cut key's pose (the cut key's
    own `ease` applies to the segment that starts at it).
