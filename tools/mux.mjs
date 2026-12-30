#!/usr/bin/env node
// Put the mixed audio on the silent video.
// usage: node tools/mux.mjs <project-dir> [--video out/<id>-silent.mp4] [--out out/<id>.mp4]
import fs from "node:fs";
import path from "node:path";
import { loadProject, parseArgs, run, ffmpegPath, mediaDuration, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/mux.mjs <project-dir> [--video file] [--out file]");
const p = loadProject(dir);
const id = p.videoSpec.id;
const video = path.resolve(p.dir, args.video || path.join("out", `${id}-silent.mp4`));
const audio = path.join(p.build, "audio.m4a");
const out = path.resolve(p.dir, args.out || path.join("out", `${id}.mp4`));
if (!fs.existsSync(video)) die(`missing ${video}. Render the picture first (tools/render.mjs).`);
if (!fs.existsSync(audio)) die(`missing ${audio}. Run tools/mix.mjs first.`);
fs.mkdirSync(path.dirname(out), { recursive: true });
const r = run(ffmpegPath(), ["-y", "-hide_banner", "-loglevel", "error", "-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "copy", "-shortest", "-movflags", "+faststart", out]);
if (r.code !== 0) die("ffmpeg failed: " + r.stderr.slice(0, 500));
const dv = mediaDuration(video);
const dm = mediaDuration(out);
if (Math.abs(dv - dm) > 0.1) die(`FAIL  muxed duration ${dm.toFixed(2)} s differs from the picture ${dv.toFixed(2)} s`);
log(`PASS  mux: ${out} (${dm.toFixed(2)} s)`);
