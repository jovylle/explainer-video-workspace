# QA: how bad movement and surprises are caught

No single check catches everything. Use all four, in this order. Each one says what it can and cannot see.

| # | Check | When | Command | Catches | Cannot catch |
|---|---|---|---|---|---|
| 1 | Spec check | before any render | `npm run spec projects/<id>` | gaps between shots, bad ids, wrong value types, narration that does not fit its shot, sfx outside its shot | anything visual |
| 2 | Geometry gate | before any render | `npm run gate projects/<id>` | objects overlapping, objects below the ground, one-frame snaps, camera jumps, `keep_in_frame` objects leaving the frame or hiding under the caption strip | taste, shapes that look wrong, detail inside a `glb` model |
| 3 | Video scan | after a render | `npm run qa projects/<id>` | picture pops that are not declared cuts, frozen stretches, wrong size or pixel format, loudness and clipping, silent narration | clipping between objects, bad framing, wrong colors |
| 4 | Look | stills before the full render, contact sheet after | open the PNGs | everything else a person sees | nothing automatic: it takes your eyes |
| 5 | Listen | after mux | play the file with sound | whether sound effects land on the action, whether the voice sounds right | nothing automatic |

## How the geometry gate works

It does not render. It evaluates `scene.json` at every frame (`tools/lib/scene-eval.mjs`), turns each visible shape into an oriented box (spheres, cylinders and cones are shrunk to hug their real volume), and tests:

- **overlap**: two boxes interpenetrate by more than 3 cm. Skipped for siblings under the same `parent`, parent and child, and pairs listed in `overlap_ok`.
- **below-ground**: an object's lowest point is below y = 0 by more than 3 cm. Skipped with `below_ground_ok`.
- **snap-move / snap-turn**: an object moves more than 0.5 m or turns more than 45 degrees between two frames. Skipped with `snap_ok`. Hidden objects may move freely.
- **camera-jump**: the camera moves more than 0.5 m between frames at a time that is not a `cut` key.
- **out-of-frame / under-caption-strip**: an object marked `keep_in_frame` projects outside the picture or under the top caption strip.

The box is conservative: it can report a false overlap for slanted or curved shapes that nearly touch. If you checked the stills and the touch is intended, add `overlap_ok` on one of the two objects. Do not add flags just to get a PASS.

## What the scan flags that is not a bug

Fades at the very start and end of the video (the first and last 0.6 s) and declared `cut` times are expected and not reported.

## When something unexpected still gets through

Add a check, do not just fix the video. A new gate rule goes in `tools/geometry-gate.mjs` with a deliberate failing case in `tools/self-test.mjs`, then `docs/lessons.md` gets one line. That way the next video cannot repeat it.
