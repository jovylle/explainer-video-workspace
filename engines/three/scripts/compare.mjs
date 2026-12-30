#!/usr/bin/env node
// Compare mean RGB of still patches between the Godot reference and the Three.js renderer.
// Usage: node engines/three/scripts/compare.mjs [--project <dir>]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
let projectDir = path.resolve(ENGINE_DIR, '..', '..', 'projects', 'ulan');
const pi = args.indexOf('--project');
if (pi >= 0) projectDir = path.resolve(process.cwd(), args[pi + 1]);
const stillsDir = path.join(projectDir, 'out', 'stills');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const TIMES = [2, 5, 9, 13, 17, 20];
const PATCHES = [
  { name: 'whole', w: 1080, h: 1920, cx: 540, cy: 960 },
  { name: 'sea', w: 200, h: 200, cx: 540, cy: 1500 },
  { name: 'cloud', w: 150, h: 150, cx: 380, cy: 700, only: 17 }
];

function meanRGB(file, p) {
  const x = Math.round(p.cx - p.w / 2);
  const y = Math.round(p.cy - p.h / 2);
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', `crop=${p.w}:${p.h}:${x}:${y},scale=1:1:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 });
  if (r.status !== 0 || !r.stdout || r.stdout.length < 3) {
    throw new Error(`ffmpeg failed for ${file}: ${r.stderr ? r.stderr.toString() : ''}`);
  }
  return [r.stdout[0], r.stdout[1], r.stdout[2]];
}
const fmt = (v) => String(v).padStart(3, ' ');

const rows = [];
let within = 0;
let total = 0;
for (const t of TIMES) {
  const files = { godot: path.join(stillsDir, `s_${t}.png`), three: path.join(stillsDir, `s_${t}_three.png`) };
  for (const p of PATCHES) {
    if (p.only !== undefined && p.only !== t) continue;
    for (const eng of ['godot', 'three']) {
      if (!fs.existsSync(files[eng])) {
        console.warn(`missing: ${files[eng]}`);
        continue;
      }
      rows.push({ eng, t, patch: p.name, rgb: meanRGB(files[eng], p) });
    }
  }
  for (const p of PATCHES) {
    if (p.only !== undefined && p.only !== t) continue;
    const g = rows.find((r) => r.eng === 'godot' && r.t === t && r.patch === p.name);
    const h = rows.find((r) => r.eng === 'three' && r.t === t && r.patch === p.name);
    if (!g || !h) continue;
    total++;
    const ok = g.rgb.every((gv, i) => (gv < 8 ? Math.abs(h.rgb[i] - gv) <= 8 : Math.abs(h.rgb[i] - gv) <= gv * 0.12));
    if (ok) within++;
    g.ok = ok;
    h.ok = ok;
  }
}
console.log('engine  still  patch   R   G   B   within12%');
for (const r of rows) {
  console.log(`${r.eng.padEnd(7)} ${String(r.t).padStart(5)}  ${r.patch.padEnd(6)} ${r.rgb.map(fmt).join(' ')}  ${r.ok === undefined ? '' : r.ok ? 'yes' : 'no'}`);
}
console.log(`patches within 12%: ${within}/${total}`);
