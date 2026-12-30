// Anime look comparison: one character (same head, skin and hair) in every --look of tools/face-kit.mjs (see docs/faces.md).
// usage: node examples/faces-anime/build.mjs [out-dir]   (default projects/faces-anime; examples/faces-anime holds the result)
// Shot "looks" (0-2 s): classic and the five anime looks, neutral. Shot "moods" (2-4 s): each anime look happy, angry, surprised, sad.
// Shots "c0".."c5" (4-10 s, 1 s each): a close-up of each look (neutral, with a blink-free talk-free face).
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const P = path.resolve(process.argv[2] || path.join(ROOT, "projects/faces-anime"));
fs.mkdirSync(P, { recursive: true });
const LOOKS = ["classic", "anime-soft", "anime-sparkle", "anime-sharp", "chibi", "anime-calm"];
const MOODS = ["happy", "angry", "surprised", "sad"];
const SKIN = "#b07848", HAIR = "#1a1410", HEAD = [0.86, 0.98, 0.86];
const shots = [{ id: "looks", start: 0, end: 2, narration: "" }, { id: "moods", start: 2, end: 4, narration: "" }];
LOOKS.forEach((l, i) => shots.push({ id: `c${i}`, start: 4 + i, end: 5 + i, narration: "" }));
const video = { id: "faces-anime", title: "Anime looks", language: "tl", format: { width: 1080, height: 1920, fps: 30 }, duration: 10,
  voice: { voice_id: "", model_id: "eleven_multilingual_v2", stability: 0.5, similarity_boost: 0.75 }, shots };
const objs = [{ id: "floor", shape: "box", size: [120, 0.2, 40], pos: [40, 0.1, 0], color: "#2a3448", terrain: true }];
const labels = [], runs = [];
const head = (id, x, y) => objs.push({ id, shape: "sphere", size: HEAD, pos: [x, y, 0], color: SKIN, segments: 10 });
// shot looks: 2 columns x 3 rows
LOOKS.forEach((l, i) => { const x = (i % 2 - 0.5) * 1.9, y = 6.9 - Math.floor(i / 2) * 2.0;
  head(`a${i}`, x, y); labels.push({ t0: 0, t1: 2, text: l, anchor: `a${i}`, offset: [0, -0.7, 0] }); runs.push([`a${i}`, `a${i}`, l, "neutral"]); });
// shot moods: 5 rows (anime looks) x 4 columns (moods), at x = 20
LOOKS.slice(1).forEach((l, r) => MOODS.forEach((m, c) => { const hid = `b${r}${c}`, x = 20 + (c - 1.5) * 1.5, y = 8.6 - r * 1.8;
  head(hid, x, y); runs.push([hid, hid, l, m]);
  if (c === 0) labels.push({ t0: 2, t1: 4, text: l, anchor: hid, offset: [0.75, 0.66, 0] });
  if (r === 4) labels.push({ t0: 2, t1: 4, text: m, anchor: hid, offset: [0, -0.68, 0] }); }));
// close-ups at x = 40 + 6 i
LOOKS.forEach((l, i) => { const x = 40 + i * 6; head(`c${i}`, x, 1.9);
  objs.push({ id: `cb${i}`, shape: "cylinder", size: [0.9, 1.3, 0.6], pos: [x, 0.65, 0], color: "#d0506a", segments: 9 });
  labels.push({ t0: 4 + i, t1: 5 + i, text: l, anchor: `c${i}`, offset: [0, 0.78, 0] });
  runs.push([`c${i}`, `c${i}`, l, "neutral", `cb${i}`]); });
const keys = [{ t: 0, pos: [0, 5.3, 10.6], look: [0, 5.3, 0] }, { t: 1.99, pos: [0, 5.3, 10.5], look: [0, 5.3, 0] },
  { t: 2, pos: [20, 5.6, 15.6], look: [20, 5.6, 0], cut: true }, { t: 3.99, pos: [20, 5.6, 15.5], look: [20, 5.6, 0] }];
LOOKS.forEach((l, i) => keys.push({ t: 4 + i, pos: [40 + i * 6, 2.0, 2.35], look: [40 + i * 6, 2.0, 0], cut: true }, { t: 4.99 + i, pos: [40 + i * 6, 2.0, 2.32], look: [40 + i * 6, 2.0, 0] }));
const scene = { background: "#1c2436", ambient: { color: "#c8cfe0", energy: 0.8 },
  lights: [{ type: "directional", color: "#fff1dc", energy: 1.2, rot: [-28, 22, 0] }],
  objects: objs, tracks: [], camera: { fov: 40, keys }, labels };
fs.writeFileSync(path.join(P, "video.json"), JSON.stringify(video, null, 2));
fs.writeFileSync(path.join(P, "scene.json"), JSON.stringify(scene, null, 2));
const kit = (a) => console.log(execFileSync(process.execPath, [path.join(ROOT, "tools/face-kit.mjs"), P, ...a]).toString().trim());
for (const [h, n, l, e, touch] of runs) kit(["--parent", h, "--name", n, "--style", "woman", "--skin", SKIN, "--hair", HAIR, "--look", l, "--emotion", e, "--no-blink", ...(touch ? ["--touch", touch] : [])]);
