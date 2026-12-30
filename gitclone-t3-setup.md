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

## 5. ElevenLabs (required for real videos; do not skip)

Walk the user through `SETUP.md` section 3 now:

1. They register at https://elevenlabs.io (their own account).
2. Give them the API key page: https://elevenlabs.io/app/settings/api-keys (guide: https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech).
3. Ask for the key in a private card with `request_secret` (`delivery: "file"`), then run `npm run setenv -- ELEVENLABS_API_KEY --from-file <path>`. Never ask for it as a chat message.
4. They pick a voice at https://elevenlabs.io/app/voice-library (search "Filipino" or "Tagalog") and give you the Voice ID. Run `npm run setenv -- ELEVENLABS_VOICE_ID --value <id>`.
5. `npm run env` must show `ELEVENLABS_API_KEY is set (value not shown)`.

## 6. Prove it works

```
npm run check
```

It must end with `checks passed`. It uses a fake local server, so it spends no credits.

## 7. Report to the user

Say what is installed, which engine you recommend, whether `npm run check` passed, and whether ElevenLabs is set up. Then suggest the first video prompt from `SETUP.md` section 5.

Not tested on Windows yet. If a command fails, show the exact error and ask the user to tell the maintainer.
