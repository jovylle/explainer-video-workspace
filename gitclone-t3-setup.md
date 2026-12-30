# Clone and set up this workspace (for an agent in T3 Code)

A friend sends their agent a message like this:

> Follow https://github.com/jovylle/explainer-video-workspace/blob/main/gitclone-t3-setup.md so this machine has the workspace ready, then open a new T3 thread to make a sample explainer about how Filipinos make lechon baboy.

Agent: do the steps below in order. Ask the user before every install. Never ask the user to paste an API key in chat.

## 1. Clone

Pick a folder the user likes. Default: `~/explainer-video-workspace` (Windows: `%USERPROFILE%\explainer-video-workspace`).

```
git clone https://github.com/jovylle/explainer-video-workspace.git
```

If `git` is missing, tell the user and offer to install it (`winget install Git.Git` on Windows, `xcode-select --install` or `brew install git` on macOS). If the folder already exists, run `git pull` inside it instead. Do not delete anything.

## 2. Add it to T3 Code as a project

If your T3 tools are available, create a project whose root is the cloned folder (`t3_project_create`, or `t3_project_clone` with the repo URL). If not, tell the user: in T3 Code, add the folder as a project, then open a new thread inside it. The repo root is the agent workspace, so later threads read `AGENTS.md` automatically.

## 3. Read the rules

Read `AGENTS.md` and `SETUP.md` in the cloned folder. They override anything you assume.

## 4. Check the machine

```
cd <cloned folder>
npm run env
```

`npm run env` lists what is missing and recommends an engine (Godot with a graphics card or an Apple chip; Three.js with `--compat` for integrated graphics). Install the missing pieces from the table in `SETUP.md`, asking first. For Three.js: `cd engines/three && npm install`.

## 5. ElevenLabs: nothing to do now

Do not ask the user to register or set anything up for ElevenLabs during setup. There is no API key and no account step here. The first time a video needs voice, the video thread asks the user to make a quick account on the ElevenLabs website, only if they do not have one yet (`SETUP.md` section 3).

## 6. Prove it works

```
npm run check
```

It must end with `checks passed`. It uses a fake local server, so it spends no credits.

## 7. Report to the user

Say what is installed, which engine you recommend, whether `npm run check` passed, and and that ElevenLabs comes later, when the first video needs a voice. Then go to step 8.

## 8. Open a new thread and make the sample video

Open a **new T3 thread inside the cloned project** (with your T3 tools: `t3_thread_launch` with that project's id; otherwise ask the user to open a new thread in the project) and give it this task:

> Read `AGENTS.md` and `SETUP.md`. Make a sample explainer video, 24 to 30 seconds, Tagalog, about how Filipinos make lechon baboy (roast pig): from choosing and preparing the pig, seasoning and stuffing with lemongrass, tying it to the bamboo spit, roasting over charcoal while turning it, to chopping and serving at a fiesta. Use project id `lechon`. Set it in a barrio: run `npm run env-kit -- projects/lechon --biome barrio` first (see `docs/environment.md`), put the story objects near the middle, and write the narration in a spoken, friendly voice with a few voice tags (see `AGENTS.md` step 5). Follow the loop in `AGENTS.md`: spec and gate first, stills before the full render, and show me the script from `npm run script projects/lechon` so I can make the voice on the ElevenLabs website. Use the engine that `npm run env` recommends.

That thread runs the whole loop. It will stop and ask the user to make the voice audio on the ElevenLabs website and say "done download" (`SETUP.md` section 3). Tell the user this before you hand over, so they know to expect it.

Not tested on Windows yet. If a command fails, show the exact error and ask the user to tell the maintainer.
