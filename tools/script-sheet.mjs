#!/usr/bin/env node
// Prints the "paste sheet" for the person making the audio on the ElevenLabs website.
// usage: node tools/script-sheet.mjs <project-dir>
// The agent shows this text to the user in chat. No key, no network.
import fs from "node:fs";
import path from "node:path";
import { loadProject, die } from "./lib/common.mjs";

const dir = process.argv[2];
if (!dir) die("usage: node tools/script-sheet.mjs <project-dir>");
const p = loadProject(dir);
const v = p.videoSpec;
const id = path.basename(p.dir);
const EXT = ["mp3", "wav", "m4a", "ogg", "flac", "aac"];
const have = (sub, name) => EXT.some((e) => fs.existsSync(path.join(p.dir, sub, `${name}.${e}`)));

const TTS = "https://elevenlabs.io/app/speech-synthesis/text-to-speech";
const SFX = "https://elevenlabs.io/app/sound-effects";
const out = [];
out.push(`# Voice for "${v.title || id}": ${v.shots.filter((s) => s.narration.trim()).length} lines to make`);
out.push("");
out.push(`1. Open ${TTS} (log in to your own ElevenLabs account).`);
out.push("2. Pick your voice (top-left of the text box) and your model (right side, under Model). Keep the same voice and model for every line.");
out.push("3. For each line below: clear the text box, paste the text, press Generate, then download the audio.");
out.push("4. Do the lines in order (line 1 first). Leave the downloads in your normal Downloads folder.");
out.push('5. When all lines are downloaded, tell your agent "done download". It finds the files and shows you which file goes to which line before using them.');
out.push("");
let n = 0;
for (const s of v.shots) {
  if (!s.narration.trim()) continue;
  n++;
  const room = s.end - s.start - 0.5;
  const done = have("voice", s.id);
  out.push(`## Line ${n} (${s.id})  ${done ? "(audio already saved)" : ""}`);
  out.push(`Length goal: at most ${room.toFixed(1)} seconds of speech (${s.narration.length} characters).`);
  out.push("");
  out.push("```");
  out.push(s.narration);
  out.push("```");
  out.push("");
}
const cues = [];
for (const s of v.shots) for (const f of s.sfx || []) cues.push(f);
if (v.ambience?.prompt) cues.push({ id: "ambience", prompt: v.ambience.prompt, duration: Math.min(22, v.duration) });
if (cues.length) {
  out.push("---");
  out.push("");
  out.push(`## Optional: real sound effects (${SFX})`);
  out.push("Without these, the video uses simple placeholder sounds. To use real ones, paste each prompt on the Sound Effects page, set the length, generate and download, in this order, then say \"done download sfx\".");
  out.push("");
  for (const c of cues) {
    out.push(`- ${c.id} (${c.duration}s) ${have("sfx", c.id) ? "(already saved) " : ""}: ${c.prompt}`);
  }
  out.push("");
}
console.log(out.join("\n"));
