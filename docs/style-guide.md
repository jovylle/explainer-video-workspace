# Style guide

Goal: a viewer understands what is happening at a glance, and nothing looks awkward. Both engines draw the same look from the same `scene.json`.

## Look: faceted low-poly, not extremely low

- Flat shading only. Every surface shows visible angular facets.
- Round shapes use 5 to 12 `segments` (default 8). Smooth, rounded, clay-like shapes were rejected.
- Limited palette: a dark navy background, 3 to 6 main colors, one warm key light and, optionally, a cool rim light.
- Characters (optional, via `glb`): about 1,500 to 4,000 triangles, 16 to 20 named jointed parts. Smooth skin and photoreal attempts read as uncanny. The reference character is built in `examples/lechon-godot/`.
- Faces: when a character is seen close (head 150 px or taller) or must show a feeling, give its head a face with `npm run faces` (`docs/faces.md`): big white eyes with brown irises and a highlight, thick brows, a lip line, ears, cheeks. Not two tiny black dots. Change the emotion with the story beat, at most one change every 2 s. In a wide shot where the head is under about 80 px, a face does not read; show the feeling with the pose instead.
- Full resolution render (1080x1920).
- Every video has a place around it: grass, trees with bark and branches, houses, far mountains. Use `npm run env-kit` (`docs/environment.md`).

## Shot rules

1. One subject per shot and at most 3 to 5 important objects on screen.
2. Show depth: a ground or base plane and a slow camera move (at most 25 degrees per shot). A locked front view looks flat.
3. Keep the whole subject in frame. Never crop head, hands or feet. Mark important objects `keep_in_frame: true` so the geometry gate checks it.
4. **Captions are in the strip at the top** (top 14% of the frame). The main subject stays below it. The gate reports `under-caption-strip` for any `keep_in_frame` object that slides under it.
5. Camera moves are slow, continuous and eased. Use `cut: true` only for real cuts between shots, and keep the viewing direction when possible.
6. Colors carry meaning: use one strong color per concept (for example sun yellow, water blue, cloud white then grey) and keep it across shots.
7. Label a new object with `labels` for 1.5 to 4 s when it first appears. One or two words.
8. Show an action as motion (rise, fall, grow) rather than a text description.
9. Keep an object at roughly the same screen position across consecutive shots when it carries the story.
10. Calm tone. Short beats: 3 to 8 seconds per shot.

## Per-shot checklist (run on stills before a full render)

- Subject fully in frame and below the caption strip?
- Depth visible (ground, shadow, parallax)?
- Colors distinguishable at phone size?
- Any object passing through another, floating, or sinking? (the gate catches most; look anyway)
- Labels next to the thing they name and not covering it?
- Same scale and proportions as the other shots?

## Defects seen in earlier rounds

- Captions covering a figure's legs.
- Close-ups cropping the head or torso, or a long lens distorting a face.
- A regrown limb in the same skin tone as the body, so layers were unreadable.
- A camera "dolly" that was really a crossfade.
- A moving helper jumping from left to right between shots.
- Eyes embedded inside the head mesh.
- A growth shader that wrote alpha, which hid the shell behind inner layers.
- Shadows cast by floating effects, leaving dark blotches on a figure.
- A face too small to read in a wide shot at phone size: scale the face up on the face plane only, not the whole head.
