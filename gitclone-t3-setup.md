# Clone and set up this workspace (for an agent in T3 Code)

A friend sends their agent a message like this:

> Follow https://github.com/jovylle/explainer-video-workspace/blob/main/gitclone-t3-setup.md so this machine has the workspace ready.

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

## 5. ElevenLabs account (the user does this part, in the browser)

No API key. The user only needs their own account:

1. Register at https://elevenlabs.io.
2. Open https://elevenlabs.io/app/speech-synthesis/text-to-speech (guide: https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech).
3. Show them `docs/elevenlabs-playground.png` (embed it by absolute path): it marks where to paste the text, pick the voice and pick the model.

Later, for each video, `npm run script projects/<id>` prints the lines to paste (`SETUP.md` section 3). Do not ask for or store any key.

## 6. Prove it works

```
npm run check
```

It must end with `checks passed`. It uses a fake local server, so it spends no credits.

## 7. Report to the user

Say what is installed, which engine you recommend, whether `npm run check` passed, and whether the user has an ElevenLabs account. Then suggest the first video prompt from `SETUP.md` section 5.

Not tested on Windows yet. If a command fails, show the exact error and ask the user to tell the maintainer.
