#!/usr/bin/env node
// Score a project made by an agent against machine-checkable criteria. Used to measure how reliable a model is (docs/training.md).
// usage: node tools/eval-score.mjs <project-dir> [--log "<model name>"]   (appends a line to evals/results.tsv)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, loadProject, parseArgs, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die('usage: node tools/eval-score.mjs <project-dir> [--log "<model>"]');
const p = loadProject(dir);
const v = p.videoSpec;
const s = p.sceneSpec;
const tool = (n, extra = []) => spawnSync(process.execPath, [path.join(ROOT, "tools", n), dir, ...extra], { encoding: "utf8" }).status === 0;
const words = (t) => t.split(/\s+/).filter(Boolean).length;
const stills = path.join(p.out, "stills");
const rows = [
  ["spec-check passes", tool("spec-check.mjs")],
  ["geometry gate passes", tool("geometry-gate.mjs")],
  ["language is tl (Tagalog) unless the task says otherwise", v.language === "tl"],
  ["4 to 8 shots", v.shots.length >= 4 && v.shots.length <= 8],
  ["each shot 3 to 8 seconds", v.shots.every((x) => x.end - x.start >= 3 && x.end - x.start <= 8)],
  ["total 15 to 45 seconds", v.duration >= 15 && v.duration <= 45],
  ["each narration is 4 to 18 words", v.shots.every((x) => words(x.narration) >= 4 && words(x.narration) <= 18)],
  ["at least 3 sound effects and an ambience", v.shots.flatMap((x) => x.sfx || []).length >= 3 && !!v.ambience?.prompt],
  ["8 to 80 story objects (env_ and face_ objects from the kits do not count)", (n => n >= 8 && n <= 80)(s.objects.filter((o) => !/^(env|face)_/.test(String(o.id))).length)],
  ["at least 5 animation tracks", (s.tracks || []).length >= 5],
  ["camera moves (3 or more keys)", s.camera.keys.length >= 3],
  ["at least 3 labels", (s.labels || []).length >= 3],
  ["stills were rendered (out/stills has 4+ PNGs)", fs.existsSync(stills) && fs.readdirSync(stills).filter((f) => f.endsWith(".png")).length >= 4],
  ["final video exists and qa-scan passes", fs.existsSync(path.join(p.out, `${v.id}.mp4`)) && tool("qa-scan.mjs")],
];
for (const [name, ok] of rows) log(`${ok ? "PASS" : "FAIL"}  ${name}`);
const n = rows.filter((r) => r[1]).length;
log(`\nscore ${n}/${rows.length}`);
if (args.log) {
  const f = path.join(ROOT, "evals", "results.tsv");
  if (!fs.existsSync(f)) fs.writeFileSync(f, "date\tmodel\tproject\tscore\ttotal\tfailed\n");
  fs.appendFileSync(f, [new Date().toISOString().slice(0, 10), args.log, v.id, n, rows.length, rows.filter((r) => !r[1]).map((r) => r[0]).join("; ")].join("\t") + "\n");
}
process.exit(n === rows.length ? 0 : 1);
