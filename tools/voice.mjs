#!/usr/bin/env node
// Narration audio with word timings.
// usage: node tools/voice.mjs <project-dir> [--provider manual|elevenlabs|say] [--dry-run] [--force]
//   manual:     DEFAULT without a key. The user makes the audio on the ElevenLabs website and saves it as
//               projects/<id>/voice/<shot-id>.mp3 (see `npm run script`). No API key needed.
//   elevenlabs: optional advanced path. Needs ELEVENLABS_API_KEY (and a voice id in video.json or ELEVENLABS_VOICE_ID) in .env
//   say:        macOS built-in voice, for offline pipeline tests only (not Tagalog)
// Writes build/voice/<shot>.<hash>.(mp3|wav), build/voice/<shot>.json and build/voice.json
import fs from "node:fs";
import path from "node:path";
import { loadEnv, loadProject, parseArgs, readJSON, writeJSON, run, ffmpegPath, mediaDuration, sha8, die, log, IS_MAC } from "./lib/common.mjs";

loadEnv();
const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/voice.mjs <project-dir> [--provider manual|elevenlabs|say] [--dry-run] [--force]");
const p = loadProject(dir);
const v = p.videoSpec;
const provider = args.provider || (process.env.ELEVENLABS_API_KEY ? "elevenlabs" : "manual");
const LEAD = 0.1; // seconds after shot start before the voice starts
const BASE = (process.env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io").replace(/\/$/, "");
fs.mkdirSync(path.join(p.build, "voice"), { recursive: true });

function wordsFromChars(al) {
  // al: { characters[], character_start_times_seconds[], character_end_times_seconds[] }
  const words = [];
  let cur = null;
  al.characters.forEach((ch, i) => {
    const s = al.character_start_times_seconds[i];
    const e = al.character_end_times_seconds[i];
    if (/\s/.test(ch)) {
      if (cur) words.push(cur), (cur = null);
    } else if (!cur) cur = { word: ch, start: s, end: e };
    else (cur.word += ch), (cur.end = e);
  });
  if (cur) words.push(cur);
  return words;
}

function estimateWords(text, duration) {
  const ws = text.split(/\s+/).filter(Boolean);
  const total = ws.reduce((n, w) => n + w.length + 1, 0);
  let t = 0;
  return ws.map((w) => {
    const d = ((w.length + 1) / total) * duration;
    const o = { word: w, start: t, end: t + d * 0.92 };
    t += d;
    return o;
  });
}

async function elevenlabs(text, outFile, voiceId, speed) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) die("ELEVENLABS_API_KEY is not set. Put it in .env (see SETUP.md). Never paste it in chat.");
  if (!voiceId) die("No voice id. Set voice.voice_id in video.json or ELEVENLABS_VOICE_ID in .env (pick a voice at https://elevenlabs.io/app/voice-library).");
  const settings = { stability: v.voice?.stability ?? 0.5, similarity_boost: v.voice?.similarity_boost ?? 0.75 };
  if (speed && speed !== 1) settings.speed = speed;
  const url = `${BASE}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: v.voice?.model_id || "eleven_multilingual_v2", voice_settings: settings }),
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    die(`ElevenLabs returned HTTP ${res.status}: ${body}`);
  }
  const data = await res.json();
  if (!data.audio_base64 || !data.alignment) die("ElevenLabs response had no audio_base64 or alignment. Check the API docs for the current response shape.");
  fs.writeFileSync(outFile, Buffer.from(data.audio_base64, "base64"));
  return wordsFromChars(data.alignment);
}

function sayVoice(text, outFile) {
  if (!IS_MAC) die("provider 'say' only works on macOS. Use --provider elevenlabs.");
  const r = run("say", ["-v", process.env.SAY_VOICE || "Samantha", "-o", outFile, "--data-format=LEI16@48000", text]);
  if (r.code !== 0) die("say failed: " + r.stderr.slice(0, 200));
  return null;
}

const AUDIO_EXT = ["mp3", "wav", "m4a", "ogg", "flac", "aac"];
function findUserAudio(id) {
  for (const e of AUDIO_EXT) {
    const f = path.join(p.dir, "voice", `${id}.${e}`);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

const voiceId = v.voice?.voice_id || process.env.ELEVENLABS_VOICE_ID || "";
const result = { provider, shots: {} };
let chars = 0;
const missing = [];
for (const s of v.shots) {
  if (!s.narration.trim()) continue;
  if (provider === "manual") {
    chars += s.narration.length;
    const src = findUserAudio(s.id);
    if (!src) {
      missing.push(s.id);
      log(`missing  ${s.id}: save the audio as projects/${path.basename(p.dir)}/voice/${s.id}.mp3`);
      continue;
    }
    if (args["dry-run"]) {
      log(`found    ${s.id}: ${path.relative(p.dir, src)}`);
      continue;
    }
    let file = src;
    let dur = mediaDuration(src);
    const room = s.end - 0.4 - s.start - LEAD;
    if (dur > room && !args["no-fit"]) {
      const ratio = dur / room + 0.01;
      if (ratio <= 1.25) {
        const fit = path.join(p.build, "voice", `${s.id}.fit.wav`);
        const r = run(ffmpegPath(), ["-y", "-loglevel", "error", "-i", src, "-filter:a", `atempo=${ratio.toFixed(3)}`, fit]);
        if (r.code !== 0) die("ffmpeg failed: " + r.stderr.slice(0, 200));
        log(`${s.id}: ${dur.toFixed(2)} s is longer than ${room.toFixed(2)} s, sped up x${ratio.toFixed(2)}`);
        file = fit;
        dur = mediaDuration(fit);
      }
    }
    const words = estimateWords(s.narration, dur);
    const abs = s.start + LEAD;
    result.shots[s.id] = {
      file: path.relative(p.dir, file).split(path.sep).join("/"),
      start: +abs.toFixed(3),
      end: +(abs + dur).toFixed(3),
      duration: +dur.toFixed(3),
      words: words.map((w) => ({ word: w.word, start: +(abs + w.start).toFixed(3), end: +(abs + w.end).toFixed(3) })),
    };
    log(`using    ${s.id}  ${dur.toFixed(2)} s`);
    continue;
  }
  const ext = provider === "say" ? "wav" : "mp3";
  const hash = sha8(provider, voiceId, v.voice?.model_id, v.voice?.stability, v.voice?.similarity_boost, s.narration);
  const file = path.join(p.build, "voice", `${s.id}.${hash}.${ext}`);
  const meta = path.join(p.build, "voice", `${s.id}.${hash}.json`);
  chars += s.narration.length;
  if (args["dry-run"]) {
    log(`would speak shot ${s.id} (${s.narration.length} chars) with ${provider}${fs.existsSync(file) ? " (cached)" : ""}`);
    continue;
  }
  let words;
  if (fs.existsSync(file) && fs.existsSync(meta) && !args.force) {
    words = readJSON(meta).words;
    log(`cached   ${s.id}`);
  } else {
    words = provider === "say" ? sayVoice(s.narration, file) : await elevenlabs(s.narration, file, voiceId, 1);
    let dur = mediaDuration(file);
    const room = s.end - 0.4 - s.start - LEAD;
    if (dur > room && provider === "elevenlabs" && !args["no-fit"]) {
      const speed = Math.min(1.2, +(dur / room).toFixed(2) + 0.01);
      log(`${s.id}: ${dur.toFixed(2)} s is longer than ${room.toFixed(2)} s, retrying at speed ${speed}`);
      words = await elevenlabs(s.narration, file, voiceId, speed);
      dur = mediaDuration(file);
    }
    if (!words) words = estimateWords(s.narration, dur);
    writeJSON(meta, { text: s.narration, duration: dur, words });
    log(`spoke    ${s.id}  ${dur.toFixed(2)} s`);
  }
  const dur = mediaDuration(file);
  const abs = s.start + LEAD;
  result.shots[s.id] = {
    file: path.relative(p.dir, file).split(path.sep).join("/"),
    start: +abs.toFixed(3),
    end: +(abs + dur).toFixed(3),
    duration: +dur.toFixed(3),
    words: words.map((w) => ({ word: w.word, start: +(abs + w.start).toFixed(3), end: +(abs + w.end).toFixed(3) })),
  };
}
if (missing.length) {
  log(`\nWAITING  ${missing.length} narration file(s) missing. Run: npm run script ${dir}  (it prints the text to paste into ElevenLabs and the file names to save)`);
  process.exit(3);
}
if (args["dry-run"]) {
  log(provider === "manual" ? `total ${chars} characters. Nothing is sent anywhere; you make the audio on the ElevenLabs website.` : provider === "elevenlabs" ? `total ${chars} characters. ElevenLabs bills per character (check your plan).` : `total ${chars} characters. This offline voice is free and sends nothing anywhere.`);
  process.exit(0);
}
writeJSON(path.join(p.build, "voice.json"), result);
let bad = 0;
for (const s of v.shots) {
  const r = result.shots[s.id];
  if (r && r.end > s.end - 0.4 + 1e-6) {
    log(`FAIL  shot ${s.id}: voice ends at ${r.end.toFixed(2)} s, must end by ${(s.end - 0.4).toFixed(2)} s. Shorten the narration or lengthen the shot.`);
    bad++;
  }
}
if (bad) process.exit(1);
log(`PASS  voice: ${Object.keys(result.shots).length} shot(s), ${chars} characters, all end 0.4 s before their shot ends`);
