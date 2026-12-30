#!/usr/bin/env node
// Environment kit: fills a scene with a believable Philippine setting, so the agent does not hand-place hundreds of objects.
// usage: node tools/env-kit.mjs <project-dir> --biome barrio|bundok [--seed 1] [--stage-radius 5] [--clear "x0,z0,x1,z1;..."] [--keep-lighting]
//   barrio : lowland village. Bright grass with patches, coconut palms, bahay na bato / bahay kubo with green roof,
//            woven wall panels, wooden stairs, potted plants, a few mango-like trees, soft far hills and clouds.
//   bundok : highland. Pine forest with bark and branches, a curving concrete road with poles, a concrete house,
//            rocks, rice terraces, layered green mountains that fade to blue in the distance.
// It writes objects whose ids start with "env_" into projects/<id>/scene.json and REPLACES any earlier env_ objects,
// so you can run it again with another --seed. It never touches your own objects.
// Layout (metres, +Y up): the story happens at the origin ("stage"), the camera usually sits at +z and looks toward -z.
//   Near the camera (z 2 to 14): grass tufts, flowers, small plants, tree trunks with visible bark.
//   Middle (z -4 to -30): houses, trees, road. Far (z -45 to -120): mountains, terraces, clouds.
// The stage (radius --stage-radius around 0,0) and every --clear rectangle stay empty, so your actors have room.
import fs from "node:fs";
import path from "node:path";
import { loadProject, parseArgs, writeJSON, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 14).map((l) => l.slice(3)).join("\n"));
  process.exit(0);
}
const dir = args._[0];
const biome = args.biome;
if (!dir || !["barrio", "bundok"].includes(biome)) die('usage: node tools/env-kit.mjs <project-dir> --biome barrio|bundok [--seed 1] [--stage-radius 5] [--clear "x0,z0,x1,z1;..."] [--keep-lighting]');
const p = loadProject(dir);
const scene = p.sceneSpec;
const seed = Number(args.seed) || 1;
const stageR = args["stage-radius"] !== undefined ? Number(args["stage-radius"]) : 5;

// ---------- helpers
let s32 = seed * 2654435761 >>> 0;
const rnd = () => ((s32 = (s32 + 0x6d2b79f5) >>> 0), ((((s32 ^ (s32 >>> 15)) * (1 | s32)) >>> 0) / 4294967296));
const rr = (a, b) => a + (b - a) * rnd();
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const r3 = (n) => +n.toFixed(3);
const v3 = (a) => a.map(r3);
const hex = (n) => "#" + [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(((A[0] + (B[0] - A[0]) * t) << 16) | ((A[1] + (B[1] - A[1]) * t) << 8) | (A[2] + (B[2] - A[2]) * t)); };
const shade = (c, t) => mix(c, t < 0 ? "#000000" : "#ffffff", Math.abs(t));
const RAD = Math.PI / 180;

const bx = rnd() < 0.5 ? -1 : 1; // which side the road bends to
const objs = [];
const counters = {};
const nid = (kind) => `env_${kind}${(counters[kind] = (counters[kind] || 0) + 1)}`;
const add = (o) => (objs.push(o), o.id);
function group(kind, pos, yaw = 0) {
  const id = nid(kind);
  add({ id, shape: "group", pos: v3(pos), rot: [0, r3(yaw), 0] });
  return id;
}
function part(parent, name, shape, size, pos, color, extra = {}) {
  const o = { id: `${parent}_${name}`, shape, size: v3(size), pos: v3(pos), color, parent, ...extra };
  if (shape === "sphere" || shape === "cone" || shape === "cylinder") o.segments = extra.segments || 7;
  if (extra.rot) o.rot = v3(extra.rot);
  return add(o);
}

// keep-out circles so nothing overlaps: [x, z, r]
const taken = [];
const clearRects = [];
// your own objects (not env_) keep their space too, so grass never grows through them
for (const o of scene.objects || []) if (!String(o.id).startsWith("env_") && o.shape !== "group" && !o.parent && o.pos && Math.hypot(o.pos[0], o.pos[2]) > 2.5) taken.push([o.pos[0], o.pos[2], Math.max(...(o.size || [1, 1, 1]).filter((_, i) => i !== 1)) / 2 + 0.3]);
if (args.clear && args.clear !== true) for (const r of String(args.clear).split(";")) clearRects.push(r.split(",").map(Number));
// sr: radius kept empty around the stage. Props (trees, houses) use --stage-radius; grass and flowers only keep 2.5 m free,
// so the foreground near the camera is not bare.
// Props (r > 0.6) also keep the camera lane (x within 2.5 m of the axis, z 1 to 15) free, so a trunk never fills the first frame.
const blocked = (x, z, r, sr = stageR) =>
  Math.hypot(x, z) < sr + r ||
  (r > 0.6 && Math.abs(x) < 2.5 + r && z > 1 - r && z < 15 + r) ||
  clearRects.some(([x0, z0, x1, z1]) => x > Math.min(x0, x1) - r && x < Math.max(x0, x1) + r && z > Math.min(z0, z1) - r && z < Math.max(z0, z1) + r) ||
  taken.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < r + tr);
function spot(r, xr, zr, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const x = rr(xr[0], xr[1]), z = rr(zr[0], zr[1]);
    if (!blocked(x, z, r)) return (taken.push([x, z, r]), [x, z]);
  }
  return null;
}

const P = {
  barrio: { sky: "#8fd0f2", grass: "#5fae3f", grass2: ["#4f9a35", "#6fbf48", "#79b83f", "#58a03a"], far: "#4f8f55", farFade: "#a9c8dc", ambient: "#bfd4ee", key: "#fff1d0" },
  bundok: { sky: "#7fb8e8", grass: "#5b9a3a", grass2: ["#4c8a32", "#6aa843", "#7aa83a", "#45792f"], far: "#3d7a46", farFade: "#9fbad0", ambient: "#b8cce0", key: "#ffe2b0" },
}[biome];

// ---------- ground with colour patches and grass
{
  add({ id: "env_ground", shape: "box", size: [260, 0.5, 260], pos: [0, -0.25, -60], color: P.grass, below_ground_ok: true, terrain: true });
  const g = group("patches", [0, 0, 0]);
  for (let i = 0; i < 46; i++) {
    const w = rr(4, 14), d = rr(3, 11);
    const top = 0.004 + i * 0.0003; // every patch has its own height, so two patches never share a face (no flicker)
    part(g, `p${i}`, "box", [w, top, d], [rr(-45, 45), top / 2, rr(-95, 16)], pick(P.grass2), { cast_shadow: false });
  }
}
function tuft(x, z, scale) {
  const g = group("tuft", [x, 0, z], rnd() * 360);
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const h = rr(0.25, 0.55) * scale;
    const tilt = rr(8, 22);
    part(g, `b${i}`, "cone", [0.09 * scale, h, 0.09 * scale], [Math.cos(a) * 0.07 * scale, h / 2, Math.sin(a) * 0.07 * scale], pick(["#4f9a35", "#6fbf48", "#8bcf4a", "#3f8a2f"]), {
      segments: 5, cast_shadow: false, rot: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt],
    });
  }
  return g;
}
function groundCover() {
  // dense near the camera, thinner far away
  for (let i = 0; i < 260; i++) {
    const x = rr(-14, 14), z = rr(-2, 14);
    if (!blocked(x, z, 0.45, 2.5)) (taken.push([x, z, 0.45]), tuft(x, z, rr(1.3, 1.9)));
  }
  // a wedge in front of the usual camera (z 2 to 9, narrow to the stage) so the portrait view has grass at the bottom
  for (let i = 0; i < 120; i++) {
    const z = rr(2.5, 9), x = rr(-1, 1) * (0.8 + (10 - z) * 0.3);
    if (!blocked(x, z, 0.45, 2.5)) (taken.push([x, z, 0.45]), tuft(x, z, rr(1.3, 1.9)));
  }
  for (let i = 0; i < 40; i++) {
    const x = rr(-24, 24), z = rr(-22, 0);
    if (!blocked(x, z, 0.5, 2.5)) (taken.push([x, z, 0.5]), tuft(x, z, rr(1.3, 2.2)));
  }
  // small flowers
  for (let i = 0; i < 18; i++) {
    const x = rr(-10, 10), z = rr(0, 12);
    if (blocked(x, z, 0.4, 2.5)) continue;
    taken.push([x, z, 0.4]);
    const g = group("flower", [x, 0, z]);
    part(g, "stem", "cylinder", [0.025, 0.4, 0.025], [0, 0.2, 0], "#3f8a2f", { segments: 5, cast_shadow: false });
    part(g, "bloom", "sphere", [0.14, 0.1, 0.14], [0, 0.42, 0], pick(["#ffd23f", "#ff7aa8", "#ffffff", "#c76bff"]), { segments: 5, cast_shadow: false });
  }
}

// ---------- trees
function pine(x, z, h) {
  const s = h / 9;
  const g = group("pine", [x, 0, z], rnd() * 360);
  const bark = pick(["#6b4630", "#5a3d2b", "#7a5238"]);
  part(g, "trunk", "cylinder", [0.62 * s, h * 0.5, 0.62 * s], [0, h * 0.25, 0], bark, { segments: 7 });
  part(g, "trunk2", "cylinder", [0.4 * s, h * 0.5, 0.4 * s], [0, h * 0.7, 0], shade(bark, 0.05), { segments: 7 });
  for (let i = 0; i < 4; i++) { // dark bark ridges and lighter scales
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const rl = h * rr(0.25, 0.4);
    part(g, `ridge${i}`, "box", [0.09 * s, rl, 0.16 * s], [Math.cos(a) * 0.3 * s, rl / 2 + rr(0.02, 0.3) * h, Math.sin(a) * 0.3 * s], shade(bark, -0.35), { rot: [0, -a / RAD, 0], cast_shadow: false });
  }
  for (let i = 0; i < 6; i++) { // branches with needle tufts
    const y = h * (0.28 + i * 0.07), a = i * 137.5 * RAD, ph = rr(55, 78) * RAD, L = rr(1.6, 2.4) * s;
    part(g, `br${i}`, "cylinder", [0.11 * s, L, 0.11 * s], [(L / 2) * Math.sin(ph) * Math.cos(a), y + (L / 2) * Math.cos(ph), -(L / 2) * Math.sin(ph) * Math.sin(a)], shade(bark, -0.15), {
      segments: 5, rot: [0, a / RAD, -ph / RAD], cast_shadow: false,
    });
    part(g, `nd${i}`, "cone", [1.9 * s, 0.7 * s, 1.9 * s], [L * Math.sin(ph) * Math.cos(a), y + L * Math.cos(ph) - 0.05 * s, -L * Math.sin(ph) * Math.sin(a)], pick(["#2f6b3a", "#3c8048", "#2a5f35"]), { segments: 6, cast_shadow: false });
  }
  for (let k = 0; k < 4; k++) { // top canopy, uneven tiers
    part(g, `tier${k}`, "cone", [(3.1 - k * 0.55) * s, 2.3 * s, (3.1 - k * 0.55) * s], [rr(-0.12, 0.12) * s, h * 0.5 + k * h * 0.14 + 1.0 * s, rr(-0.12, 0.12) * s], k % 2 ? "#3c8048" : "#2f6b3a", { segments: 7, rot: [0, rnd() * 50, 0] });
  }
  return g;
}
function palm(x, z, H) {
  const g = group("palm", [x, 0.07, z], rnd() * 360);
  const n = 5, hs = H / n, lean = rr(4, 9) * RAD;
  let cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const t = lean * (i + 1) * 0.6;
    const r = 0.34 - i * 0.03;
    const mx = cx + (hs / 2) * Math.sin(t), my = cy + (hs / 2) * Math.cos(t);
    part(g, `t${i}`, "cylinder", [r * 2, hs * 1.04, r * 2], [mx, my, 0], i % 2 ? "#a08a6a" : "#8d7857", { segments: 7, rot: [0, 0, -t / RAD] });
    cx += hs * Math.sin(t);
    cy += hs * Math.cos(t);
    if (i < n - 1) part(g, `ring${i}`, "cylinder", [r * 2.35, 0.07, r * 2.35], [cx, cy, 0], "#5d4a31", { segments: 7, cast_shadow: false });
  }
  for (let i = 0; i < 11; i++) { // fronds: dark rib plus broad leaf blade, drooping
    const a = (i / 11) * 360 * RAD + rr(-0.2, 0.2), d = rr(16, 48) * RAD, L = rr(3.8, 5.0);
    const ox = (L / 2) * Math.cos(d) * Math.cos(a), oy = -(L / 2) * Math.sin(d), oz = -(L / 2) * Math.cos(d) * Math.sin(a);
    const rot = [0, a / RAD, -d / RAD];
    part(g, `rib${i}`, "box", [L, 0.06, 0.07], [cx + ox, cy + 0.15 + oy, oz], "#3f6b2b", { rot, cast_shadow: false });
    part(g, `leaf${i}`, "box", [L * 0.96, 0.03, 1.0], [cx + ox, cy + 0.15 + oy + 0.02, oz], pick(["#4f9a35", "#5fae3f", "#3f8a2f"]), { rot });
  }
  for (let i = 0; i < 3; i++) part(g, `nut${i}`, "sphere", [0.3, 0.3, 0.3], [cx + Math.cos(i * 2.1) * 0.25, cy - 0.15, Math.sin(i * 2.1) * 0.25], "#6b8f2f", { segments: 6, cast_shadow: false });
  return g;
}
function broadleaf(x, z, h) {
  const g = group("mango", [x, 0, z], rnd() * 360);
  part(g, "trunk", "cylinder", [0.7, h * 0.5, 0.7], [0, h * 0.25, 0], "#6b4a33", { segments: 7 });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1, ph = 0.6;
    part(g, `br${i}`, "cylinder", [0.25, h * 0.4, 0.25], [Math.sin(ph) * Math.cos(a) * h * 0.2, h * 0.5 + Math.cos(ph) * h * 0.2, -Math.sin(ph) * Math.sin(a) * h * 0.2], "#5a3d2b", { segments: 5, rot: [0, a / RAD, -ph / RAD], cast_shadow: false });
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26, rad = i ? h * 0.28 : 0;
    part(g, `crown${i}`, "sphere", [h * 0.55, h * 0.42, h * 0.55], [Math.cos(a) * rad, h * 0.78 + (i % 2) * 0.4, Math.sin(a) * rad], pick(["#3f8a2f", "#4f9a35", "#357a2a"]), { segments: 7 });
  }
  return g;
}

// ---------- houses
function bahay(x, z, yaw) {
  const w = 5.2, d = 4, fl = 1.1, wh = 2.3;
  const g = group("house", [x, 0, z], yaw);
  const wood = "#7a4a28", weave1 = "#c98d4a", weave2 = "#8e5424", roof = "#2e8b4a";
  for (const px of [-w / 2 + 0.2, 0, w / 2 - 0.2]) for (const pz of [-d / 2 + 0.2, d / 2 - 0.2]) part(g, `post${px > 0 ? "r" : px < 0 ? "l" : "m"}${pz > 0 ? "f" : "b"}`, "cylinder", [0.24, fl, 0.24], [px, fl / 2, pz], wood, { segments: 6 });
  part(g, "floor", "box", [w + 0.3, 0.16, d + 0.3], [0, fl + 0.08, 0], "#8a5a30");
  part(g, "deck", "box", [w + 0.3, 0.12, 1.2], [0, fl + 0.06, d / 2 + 0.75], "#9a6a3a");
  part(g, "wall", "box", [w, wh, d], [0, fl + 0.16 + wh / 2, 0], "#b9783a");
  const y0 = fl + 0.16;
  const faceZ = d / 2 + 0.02;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { // woven diamond panels on the front
    if (Math.abs(-w / 2 + 0.3 + i * 0.55) < 0.62 && j < 3) continue; // door
    part(g, `wv${i}_${j}`, "box", [0.42, 0.42, 0.03], [-w / 2 + 0.3 + i * 0.55, y0 + 0.3 + j * 0.55, faceZ], (i + j) % 2 ? weave1 : weave2, { rot: [0, 0, 45], cast_shadow: false });
  }
  for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) // and on the side wall
    part(g, `sw${i}_${j}`, "box", [0.03, 0.42, 0.42], [w / 2 + 0.02, y0 + 0.3 + j * 0.55, -d / 2 + 0.3 + i * 0.55], (i + j) % 2 ? weave1 : weave2, { rot: [45, 0, 0], cast_shadow: false });
  for (const fx of [-w / 2, -w / 4 - 0.4, w / 4 + 0.4, w / 2]) part(g, `fr${fx.toFixed(1).replace(".", "p").replace("-", "n")}`, "box", [0.14, wh, 0.1], [fx, y0 + wh / 2, faceZ + 0.04], wood, { cast_shadow: false });
  part(g, "rail", "box", [w, 0.1, 0.1], [0, y0 + 1.25, faceZ + 0.05], wood, { cast_shadow: false });
  part(g, "door", "box", [0.95, 1.75, 0.07], [0, y0 + 0.9, faceZ + 0.04], "#5b3920", { cast_shadow: false });
  for (const wx of [-1.7, 1.7]) {
    part(g, `win${wx}`.replace(".", "p").replace("-", "n"), "box", [1.0, 1.0, 0.07], [wx, y0 + 1.35, faceZ + 0.06], "#2f1d12", { cast_shadow: false });
    for (let k = 0; k < 3; k++) part(g, `slat${wx}${k}`.replace(".", "p").replace("-", "n"), "box", [0.07, 0.95, 0.05], [wx - 0.3 + k * 0.3, y0 + 1.35, faceZ + 0.1], "#a9763f", { cast_shadow: false });
  }
  // porch posts and railing
  const pz = d / 2 + 1.25;
  for (const px of [-w / 2 - 0.1, w / 2 + 0.1]) part(g, `pp${px > 0 ? "r" : "l"}`, "cylinder", [0.18, wh + 0.1, 0.18], [px, fl + 0.12 + (wh + 0.1) / 2, pz], wood, { segments: 6 });
  for (const sx of [-1, 1]) part(g, `rl${sx}`.replace("-", "n"), "box", [(w / 2 - 0.9), 0.09, 0.09], [sx * (0.9 + (w / 2 - 0.9) / 2), fl + 0.12 + 0.9, pz], "#8a5a30", { cast_shadow: false });
  // stairs
  for (let k = 0; k < 5; k++) part(g, `st${k}`, "box", [1.2, 0.14, 0.32], [0, fl - 0.1 - k * 0.2, pz + 0.2 + k * 0.32], "#8a5a30");
  for (const sx of [-0.65, 0.65]) part(g, `strg${sx}`.replace("-", "n").replace(".", "p"), "box", [0.06, 0.06, 1.8], [sx, fl + 0.45 - 0.5, pz + 0.95], wood, { rot: [-32, 0, 0], cast_shadow: false });
  // hip roof of corrugated sheets
  const run = w / 2 + 0.55, rise = run, len = Math.hypot(run, rise);
  const eaveY = y0 + wh - 0.1, ridgeY = eaveY + rise, depth = d + 1.8, zc = 0.5;
  for (const sx of [-1, 1]) {
    const cxp = (sx * run) / 2, cyp = eaveY + rise / 2;
    part(g, `roof${sx}`.replace("-", "n"), "box", [len + 0.3, 0.08, depth], [cxp, cyp, zc], roof, { rot: [0, 0, -sx * 45] });
    for (let k = 0; k < 9; k++) part(g, `rib${sx}_${k}`.replace("-", "n"), "box", [len + 0.2, 0.04, 0.06], [cxp + sx * -0.035, cyp + 0.06, zc - depth / 2 + 0.2 + k * ((depth - 0.4) / 8)], shade(roof, -0.3), { rot: [0, 0, -sx * 45], cast_shadow: false });
  }
  part(g, "ridge", "box", [0.28, 0.1, depth + 0.1], [0, ridgeY + 0.04, zc], shade(roof, -0.4), { rot: [0, 0, 45], cast_shadow: false });
  const diag = run * Math.SQRT2;
  part(g, "gable", "box", [diag * 0.98, diag * 0.98, 0.08], [0, eaveY, -d / 2 - 0.3], "#b9783a", { rot: [0, 0, 45] });
  // potted plants along the front
  const pots = [-2.6, -1.9, -1.2, 1.2, 1.9, 2.6];
  pots.forEach((px, i) => {
    const pzz = d / 2 + 2.9 + (i % 2) * 0.4;
    part(g, `pot${i}`, "cylinder", [0.46, 0.4, 0.46], [px, 0.2, pzz], "#b8602f", { segments: 7, cast_shadow: false });
    part(g, `leaf${i}a`, "sphere", [0.6, 0.5, 0.6], [px, 0.62, pzz], pick(["#3f8a2f", "#4f9a35"]), { segments: 6, cast_shadow: false });
    part(g, `leaf${i}b`, "sphere", [0.4, 0.35, 0.4], [px + 0.1, 0.9, pzz], "#5fae3f", { segments: 6, cast_shadow: false });
    if (i % 2 === 0) part(g, `bloom${i}`, "sphere", [0.16, 0.16, 0.16], [px, 1.05, pzz + 0.1], pick(["#c76bff", "#ff7aa8"]), { segments: 5, cast_shadow: false });
  });
  return g;
}
function concreteHouse(x, z, yaw) {
  const g = group("hall", [x, 0, z], yaw);
  const wallC = pick(["#b5b8b0", "#a9b4b8"]);
  part(g, "body", "box", [6.5, 4, 5], [0, 2, 0], wallC);
  part(g, "base", "box", [6.7, 0.5, 5.2], [0, 0.25, 0], shade(wallC, -0.2), { cast_shadow: false });
  for (const sx of [-1, 1]) part(g, `roof${sx}`.replace("-", "n"), "box", [3.7, 0.16, 5.8], [sx * 1.6, 4.45, 0], "#6f7f86", { rot: [0, 0, -sx * 14] });
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    part(g, `w${r}${c}`, "box", [0.8, 0.9, 0.08], [-2 + c * 2, 1.3 + r * 1.7, 2.54], "#2f4b4a", { cast_shadow: false });
    part(g, `wf${r}${c}`, "box", [0.95, 1.05, 0.05], [-2 + c * 2, 1.3 + r * 1.7, 2.51], "#3f8a5a", { cast_shadow: false });
  }
  return g;
}

// ---------- far field: everything shares one parent, so far objects never count as overlapping each other
function farField() {
  const far = group("far", [0, 0, 0]);
  const layers = 4;
  for (let L = 0; L < layers; L++) {
    const t = L / (layers - 1), z = -60 - L * 24;
    const n = 7 + L * 2;
    for (let i = 0; i < n; i++) {
      const w = rr(30, 46) + L * 6, h = rr(11, 19) + L * 3, x = -110 + (i / (n - 1)) * 220 + rr(-8, 8);
      const col = mix(P.far, P.farFade, 0.3 + t * 0.62);
      part(far, `m${L}_${i}`, "cone", [w, h, w], [x, h / 2 - 0.05, z + rr(-6, 6)], shade(col, rr(-0.06, 0.06)), { segments: pick([5, 6, 7]), rot: [0, rnd() * 70, 0], cast_shadow: false });
      part(far, `ms${L}_${i}`, "cone", [w * 0.5, h * 0.62, w * 0.5], [x + rr(-0.25, 0.25) * w, h * 0.31, z + 4], shade(col, 0.1), { segments: 5, rot: [0, rnd() * 70, 0], cast_shadow: false });
    }
  }
  if (biome === "bundok") { // rice terraces on foothills, stepped
    for (let c = 0; c < 3; c++) {
      const cx = -bx * rr(8, 36), cz = rr(-44, -40);
      taken.push([cx, cz, 13]);
      for (let i = 0; i < 6; i++) {
        const r = 11 - i * 1.5;
        part(far, `tr${c}_${i}`, "cylinder", [r * 2.8, 0.55, r * 1.5], [cx + Math.sin(i * 1.7) * 1.2, 0.27 + i * 0.55, cz - i * 0.9], i % 2 ? "#9bc23a" : "#6fa83a", { segments: 9, cast_shadow: false });
      }
    }
  }
  for (let i = 0; i < 9; i++) { // clouds
    const x = rr(-90, 90), y = rr(24, 34), z = rr(-100, -72);
    for (let k = 0; k < 4; k++) part(far, `cl${i}_${k}`, "sphere", [rr(7, 12), rr(3, 5), rr(5, 8)], [x + k * 5 + rr(-2, 2), y + rr(-1, 1), z], "#ffffff", { segments: 6, cast_shadow: false, emissive: 0.5 });
  }
}

// ---------- build the chosen biome
farField();
if (biome === "barrio") {
  let ok = 0;
  for (const [xr, zr] of [[[-6, 6], [-21, -15]], [[9, 20], [-20, -9]]]) {
    const pos = spot(7.5, xr, zr);
    if (pos) (bahay(pos[0], pos[1], rr(-12, 12) + (pos[0] < 0 ? 15 : -15)), ok++);
  }
  if (ok < 1) log("note: no room for a house (stage or --clear too large)");
  for (let i = 0; i < 12; i++) { const q = spot(5.4, [-34, 34], [-34, 4]); if (q) palm(q[0], q[1], rr(7, 11)); }
  for (let i = 0; i < 4; i++) { const q = spot(5.2, [-30, 30], [-30, -2]); if (q) broadleaf(q[0], q[1], rr(6, 8)); }
  } else {
  // curving road: from the camera side up the valley
  const road = group("road", [0, 0, 0]);
  const pts = [];
  // bx (road side) is chosen at the top
  for (let i = 0; i <= 28; i++) {
    const t = i / 28, z = 16 - t * 46;
    pts.push([bx * (7 + Math.sin(t * 5) * 3 + t * 6), z]);
  }
  pts.forEach(([x, z], i) => {
    if (i === pts.length - 1) return;
    const [x2, z2] = pts[i + 1];
    const L = Math.hypot(x2 - x, z2 - z), yaw = Math.atan2(-(z2 - z), x2 - x) / RAD;
    part(road, `s${i}`, "box", [L + 0.15, 0.04, 4.4], [(x + x2) / 2, 0.02, (z + z2) / 2], i % 2 ? "#a8a39a" : "#b0aba1", { rot: [0, yaw, 0], cast_shadow: false });
    part(road, `e${i}`, "box", [L + 0.15, 0.03, 5.6], [(x + x2) / 2, 0.015, (z + z2) / 2], "#8a6a48", { rot: [0, yaw, 0], cast_shadow: false });
    taken.push([x, z, 3.6]);
  });
  for (let i = 2; i < pts.length; i += 6) { // electric poles
    const [x, z] = pts[i];
    const g = group("pole", [x - bx * 3.2, 0, z]);
    part(g, "mast", "cylinder", [0.2, 7.5, 0.2], [0, 3.75, 0], "#6b5238", { segments: 6 });
    part(g, "arm", "box", [0.12, 0.12, 1.8], [0, 7.2, 0], "#6b5238", { cast_shadow: false });
    taken.push([x - bx * 3.2, z, 0.8]);
  }
  const rocks = [];
  for (let i = 0; i < 9; i++) { // rocks along the bank
    const [px, pz] = pts[Math.floor(rr(1, pts.length - 2))];
    const x = px + bx * rr(2.8, 3.8) * -1, z = pz + rr(-1, 1);
    if (rocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 2.2) || taken.some(([tx, tz, tr]) => tr < 1 && Math.hypot(tx - x, tz - z) < tr + 1.2)) continue;
    rocks.push([x, z]);
    taken.push([x, z, 1.2]);
    const g = group("rock", [x, 0, z]);
    const rh = rr(0.5, 0.9);
    part(g, "a", "sphere", [rr(0.7, 1.4), rh, rr(0.7, 1.3)], [0, rh * 0.47, 0], pick(["#d9d2c3", "#c8c0b0", "#bfb8a8"]), { segments: 5, rot: [0, rnd() * 90, 0] });
  }
  const h = spot(6, bx > 0 ? [-24, -12] : [12, 24], [-24, -10]);
  if (h) concreteHouse(h[0], h[1], rr(-20, 20));
  for (let i = 0; i < 26; i++) { const q = spot(4.2, [-34, 34], [-34, 4]); if (q) pine(q[0], q[1], rr(8, 13)); }
  for (let i = 0; i < 4; i++) { const q = spot(4.2, [-16, 16], [4, 12]); if (q) pine(q[0], q[1], rr(9, 12)); } // near the camera: bark and branches are close up
}
groundCover();

// ---------- write
const keep = (scene.objects || []).filter((o) => !String(o.id).startsWith("env_"));
if (keep.some((o) => !String(o.id).startsWith("env_") && o.shape !== "group" && o.id === "ground")) log("note: your own object 'ground' exists as well as env_ground; delete one of them");
scene.objects = [...objs, ...keep];
scene.background = P.sky;
if (!args["keep-lighting"]) { // sky colour, ambient and sun of the biome (pass --keep-lighting to keep your own)
  scene.ambient = { color: P.ambient, energy: 0.85 };
  scene.lights = [{ type: "directional", color: P.key, energy: 1.25, rot: [-48, 28, 0] }];
}
writeJSON(path.join(p.dir, "scene.json"), scene);
log(`PASS  env-kit: ${objs.length} environment objects (${biome}, seed ${seed}) written to ${path.join(path.basename(p.dir), "scene.json")}. Next: npm run spec, npm run gate, then render stills.`);
