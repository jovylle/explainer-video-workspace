# Setup (for you and your agent)

Your agent installs the tools (it asks before each install). The only thing you do yourself is make the voice on the ElevenLabs website when your first video needs it: a quick free sign-up, no API key. The agent tells you exactly what to paste.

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

## 3. ElevenLabs voice (you do this part, in the browser)

No API key is needed. You use the ElevenLabs website with your own account, and your agent tells you exactly what to paste.

**Agent: do not skip this.** Before a real video, walk the user through it. Show them the picture `docs/elevenlabs-playground.png` (in T3 Code: embed it with its absolute path) so they see where to click.

![ElevenLabs Text to Speech page: 1 paste text, 2 pick voice, 3 pick model, 4 language](docs/elevenlabs-playground.png)

1. **Account (first time only, when the video needs voice).** Ask: "Do you already have an ElevenLabs account?" If not, tell the user to do the quick sign-up at https://elevenlabs.io (a free plan exists; check their pricing page for current limits). Then open the Text to Speech page: https://elevenlabs.io/app/speech-synthesis/text-to-speech . Their guide: https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech
2. **Have the text ready: ONE narration, ONE narrator.** The Text to Speech page takes one block of text and makes one audio file, so the whole narration is pasted at once. It is already final and written to be spoken (conversational, with voice tags like `[chuckling]`, see "Narration style" in the agent rules), so the user pastes it exactly as it is. Run `npm run script projects/<id>`: it prints the whole narration in one code block (one paragraph per shot). Put that output in the chat for the user, not only in a tool result. `npm run script projects/<id> -- --copy` puts the whole text on the clipboard. The clipboard command is tested on macOS only.
3. **The user does this once** (the picture shows where):
   1. Paste the whole text into the big text box (red 1).
   2. Pick ONE narrator voice (orange 2). For Tagalog, search the voice library for "Filipino" or "Tagalog" and listen first: https://elevenlabs.io/app/voice-library
   3. Pick the model (blue 3). For expressive, human-sounding narration choose **Eleven v3**: it understands tags in square brackets such as [laughing], [chuckling], [whispers], [sighs]. Set Language to Filipino or Auto (green 4).
   4. Press Generate, listen, then download the audio. Not happy? Generate again. Leave the file in your normal Downloads folder.
   5. Tell the agent "done download". The agent runs `npm run collect projects/<id>`, which looks only at audio files downloaded in the last 90 minutes in your Downloads folder, shows which file it will use, and (after your OK) copies it to `projects/<id>/voice/full.mp3`. `npm run voice` then cuts it into one clip per shot at the pauses between paragraphs. You can also save the file there yourself.
4. **Optional real sound effects:** the sheet also lists sound-effect prompts. The user can make them at https://elevenlabs.io/app/sound-effects, download them the same way, and say "done download": the agent runs `npm run collect projects/<id> -- --kind sfx`. Without them the video uses simple placeholder sounds.
5. After "done download", the agent runs `npm run collect projects/<id>`, shows the plan (which file goes to which line, with lengths), and only after the user agrees runs it again with `--apply`. Then `npm run make -- projects/<id> --engine <engine>`. If a file is missing, make stops with exit code 3 and names the line: show the sheet again. If the Downloads folder is not where the browser saves files, ask the user and pass `--from <folder>`.

Voice is billed to **your** ElevenLabs account (credits per character). The agent never needs your password or a key.

**Advanced (optional):** with an API key in a local env file (names in `.env.example`) the tools can call ElevenLabs directly. This path is only tested against a fake server. Ask the maintainer before using it.

**Just testing the pipeline, no account yet (macOS only):** `npm run make -- projects/<id> --engine godot --provider say --sfx synth` uses the built-in Mac voice (not Tagalog). The result is a test, not a real video.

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
