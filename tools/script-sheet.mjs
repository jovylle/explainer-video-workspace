#!/usr/bin/env node
// Prints the "paste sheet" for the person making the audio on the ElevenLabs website.
// usage: node tools/script-sheet.mjs <project-dir> [--copy]
// The agent shows this text to the user in chat. No key, no network.
// --copy  puts the whole narration on the clipboard, so the user only has to press paste on the ElevenLabs page.
import fs from "node:fs";
import path from "node:path";
import { loadProject, parseArgs, run, die, IS_MAC } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/script-sheet.mjs <project-dir> [--copy]");

function copyToClipboard(text) {
  let r;
  if (IS_MAC) r = run("pbcopy", [], { input: text });
  else if (process.platform === "win32") r = run("powershell", ["-NoProfile", "-Command", "[Console]::InputEncoding=[Text.Encoding]::UTF8; $input | Set-Clipboard"], { input: text });
  else r = run("sh", ["-c", "xclip -selection clipboard || wl-copy"], { input: text });
  return r.code === 0;
}
const p = loadProject(dir);
const v = p.videoSpec;
const id = path.basename(p.dir);
const EXT = ["mp3", "wav", "m4a", "ogg", "flac", "aac"];
const have = (sub, name) => EXT.some((e) => fs.existsSync(path.join(p.dir, sub, `${name}.${e}`)));

const TTS = "https://elevenlabs.io/app/speech-synthesis/text-to-speech";
const SFX = "https://elevenlabs.io/app/sound-effects";
const lines = v.shots.filter((s) => s.narration.trim());
const whole = lines.map((s) => s.narration.trim()).join("\n\n");
const spokenLen = whole.replace(/\[[^\]]*\]/g, "").length;
const room = lines.reduce((n, s) => n + (s.end - s.start), 0) - 0.5 * lines.length;
const out = [];
out.push(`# Voice for "${v.title || id}": ONE narration to make`);
out.push("");
out.push(`1. Open ${TTS} (log in to your own ElevenLabs account).`);
out.push("2. Pick ONE narrator voice (top-left of the text box) and a model. For expressive narration pick Eleven v3: it understands tags like [laughing] and [chuckling].");
out.push("3. Clear the text box, paste the WHOLE text below in one go, press Generate, then download the audio.");
out.push("4. Leave the download in your normal Downloads folder. Not happy? Generate again; the agent uses the newest one you choose.");
out.push('5. Tell your agent "done download". It finds the file and cuts it into the shots.');
out.push("");
out.push(`Length goal: about ${room.toFixed(0)} seconds of speech at most (${spokenLen} characters without the [tags]). Pauses between paragraphs help the agent cut the audio into shots.`);
out.push(have("voice", "full") ? "(audio already saved as voice/full)" : "");
out.push("");
out.push("```");
out.push(whole);
out.push("```");
out.push("");
out.push(`The text is made of ${lines.length} paragraphs, one per shot (${lines.map((s) => s.id).join(", ")}).`);
out.push("");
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
if (args.copy !== undefined) {
  if (!copyToClipboard(whole)) die("Could not use the clipboard on this machine. Show the text in the chat instead and ask the user to copy it.");
  console.log(`Copied the whole narration (${lines.length} paragraphs) to the clipboard. Tell the user: click the text box on the ElevenLabs page and paste.`);
} else console.log(out.join("\n"));
