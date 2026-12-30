# Setup (for you and your agent)

You will do two things yourself: create an ElevenLabs account and copy its key into a file. Your agent does the rest.

## 1. Tell your agent

Open this repo in your agent (T3 Code, Claude Code, Codex, or any agent that can run commands), then send:

> Read `SETUP.md` and `AGENTS.md` in this repo. Check my machine with `npm run env`, install anything missing (ask me before each install), and get me to the point where `npm run check` passes. Do not ask me to paste my ElevenLabs key in chat.

If the repo is not on your machine yet:

> Clone https://github.com/jovylle/explainer-video-workspace into my home folder, then read `SETUP.md` and `AGENTS.md` in it and set me up.

## 2. What the agent installs (it asks you first)

| Tool | Why | Windows (winget) | macOS (Homebrew) |
|---|---|---|---|
| Node.js 20 or newer | runs all tools | `winget install OpenJS.NodeJS.LTS` | `brew install node` |
| ffmpeg | video and audio | `winget install Gyan.FFmpeg` | `brew install ffmpeg` |
| Godot 4.8 | engine, best look, needs a graphics card for speed | `winget install GodotEngine.GodotEngine` | `brew install --cask godot` |
| Chrome or Edge | browser for the Three.js engine | already on Windows 11 (Edge) | `brew install --cask google-chrome` |

Those are the package names as we know them. If a winget id is not found, search with `winget search godot` and ask. Open a new terminal after installing so the PATH updates. The Windows install steps are written from documentation and have not been run on a Windows machine yet: tell the maintainer what broke.

Then, for the Three.js engine only: `cd engines/three && npm install`.

**Which engine?** `npm run env` prints a recommendation.

- Dedicated graphics card (NVIDIA, AMD Radeon RX, Intel Arc) or an Apple chip: use **Godot**.
- Intel or AMD integrated graphics only (no card): use **Three.js** and add `--compat` to every render.

## 3. ElevenLabs (you do this part)

**Agent: do not skip this section.** Real videos need the user's own ElevenLabs account. If `npm run env` shows `ELEVENLABS_API_KEY is not set`, stop and walk the user through the steps below before making any video. Offline voices (below) are only for testing the pipeline.

1. Tell the user to register at https://elevenlabs.io (a free plan exists; check their pricing page for current limits). Give them the link.
2. Tell the user to open https://elevenlabs.io/app/settings/api-keys, create a key, and copy it. Their guide to the voice tool: https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech
3. **Ask for the key in a private card, not in chat.**
   - In T3 Code: call the `request_secret` tool with `delivery: "file"` (label "ElevenLabs API key"). The user pastes the key into the card. Then run `npm run setenv -- ELEVENLABS_API_KEY --from-file <the file path the tool returns>`. This writes `.env` (never printed) and deletes the file.
   - In any other agent: tell the user to copy `.env.example` to `.env`, open it in a text editor, and paste the key after `ELEVENLABS_API_KEY=`.
   - Never ask for the key as a normal chat message, and never echo it.
4. Pick a voice at https://elevenlabs.io/app/voice-library (search "Filipino" or "Tagalog" for a native sound), open it, and copy its Voice ID. The ID is not secret: the user can paste it in chat, then run `npm run setenv -- ELEVENLABS_VOICE_ID --value <id>`.
5. Run `npm run env`. It must show `ELEVENLABS_API_KEY is set (value not shown)`.

The key never goes in chat, in a screenshot, or in git. `.env` is already ignored by git. Voice and sound effects are billed to **your** ElevenLabs account, per character and per second of generated sound.

**Offline test mode (no key):** `npm run make -- projects/<id> --engine godot --provider say --sfx synth` uses the built-in macOS voice (not Tagalog, macOS only) and placeholder sounds. Use it only to test the pipeline. Tell the user the result is not a real video.

## 4. Check

```
npm run env
npm run check
```

`npm run env` should show no FAIL. `npm run check` should end with a line like `16/16 checks passed` (it uses a fake local server, so it does not spend your credits).

## 5. Make a first video

> Make a 24 second Tagalog explainer video about <topic>. Follow `AGENTS.md`. Show me the stills before the full render.

## Troubleshooting

| Problem | Fix |
|---|---|
| `ffmpeg not found` after install | Close and reopen the terminal. Or set `FFMPEG` in `.env` to the full path of `ffmpeg.exe`. |
| Godot render hangs or is black | Keep the screen on and unlocked. Do not use `--headless`. Try `--compat`. |
| Three.js says SwiftShader | The browser is using software graphics. Add `--compat`, update the graphics driver, or use Godot. |
| ElevenLabs HTTP 401 | The key is wrong or missing in `.env`. |
| ElevenLabs HTTP 402 or 429 | Out of credits, or too many requests. Check your plan, wait, then run the same command again: finished lines are cached and cost nothing. |
