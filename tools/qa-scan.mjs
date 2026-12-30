#!/usr/bin/env node
// Scan a finished video for pops, freezes, unexpected cuts and bad audio.
// usage: node tools/qa-scan.mjs <project-dir> [--video out/<id>.mp4]
// It cannot see clipping between objects (use tools/geometry-gate.mjs) and cannot judge taste (look at the stills).
import fs from "node:fs";
import path from "node:path";
import { loadProject, parseArgs, readJSON, run, ffmpegPath, ffprobePath, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/qa-scan.mjs <project-dir> [--video file]");
const p = loadProject(dir);
const v = p.videoSpec;
const FPS = v.format.fps;
const id = v.id;
let video = args.video ? path.resolve(p.dir, args.video) : null;
if (!video) for (const c of [`out/${id}.mp4`, `out/${id}-silent.mp4`]) if (fs.existsSync(path.join(p.dir, c))) { video = path.join(p.dir, c); break; }
if (!video || !fs.existsSync(video)) die("No video found in out/. Render first.");
const FF = ffmpegPath();
const problems = [];
const warns = [];
const ok = [];

// --- probe
const pr = run(ffprobePath(), ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,codec_name,width,height,pix_fmt,nb_read_frames:format=duration", "-of", "json", video]);
const info = JSON.parse(pr.stdout || "{}");
const vs = (info.streams || []).find((s) => s.codec_type === "video");
const as = (info.streams || []).find((s) => s.codec_type === "audio");
if (!vs) die("no video stream");
const wantFrames = Math.round(v.duration * FPS);
if (vs.width !== v.format.width || vs.height !== v.format.height) problems.push(`size ${vs.width}x${vs.height}, expected ${v.format.width}x${v.format.height}`);
if (vs.pix_fmt !== "yuv420p") problems.push(`pix_fmt ${vs.pix_fmt}, expected yuv420p (some phones and sites cannot play others)`);
if (Math.abs(parseInt(vs.nb_read_frames) - wantFrames) > 1) problems.push(`${vs.nb_read_frames} frames, expected ${wantFrames}`);
else ok.push(`${vs.width}x${vs.height} ${vs.codec_name} ${vs.pix_fmt}, ${vs.nb_read_frames} frames`);

// --- frame-to-frame change (pops)
const diff = run(FF, ["-hide_banner", "-loglevel", "error", "-i", video, "-an", "-vf", "tblend=all_mode=difference,signalstats,metadata=mode=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"]);
const series = [];
let cur = null;
for (const line of diff.stdout.split(/\r?\n/)) {
  const t = line.match(/pts_time:([\d.]+)/);
  if (t) cur = parseFloat(t[1]);
  const y = line.match(/YAVG=([\d.]+)/);
  if (y && cur !== null) series.push({ t: cur, y: parseFloat(y[1]) });
}
if (series.length < 10) warns.push("could not read frame differences");
else {
  const sorted = series.map((s) => s.y).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const limit = Math.max(4, median * 8);
  const cuts = (p.sceneSpec.camera.keys || []).filter((k) => k.cut).map((k) => k.t);
  const expected = (t) => cuts.some((c) => Math.abs(t - c) < 0.12) || t < 0.6 || t > v.duration - 0.6; // fades in and out at the ends
  const spikes = series.filter((s) => s.y > limit && !expected(s.t));
  const groups = [];
  for (const s of spikes) {
    const g = groups[groups.length - 1];
    if (g && s.t - g.t1 < 0.15) (g.t1 = s.t), (g.max = Math.max(g.max, s.y));
    else groups.push({ t0: s.t, t1: s.t, max: s.y });
  }
  for (const g of groups) problems.push(`unexpected jump in the picture at ${g.t0.toFixed(2)}-${g.t1.toFixed(2)} s (change ${g.max.toFixed(1)} vs typical ${median.toFixed(2)}). Not a declared cut, not a fade.`);
  if (!groups.length) ok.push(`no unexpected pops (typical frame change ${median.toFixed(2)}, limit ${limit.toFixed(1)}, ${cuts.length} declared cut(s))`);
}

// --- frozen picture
const fz = run(FF, ["-hide_banner", "-i", video, "-an", "-vf", "freezedetect=n=0.001:d=1.5", "-f", "null", "-"]);
const freezes = [...fz.stderr.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => parseFloat(m[1]));
const ends = [...fz.stderr.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => parseFloat(m[1]));
freezes.forEach((s, i) => warns.push(`picture is completely still from ${s.toFixed(1)} s to ${(ends[i] ?? v.duration).toFixed(1)} s (add motion or shorten the shot)`));
if (!freezes.length) ok.push("no frozen stretch of 1.5 s or more");

// --- audio
if (as) {
  const eb = run(FF, ["-hide_banner", "-nostats", "-i", video, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const sum = eb.stderr.slice(eb.stderr.lastIndexOf("Summary:"));
  const I = parseFloat((sum.match(/I:\s+(-?[\d.]+)\s+LUFS/) || [])[1]);
  const TP = parseFloat((sum.match(/Peak:\s+(-?[\d.]+)\s+dBFS/) || [])[1]);
  if (!(I >= -19 && I <= -13)) problems.push(`loudness ${I} LUFS, expected -19 to -13`);
  if (TP > -1) problems.push(`true peak ${TP} dBFS, expected -1 or lower (clipping risk)`);
  if (I >= -19 && I <= -13 && !(TP > -1)) ok.push(`loudness ${I} LUFS, true peak ${TP} dBFS`);
  // every narration window must contain sound
  const voiceFile = path.join(p.build, "voice.json");
  if (fs.existsSync(voiceFile)) {
    const voice = readJSON(voiceFile);
    const sil = run(FF, ["-hide_banner", "-nostats", "-i", video, "-vn", "-af", "silencedetect=n=-45dB:d=0.5", "-f", "null", "-"]);
    const starts = [...sil.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => parseFloat(m[1]));
    const stops = [...sil.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => parseFloat(m[1]));
    const spans = starts.map((s, i) => [s, stops[i] ?? v.duration]);
    let miss = 0;
    for (const [sid, s] of Object.entries(voice.shots)) {
      const mid = (s.start + s.end) / 2;
      if (spans.some(([a, b]) => mid > a && mid < b)) (miss++, problems.push(`narration of shot ${sid} is silent around ${mid.toFixed(1)} s`));
    }
    if (!miss) ok.push(`all ${Object.keys(voice.shots).length} narration lines are audible`);
  }
  if (Math.abs(parseFloat(info.format.duration) - v.duration) > 0.1) problems.push(`file duration ${info.format.duration} s, expected ${v.duration} s`);
} else warns.push("no audio track (silent video). Run tools/mix.mjs and tools/mux.mjs for the final file.");

for (const m of ok) log("PASS  " + m);
for (const m of warns) log("WARN  " + m);
for (const m of problems) log("FAIL  " + m);
if (problems.length) {
  log(`\n${problems.length} problem(s). Fix, re-render the affected shots, scan again. Also look at the stills: this scan cannot see clipping or bad framing.`);
  process.exit(1);
}
log("\nScan clean. Still do the human review (docs/director-review.md): this scan cannot judge motion feel or whether the sound lands.");
