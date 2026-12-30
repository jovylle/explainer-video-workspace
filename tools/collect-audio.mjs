#!/usr/bin/env node
// Picks up the audio the user just downloaded from the ElevenLabs website and files it into the project.
// usage: node tools/collect-audio.mjs <project-dir> [--kind voice|sfx] [--minutes 90] [--from <folder>] [--use 1,3,4] [--all] [--apply]
//   Looks ONLY at audio files (mp3 wav m4a ogg flac aac) changed in the last --minutes in the Downloads folder
//   (or --from). It never reads other files. Oldest download goes to the first missing line, next to the next, ...
//   Without --apply it only shows the plan. With --apply it COPIES the files (the originals stay in Downloads).
//   --use 1,3,4  choose which listed files to use when there are more files than lines (redo attempts).
//   --per-line   voice is one file per shot instead of one whole narration (voice/full)
//   --all        also replace lines that already have a file.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadProject, parseArgs, mediaDuration, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/collect-audio.mjs <project-dir> [--kind voice|sfx] [--minutes 90] [--from <folder>] [--use 1,3] [--per-line] [--all] [--apply]");
const p = loadProject(dir);
const v = p.videoSpec;
const kind = args.kind === "sfx" ? "sfx" : "voice";
const minutes = Number(args.minutes) > 0 ? Number(args.minutes) : 90;
const from = args.from && args.from !== true ? path.resolve(args.from) : path.join(os.homedir(), "Downloads");
const EXT = [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"];
if (!fs.existsSync(from)) die(`Folder not found: ${from}. Ask the user where the browser saved the audio, then pass --from <folder>.`);

const have = (sub, name) => EXT.some((e) => fs.existsSync(path.join(p.dir, sub, name + e)));
const targets = [];
if (kind === "voice" && !args["per-line"]) {
  // default: ONE narration file for the whole video, saved as voice/full.<ext>
  const lines = v.shots.filter((s) => s.narration.trim());
  if (args.all || !have("voice", "full")) targets.push({ id: "full", text: lines.map((s) => s.narration.replace(/\[[^\]]*\]/g, "")).join(" ") });
} else if (kind === "voice") {
  for (const s of v.shots) if (s.narration.trim() && (args.all || !have("voice", s.id))) targets.push({ id: s.id, text: s.narration });
} else {
  for (const s of v.shots) for (const f of s.sfx || []) if (args.all || !have("sfx", f.id)) targets.push({ id: f.id, text: f.prompt, secs: f.duration });
  if (v.ambience?.prompt && (args.all || !have("sfx", "ambience"))) targets.push({ id: "ambience", text: v.ambience.prompt, secs: Math.min(22, v.duration) });
}
if (!targets.length) {
  log(`Nothing to collect: every ${kind} line already has a file (use --all to replace).`);
  process.exit(0);
}

const since = Date.now() - minutes * 60 * 1000;
const projAbs = path.resolve(p.dir);
let files = fs
  .readdirSync(from, { withFileTypes: true })
  .filter((d) => d.isFile() && EXT.includes(path.extname(d.name).toLowerCase()))
  .map((d) => {
    const f = path.join(from, d.name);
    return { name: d.name, file: f, mtime: fs.statSync(f).mtimeMs };
  })
  .filter((f) => f.mtime >= since && !path.resolve(f.file).startsWith(projAbs))
  .sort((a, b) => a.mtime - b.mtime);
for (const f of files) f.dur = mediaDuration(f.file);

if (!files.length) {
  log(`No audio files changed in the last ${minutes} minutes in ${from}.`);
  log("Ask the user: did the download finish? Where did the browser save it? Then run again with --from <folder> or a larger --minutes.");
  process.exit(4);
}
log(`Audio files found in ${from} (oldest first):`);
files.forEach((f, i) => log(`  ${i + 1}. ${f.name}  ${f.dur.toFixed(1)} s  (${new Date(f.mtime).toLocaleTimeString()})`));

if (args.use && args.use !== true) {
  const idx = String(args.use).split(",").map((n) => Number(n.trim()) - 1);
  if (idx.some((i) => !files[i])) die("--use has a number that is not in the list above.");
  files = idx.map((i) => files[i]);
}
if (files.length !== targets.length) {
  log(`\nSTOP  ${targets.length} ${kind} line(s) need audio but ${files.length} file(s) were chosen.`);
  log(`Lines waiting: ${targets.map((t) => t.id).join(", ")}`);
  log(files.length > targets.length ? "More files than lines (retries?). Ask the user which to keep, then run with --use <numbers in line order>." : "Fewer files than lines. Ask the user to finish the missing downloads, then run again.");
  process.exit(5);
}

let odd = 0;
log("\nPlan (oldest download goes to the first line):");
targets.forEach((t, i) => {
  const f = files[i];
  const per = f.dur / Math.max(1, t.text.length);
  const bad = kind === "voice" ? per < 0.03 || per > 0.2 : Math.abs(f.dur - t.secs) > Math.max(3, t.secs);
  if (bad) odd++;
  log(`  ${t.id}  <-  ${f.name}  (${f.dur.toFixed(1)} s for ${t.text.length} chars)${bad ? "   CHECK: length looks wrong for this text" : ""}`);
});
if (!args.apply) {
  log("\nThis was only the plan. Show it to the user. If the order is right, run again with --apply.");
  if (odd) log(`${odd} line(s) look odd: the order may be mixed up. Ask the user before applying.`);
  process.exit(0);
}
const outDir = path.join(p.dir, kind);
fs.mkdirSync(outDir, { recursive: true });
targets.forEach((t, i) => {
  const f = files[i];
  const dest = path.join(outDir, t.id + path.extname(f.name).toLowerCase());
  for (const e of EXT) {
    const old = path.join(outDir, t.id + e);
    if (old !== dest && fs.existsSync(old)) fs.unlinkSync(old);
  }
  fs.copyFileSync(f.file, dest);
  log(`copied   ${path.relative(p.dir, dest)}`);
});
log(`PASS  collect: ${targets.length} ${kind} file(s) copied into ${path.relative(process.cwd(), outDir) || outDir}`);
