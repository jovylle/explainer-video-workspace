#!/usr/bin/env node
// Run the whole chain for one project and stop at the first failure.
// usage: node tools/make.mjs projects/<id> --engine godot|three [--provider manual|elevenlabs|say] [--sfx elevenlabs|synth] [--compat] [--silent]
//   --silent  skip voice, sfx and mix (picture and captions only)
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, parseArgs, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir || !args.engine) die("usage: node tools/make.mjs <project-dir> --engine godot|three [--provider ...] [--sfx ...] [--compat] [--silent]");
const T = (n) => path.join(ROOT, "tools", n);
const step = (name, script, extra = []) => {
  log(`\n== ${name}`);
  const r = spawnSync(process.execPath, [T(script), ...extra], { stdio: "inherit" });
  if (r.status === 3) {
    log(`\nWaiting at: ${name}. Show the user the paste sheet (npm run script ${dir}), then run this again once the audio files are saved.`);
    process.exit(3);
  }
  if (r.status !== 0) die(`\nStopped at: ${name}`);
};
step("spec check", "spec-check.mjs", [dir]);
step("geometry gate", "geometry-gate.mjs", [dir]);
if (!args.silent) {
  step("voice", "voice.mjs", [dir, ...(args.provider ? ["--provider", args.provider] : [])]);
  step("sfx", "sfx.mjs", [dir, ...(args.sfx ? ["--provider", args.sfx] : [])]);
}
step("subtitles", "subtitles.mjs", [dir]);
step("render", "render.mjs", ["--engine", args.engine, "--project", dir, ...(args.compat ? ["--compat"] : [])]);
if (!args.silent) {
  step("mix", "mix.mjs", [dir]);
  step("mux", "mux.mjs", [dir]);
}
step("qa scan", "qa-scan.mjs", [dir]);
log("\nDone. Now look at the video and do the director review (docs/director-review.md).");
