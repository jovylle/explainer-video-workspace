// Face demo: builds the base heads, then runs tools/face-kit.mjs on each (see docs/faces.md).
// usage: node examples/faces/build.mjs [out-dir]   (default projects/faces-demo; examples/faces holds the result)
// Shot "sheet" (0-4 s): ten heads, one per emotion. Shot "close" (4-8 s): Maria through neutral, laughing, sad, surprised.
// Shot "trio" (8-12 s): Lola (elder, proud), Totoy (child, cap, happy, talking), Mang Ben (man, salakot, thinking).
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const P = path.resolve(process.argv[2] || path.join(ROOT, "projects/faces-demo"));
fs.mkdirSync(P, { recursive: true });
const E = ["neutral","happy","laughing","surprised","sad","angry","thinking","embarrassed","sleepy","proud"];
const skins = ["#c68a5a","#8a5634","#b07848","#a86c40","#6e4228","#d09a6a","#9a6038","#c08050","#7a4a2c","#b88458"];
const video = { id: "faces-demo", title: "Faces", language: "tl", format: { width: 1080, height: 1920, fps: 30 }, duration: 12,
  voice: { voice_id: "", model_id: "eleven_multilingual_v2", stability: 0.5, similarity_boost: 0.75 },
  shots: [ { id: "sheet", start: 0, end: 4, narration: "" }, { id: "close", start: 4, end: 8, narration: "" },
           { id: "trio", start: 8, end: 12, narration: "Ito si Lola, si Totoy at si Mang Ben." } ] };
const objs = [{ id: "floor", shape: "box", size: [80, 0.2, 40], pos: [20, 0.1, 0], color: "#2a3448", terrain: true }];
const labels = []; const runs = [];
E.forEach((e, i) => { const c = i % 2, r = Math.floor(i / 2);
  const x = (c - 0.5) * 1.5, y = 7.2 - r * 1.45;
  objs.push({ id: `h${i}`, shape: "sphere", size: [0.86, 0.98, 0.86], pos: [x, y, 0], color: skins[i], segments: 10 });
  labels.push({ t0: 0, t1: 4, text: e, anchor: `h${i}`, offset: [0, -0.68, 0] });
  runs.push([`h${i}`, `s${i}`, i % 4 === 1 ? "woman" : i % 4 === 3 ? "child" : "man", skins[i], `--emotion`, e]); });
// close-up head
objs.push({ id: "mhead", shape: "sphere", size: [0.86, 0.98, 0.86], pos: [20, 1.9, 0], color: "#b07848", segments: 10 },
          { id: "mbody", shape: "cylinder", size: [0.9, 1.3, 0.6], pos: [20, 0.65, 0], color: "#d0506a", segments: 9 });
// trio
const trio = [["lola", -1.25, 1.85, "#a86c40", "elder", "#b9b3ab", "none", 0.86, "#6a7fb0"], ["totoy", 0, 1.45, "#8a5634", "child", "#1a1410", "cap", 0.8, "#e0b040"], ["ben", 1.3, 1.95, "#7a4a2c", "man", "#1a1410", "salakot", 0.86, "#e8e4d8"]];
for (const [n, dx, hy, sk, st, hc, hat, hw, shirt] of trio) {
  objs.push({ id: `${n}_head`, shape: "sphere", size: [hw, hw * 1.12, hw], pos: [40 + dx, hy, 0], color: sk, segments: 10 },
            { id: `${n}_body`, shape: "cylinder", size: [hw * 1.05, hy - hw * 0.56, hw * 0.7], pos: [40 + dx, (hy - hw * 0.56) / 2, 0], color: shirt, segments: 9 }); }
const scene = { background: "#1c2436", ambient: { color: "#c8cfe0", energy: 0.75 },
  lights: [{ type: "directional", color: "#fff1dc", energy: 1.25, rot: [-30, 25, 0] }],
  objects: objs, tracks: [],
  camera: { fov: 40, keys: [ { t: 0, pos: [0, 4.75, 11.7], look: [0, 4.75, 0] }, { t: 3.99, pos: [0, 4.75, 11.6], look: [0, 4.75, 0] },
    { t: 4, pos: [20, 2.05, 3.2], look: [20, 1.85, 0], cut: true }, { t: 7.99, pos: [20, 2.05, 3.1], look: [20, 1.85, 0] },
    { t: 8, pos: [40, 2.2, 10.6], look: [40, 1.7, 0], cut: true }, { t: 12, pos: [40, 2.2, 10.3], look: [40, 1.7, 0] } ] },
  labels };
fs.writeFileSync(path.join(P, "video.json"), JSON.stringify(video, null, 2));
fs.writeFileSync(path.join(P, "scene.json"), JSON.stringify(scene, null, 2));
const kit = (a) => console.log(execFileSync(process.execPath, [path.join(ROOT, "tools/face-kit.mjs"), P, ...a]).toString().trim());
for (const [h, n, st, sk, f, e] of runs) kit(["--parent", h, "--name", n, "--style", st, "--skin", sk, f, e, "--no-blink"]);
kit(["--parent", "mhead", "--name", "maria", "--style", "woman", "--skin", "#b07848", "--timeline", "0:neutral,4:neutral,5:laughing,6:sad,7:surprised", "--no-blink", "--touch", "mbody"]);
kit(["--parent", "lola_head", "--name", "lola", "--style", "elder", "--skin", "#a86c40", "--hair", "#b9b3ab", "--emotion", "proud", "--touch", "lola_body"]);
kit(["--parent", "totoy_head", "--name", "totoy", "--style", "child", "--skin", "#8a5634", "--hat", "cap", "--emotion", "happy", "--talk", "trio", "--touch", "totoy_body"]);
kit(["--parent", "ben_head", "--name", "ben", "--style", "man", "--skin", "#7a4a2c", "--hat", "salakot", "--emotion", "thinking", "--touch", "ben_body"]);
