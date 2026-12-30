#!/usr/bin/env node
// Sound effects and ambience.
// usage: node tools/sfx.mjs <project-dir> [--provider manual|elevenlabs|synth] [--dry-run] [--force]
//   elevenlabs: ElevenLabs sound generation (needs ELEVENLABS_API_KEY). Default when a key exists.
//   manual:     DEFAULT without a key. Uses projects/<id>/sfx/<cue-id>.mp3 if you made one on the ElevenLabs website
//               (https://elevenlabs.io/app/sound-effects); any cue without a file gets a free placeholder.
//   synth:      free placeholder noise bursts made with ffmpeg (no key, no network). Not real sounds.
// Writes build/sfx/<id>.<hash>.mp3 and build/sfx.json
import fs from "node:fs";
import path from "node:path";
import { loadEnv, loadProject, parseArgs, writeJSON, run, ffmpegPath, sha8, die, log } from "./lib/common.mjs";

loadEnv();
const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/sfx.mjs <project-dir> [--provider manual|elevenlabs|synth] [--dry-run] [--force]");
const p = loadProject(dir);
const v = p.videoSpec;
const provider = args.provider || (process.env.ELEVENLABS_API_KEY ? "elevenlabs" : "manual");
const BASE = (process.env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io").replace(/\/$/, "");
fs.mkdirSync(path.join(p.build, "sfx"), { recursive: true });

const cues = [];
for (const s of v.shots) for (const f of s.sfx || []) cues.push({ id: f.id, t: f.t, prompt: f.prompt, duration: f.duration, gain_db: f.gain_db ?? -14, kind: "sfx" });
if (v.ambience?.prompt) cues.push({ id: "ambience", t: 0, prompt: v.ambience.prompt, duration: Math.min(22, v.duration), gain_db: v.ambience.gain_db ?? -30, kind: "ambience" });

async function elevenlabs(c, file) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) die("ELEVENLABS_API_KEY is not set. Put it in .env, or use --provider synth for placeholders.");
  const res = await fetch(`${BASE}/v1/sound-generation?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text: c.prompt, duration_seconds: c.duration, prompt_influence: 0.3 }),
  });
  if (!res.ok) die(`ElevenLabs returned HTTP ${res.status} for sfx ${c.id}: ${(await res.text()).slice(0, 300)}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

function synth(c, file) {
  // brown noise shaped by a band-pass picked from the prompt hash, with a fade in and out
  const seed = parseInt(sha8(c.prompt), 16);
  const center = 300 + (seed % 2400);
  const fadeOut = Math.min(0.6, c.duration / 2);
  const af = `bandpass=f=${center}:width_type=h:w=${center},afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, c.duration - fadeOut).toFixed(2)}:d=${fadeOut.toFixed(2)},volume=${c.kind === "ambience" ? "0.5" : "1.0"}`;
  const r = run(ffmpegPath(), ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `anoisesrc=d=${c.duration}:c=brown:r=44100:a=0.8:seed=${seed % 100000}`, "-af", af, "-ac", "1", file]);
  if (r.code !== 0) die("ffmpeg failed: " + r.stderr.slice(0, 300));
}

const out = { provider, cues: [] };
let secs = 0;
for (const c of cues) {
  if (provider === "manual") {
    const mine = ["mp3", "wav", "m4a", "ogg", "flac"].map((e) => path.join(p.dir, "sfx", `${c.id}.${e}`)).find((f) => fs.existsSync(f));
    if (mine) {
      if (!args["dry-run"]) {
        log(`using    ${c.id}  (your file)`);
        out.cues.push({ ...c, file: path.relative(p.dir, mine).split(path.sep).join("/") });
      } else log(`found    ${c.id}: ${path.relative(p.dir, mine)}`);
      continue;
    }
  }
  const hash = sha8(provider, c.prompt, c.duration);
  const file = path.join(p.build, "sfx", `${c.id}.${hash}.mp3`);
  secs += c.duration;
  if (args["dry-run"]) {
    log(`would make ${c.kind} ${c.id} (${c.duration}s) "${c.prompt}"${fs.existsSync(file) ? " (cached)" : ""}`);
    continue;
  }
  if (fs.existsSync(file) && !args.force) log(`cached   ${c.id}`);
  else {
    if (provider === "synth" || provider === "manual") synth(c, file);
    else await elevenlabs(c, file);
    log(`made     ${c.id}`);
  }
  out.cues.push({ ...c, file: path.relative(p.dir, file).split(path.sep).join("/") });
}
if (args["dry-run"]) {
  log(`total ${secs.toFixed(1)} s of generated audio in ${cues.length} cue(s)`);
  process.exit(0);
}
writeJSON(path.join(p.build, "sfx.json"), out);
log(`PASS  sfx: ${out.cues.length} cue(s) with provider ${provider}${provider === "synth" ? " (placeholders, not real sounds)" : provider === "manual" ? " (your files where you made them, placeholders for the rest)" : ""}`);
