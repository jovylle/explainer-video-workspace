#!/usr/bin/env node
// Mix narration, sound effects and ambience into one track of exactly `duration` seconds.
// usage: node tools/mix.mjs <project-dir>
// Needs build/voice.json (optional, silent videos are allowed) and build/sfx.json (optional).
// gain_db of each cue is its level relative to the narration level (0 dB = as loud as the voice).
// Writes build/audio.wav and build/audio.m4a (AAC 192k, 48 kHz stereo), loudness -16 LUFS, true peak -1.5 dBTP.
import fs from "node:fs";
import path from "node:path";
import { loadProject, readJSON, run, ffmpegPath, die, log } from "./lib/common.mjs";

const dir = process.argv[2];
if (!dir) die("usage: node tools/mix.mjs <project-dir>");
const p = loadProject(dir);
const dur = p.videoSpec.duration;
const FF = ffmpegPath();
const work = path.join(p.build, "work");
fs.mkdirSync(work, { recursive: true });
const abs = (rel) => path.join(p.dir, rel);
const ST = "aformat=sample_rates=48000:channel_layouts=stereo";

function ff(args, what) {
  const r = run(FF, ["-y", "-hide_banner", "-loglevel", "error", ...args]);
  if (r.code !== 0) die(`ffmpeg failed (${what}): ${r.stderr.slice(0, 600)}`);
}
function lufs(file) {
  const r = run(FF, ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const s = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const m = s.match(/I:\s+(-?[\d.]+)\s+LUFS/);
  const tp = s.match(/Peak:\s+(-?[\d.]+)\s+dBFS/);
  return { i: m ? parseFloat(m[1]) : -70, tp: tp ? parseFloat(tp[1]) : null };
}

const voiceFile = path.join(p.build, "voice.json");
const sfxFile = path.join(p.build, "sfx.json");
const voice = fs.existsSync(voiceFile) ? readJSON(voiceFile) : { shots: {} };
const sfx = fs.existsSync(sfxFile) ? readJSON(sfxFile) : { cues: [] };
const voices = Object.values(voice.shots);

// 1. voice stem
let voiceStem = null;
let voiceLufs = -20;
if (voices.length) {
  voiceStem = path.join(work, "voice_stem.wav");
  const ins = voices.flatMap((s) => ["-i", abs(s.file)]);
  const parts = voices.map((s, i) => `[${i}:a]${ST},adelay=${Math.round(s.start * 1000)}|${Math.round(s.start * 1000)}[v${i}]`);
  const mixIn = voices.map((_, i) => `[v${i}]`).join("");
  const graph = voices.length > 1 ? `${parts.join(";")};${mixIn}amix=inputs=${voices.length}:normalize=0:duration=longest,apad=whole_dur=${dur},atrim=0:${dur}[o]` : `${parts[0]};[v0]apad=whole_dur=${dur},atrim=0:${dur}[o]`;
  ff([...ins, "-filter_complex", graph, "-map", "[o]", "-ar", "48000", "-ac", "2", voiceStem], "voice stem");
  voiceLufs = lufs(voiceStem).i;
}

// 2. bed (sfx + ambience), each cue scaled to its gain relative to the voice
const bed = [];
const bedIns = [];
sfx.cues.forEach((c, k) => {
  const file = abs(c.file);
  const own = lufs(file).i;
  const gain = Math.max(-40, Math.min(30, voiceLufs + (c.gain_db ?? -14) - own));
  const idx = bed.length;
  bedIns.push("-i", file);
  const delay = Math.round(c.t * 1000);
  const loop = c.kind === "ambience" && c.duration < dur ? `aloop=loop=-1:size=${Math.ceil(c.duration * 48000) + 4800},atrim=0:${dur},` : "";
  bed.push(`[${idx}:a]${ST},${loop}volume=${gain.toFixed(1)}dB,adelay=${delay}|${delay}[b${idx}]`);
});
let bedStem = null;
if (bed.length) {
  bedStem = path.join(work, "bed_stem.wav");
  const mixIn = bed.map((_, i) => `[b${i}]`).join("");
  const graph = `${bed.join(";")};${mixIn}amix=inputs=${bed.length}:normalize=0:duration=longest,apad=whole_dur=${dur},atrim=0:${dur}[o]`;
  ff([...bedIns, "-filter_complex", graph, "-map", "[o]", "-ar", "48000", "-ac", "2", bedStem], "bed stem");
}

// 3. final mix (bed ducks under the voice), loudness normalise, pad or trim to duration
const finalWav = path.join(p.build, "audio.wav");
const finalM4a = path.join(p.build, "audio.m4a");
const tail = `loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${dur},atrim=0:${dur},aresample=48000`;
if (voiceStem && bedStem) {
  const g = `[0:a]asplit=2[vo][vs];[1:a][vs]sidechaincompress=threshold=0.03:ratio=6:attack=15:release=300[bd];[vo][bd]amix=inputs=2:normalize=0:duration=longest,${tail}[o]`;
  ff(["-i", voiceStem, "-i", bedStem, "-filter_complex", g, "-map", "[o]", "-ac", "2", "-ar", "48000", finalWav], "final mix");
} else {
  const src = voiceStem || bedStem;
  if (!src) die("Nothing to mix: no build/voice.json and no build/sfx.json. Run tools/voice.mjs and tools/sfx.mjs first.");
  ff(["-i", src, "-af", tail, "-ac", "2", "-ar", "48000", finalWav], "final mix");
}
ff(["-i", finalWav, "-c:a", "aac", "-b:a", "192k", finalM4a], "aac encode");
const m = lufs(finalWav);
log(`PASS  mix: ${dur}s, ${voices.length} voice line(s), ${sfx.cues.length} cue(s), loudness ${m.i} LUFS, true peak ${m.tp} dBFS -> build/audio.m4a`);
