#!/usr/bin/env node
// Face kit: gives a head object a readable faceted face (eyes, lids, brows, nose, mouth, ears, cheeks, hair, hat)
// and animates its emotion, blinking and talking with ordinary scene.json tracks (pos, rot, scale, color).
// usage: node tools/face-kit.mjs <project-dir> --parent <head-id> --name <name> [--style man|woman|child|elder]
//          [--skin "#c68a5a"] [--hair "#1a1410"] [--hat none|salakot|straw|cap] [--emotion neutral]
//          [--timeline "0:neutral,4.2:laughing"] [--talk all|none|<shot-id>,<shot-id>] [--seed 1] [--no-blink]
//          [--touch id1,id2] [--remove] [--look classic|anime-soft|anime-sparkle|anime-sharp|chibi|anime-calm]
//          [--hair-style long|bob|short|spiky|ponytail|twintails|bun] (anime looks only; default by --style)
// The face points along the head's local +Z. To turn a character, rotate the head (or its parent group), never the parts.
// The head should be a sphere (or box) whose `size` is its real size; parts are sized from it. Head width 0.5 to 1 m is typical.
// Emotions: neutral happy laughing surprised sad angry thinking embarrassed sleepy proud.
// Timeline: --timeline, or projects/<id>/faces.json  { "<name>": [ {"t":0,"emotion":"neutral"}, {"t":4.2,"emotion":"laughing"} ] }.
//   Each change blends over 0.2 s. --talk opens the mouth during the narration of those shots (from video.json).
// It writes objects with ids face_<name>_* (children of the head) and their tracks, replacing an earlier run for <name>.
// --touch lists your own objects the face may touch (a torso, a collar): added as overlap_ok on hair and hat parts.
import fs from "node:fs";
import path from "node:path";
import { loadProject, parseArgs, writeJSON, readJSON, die, log } from "./lib/common.mjs";

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 15).map((l) => l.slice(3)).join("\n"));
  process.exit(0);
}
const EMOTIONS = ["neutral", "happy", "laughing", "surprised", "sad", "angry", "thinking", "embarrassed", "sleepy", "proud"];
const STYLES = ["man", "woman", "child", "elder"];
const HATS = ["none", "salakot", "straw", "cap"];
const dir = args._[0];
const name = args.name;
if (!dir || !args.parent || !name) die("usage: node tools/face-kit.mjs <project-dir> --parent <head-id> --name <name> [--style man|woman|child|elder] [--skin #hex] [--hair #hex] [--hat none|salakot|straw|cap] [--emotion e | --timeline \"0:neutral,3:happy\"] [--talk all|none|shot,shot]");
if (!/^[a-z0-9][a-z0-9_]*$/.test(name)) die("--name must be lowercase letters, digits and _");
const style = args.style || "man";
if (!STYLES.includes(style)) die(`--style must be one of ${STYLES.join(", ")}`);
const hat = args.hat || "none";
if (!HATS.includes(hat)) die(`--hat must be one of ${HATS.join(", ")}`);
const LOOKS = ["classic", "anime-soft", "anime-sparkle", "anime-sharp", "chibi", "anime-calm"];
const look = args.look || "classic";
if (!LOOKS.includes(look)) die(`--look must be one of ${LOOKS.join(", ")}`);
const HAIR_STYLES = ["long", "bob", "short", "spiky", "ponytail", "twintails", "bun"];
const hairStyle = args["hair-style"] || { woman: "long", man: look === "anime-sharp" ? "spiky" : "short", child: "bob", elder: "bun" }[style];
if (!HAIR_STYLES.includes(hairStyle)) die(`--hair-style must be one of ${HAIR_STYLES.join(", ")}`);
if (args["hair-style"] && look === "classic") die("--hair-style needs an anime --look (classic keeps its own hair)");
const HEX = /^#[0-9a-fA-F]{6}$/;
const skin = args.skin || "#b97a4f";
const hairC = args.hair || (style === "elder" ? "#b9b3ab" : "#1a1410");
if (!HEX.test(skin) || !HEX.test(hairC)) die("--skin and --hair must be #RRGGBB");

const p = loadProject(dir);
const scene = p.sceneSpec;
const video = p.videoSpec;
const prefix = `face_${name}_`;
scene.objects = (scene.objects || []).filter((o) => !o.id.startsWith(prefix));
scene.tracks = (scene.tracks || []).filter((t) => !String(t.target).startsWith(prefix));
if (args.remove) {
  writeJSON(path.join(p.dir, "scene.json"), scene);
  log(`PASS  face-kit: removed face ${name}`);
  process.exit(0);
}
const head = scene.objects.find((o) => o.id === args.parent);
if (!head) die(`head object ${args.parent} not found in scene.json`);
if (!["sphere", "box"].includes(head.shape)) die(`head ${args.parent} must be a sphere or box (is ${head.shape})`);
const touch = args.touch && args.touch !== true ? String(args.touch).split(",").filter(Boolean) : [];
for (const t of touch) if (!scene.objects.some((o) => o.id === t)) die(`--touch object ${t} not found`);

// ---------- helpers
let s32 = (Number(args.seed) || 1) * 2654435761 >>> 0;
for (const ch of name) s32 = (s32 ^ ch.charCodeAt(0)) * 16777619 >>> 0; // each name blinks differently
const rnd = () => ((s32 = (s32 + 0x6d2b79f5) >>> 0), ((((s32 ^ (s32 >>> 15)) * (1 | s32)) >>> 0) / 4294967296));
const rr = (a, b) => a + (b - a) * rnd();
const r4 = (n) => +(+n).toFixed(4);
const v3 = (a) => a.map(r4);
const hex = (c) => "#" + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((x, i) => x + (B[i] - x) * t)); };
const shade = (c, t) => mix(c, t < 0 ? "#000000" : "#ffffff", Math.abs(t));
const lerp = (a, b, u) => a + (b - a) * u;
const DEG = 180 / Math.PI;

// ---------- head geometry (local space of the head; face on +Z)
const [HW, HH, HD] = head.size || [1, 1, 1];
const rx = HW / 2, ry = HH / 2, rz = HD / 2;
const W = HW; // all part sizes are fractions of the head width
// front surface z at (x, y), and the yaw that makes a part follow the curve
const surf = (x, y) => head.shape === "box" ? rz : rz * Math.sqrt(Math.max(0.05, 1 - (x / rx) ** 2 - (y / ry) ** 2));
const yawAt = (x, y) => head.shape === "box" ? 0 : Math.asin(Math.max(-0.9, Math.min(0.9, x / rx))) * DEG * 0.8;
const pitchAt = (x, y) => head.shape === "box" ? 0 : -Math.asin(Math.max(-0.9, Math.min(0.9, y / ry))) * DEG * 0.6;

const S = {
  man: { eye: 1.0, brow: 0.058, browLen: 0.2, nose: 1.1, mouthW: 1.0, eyeY: 0.0 },
  woman: { eye: 1.04, brow: 0.042, browLen: 0.18, nose: 0.9, mouthW: 0.92, eyeY: 0.0, lips: true },
  child: { eye: 1.2, brow: 0.042, browLen: 0.16, nose: 0.7, mouthW: 0.85, eyeY: -0.05 },
  elder: { eye: 0.92, brow: 0.05, browLen: 0.19, nose: 1.15, mouthW: 0.95, eyeY: 0.02, wrinkles: true },
}[style];
const browC = style === "elder" ? shade(hairC, -0.15) : shade(hairC, 0.02);
// ---------- anime looks (--look). classic = null keeps the original face exactly.
// Sizes are fractions of the head width W. Eyes are flat stacked discs: sclera, iris, lower iris tint, pupil, highlights,
// with a dark upper lash line that rides on the lid edge (it follows blinks). his: [x, y, d] in iris half-sizes / iris widths.
const A = {
  "anime-soft": { eyeX: 0.185, eyeY: -0.03, sw: 0.19, sh: 0.25, sd: 0.05, irisW: 0.8, irisH: 0.86, irisC: "#3a2216", irisLo: "#7a4a2a", pupil: [0.4, 0.46],
    his: [[-0.32, 0.4, 0.36], [0.36, -0.42, 0.16]], lash: 0.032, wing: 0.25, lashTilt: 4, browT: 0.02, browLen: 0.13, browGap: 0.05, browTilt: 0,
    nose: "dot", mouth: 0.78, lip: 0.016, blush: 0.32, cheek: [0.15, 0.07], hair: "swept" },
  "anime-sparkle": { eyeX: 0.195, eyeY: -0.04, sw: 0.22, sh: 0.3, sd: 0.05, irisW: 0.82, irisH: 0.86, irisC: "#4a2a5a", irisLo: "#b46ac0", irisMid: "#7a3e8a", pupil: [0.36, 0.42],
    his: [[-0.34, 0.42, 0.4], [0.38, -0.36, 0.2], [-0.05, -0.55, 0.11], [0.42, 0.5, 0.1]], lash: 0.04, wing: 0.5, lashTilt: 8, lower: true, browT: 0.018, browLen: 0.13, browGap: 0.06, browTilt: 0,
    nose: "dot", mouth: 0.74, lip: 0.015, blush: 0.25, cheek: [0.14, 0.06], stripes: true, hair: "bangs-long" },
  "anime-sharp": { eyeX: 0.19, eyeY: 0.0, sw: 0.2, sh: 0.135, sd: 0.045, irisW: 0.5, irisH: 0.92, irisC: "#3a2010", pupil: [0.5, 0.55], seg: 8,
    his: [[-0.35, 0.4, 0.34]], lash: 0.04, wing: 0.35, lashTilt: 12, browT: 0.045, browLen: 0.21, browGap: 0.045, browTilt: -12,
    nose: "line", mouth: 0.74, lip: 0.02, blush: 0, cheek: [0.12, 0.06], chin: true, hair: "spikes" },
  "chibi": { eyeX: 0.22, eyeY: -0.12, sw: 0.27, sh: 0.3, sd: 0.05, irisW: 0.82, irisH: 0.86, irisC: "#2a1810", irisLo: "#6a4026", pupil: [0.4, 0.44],
    his: [[-0.3, 0.38, 0.42], [0.36, -0.4, 0.2]], lash: 0.026, wing: 0.15, lashTilt: 2, browT: 0.02, browLen: 0.09, browGap: 0.07, browTilt: 0,
    nose: "none", mouth: 0.62, lip: 0.016, mouthY: -0.34, blush: 0.55, cheek: [0.17, 0.09], hair: "puff" },
  "anime-calm": { eyeX: 0.18, eyeY: -0.02, sw: 0.16, sh: 0.2, sd: 0.045, irisW: 0.78, irisH: 0.86, irisC: "#1c120c", pupil: [0.4, 0.44], pupilC: "#1c120c",
    his: [[-0.3, 0.36, 0.3]], lash: 0.022, wing: 0.1, lashTilt: 2, browT: 0.02, browLen: 0.12, browGap: 0.06, browTilt: 4, curve: 0.3,
    nose: "dot", mouth: 0.72, lip: 0.016, blush: 0.18, cheek: [0.13, 0.06], hair: "fringe" },
}[look] || null; // null = classic
const lidC = A ? shade(skin, -0.04) : shade(skin, -0.14);
const lipC = A ? mix(shade(skin, -0.62), "#6a2424", style === "woman" ? 0.7 : 0.35) : style === "woman" ? "#9a3c3c" : mix(shade(skin, -0.55), "#5a1e1e", 0.5);

// eye layout
const eyeX = (A ? A.eyeX : 0.19) * W, eyeY = A ? A.eyeY * HH + S.eyeY * HH * 0.5 : S.eyeY * HH;
const sw = (A ? A.sw : 0.2) * W * S.eye, sh = (A ? A.sh : 0.23) * W * S.eye, sd = (A ? A.sd : 0.11) * W * S.eye; // sclera
const irisD = 0.135 * W * S.eye, pupilD = 0.07 * W * S.eye, hiD = 0.038 * W * S.eye;
const iW = A ? A.irisW * sw : irisD, iH = A ? A.irisH * sh : irisD; // anime iris: tall oval
const lidDepth = sd + 0.06 * W;
const mouthY = A && A.mouthY !== undefined ? A.mouthY * HH : -0.27 * HH + (style === "child" ? 0.03 * HH : 0);
const ovalW = 0.26 * W * S.mouthW * (A ? A.mouth : 1), ovalH = 0.2 * W * (A ? 0.3 + 0.7 * A.mouth : 1);

const objs = [];
const add = (o) => { o.cast_shadow = false; objs.push(o); return o.id; };
const id = (s) => prefix + s;
function part(nm, shape, size, pos, color, extra = {}) {
  const o = { id: id(nm), shape, size: v3(size), pos: v3(pos), color, parent: extra.parent || head.id };
  if (extra.rot) o.rot = v3(extra.rot);
  if (shape !== "box" && shape !== "plane" && shape !== "group") o.segments = extra.segments || 8;
  for (const k of ["emissive", "overlap_ok"]) if (extra[k] !== undefined) o[k] = extra[k];
  return add(o);
}

// ---------- emotion poses (per side: L = character's right = viewer's left = -x)
// brow: y offset (in sclera heights), tilt deg (+ = inner end up, worried; - = inner end down, angry)
// lid: upper lid closure 0..1, low: lower lid raise 0..1, look: pupil [x, y] -1..1, eye: eye scale
// curve: mouth corners -1 frown .. +1 smile, open 0..1, mw: mouth width, mx: mouth sideways shift, teeth 0..1, round: O mouth 0..1, blush 0..1
const BASE = { browY: 0, tilt: 0, browYR: null, tiltR: null, lid: 0.12, low: 0, look: [0, 0], eye: 1, curve: 0.2, open: 0, mw: 1, mx: 0, teeth: 0, round: 0, blush: 0.12 };
const POSES = {
  neutral: {},
  happy: { browY: 0.12, tilt: 4, lid: 0.08, low: 0.32, curve: 1, mw: 1.12, open: 0.22, teeth: 1, blush: 0.4 },
  laughing: { browY: 0.22, tilt: 8, lid: 0.5, low: 0.55, curve: 1, mw: 1.18, open: 0.95, teeth: 1, blush: 0.6, look: [0, 0.1] },
  surprised: { browY: 0.45, tilt: 6, lid: 0, eye: 1.14, look: [0, 0], curve: 0, open: 0.85, mw: 0.5, round: 1, blush: 0.05 },
  sad: { browY: 0.05, tilt: 24, lid: 0.38, low: 0.05, look: [0, -0.45], curve: -1, mw: 0.85, blush: 0.05 },
  angry: { browY: -0.22, tilt: -26, lid: 0.3, low: 0.22, curve: -0.65, mw: 0.95, open: 0.28, teeth: 1, blush: 0.25 },
  thinking: { browY: -0.1, tilt: -12, browYR: 0.55, tiltR: 10, lid: 0.22, look: [0.75, 0.7], curve: -0.35, mw: 0.55, mx: 0.5 },
  embarrassed: { browY: 0.12, tilt: 18, lid: 0.25, low: 0.18, look: [-0.45, -0.4], curve: 0.45, mw: 0.62, blush: 1 },
  sleepy: { browY: -0.05, tilt: 4, lid: 0.72, low: 0.12, look: [0, -0.3], curve: 0, mw: 0.7, open: 0.18, round: 0.7, blush: 0.1 },
  proud: { browY: 0.16, tilt: -4, lid: 0.4, low: 0.08, look: [0, 0.1], curve: 0.85, mw: 1.08, blush: 0.2 },
};
const pose = (e) => { if (!POSES[e]) die(`unknown emotion ${e}; use one of ${EMOTIONS.join(", ")}`); return { ...BASE, ...POSES[e] }; };
const blendPose = (a, b, u) => {
  const o = {};
  for (const k of Object.keys(BASE)) {
    const A = a[k] ?? (k === "browYR" ? a.browY : k === "tiltR" ? a.tilt : 0), B = b[k] ?? (k === "browYR" ? b.browY : k === "tiltR" ? b.tilt : 0);
    o[k] = Array.isArray(A) ? A.map((x, i) => lerp(x, B[i], u)) : lerp(A, B, u);
  }
  return o;
};

// ---------- timeline
let timeline;
const facesFile = path.join(p.dir, "faces.json");
if (args.timeline && args.timeline !== true) timeline = String(args.timeline).split(",").map((s) => { const [t, e] = s.split(":"); return { t: Number(t), emotion: e.trim() }; });
else if (args.emotion) timeline = [{ t: 0, emotion: args.emotion }];
else if (fs.existsSync(facesFile) && readJSON(facesFile)[name]) timeline = readJSON(facesFile)[name];
else timeline = [{ t: 0, emotion: "neutral" }];
timeline = [...timeline].sort((a, b) => a.t - b.t);
for (const k of timeline) if (!Number.isFinite(k.t) || !POSES[k.emotion]) die(`unknown emotion or bad time in ${JSON.stringify(k)}; emotions: ${EMOTIONS.join(", ")}`);
const DUR = video.duration;
const BLEND = 0.2;
function emotionAt(t) {
  let cur = pose(timeline[0].emotion);
  for (let i = 1; i < timeline.length; i++) {
    const k = timeline[i];
    if (t < k.t) break;
    const u = Math.min(1, (t - k.t) / BLEND);
    cur = blendPose(cur, pose(k.emotion), u * u * (3 - 2 * u));
  }
  return blendPose(cur, cur, 0);
}
// blinks every 3 to 5 s (seeded), 0.07 s closing, 0.09 s opening
const blinks = [];
if (!args["no-blink"]) for (let t = rr(1, 2.5); t < DUR - 0.3; t += rr(3, 5)) {
  if (timeline.some((k) => k.t > 0 && t > k.t - 0.2 && t < k.t + BLEND + 0.1)) t += 0.5;
  blinks.push(r4(t));
}
const blinkAt = (t) => { for (const b of blinks) { if (t >= b && t <= b + 0.07) return (t - b) / 0.07; if (t > b + 0.07 && t <= b + 0.16) return 1 - (t - b - 0.07) / 0.09; } return 0; };
// talking: mouth flaps during the chosen shots' narration
const talkArg = args.talk === undefined || args.talk === true ? (args.talk === true ? "all" : "none") : String(args.talk);
const talkShots = talkArg === "none" ? [] : (video.shots || []).filter((s) => s.narration && s.narration.trim() && (talkArg === "all" || talkArg.split(",").includes(s.id)));
for (const s of talkArg === "none" || talkArg === "all" ? [] : talkArg.split(",")) if (!(video.shots || []).some((x) => x.id === s)) die(`--talk shot ${s} not in video.json`);
const talkKeys = []; // [t, open]
for (const s of talkShots) {
  const a = s.start + 0.15, b = Math.max(a + 0.3, s.end - 0.45);
  talkKeys.push([r4(a - 0.01), 0]);
  for (let t = a; t < b; t += rr(0.11, 0.17)) talkKeys.push([r4(t), r4(rr(0.15, 0.4))]);
  talkKeys.push([r4(b), 0]);
}
const talkAt = (t) => {
  for (let i = 0; i + 1 < talkKeys.length; i++) {
    const [ta, va] = talkKeys[i], [tb, vb] = talkKeys[i + 1];
    if (t >= ta && t <= tb && tb - ta < 0.3) return lerp(va, vb, (t - ta) / (tb - ta));
  }
  return 0;
};

// ---------- build parts (static layout), and a function giving every animated value from a pose
const touchOk = touch.length ? { overlap_ok: touch } : {};
const sideX = [-1, 1];
for (const sd_ of sideX) {
  const s = sd_ < 0 ? "l" : "r";
  const x = sd_ * eyeX;
  const ez = surf(x, eyeY) - sd * 0.18;
  part(`eye_${s}`, "sphere", [sw, sh, sd], [x, eyeY, ez], "#f7f3ec", { rot: [pitchAt(x, eyeY), yawAt(x, eyeY), 0], segments: 10 });
  const e = id(`eye_${s}`);
  if (!A) {
    part(`iris_${s}`, "sphere", [irisD, irisD, 0.03 * W], [0, 0, sd / 2], "#3b2414", { parent: e, segments: 10 });
    part(`pupil_${s}`, "sphere", [pupilD, pupilD, 0.03 * W], [0, 0, sd / 2 + 0.006 * W], "#0c0806", { parent: e, segments: 8 });
    part(`hi_${s}`, "sphere", [hiD, hiD, 0.02 * W], [0, 0, sd / 2 + 0.014 * W], "#ffffff", { parent: e, segments: 6, emissive: 0.8 });
  } else { // stacked flat discs; everything inside the iris is its child, so it moves with the iris
    const seg = A.seg || 12, dz = 0.006 * W;
    part(`iris_${s}`, "sphere", [iW, iH, 0.02 * W], [0, 0, sd / 2], A.irisC, { parent: e, segments: seg });
    const ir = id(`iris_${s}`);
    if (A.irisMid) part(`irismid_${s}`, "sphere", [iW * 0.84, iH * 0.62, 0.02 * W], [0, -iH * 0.14, dz], A.irisMid, { parent: ir, segments: seg });
    if (A.irisLo) part(`irislo_${s}`, "sphere", [iW * 0.7, iH * 0.42, 0.02 * W], [0, -iH * 0.22, dz * 2], A.irisLo, { parent: ir, segments: seg });
    part(`pupil_${s}`, "sphere", [iW * A.pupil[0], iH * A.pupil[1], 0.02 * W], [0, iH * 0.04, dz * 3], A.pupilC || "#0c0806", { parent: ir, segments: seg });
    A.his.forEach(([hx, hy, hd], k) => part(k ? `hi${k + 1}_${s}` : `hi_${s}`, "sphere", [iW * hd, iW * hd * 1.1, 0.02 * W],
      [hx * iW / 2, hy * iH / 2, dz * 4], "#ffffff", { parent: ir, segments: 8, emissive: 0.9 }));
  }
  part(`lid_${s}`, "sphere", [sw * 1.14, sh * 1.12, lidDepth], [0, sh * 0.56, 0], lidC, { parent: e, segments: 10 });
  part(`low_${s}`, "sphere", [sw * 1.14, sh * 1.12, lidDepth], [0, -sh * 0.56, 0], skin, { parent: e, segments: 10 });
  if (A) { // upper lash line (rides the lid edge), outer wing, optional lower lash
    const lt = A.lash * W, wl = sw * (0.22 + 0.3 * A.wing), aw = (10 + 28 * A.wing) * Math.PI / 180, ai = 30 * Math.PI / 180;
    part(`lash_${s}`, "box", [sw * 0.62, lt, 0.02 * W], [0, sh / 2, sd / 2], "#140c0a", { parent: e });
    const la = id(`lash_${s}`);
    part(`lashin_${s}`, "box", [sw * 0.3, lt * 0.8, 0.02 * W], [-sd_ * (sw * 0.31 + sw * 0.15 * Math.cos(ai) - lt * 0.3), -sw * 0.15 * Math.sin(ai), 0], "#140c0a", { parent: la, rot: [0, 0, sd_ * 30] });
    part(`wing_${s}`, "box", [wl, lt * 0.9, 0.02 * W], [sd_ * (sw * 0.31 + (wl / 2) * Math.cos(aw) - lt * 0.3), (wl / 2) * Math.sin(aw) - lt * 0.1, 0], "#140c0a", { parent: la, rot: [0, 0, sd_ * (10 + 28 * A.wing)] });
    if (A.lower) part(`lowlash_${s}`, "box", [sw * 0.34, 0.009 * W, 0.02 * W], [sd_ * sw * 0.26, -sh * 0.44, sd / 2 * 0.6], shade(skin, -0.45), { parent: e, rot: [0, 0, sd_ * 8] });
  }
  const by = eyeY + sh / 2 + (A ? A.browGap : 0.075) * W;
  part(`brow_${s}`, "box", [(A ? A.browLen : S.browLen) * W, (A ? A.browT : S.brow) * W, 0.04 * W], [x, by, surf(x, by) + 0.01 * W], browC, { rot: [pitchAt(x, by), yawAt(x, by), 0] });
  const cy = eyeY - sh / 2 - (A ? 0.035 : 0.08) * W, cx = sd_ * (A ? A.eyeX + 0.04 : 0.29) * W;
  const csz = A ? [A.cheek[0] * W, A.cheek[1] * W, 0.03 * W] : [0.14 * W, 0.085 * W, 0.04 * W];
  part(`cheek_${s}`, "sphere", csz, [cx, cy, surf(cx, cy) - 0.004 * W], mix(skin, "#e05a6a", 0.12), { rot: [pitchAt(cx, cy), yawAt(cx, cy), 0], segments: 8 });
  if (A && A.stripes) for (let k = 0; k < 3; k++) part(`blush${k}_${s}`, "box", [0.012 * W, 0.05 * W, 0.01 * W], [(k - 1) * 0.035 * W, 0, 0.016 * W], "#d0405a", { parent: id(`cheek_${s}`), rot: [0, 0, 22] });
  part(`ear_${s}`, "sphere", [0.09 * W, 0.22 * W, 0.15 * W], [sd_ * rx * 0.96, eyeY - 0.04 * HH, -0.02 * HD], shade(skin, -0.05), { rot: [0, sd_ * 15, 0], segments: 7 });
  if (S.wrinkles) {
    const wy = eyeY - sh / 2 - 0.035 * W, wx = x + sd_ * 0.03 * W;
    part(`wrinkle_${s}`, "box", [0.1 * W, 0.012 * W, 0.02 * W], [wx, wy, surf(wx, wy) + 0.003 * W], shade(skin, -0.28), { rot: [pitchAt(wx, wy), yawAt(wx, wy), sd_ * 10] });
  }
}
if (A && A.nose !== "none") { // anime nose: a small shade dot or a short line
  const ny = eyeY - sh / 2 - (A.nose === "line" ? 0.07 : 0.06) * W;
  if (A.nose === "dot") part("nose", "sphere", [0.035 * W, 0.028 * W, 0.03 * W], [0, ny, surf(0, ny)], shade(skin, -0.16), { segments: 6, rot: [pitchAt(0, ny), 0, 0] });
  else part("nose", "box", [0.014 * W, 0.07 * W, 0.03 * W], [0.01 * W, ny, surf(0, ny) + 0.004 * W], shade(skin, -0.22), { rot: [pitchAt(0, ny), 0, -8] });
}
if (!A) { // nose: a faceted wedge
  const ny = eyeY - sh / 2 - 0.04 * W;
  part("nose", "sphere", [0.1 * W * S.nose, 0.1 * W * S.nose, 0.12 * W * S.nose], [0, ny, surf(0, ny) - 0.01 * W], shade(skin, -0.06), { segments: 6, rot: [pitchAt(0, ny), 0, 0] });
}
// mouth: three lip boxes (a curve that smiles or frowns), a dark opening that grows downward, teeth, tongue
const lipT = A ? A.lip * W : (S.lips ? 0.036 : 0.028) * W;
const centerLen = 0.12 * W * S.mouthW * (A ? A.mouth : 1), sideLen = 0.085 * W * S.mouthW * (A ? A.mouth : 1);
part("lip_c", "box", [centerLen, lipT, 0.03 * W], [0, mouthY, surf(0, mouthY) + 0.012 * W], lipC);
part("lip_l", "box", [sideLen, lipT, 0.03 * W], [0, mouthY, 0], lipC);
part("lip_r", "box", [sideLen, lipT, 0.03 * W], [0, mouthY, 0], lipC);
part("mouth", "sphere", [ovalW, ovalH, 0.05 * W], [0, mouthY, 0], "#3a1416", { segments: 10 });
part("teeth", "box", [ovalW * 0.72, 0.045 * W, 0.02 * W], [0, mouthY, 0], "#f4f1ea");
part("tongue", "sphere", [ovalW * 0.55, ovalH * 0.4, 0.02 * W], [0, mouthY, 0], "#c45a62", { segments: 8 });

// hair and hat
const hairParts = [];
const hp = (nm, ...a) => { const k = part(nm, ...a); hairParts.push(k); return k; };
const dark = shade(hairC, -0.12);
if (!A) { // classic hair (unchanged)
if (style === "man") {
  hp("hair", "sphere", [HW * 1.06, HH * 0.64, HD * 1.04], [0, HH * 0.29, -HD * 0.1], hairC, { segments: 10, ...touchOk });
} else if (style === "woman") {
  hp("hair", "sphere", [HW * 1.08, HH * 0.68, HD * 1.06], [0, HH * 0.27, -HD * 0.1], hairC, { segments: 10, ...touchOk });
  hp("hair_back", "box", [HW * 0.98, HH * 0.7, HD * 0.3], [0, -HH * 0.02, -HD * 0.34], dark, { ...touchOk });
  for (const sx of [-1, 1]) hp(`hair_side_${sx < 0 ? "l" : "r"}`, "box", [HW * 0.16, HH * 0.5, HD * 0.5], [sx * rx * 0.97, HH * 0.02, -HD * 0.16], hairC, { rot: [0, sx * 10, 0], ...touchOk });
} else if (style === "child") {
  hp("hair", "sphere", [HW * 1.06, HH * 0.62, HD * 1.04], [0, HH * 0.3, -HD * 0.1], hairC, { segments: 10, ...touchOk });
  if (hat === "none") hp("tuft", "cone", [HW * 0.12, HH * 0.2, HW * 0.12], [HW * 0.06, HH * 0.56, 0], hairC, { segments: 6, rot: [0, 0, -20], ...touchOk });
} else { // elder: grey hair pulled back into a bun
  hp("hair", "sphere", [HW * 1.06, HH * 0.66, HD * 1.04], [0, HH * 0.28, -HD * 0.11], hairC, { segments: 10, ...touchOk });
  hp("bun", "sphere", [HW * 0.36, HW * 0.34, HW * 0.34], [0, HH * 0.32, -HD * 0.5], shade(hairC, -0.08), { segments: 8, ...touchOk });
}
} else { // anime hair (--hair-style): a faceted cap, crown volume, shine band, layered fringe, side locks, back layer, strays
  const hatOn = hat !== "none";
  const light = mix(shade(hairC, style === "elder" ? 0.2 : 0.15), "#8a78b8", 0.12), mid = shade(hairC, 0.12);
  const R = Math.PI / 180;
  // direction of a cone's tip (local +Y) after rot [x, y, z] in YXZ order
  const tipDir = ([x, y, z]) => { const [sx, cx, sy, cy, sz, cz] = [Math.sin(x * R), Math.cos(x * R), Math.sin(y * R), Math.cos(y * R), Math.sin(z * R), Math.cos(z * R)];
    return [-sz * cy + cz * sx * sy, cz * cx, sz * sy + cz * sx * cy]; };
  // a flat faceted wedge whose base sits at `top` and whose tip points along rot
  const wedge = (nm, top, L, w, d, rot, c = hairC, seg = 5) => { const u = tipDir(rot); seg = Math.max(5, seg);
    return hp(nm, "cone", [w, L, d], top.map((t, i) => t + u[i] * L / 2), c, { segments: seg, rot, ...touchOk }); };
  // the hair shell (an ellipsoid a bit bigger than the head) and points on it: th = around (0 = front), ph = elevation
  const cap = hatOn ? { a: HW * 0.53, b: HH * 0.32, c: HD * 0.52, y: HH * 0.28, z: -HD * 0.1 } : { a: HW * 0.57, b: HH * 0.37, c: HD * 0.56, y: HH * 0.25, z: -HD * 0.08 };
  const on = (th, ph, k = 1) => [cap.a * k * Math.sin(th * R) * Math.cos(ph * R), cap.y + cap.b * k * Math.sin(ph * R), cap.z + cap.c * k * Math.cos(th * R) * Math.cos(ph * R)];
  hp("hair", "sphere", [cap.a * 2, cap.b * 2, cap.c * 2], [0, cap.y, cap.z], hairC, { segments: 8, ...touchOk });
  if (!hatOn) {
    hp("hair_crown", "sphere", [HW * 1.02, HH * 0.48, HD * 0.94], [0, HH * 0.43, -HD * 0.16], hairC, { segments: 7, ...touchOk });
    // shine band: flat light facets in an arc on the crown
    const cr = { a: HW * 0.51, b: HH * 0.24, c: HD * 0.47, y: HH * 0.43, z: -HD * 0.16 };
    [-48, -16, 16, 48].forEach((th, k) => { const ph = 8 + Math.abs(th) * 0.1, f = 0.985, q = [cr.a * f * Math.sin(th * R) * Math.cos(ph * R), cr.y + cr.b * f * Math.sin(ph * R), cr.z + cr.c * f * Math.cos(th * R) * Math.cos(ph * R)];
      hp(`shine${k}`, "box", [HW * 0.2, HH * 0.026, HD * 0.04], q, light, { rot: [-ph - 10, th, (k - 1.5) * -4], ...touchOk }); });
  }
  const H = { // per look: fringe wedges [x, tip drop below the brow-safe line (W), width (W), sweep deg]; part x; fringe facets
    "anime-soft": { fr: [[-0.33, 0.02, 0.2, -16], [-0.17, -0.02, 0.2, -10], [0.02, 0.04, 0.22, 14], [0.18, 0.0, 0.2, 20], [0.33, 0.05, 0.18, 26]], seg: 4 },
    "anime-sparkle": { fr: [[-0.32, 0.04, 0.18, -12], [-0.17, 0.0, 0.17, -6], [-0.03, 0.03, 0.12, 0], [0.11, 0.0, 0.17, 6], [0.27, 0.04, 0.18, 12]], seg: 4 },
    "anime-sharp": { fr: [[-0.32, 0.03, 0.15, -24], [-0.18, -0.02, 0.14, -18], [-0.04, 0.05, 0.14, -8], [0.1, -0.01, 0.14, 10], [0.24, 0.04, 0.15, 22], [0.36, 0.0, 0.12, 32]], seg: 3 },
    "chibi": { fr: [[-0.3, 0.0, 0.24, -8], [-0.1, 0.03, 0.24, -3], [0.1, 0.03, 0.24, 3], [0.3, 0.0, 0.24, 8]], seg: 5 },
    "anime-calm": { fr: [[-0.32, 0.0, 0.19, -4], [-0.16, 0.02, 0.19, -2], [0.0, 0.01, 0.19, 0], [0.16, 0.02, 0.19, 2], [0.32, 0.0, 0.19, 4]], seg: 4 },
  }[look];
  // fringe: tips stop a little above the brows' neutral top (shy and sleepy brows sit lower and may tuck under)
  const browTop = eyeY + sh / 2 + A.browGap * W + A.browT * W;
  const safe = browTop + 0.012 * W, hairline = hat === "cap" ? HH * 0.2 : HH * 0.42;
  H.fr.forEach(([x, drop, w, sweep], k) => {
    const tipY = safe + 0.02 * W - drop * W * 0.3 + (hairStyle === "short" || hairStyle === "spiky" ? 0.03 * W : 0);
    const L = (hairline - tipY) / Math.cos(sweep * R) + (k % 2 ? 0 : 0.04 * W);
    const yc = tipY + L / 2 * Math.cos(sweep * R), xc = x * W - Math.sin(sweep * R) * L / 2;
    hp(`bang${k}`, "cone", [w * W, L, 0.07 * W], [xc, yc, surf(xc, Math.min(yc, ry * 0.9)) + (hat === "cap" ? 0.07 : 0.04) * W], k % 2 ? mid : hairC,
      { segments: Math.max(5, H.seg), rot: [pitchAt(xc, yc) * 0.8, yawAt(xc, yc), 180 + sweep], ...touchOk });
  });
  const sides = [-1, 1], sn = (sx) => sx < 0 ? "l" : "r";
  // side locks frame the face; length per style (in head heights below the shell)
  const lockLen = { long: 0.88, bob: 0.6, short: 0.34, spiky: 0.34, ponytail: 0.85, twintails: 0.7, bun: 0.55 }[hairStyle];
  for (const sx of sides) {
    wedge(`lock_${sn(sx)}`, on(sx * 56, 0, 0.97), HH * lockLen, HW * 0.22, HD * 0.1, [-4, sx * 34, 180 - sx * (hairStyle === "bob" ? 8 : 2)], mid, H.seg);
    wedge(`lock2_${sn(sx)}`, on(sx * 76, 6, 0.98), HH * lockLen * 0.85, HW * 0.24, HD * 0.12, [0, sx * 66, 180 + sx * 5], hairC, H.seg);
  }
  // back layer: a faceted mass behind the head (long and bob) and a jagged hem of wedges
  const mass = { long: [1.18, 1.2, 0.64, -0.14], bob: [1.2, 0.84, 0.7, 0.02], twintails: [1.1, 0.7, 0.6, 0.08], bun: [1.08, 0.66, 0.6, 0.1] }[hairStyle];
  if (mass) hp("hair_back", "sphere", [HW * mass[0], HH * mass[1], HD * mass[2]], [0, HH * mass[3], -HD * 0.32], dark, { segments: 7, ...touchOk });
  const hemY = mass ? HH * (mass[3] - mass[1] * 0.3) : HH * 0.05, hemL = { long: 0.34, bob: 0.16, short: 0.28, spiky: 0.28, ponytail: 0.26, twintails: 0.18, bun: 0.2 }[hairStyle];
  [-0.34, -0.12, 0.12, 0.34].forEach((x, k) => {
    const wx = x * HW * (mass ? mass[0] : 1.04);
    wedge(`back${k}`, [wx, hemY, -HD * (mass ? 0.42 : 0.36) + Math.abs(x) * HD * 0.2], HH * hemL * (k % 3 ? 1 : 0.8), HW * 0.26, HD * 0.16, [16, x * 50, 180 - x * 20], k % 2 ? hairC : dark, H.seg);
  });
  // a few thin pointed strays at the sides
  if (hairStyle !== "short") for (const sx of sides) [[96, 0.38, 46], [112, 0.3, 64]].forEach(([th, l, out], k) =>
    wedge(`stray${k}_${sn(sx)}`, on(sx * th, -6 - k * 8), HH * l * (hairStyle === "long" ? 1.2 : 0.8), HW * 0.07, HD * 0.04, [0, sx * th, 180 - sx * out], k ? dark : hairC, 3));
  if (hairStyle === "spiky" && !hatOn) [[-50, 40, 30], [-18, 60, 12], [16, 62, -10], [48, 44, -32], [0, 30, 0]].forEach(([th, ph, tilt], k) =>
    wedge(`spike${k}`, on(th, ph, 0.9), HH * 0.36, HW * 0.24, HD * 0.2, [k === 4 ? -60 : -16, th * 0.4, tilt], k % 2 ? mid : hairC, 4));
  if (hairStyle === "ponytail") {
    const tie = on(180, hatOn ? 8 : 34, 0.98);
    hp("tie", "sphere", [HW * 0.16, HW * 0.16, HW * 0.16], tie, light, { segments: 6, ...touchOk });
    wedge("tail", [tie[0], tie[1], tie[2] - HD * 0.04], HH * 1.0, HW * 0.34, HD * 0.24, [38, 0, 180], hairC, 5);
    wedge("tail2", [tie[0], tie[1], tie[2] - HD * 0.06], HH * 0.8, HW * 0.2, HD * 0.14, [52, 0, 170], mid, 4);
  }
  if (hairStyle === "twintails") for (const sx of sides) {
    const tie = on(sx * 92, hatOn ? 4 : 26, 1.1);
    hp(`tie_${sn(sx)}`, "sphere", [HW * 0.18, HW * 0.18, HW * 0.18], tie, light, { segments: 6, ...touchOk });
    wedge(`tail_${sn(sx)}`, tie, HH * 1.0, HW * 0.34, HD * 0.24, [6, sx * 92, 180 - sx * 34], hairC, 5);
    wedge(`tail2_${sn(sx)}`, tie, HH * 0.78, HW * 0.2, HD * 0.14, [6, sx * 92, 180 - sx * 50], mid, 4);
  }
  if (hairStyle === "bun") {
    const b = hatOn ? [0, HH * 0.02, -HD * 0.58] : [0, HH * 0.6, -HD * 0.3];
    hp("bun", "sphere", [HW * 0.42, HW * 0.38, HW * 0.4], b, hairC, { segments: 7, ...touchOk });
    hp("bun_band", "cylinder", [HW * 0.3, HW * 0.06, HW * 0.3], [b[0], b[1] - HW * 0.17, b[2]], light, { segments: 8, ...touchOk });
  }
  if (A.chin) part("chin", "cone", [W * 0.3, HH * 0.16, W * 0.22], [0, -ry * 0.98, rz * 0.3], skin, { segments: 6, rot: [180 + 15, 0, 0], ...touchOk });
}
if (hat === "salakot") {
  hp("hat", "cone", [HW * 1.9, HH * 0.42, HW * 1.9], [0, HH * 0.62, -HD * 0.03], "#c9a463", { segments: 12, ...touchOk });
  hp("hat_rim", "cylinder", [HW * 1.92, HH * 0.03, HW * 1.92], [0, HH * 0.42, -HD * 0.03], "#8a6a3a", { segments: 12, ...touchOk });
  hp("hat_tip", "cone", [HW * 0.16, HH * 0.16, HW * 0.16], [0, HH * 0.86, -HD * 0.03], "#8a6a3a", { segments: 6, ...touchOk });
} else if (hat === "straw") {
  hp("hat", "cylinder", [HW * 1.7, HH * 0.04, HW * 1.7], [0, HH * 0.44, -HD * 0.03], "#e0c070", { segments: 12, ...touchOk });
  hp("hat_crown", "cylinder", [HW * 0.92, HH * 0.32, HW * 0.92], [0, HH * 0.6, -HD * 0.03], "#d4b060", { segments: 10, ...touchOk });
  hp("hat_band", "cylinder", [HW * 0.94, HH * 0.07, HW * 0.94], [0, HH * 0.49, -HD * 0.03], "#7a3a2a", { segments: 10, ...touchOk });
} else if (hat === "cap") {
  hp("hat", "sphere", [HW * 1.08, HH * 0.6, HD * 1.08], [0, HH * 0.28, -HD * 0.03], "#2f5fa8", { segments: 10, ...touchOk });
  hp("hat_visor", "box", [HW * 0.72, HH * 0.04, HD * 0.42], [0, HH * 0.34, HD * 0.56], "#244a85", { rot: [14, 0, 0], ...touchOk });
}

// animated values from a pose, plus blink (closes the lids) and talk (opens the mouth)
function values(P, blink, talk) {
  const v = {};
  const look = P.look;
  for (const sd_ of sideX) {
    const s = sd_ < 0 ? "l" : "r";
    const right = sd_ > 0;
    v[`eye_${s}.scale`] = [P.eye, P.eye, P.eye];
    // pupils move inside the eye and follow its curve
    if (!A) {
      const dx = look[0] * (sw / 2 - irisD / 2) * 0.85, dy = look[1] * (sh / 2 - irisD / 2) * 0.85;
      const cz = (sd / 2) * Math.sqrt(Math.max(0.1, 1 - (dx / (sw / 2)) ** 2 - (dy / (sh / 2)) ** 2));
      v[`iris_${s}.pos`] = [dx, dy, cz];
      v[`pupil_${s}.pos`] = [dx, dy, cz + 0.006 * W];
      v[`hi_${s}.pos`] = [dx + 0.028 * W * S.eye, dy + 0.03 * W * S.eye, cz + 0.014 * W];
    } else { // big irises move only a little; the parts inside follow as children
      const dx = look[0] * Math.max(0.12 * sw, sw / 2 - iW / 2) * 0.85, dy = look[1] * Math.max(0.1 * sh, sh / 2 - iH / 2) * 0.85;
      const cz = (sd / 2) * Math.sqrt(Math.max(0.3, 1 - (dx / (sw / 2)) ** 2 - (dy / (sh / 2)) ** 2)) + 0.004 * W;
      v[`iris_${s}.pos`] = [dx, dy, cz];
    }
    // lids: top edge fixed at the eye top, bottom edge comes down with closure c
    const c = Math.min(1, Math.max(A ? Math.max(0, P.lid - 0.12) : P.lid, blink)); // anime eyes rest fully open
    const lh = sh * 1.12;
    v[`lid_${s}.scale`] = [1, Math.max(0.001, c), 1];
    v[`lid_${s}.pos`] = [0, sh * 0.56 - (lh * Math.max(0.001, c)) / 2, 0];
    const lo = Math.min(1 - c, P.low) * 0.85;
    v[`low_${s}.scale`] = [1, Math.max(0.001, lo), 1];
    v[`low_${s}.pos`] = [0, -sh * 0.56 + (lh * Math.max(0.001, lo)) / 2, 0];
    if (A) { // the lash sits on the lid's lower edge and comes down with it; tilted for the look
      const ly = Math.min(sh * 0.45, sh * 0.56 - lh * Math.max(0.001, c));
      const lz = (sd / 2) * Math.sqrt(Math.max(0.2, 1 - (ly / (sh / 2)) ** 2)) + 0.018 * W;
      v[`lash_${s}.pos`] = [0, ly, lz];
      v[`lash_${s}.rot`] = [0, 0, sd_ * A.lashTilt * (1 - c)];
    }
    // brows
    const bY = right && P.browYR !== null ? P.browYR : P.browY;
    const tl = right && P.tiltR !== null ? P.tiltR : P.tilt;
    const x = sd_ * eyeX, by = eyeY + sh / 2 + (A ? A.browGap * W + bY * Math.max(sh, 0.2 * W) : 0.075 * W + bY * sh);
    v[`brow_${s}.pos`] = [x, by, surf(x, by) + 0.01 * W];
    v[`brow_${s}.rot`] = [pitchAt(x, by), yawAt(x, by), -sd_ * (A ? tl + A.browTilt : tl)];
    // cheeks blush
    const bl = A ? Math.min(1, P.blush + A.blush) : P.blush;
    v[`cheek_${s}.color`] = mix(skin, "#e04a5e", 0.12 + 0.6 * bl);
    v[`cheek_${s}.scale`] = [0.8 + 0.35 * bl, 0.8 + 0.35 * bl, 1];
  }
  // mouth
  const mw = P.mw, mx = P.mx * 0.1 * W, curve = A && A.curve ? Math.max(-1, Math.min(1, P.curve + A.curve * (P.curve >= 0 ? 1 : 0.3))) : P.curve;
  const open = Math.min(1, P.open + talk * (1 - P.open));
  const lipsOn = 1 - P.round;
  const ang = curve * 28;
  const cl = centerLen * mw * (1 - 0.35 * Math.abs(curve) * 0);
  const z0 = surf(mx, mouthY) + 0.012 * W;
  v["lip_c.pos"] = [mx, mouthY, z0];
  v["lip_c.scale"] = [Math.max(0.001, mw * lipsOn), Math.max(0.001, lipsOn), 1];
  for (const sd_ of sideX) {
    const s = sd_ < 0 ? "l" : "r";
    const a = ang * Math.PI / 180;
    const sl = sideLen * mw;
    const cx = mx + sd_ * (cl / 2 + (sl / 2) * Math.cos(a) - lipT * 0.3), cy = mouthY + (sl / 2) * Math.sin(a);
    v[`lip_${s}.pos`] = [cx, cy, surf(cx, cy) + 0.012 * W];
    v[`lip_${s}.rot`] = [pitchAt(cx, cy), yawAt(cx, cy), sd_ * ang];
    v[`lip_${s}.scale`] = [Math.max(0.001, mw * lipsOn), Math.max(0.001, lipsOn), 1];
  }
  // opening: top fixed under the lip line (or centred for a round O), grows down
  const oW = P.round > 0.5 ? 0.62 : mw * (1 - 0.15 * (1 - open));
  const oh = Math.max(0.001, open);
  const oy = mouthY - (ovalH * oh) / 2 * (1 - P.round * 0.7);
  const oz = surf(mx, oy) - 0.008 * W;
  v["mouth.pos"] = [mx, oy, oz];
  v["mouth.scale"] = [Math.max(0.001, oh > 0.002 ? oW : 0.001), oh, 1];
  const teethOn = P.teeth * (open > 0.05 ? 1 : 0) * (1 - P.round);
  const ty = mouthY - 0.026 * W * Math.min(1, open * 2);
  v["teeth.pos"] = [mx, ty, surf(mx, ty) + 0.012 * W];
  v["teeth.scale"] = [Math.max(0.001, oW * teethOn), Math.max(0.001, teethOn * Math.min(1, open * 2.5)), 1];
  const tgy = oy - ovalH * oh * 0.22;
  v["tongue.pos"] = [mx, tgy, surf(mx, tgy) + 0.006 * W];
  v["tongue.scale"] = [Math.max(0.001, oW), Math.max(0.001, open > 0.5 ? open - 0.4 : 0.001), 1];
  return v;
}

// ---------- sample at every breakpoint and write tracks (linear keys, flat runs removed)
const times = new Set([0]);
for (const k of timeline) if (k.t > 0) for (const f of [0, 0.25, 0.5, 0.75, 1]) times.add(r4(k.t + BLEND * f));
for (const b of blinks) for (const d of [0, 0.07, 0.16]) times.add(r4(b + d));
for (const [t] of talkKeys) times.add(t);
const ts = [...times].filter((t) => t >= 0 && t <= DUR).sort((a, b) => a - b);
const samples = ts.map((t) => [t, values(emotionAt(t), blinkAt(t), talkAt(t))]);
const v0 = samples[0][1];
const byId = new Map(objs.map((o) => [o.id, o]));
for (const [key, val] of Object.entries(v0)) { // static value = value at t=0
  const [nm, prop] = key.split(".");
  byId.get(id(nm))[prop] = prop === "color" ? val : v3(val);
}
const same = (a, b) => (typeof a === "string" ? a === b : a.every((x, i) => Math.abs(x - b[i]) < 1e-4));
const tracks = [];
for (const key of Object.keys(v0)) {
  const [nm, prop] = key.split(".");
  let keys = samples.map(([t, v]) => ({ t, v: prop === "color" ? v[key] : v3(v[key]) }));
  keys = keys.filter((k, i) => i === 0 || i === keys.length - 1 || !(same(k.v, keys[i - 1].v) && same(k.v, keys[i + 1].v)));
  if (keys.every((k) => same(k.v, keys[0].v))) continue;
  tracks.push({ target: id(nm), prop, keys });
}

// ---------- write: face parts go right after the head so parents come first
const hi = scene.objects.findIndex((o) => o.id === head.id);
scene.objects.splice(hi + 1, 0, ...objs);
scene.tracks.push(...tracks);
writeJSON(path.join(p.dir, "scene.json"), scene);
log(`PASS  face-kit: face ${name} (${style}${look !== "classic" ? ", " + look + ", hair " + hairStyle : ""}${hat !== "none" ? ", " + hat : ""}) ${objs.length} objects, ${tracks.length} tracks on ${head.id}; emotions ${timeline.map((k) => k.t + ":" + k.emotion).join(" ")}; ${blinks.length} blinks; talking in ${talkShots.length} shot(s). Next: npm run spec, npm run gate.`);
