# Lechon baboy (reference build, Godot, hand-coded)

A 27 second, 1080x1920 explainer of how Filipino lechon baboy (whole roast pig) is made. This is the first full video made in this workspace. It is a **hand-coded Godot project**, not a `scene.json` project: it shows what a richer scene looks like (a jointed GLB character with faces, a procedural pig, a backyard set, captions and labels) and is kept as the reference for the look and for the Mang Ben character.

New videos should start from `examples/ulan/` (the spec-driven way). Use this folder when you need ideas for characters, props or poses.

## Contents

- `scripts/lechon_main.gd`: scene, shots, poses, caption strip, timeline (all driven by the frame number).
- `scripts/pig_mesh.gd`: procedural faceted pig, about 520 triangles, flat shaded.
- `scripts/proc_mesh.gd`: flat-shaded mesh helper.
- `assets/mang_ben_v1.glb` + `.json`: the character (3,752 triangles, 17 jointed parts, detachable forearm, four face nodes: `face_neutral`, `face_happy`, `face_surprised`, `face_worried`, 1.8 m tall). Built by `tools-glb/` (see the header of `build_mang_ben.gd`).
- `project.godot`, `scenes/lechon.tscn`, `stills.sh`, `fonts/`.

## Storyboard

| Shot | Time | Picture | Caption |
|---|---|---|---|
| 1 Lift | 0 to 4 s | Helper carries the raw pig to the table | Start with a whole pig. |
| 2 Season | 4 to 9 s | Salt, garlic, pepper outside, lemongrass inside | Season inside and out. |
| 3 Skewer | 9 to 13 s | Bamboo pole through the pig onto two stands | Skewer it on a bamboo spit. |
| 4 Roast | 13 to 20 s | Pig turns over the charcoal pit, pale to golden | Roast slowly over charcoal. |
| 5 Crisp | 20 to 24 s | Close-up on the back, tapping the skin | The skin should be crisp and golden. |
| 6 Serve | 24 to 27 s | Chop, platter, share | Chop, serve, and share. |

## Run (Godot 4.8, macOS)

```
godot --path . res://scenes/lechon.tscn --write-movie out/lechon.avi --fixed-fps 30 --quit-after 810
./stills.sh 2.0 6.5 11.0 16.0 21.5 25.5
```

Then convert the AVI with ffmpeg as in `docs/engines.md`. Needs a real window (no `--headless`).

## Known weak spots (from the first build)

- Shot 5 uses a very close lens: arms and head look oversized. Pull back and narrow the field of view.
- Shot 4: the crank hand loosely follows the handle, and the pig's underside shows for the first 1.5 s.
- Poses are rigid (no finger articulation).
- The audio for this build used macOS `say` and ffmpeg-made sound effects. The ElevenLabs path in this repo replaces that.
