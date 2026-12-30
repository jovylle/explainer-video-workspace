#!/usr/bin/env node
// Render the picture with the chosen engine. Same command line for both engines (see docs/spec.md).
// usage: node tools/render.mjs --engine godot|three --project projects/<id> [--stills 2.0,8.5] [--out file.mp4] [--compat]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, parseArgs, die } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
const engine = args.engine;
if (!["godot", "three"].includes(engine) || !args.project) die("usage: node tools/render.mjs --engine godot|three --project <dir> [--stills a,b] [--out file] [--compat]");
const script = path.join(ROOT, "engines", engine, "render.mjs");
if (!fs.existsSync(script)) die(`engine script missing: ${script}`);
const pass = process.argv.slice(2).filter((a, i, all) => a !== "--engine" && all[i - 1] !== "--engine" && !a.startsWith("--engine="));
const r = spawnSync(process.execPath, [script, ...pass], { stdio: "inherit" });
process.exit(r.status ?? 1);
