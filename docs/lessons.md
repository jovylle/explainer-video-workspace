# Lessons

Short, honest, worker-reported unless marked. Add one line when a run teaches something. Prefer turning a lesson into a check (`docs/training.md`).

## Picking an engine

- Predictable and learnable beats fast. Render time was never the bottleneck: iteration time per video was (10 to 25 minutes) and a failed Rust build cost over an hour.
- Godot and Three.js were the most predictable. Bevy is fastest but its API changes about every 3 months and the build is heavy (many GB of disk and RAM). Blender with scripted setup was slow (96 s low-poly, 325 s detailed for 27 s of video on an M1 Pro) and fragile. Raea (Bevy based) is promising but young and heavy.
- Measured on an M1 Pro for a 27 s, 1080x1920, 30 fps video: Godot 16.6 s picture + 8 s ffmpeg; Three.js 48.7 s.

## Look and clarity

- Procedural "realistic" humans look uncanny. Smooth clay dolls were rejected. Faceted low-poly with moderate triangle counts reads best.
- Most readability problems were direction problems, not engine problems: cropped heads, captions over the figure, layers in the same color, camera jumps.
- A close-up with a very close lens makes arms and head look huge. Pull the camera back and narrow the field of view instead of cropping tighter.
- At phone size a face in a wide shot is too small. Scale the face up on its own plane at runtime; a flat 1.5x node scale floated the face off the head.
- A pig built from 480 to 550 triangles reads clearly in all three engines tried. Silhouette first (snout, ears, curled tail, hooves), color second.

## Checks

- Frame-difference spikes at the first and last half second are fades, not glitches. The scan skips them and declared cuts. Always look at the frame before calling a spike a bug.
- Overlap cannot be found from pixels. It needs the scene data. That is why the geometry gate reads `scene.json`.
- A gate that finds nothing proves nothing until it has caught a deliberate defect: keep a failing case in `tools/self-test.mjs` for every rule.

## Running workers

- Tell a worker the exact machine, operating system and chip. A wrong Linux assumption cost time.
- Give a base project to copy, and say not to stop at a partial result.
- One heavy build or render at a time per machine. Check free disk first; stop under 5 GB.
- State "delete only your own files" in every brief. One worker once deleted another cache to save disk.
- Self-ratings are not comparable across workers. Review the video.
- A cheap model builds and renders well but misses visual judgment (lens distortion, loose hand tracking). Add a stronger reviewer for taste, not for correctness.
- Workers' reports can say "verified" for something they only parsed. Ask for the exact command and read the output.

## Audio

- macOS `say` cannot write AIFF with `--data-format=LEI16@48000`. Write `.wav` directly.
- Place every cue with `adelay` at its exact time and trim or pad the final mix to the exact video duration.
- Normalise the final mix (loudnorm) and keep a true peak at or below -1.5 dBTP.
- Cleaver chops and knocks are short transients: they need to sit closer to the voice level than soft sounds.
- Software cannot listen. Say so in the report and ask a person to listen once.

## Network and installs

- New download sources and new API domains need the owner's OK.
- Never run a downloaded installer script. Install from the official package manager (`winget`, `brew`, `npm`).

## Open questions

- Speed of Godot `--compat` and Three.js `--compat` on integrated graphics.
- First-try success rate of DeepSeek V4.1 Flash on `evals/tasks.md` (nothing logged yet).
- The Windows path of every tool (written from documentation, not yet run on Windows).
- Real ElevenLabs behaviour for Filipino: voice quality, speaking rate, cost.
