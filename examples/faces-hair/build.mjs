// Anime hair comparison for tools/face-kit.mjs --hair-style (see docs/faces.md).
// usage: node examples/faces-hair/build.mjs [out-dir]   (default projects/faces-hair; examples/faces-hair holds the result)
// Shot "looks" (0-1 s): the five anime looks with their default hair, front (neutral) and turned 30 degrees (happy).
// Shot "turn" (1-2 s): turned -30 degrees (neutral) and front (surprised).
// Shots "styles", "styles2" (2-4 s): anime-soft in every --hair-style, front and turned 35 degrees; then three styles under hats.
// Shot "hats" (4-5 s): long + salakot, ponytail + straw, bun + cap, front and turned.
// Shots "c0".."c4" (5-10 s, 1 s each): a close-up of each look, turned 20 degrees.
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const P = path.resolve(process.argv[2] || path.join(ROOT, "projects/faces-hair"));
fs.mkdirSync(P, { recursive: true });
const LOOKS = ["anime-soft", "anime-sparkle", "anime-sharp", "chibi", "anime-calm"];
const STYLES = ["long", "bob", "short", "spiky", "ponytail", "twintails", "bun"];
const HATS = ["salakot", "straw", "cap"];
const SKIN = "#b07848", HAIR = "#1a1410", HEAD = [0.86, 0.98, 0.86];
const shots = ["looks", "turn", "styles", "styles2", "hats"].map((id, i) => ({ id, start: i, end: i + 1, narration: "" }));
LOOKS.forEach((l, i) => shots.push({ id: `c${i}`, start: 5 + i, end: 6 + i, narration: "" }));
const video = { id: "faces-hair", title: "Anime hair", language: "tl", format: { width: 1080, height: 1920, fps: 30 }, duration: 10,
  voice: { voice_id: "", model_id: "eleven_multilingual_v2", stability: 0.5, similarity_boost: 0.75 }, shots };
const objs = [{ id: "floor", shape: "box", size: [200, 0.2, 40], pos: [60, 0.1, 0], color: "#2a3448", terrain: true }];
const labels = [], runs = [], keys = [];
const head = (id, x, y, yaw) => objs.push({ id, shape: "sphere", size: HEAD, pos: [x, y, 0], rot: [0, yaw, 0], color: SKIN, segments: 10 });
const cam = (t, x, y, d) => keys.push({ t, pos: [x, y, d], look: [x, y, 0], cut: t > 0 }, { t: t + 0.99, pos: [x, y, d - 0.05], look: [x, y, 0] });
// looks (x = 0): a row per look, front (neutral) and turned 30 degrees (happy); turn (x = 20): turned -30 (neutral) and front (surprised)
const ROW = 1.85, top = (n) => 1.6 + (n - 1) * ROW;
LOOKS.forEach((l, i) => { const y = top(5) - i * ROW;
  head(`f${i}`, -1, y, 0); runs.push([`f${i}`, l, "neutral"]); labels.push({ t0: 0, t1: 1, text: l, anchor: `f${i}`, offset: [1, 0.66, 0] });
  head(`r${i}`, 1, y, 30); runs.push([`r${i}`, l, "happy"]);
  head(`t${i}`, 19, y, -30); runs.push([`t${i}`, l, "neutral"]); labels.push({ t0: 1, t1: 2, text: l, anchor: `t${i}`, offset: [1, 0.66, 0] });
  head(`u${i}`, 21, y, 0); runs.push([`u${i}`, l, "surprised"]); });
cam(0, 0, top(5) / 2 + 1.5, 15); cam(1, 20, top(5) / 2 + 1.5, 15);
// styles (x = 40, then 60): anime-soft in every hair style, front and turned 30 degrees
STYLES.forEach((s, i) => { const x = i < 4 ? 40 : 60, y = top(4) - (i % 4) * ROW;
  head(`s${i}`, x - 1, y, 0); runs.push([`s${i}`, "anime-soft", "neutral", s]); labels.push({ t0: i < 4 ? 2 : 3, t1: i < 4 ? 3 : 4, text: s, anchor: `s${i}`, offset: [1, 0.66, 0] });
  head(`q${i}`, x + 1, y, 35); runs.push([`q${i}`, "anime-soft", "neutral", s]); });
cam(2, 40, top(4) / 2 + 1.45, 13);
cam(3, 60, top(4) / 2 + 1.45, 13);
// hats (x = 80): long + salakot, ponytail + straw, bun + cap, front and turned 35 degrees
[["long", "salakot"], ["ponytail", "straw"], ["bun", "cap"]].forEach(([s, h], k) => { const y = top(3) + 0.4 - k * 2.2;
  for (const [j, yaw] of [[0, 0], [1, 35]]) { head(`h${k}${j}`, 79 + j * 2.1, y, yaw); runs.push([`h${k}${j}`, "anime-soft", "neutral", s, h]); }
  labels.push({ t0: 4, t1: 5, text: `${s} + ${h}`, anchor: `h${k}0`, offset: [1.05, 0.95, 0] }); });
cam(4, 80, top(3) / 2 + 1.3, 13.6);
// close-ups (x = 100 + 6 i) on a torso
LOOKS.forEach((l, i) => { const x = 100 + i * 6; head(`c${i}`, x, 1.9, 20);
  objs.push({ id: `cb${i}`, shape: "cylinder", size: [0.9, 1.3, 0.6], pos: [x, 0.65, 0], color: "#d0506a", segments: 9 });
  labels.push({ t0: 5 + i, t1: 6 + i, text: l, anchor: `c${i}`, offset: [0, 0.95, 0] });
  runs.push([`c${i}`, l, "neutral", null, null, `cb${i}`]); cam(5 + i, x, 1.85, 2.9); });
const scene = { background: "#1c2436", ambient: { color: "#c8cfe0", energy: 0.8 },
  lights: [{ type: "directional", color: "#fff1dc", energy: 1.2, rot: [-28, 22, 0] }],
  objects: objs, tracks: [], camera: { fov: 40, keys }, labels };
fs.writeFileSync(path.join(P, "video.json"), JSON.stringify(video, null, 2));
fs.writeFileSync(path.join(P, "scene.json"), JSON.stringify(scene, null, 2));
const kit = (a) => console.log(execFileSync(process.execPath, [path.join(ROOT, "tools/face-kit.mjs"), P, ...a]).toString().trim());
for (const [h, l, e, hs, hat, touch] of runs) kit(["--parent", h, "--name", h, "--style", "woman", "--skin", SKIN, "--hair", HAIR, "--look", l, "--emotion", e, "--no-blink",
  ...(hs ? ["--hair-style", hs] : []), ...(hat ? ["--hat", hat] : []), ...(touch ? ["--touch", touch] : [])]);
