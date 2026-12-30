# Explainer video workspace

Make short vertical 3D explainer videos (default: Tagalog, 24 to 30 seconds, 1080x1920) from two JSON files. Pick **Godot** or **Three.js** as the engine. Voice and sound effects are made by you on the **ElevenLabs website** (your own account, no API key: the agent shows you the text to paste and where to click); subtitles are built from them. A cheap agent model can run the whole thing, and the repo root is also its workspace: `AGENTS.md` tells it how.

> Status: early. Written and tested on Apple Silicon macOS. Windows paths are written from documentation and not yet run on Windows. The ElevenLabs code is tested against a local fake server, not the real service. See "What is tested" below.

## How it works

```
 your topic
    │
    ▼
 video.json  (shots, Tagalog narration, sound effects)      scene.json  (objects, animation, camera, labels)
    │                                                          │
    ├── npm run spec / gate ───── checks structure, overlaps, snaps, framing (no render needed)
    ├── npm run voice ─────────── ElevenLabs voice + word timings
    ├── npm run subtitles ─────── captions + .srt from the timings
    ├── npm run sfx ───────────── ElevenLabs sound effects + ambience
    ├── npm run render ────────── Godot or Three.js draws the picture (stills first)
    ├── npm run mix / mux ─────── one loudness-normalised track on the video
    └── npm run qa ────────────── finds pops, freezes, silent narration, bad loudness
```

One command runs the chain: `npm run make -- projects/<id> --engine godot`.

## Start

New machine? Tell your agent (T3 Code, Claude Code, Codex):

> Follow https://github.com/jovylle/explainer-video-workspace/blob/main/gitclone-t3-setup.md so this machine has the workspace ready, then open a new T3 thread to make a sample explainer about how Filipinos make lechon baboy.

It clones the repo, adds it as a project and checks your machine. Or do it by hand:

1. Follow `SETUP.md` (install Node, ffmpeg, an engine). ElevenLabs sign-up comes later, when your first video needs a voice.
2. `npm run env` tells you which engine suits your machine. `npm run check` proves the tools work.
3. Ask your agent: "Make a 24 second Tagalog explainer about `<topic>`. Follow `AGENTS.md`."

## Which engine

| Your machine | Use |
|---|---|
| Dedicated graphics card, or Apple Silicon | Godot |
| Integrated graphics only (no card) | Three.js with `--compat` |

Details in `docs/engines.md`.

## Layout

```
AGENTS.md              how an agent works in this repo (start here for agents)
gitclone-t3-setup.md   one-link instruction: clone, add to T3 Code, check machine
SETUP.md               install and ElevenLabs setup, for people and agents
docs/                  spec, style guide, QA, audio, engines, lessons, training
tools/                 the pipeline (Node, no dependencies)
engines/godot/         Godot renderer for the spec
engines/three/         Three.js renderer for the spec
examples/ulan/         complete spec example (Tagalog water cycle)
examples/lechon-godot/ hand-coded reference video with a jointed character
evals/                 tasks and scores to measure how reliable a model is
projects/              your videos go here (git ignores them)
```

## What is tested

| Part | Status |
|---|---|
| spec check, geometry gate, subtitles, mix, mux, QA scan | tested on macOS: `npm run check` (16 checks, includes deliberate failures) |
| ElevenLabs voice and sound effects | tested against a local fake server only |
| Godot and Three.js renderers | see `engines/*/README.md` and `docs/lessons.md` for what was run |
| Windows, integrated graphics | not tested |
| Listening to the audio | not done by the tools: a person must listen |

## License

MIT. ElevenLabs, Godot, Three.js and the Lato font each have their own licenses (Lato is SIL OFL).
