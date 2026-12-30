#!/usr/bin/env node
// Face kit: gives a head object a readable faceted face (eyes, lids, brows, nose, mouth, ears, cheeks, hair, hat)
// and animates its emotion, blinking and talking with ordinary scene.json tracks (pos, rot, scale, color).
// usage: node tools/face-kit.mjs <project-dir> --parent <head-id> --name <name> [--style man|woman|child|elder]
//          [--skin "#c68a5a"] [--hair "#1a1410"] [--hat none|salakot|straw|cap] [--emotion neutral]
//          [--timeline "0:neutral,4.2:laughing"] [--talk all|none|<shot-id>,<shot-id>] [--seed 1] [--no-blink]
//          [--touch id1,id2] [--remove]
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
  console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 14).map((l) => l.slice(3)).join("\n"));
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
const lidC = shade(skin, -0.14);
const lipC = style === "woman" ? "#9a3c3c" : mix(shade(skin, -0.55), "#5a1e1e", 0.5);

// eye layout
const eyeX = 0.19 * W, eyeY = S.eyeY * HH;
const sw = 0.2 * W * S.eye, sh = 0.23 * W * S.eye, sd = 0.11 * W * S.eye; // sclera
const irisD = 0.135 * W * S.eye, pupilD = 0.07 * W * S.eye, hiD = 0.038 * W * S.eye;
const lidDepth = sd + 0.06 * W;
const mouthY = -0.27 * HH + (style === "child" ? 0.03 * HH : 0);
const ovalW = 0.26 * W * S.mouthW, ovalH = 0.2 * W;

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
  part(`iris_${s}`, "sphere", [irisD, irisD, 0.03 * W], [0, 0, sd / 2], "#3b2414", { parent: e, segments: 10 });
  part(`pupil_${s}`, "sphere", [pupilD, pupilD, 0.03 * W], [0, 0, sd / 2 + 0.006 * W], "#0c0806", { parent: e, segments: 8 });
  part(`hi_${s}`, "sphere", [hiD, hiD, 0.02 * W], [0, 0, sd / 2 + 0.014 * W], "#ffffff", { parent: e, segments: 6, emissive: 0.8 });
  part(`lid_${s}`, "sphere", [sw * 1.14, sh * 1.12, lidDepth], [0, sh * 0.56, 0], lidC, { parent: e, segments: 10 });
  part(`low_${s}`, "sphere", [sw * 1.14, sh * 1.12, lidDepth], [0, -sh * 0.56, 0], skin, { parent: e, segments: 10 });
  const by = eyeY + sh / 2 + 0.075 * W;
  part(`brow_${s}`, "box", [S.browLen * W, S.brow * W, 0.04 * W], [x, by, surf(x, by) + 0.01 * W], browC, { rot: [pitchAt(x, by), yawAt(x, by), 0] });
  const cy = eyeY - sh / 2 - 0.08 * W, cx = sd_ * 0.29 * W;
  part(`cheek_${s}`, "sphere", [0.14 * W, 0.085 * W, 0.04 * W], [cx, cy, surf(cx, cy) - 0.004 * W], mix(skin, "#e05a6a", 0.12), { rot: [pitchAt(cx, cy), yawAt(cx, cy), 0], segments: 8 });
  part(`ear_${s}`, "sphere", [0.09 * W, 0.22 * W, 0.15 * W], [sd_ * rx * 0.96, eyeY - 0.04 * HH, -0.02 * HD], shade(skin, -0.05), { rot: [0, sd_ * 15, 0], segments: 7 });
  if (S.wrinkles) {
    const wy = eyeY - sh / 2 - 0.035 * W, wx = x + sd_ * 0.03 * W;
    part(`wrinkle_${s}`, "box", [0.1 * W, 0.012 * W, 0.02 * W], [wx, wy, surf(wx, wy) + 0.003 * W], shade(skin, -0.28), { rot: [pitchAt(wx, wy), yawAt(wx, wy), sd_ * 10] });
  }
}
{ // nose: a faceted wedge
  const ny = eyeY - sh / 2 - 0.04 * W;
  part("nose", "sphere", [0.1 * W * S.nose, 0.1 * W * S.nose, 0.12 * W * S.nose], [0, ny, surf(0, ny) - 0.01 * W], shade(skin, -0.06), { segments: 6, rot: [pitchAt(0, ny), 0, 0] });
}
// mouth: three lip boxes (a curve that smiles or frowns), a dark opening that grows downward, teeth, tongue
const lipT = (S.lips ? 0.036 : 0.028) * W;
const centerLen = 0.12 * W * S.mouthW, sideLen = 0.085 * W * S.mouthW;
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
    const dx = look[0] * (sw / 2 - irisD / 2) * 0.85, dy = look[1] * (sh / 2 - irisD / 2) * 0.85;
    const cz = (sd / 2) * Math.sqrt(Math.max(0.1, 1 - (dx / (sw / 2)) ** 2 - (dy / (sh / 2)) ** 2));
    v[`iris_${s}.pos`] = [dx, dy, cz];
    v[`pupil_${s}.pos`] = [dx, dy, cz + 0.006 * W];
    v[`hi_${s}.pos`] = [dx + 0.028 * W * S.eye, dy + 0.03 * W * S.eye, cz + 0.014 * W];
    // lids: top edge fixed at the eye top, bottom edge comes down with closure c
    const c = Math.min(1, Math.max(P.lid, blink));
    const lh = sh * 1.12;
    v[`lid_${s}.scale`] = [1, Math.max(0.001, c), 1];
    v[`lid_${s}.pos`] = [0, sh * 0.56 - (lh * Math.max(0.001, c)) / 2, 0];
    const lo = Math.min(1 - c, P.low) * 0.85;
    v[`low_${s}.scale`] = [1, Math.max(0.001, lo), 1];
    v[`low_${s}.pos`] = [0, -sh * 0.56 + (lh * Math.max(0.001, lo)) / 2, 0];
    // brows
    const bY = right && P.browYR !== null ? P.browYR : P.browY;
    const tl = right && P.tiltR !== null ? P.tiltR : P.tilt;
    const x = sd_ * eyeX, by = eyeY + sh / 2 + 0.075 * W + bY * sh;
    v[`brow_${s}.pos`] = [x, by, surf(x, by) + 0.01 * W];
    v[`brow_${s}.rot`] = [pitchAt(x, by), yawAt(x, by), -sd_ * tl];
    // cheeks blush
    v[`cheek_${s}.color`] = mix(skin, "#e04a5e", 0.12 + 0.6 * P.blush);
    v[`cheek_${s}.scale`] = [0.8 + 0.35 * P.blush, 0.8 + 0.35 * P.blush, 1];
  }
  // mouth
  const mw = P.mw, mx = P.mx * 0.1 * W, curve = P.curve;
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
log(`PASS  face-kit: face ${name} (${style}${hat !== "none" ? ", " + hat : ""}) ${objs.length} objects, ${tracks.length} tracks on ${head.id}; emotions ${timeline.map((k) => k.t + ":" + k.emotion).join(" ")}; ${blinks.length} blinks; talking in ${talkShots.length} shot(s). Next: npm run spec, npm run gate.`);
