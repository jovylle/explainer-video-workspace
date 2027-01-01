# Agent workspace: explainer videos

If a file `LAB.md` exists in the repo root, read it right after this file. It adds rules and may override this file.

You are an agent working in this repo. The repo root is your workspace. Your job: turn a topic into a short vertical explainer video (default Tagalog, 24 to 30 seconds, 1080x1920) by editing two JSON files, then running the tools. You do not write engine code unless the user asks.

Read `docs/spec.md` once. It is the contract.

## What you may and may not touch

- **Edit freely:** `projects/<id>/video.json` and `projects/<id>/scene.json` (your own project folder).
- **Ask first, then stop for the answer:** `tools/`, `engines/`, `docs/`, `examples/`, `package.json`, installing anything, any new domain.
- **Never:** write secrets into any file, print the ElevenLabs key, commit `.env`, delete files outside your project folder, push to git unless the user asks.
- No API key is needed. The user makes the audio on the ElevenLabs website (step 5). Never ask for a password or key. If the user volunteers a key anyway, never print it and never write it anywhere except `.env`.

## The loop for a new video

1. `npm run env` and read the result. It says which engine suits this machine. If it shows a FAIL, fix that first using `SETUP.md`. ElevenLabs is not part of setup. Only when the video needs voice (step 5), ask whether the user has an account and, if not, let them do the quick sign-up then.
2. Ask the user only what you cannot decide: the topic and, if unclear, the length. Defaults: Tagalog (`language: "tl"`), 24 s, 4 to 6 shots, engine from step 1.
3. `cp -R examples/ulan projects/<id>` (use a lowercase id with `-`). Rewrite `video.json` (story, narration, sound effects) and `scene.json` (objects, tracks, camera, labels) for the new topic. Reuse the example's structure; change content, not structure.
   **Environment first:** a video is set in a place, so run `npm run env-kit -- projects/<id> --biome barrio` (lowland village) or `--biome bundok` (highland, pines, road) right after copying the example, before placing your own story objects. It builds the grass, trees with bark and branches, houses, far mountains and clouds and passes the gate. Read `docs/environment.md` once. Remove the example's own sea, hill and sun objects if the story is not about them.
   **Faces:** a character seen close or showing a feeling gets a face: make its head a `sphere`, then run `npm run faces -- projects/<id> --parent <head-id> --name <name> --style man|woman|child|elder --skin "#c68a5a" --emotion happy` (or `--timeline "0:neutral,4:laughing"`, `--talk <shot-ids>`). Read `docs/faces.md` once for the ten emotions and orientation (the face looks along the head's +Z).
4. `npm run spec projects/<id>` and `npm run gate projects/<id>` until both print PASS. The gate finds overlaps, objects below the ground, snaps and framing problems without rendering.
5. **The user makes the voice on the ElevenLabs website; you hand them the script.** First time only: ask whether they already have an ElevenLabs account. If not, they do the quick sign-up at https://elevenlabs.io now (free plan exists), then continue.
   0. **The text must be ready before the user leaves for ElevenLabs. One narrator tells the whole story.** Narration style: write it like a person talking to a friend, not a textbook: short sentences, reactions, numbers as words, no symbols or emoji, Tagalog spelling checked. Add voice tags in square brackets where a person would react, for example `[chuckling]`, `[laughing]`, `[sighs]`, `[whispers]`, `[excited]` (Eleven v3 reads them; they are never spoken and never shown in captions). Use a few per video, not in every sentence. Put each shot's text in its own `narration` field; the paragraphs are joined for pasting. The user pastes the text exactly as it is, so never ask them to edit it.
   1. Run `npm run script projects/<id>` and **paste its whole output into the chat** (the user cannot see tool output). It shows the whole narration in ONE code block and the link https://elevenlabs.io/app/speech-synthesis/text-to-speech . The Text to Speech page makes one audio file from one text, so never ask the user to paste line by line.
   1b. Make pasting one click: run `npm run script projects/<id> -- --copy` to put the whole text on the user's clipboard and tell them "paste it in the text box". If the clipboard command fails, they copy from the code block in the chat.
   2. Show the picture `docs/elevenlabs-playground.png` (embed it by absolute path) and say: 1 = paste the text, 2 = pick ONE voice, 3 = pick the model (Eleven v3 for the expressive tags) and press Generate, 4 = language. Then download it. Full steps: `SETUP.md` section 3.
   3. Wait for the user to say "done download". Run `npm run collect projects/<id>`: it looks only at audio files from the last 90 minutes in the Downloads folder and prints a plan (the file that becomes `voice/full`, with its length). Paste the plan in the chat. If several files are listed (retries), ask which one, then use `--use <number>`. When the user agrees, run it again with `--apply` (it copies; the originals stay in Downloads). Exit code 4 means no recent audio: ask where the browser saves files and pass `--from <folder>`. Never read other files in Downloads. If the user gives a link instead, ask them to download it into Downloads; do not fetch from a new domain without asking.
   4. Run `npm run voice projects/<id>`: it cuts `voice/full` into one clip per shot at the quiet gaps nearest each shot's share of the text (read the "split" line it prints, and do not cut the audio by hand). Then `npm run subtitles projects/<id>`, then `npm run sfx projects/<id>`. One file per shot (`voice/<shot-id>.mp3`, `collect --per-line`) still works as a fallback.
   - A clip too long for its shot is sped up by up to 25 %. Beyond that, shorten that shot's narration in `video.json` (or lengthen the shot) and ask the user to make the audio again.
   - Sound effects are optional: if the user made them on the website, collect them with `npm run collect projects/<id> -- --kind sfx` (same plan, then `--apply`). Otherwise free placeholders are used.
   - Captions are timed evenly across each line (approximate). Say so if they look off.
   - Pipeline test only, macOS, no account: `--provider say --sfx synth` (not Tagalog). Say that the result is a test.
6. **Stills first.** `npm run render -- --engine <engine> --project projects/<id> --stills 1,6,10,15,20`. Open every PNG and look. Fix framing, captions, clipping. Repeat. Do not start a full render before the stills are right.
7. Full render: `npm run make -- projects/<id> --engine <engine>` (runs every step in order and stops at the first failure). Add `--compat` on machines without a dedicated graphics card. Make a contact sheet with `ffmpeg -y -i projects/<id>/out/<id>.mp4 -vf "fps=1/2,scale=270:480,tile=6x2" -frames:v 1 projects/<id>/out/contact.png`.
8. Look at the final video's contact sheet and stills against `docs/director-review.md`. At most 3 fix rounds.
9. Report to the user (see "Report format").

## Rules that prevent the usual failures

- Captions are in a strip at the top. Keep the main subject out of the top 14% of the frame. Keep every subject fully in frame.
- Faceted low-poly only (`docs/style-guide.md`): sphere, cylinder and cone `segments` between 5 and 12.
- Narration: short Tagalog sentences, 4 to 18 words per shot, no sentence that needs more than the shot's length minus 0.4 s (`docs/audio.md`).
- Every moving object stays above the ground unless it has `below_ground_ok`. Anything that must teleport (rain respawn) needs `snap_ok`. Intentional contact needs `overlap_ok`. Do not add these flags just to get a PASS: add them only when the motion is really meant.
- One heavy job at a time (a render, a build). Check free disk first (`npm run env` shows it). Stop under 5 GB.
- Do not weaken a check to get green: no deleting shots or objects the gate flags without fixing why, no editing `tools/` to loosen a limit.

## Definition of done

All of these, with the real output shown to the user:

1. `npm run make -- projects/<id> --engine <engine>` exits 0.
2. `out/stills/` has stills you looked at, and you say what you saw in each.
3. `npm run qa projects/<id>` prints no FAIL.
4. `npm run check` still passes (it proves the tools work; run it if you changed anything outside your project).

Never write "done" or "verified" without naming the command you ran.

## Report format

```
Video: projects/<id>/out/<id>.mp4  (<seconds> s, <engine>)
Ran: <exact commands, in order>
Looked at: <stills you opened and what each showed>
Gates: spec <PASS|FAIL>, geometry <PASS|FAIL>, qa <PASS|FAIL>
Not checked: <what you could not check, for example audio by ear, Windows, a real phone>
Weak spots: <honest list>
```

## When to stop and hand off

Stop and write a HANDOFF instead of guessing when a check fails twice for the same reason, a step needs an install or a new domain, the topic is ambiguous, or you are unsure which of two designs is right.

```
HANDOFF
Task:
What I tried:
What failed (exact error):
Files touched:
What I need from you:
```

## Where things are

- `docs/spec.md` contract for `video.json` and `scene.json`
- `docs/style-guide.md` look and shot rules
- `docs/audio.md` ElevenLabs, Tagalog notes, sound effects, subtitles
- `docs/qa.md` the four checks and what each can and cannot catch
- `docs/engines.md` Godot and Three.js commands, Windows and graphics-card notes
- `docs/director-review.md` review rubric
- `docs/lessons.md` problems we hit and the fix
- `docs/training.md` how to make a cheap model reliable here (evals)
- `examples/ulan/` a complete working project (Tagalog water cycle)
- `docs/faces.md` faces and emotions for characters (`npm run faces`); `examples/faces/` the face sheet
