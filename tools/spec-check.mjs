#!/usr/bin/env node
// Structure and timing check for video.json and scene.json.
// usage: node tools/spec-check.mjs <project-dir>
import fs from "node:fs";
import path from "node:path";
import { loadProject, readJSON, die, log } from "./lib/common.mjs";
import { validateVideo, validateScene, validateSubtitles } from "./lib/spec.mjs";

const dir = process.argv[2];
if (!dir) die("usage: node tools/spec-check.mjs <project-dir>");
let p;
try {
  p = loadProject(dir);
} catch (e) {
  die("FAIL  " + e.message);
}
const errors = [];
const voiceFile = path.join(p.build, "voice.json");
const voiceInfo = fs.existsSync(voiceFile) ? readJSON(voiceFile) : null;
errors.push(...validateVideo(p.videoSpec, voiceInfo).map((m) => "video.json: " + m));
errors.push(...validateScene(p.sceneSpec, p.videoSpec).map((m) => "scene.json: " + m));
const subFile = path.join(p.build, "subtitles.json");
if (fs.existsSync(subFile)) errors.push(...validateSubtitles(readJSON(subFile), p.videoSpec).map((m) => "subtitles.json: " + m));

if (errors.length) {
  for (const m of errors) log("FAIL  " + m);
  log(`\n${errors.length} problem(s) in ${p.dir}`);
  process.exit(1);
}
log(`PASS  spec ok: ${p.videoSpec.shots.length} shots, ${p.sceneSpec.objects.length} objects, ${(p.sceneSpec.tracks || []).length} tracks${voiceInfo ? ", voice timing checked" : ""}`);
