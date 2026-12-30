#!/usr/bin/env node
// Geometry gate: finds overlaps, sinking below the ground, one-frame snaps and out-of-frame objects
// by evaluating scene.json frame by frame. No render needed.
// usage: node tools/geometry-gate.mjs <project-dir> [--json report.json] [--tol 0.03]
import path from "node:path";
import { loadProject, parseArgs, writeJSON, die, log } from "./lib/common.mjs";
import { evalScene } from "./lib/scene-eval.mjs";

const args = parseArgs(process.argv.slice(2));
const dir = args._[0];
if (!dir) die("usage: node tools/geometry-gate.mjs <project-dir> [--json report.json] [--tol 0.03]");
const p = loadProject(dir);
const { fps, width, height } = p.videoSpec.format;
const frames = Math.round(p.videoSpec.duration * fps);
const TOL = parseFloat(args.tol ?? "0.03"); // metres of penetration allowed
const STRIP_FRAC = 270 / 1920; // caption strip height as a fraction of frame height
const MAX_MOVE = 0.5; // metres per frame (15 m/s at 30 fps)
const MAX_TURN = 45; // degrees per frame
const objs = p.sceneSpec.objects;
const byId = new Map(objs.map((o) => [o.id, o]));

// Approximate every shape by an oriented box, shrunk to hug the real volume.
const SHRINK = { box: [1, 1, 1], plane: [1, 1, 1], sphere: [0.85, 0.85, 0.85], cylinder: [0.9, 1, 0.9], cone: [0.6, 0.9, 0.6], glb: [1, 1, 1] };

function ancestors(id) {
  const s = new Set();
  let c = byId.get(id);
  while (c && c.parent) {
    s.add(c.parent);
    c = byId.get(c.parent);
  }
  return s;
}
const rootOf = (o) => { let c = o; while (c && c.parent) c = byId.get(c.parent); return c && c !== o ? c.id : null; };
const root = new Map(objs.map((o) => [o.id, rootOf(o)]));
const anc = new Map(objs.map((o) => [o.id, ancestors(o.id)]));
// Objects that move (a track on them or on a parent). Pairs of two still objects are checked once, at frame 0.
const tracked = new Set((p.sceneSpec.tracks || []).map((t) => t.target));
const dynamic = new Set(objs.filter((o) => tracked.has(o.id) || [...anc.get(o.id)].some((a) => tracked.has(a))).map((o) => o.id));

function obb(st) {
  const o = st.def;
  const size = o.size || [1, 1, 1];
  const sh = SHRINK[o.shape] || [1, 1, 1];
  const M = st.world;
  const ax = [0, 1, 2].map((c) => {
    const v = [M[c * 4], M[c * 4 + 1], M[c * 4 + 2]];
    const len = Math.hypot(...v) || 1;
    return { dir: v.map((x) => x / len), len };
  });
  const half = [0, 1, 2].map((c) => Math.max((size[c] * sh[c] * ax[c].len) / 2, o.shape === "plane" && c === 1 ? 0.001 : 0));
  return { c: [M[12], M[13], M[14]], axes: ax.map((a) => a.dir), half, rad: Math.hypot(...half) };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Minimum penetration depth between two OBBs (SAT). Returns 0 if separated. */
function penetration(A, B) {
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
  const axes = [...A.axes, ...B.axes];
  for (const a of A.axes) for (const b of B.axes) {
    const c = cross(a, b);
    const l = Math.hypot(...c);
    if (l > 1e-6) axes.push(c.map((x) => x / l));
  }
  let min = Infinity;
  for (const ax of axes) {
    const rA = A.half.reduce((s, h, i) => s + h * Math.abs(dot(A.axes[i], ax)), 0);
    const rB = B.half.reduce((s, h, i) => s + h * Math.abs(dot(B.axes[i], ax)), 0);
    const ov = rA + rB - Math.abs(dot(d, ax));
    if (ov <= 0) return 0;
    if (ov < min) min = ov;
  }
  return min;
}
function minY(b) {
  return b.c[1] - b.half.reduce((s, h, i) => s + h * Math.abs(b.axes[i][1]), 0);
}

function project(cam, aspect, pt) {
  const f = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  const fwd = f([cam.look[0] - cam.pos[0], cam.look[1] - cam.pos[1], cam.look[2] - cam.pos[2]]);
  const right = f(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const v = [pt[0] - cam.pos[0], pt[1] - cam.pos[1], pt[2] - cam.pos[2]];
  const z = dot(v, fwd);
  if (z <= 0.01) return null;
  const th = Math.tan((cam.fov * Math.PI) / 360);
  return { x: dot(v, right) / (z * th * aspect), y: dot(v, up) / (z * th) };
}

const findings = []; // {type, key, a, b, t0, t1, value}
const open = new Map();
function note(type, key, t, info) {
  const k = type + "|" + key;
  const cur = open.get(k);
  if (cur && Math.abs(t - cur.last - 1 / fps) < 1e-6) {
    cur.last = t;
    cur.max = Math.max(cur.max, info.value ?? 0);
  } else {
    const f = { type, key, ...info, t0: t, last: t, max: info.value ?? 0 };
    open.set(k, f);
    findings.push(f);
  }
}

const staticBox = new Map();
let prev = null;
for (let f = 0; f < frames; f++) {
  const t = f / fps;
  const st = evalScene(p.sceneSpec, t);
  const boxes = new Map();
  for (const o of objs) {
    const s = st.objects[o.id];
    if (!s.visibleWorld || o.shape === "group") continue;
    if (f > 0 && !dynamic.has(o.id) && staticBox.has(o.id)) boxes.set(o.id, staticBox.get(o.id));
    else {
      const bx = obb(s);
      boxes.set(o.id, bx);
      if (!dynamic.has(o.id)) staticBox.set(o.id, bx);
    }
  }
  // overlaps
  const ids = [...boxes.keys()];
  const first = f === 0 ? ids : ids.filter((id) => dynamic.has(id)); // later frames: only pairs that include a moving object
  for (let i = 0; i < first.length; i++)
    for (let j = f === 0 ? i + 1 : 0; j < ids.length; j++) {
      const a = byId.get(first[i]);
      const b = byId.get(ids[j]);
      if (f > 0 && (a === b || (dynamic.has(b.id) && b.id < a.id))) continue;
      if (a.parent && (a.parent === b.parent || root.get(a.id) === root.get(b.id))) continue; // parts of one group never count against each other
      if (a.terrain || b.terrain) continue; // things stand on terrain; sinking is caught by the below-ground check
      if (f > 0 && !dynamic.has(a.id) && !dynamic.has(b.id)) continue;
      const A = boxes.get(a.id), B = boxes.get(b.id);
      if (Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1], A.c[2] - B.c[2]) > A.rad + B.rad) continue;
      if (anc.get(a.id).has(b.id) || anc.get(b.id).has(a.id)) continue;
      if ((a.overlap_ok || []).includes(b.id) || (b.overlap_ok || []).includes(a.id)) continue;
      const depth = penetration(boxes.get(a.id), boxes.get(b.id));
      if (depth > TOL) note("overlap", `${a.id}&${b.id}`, t, { a: a.id, b: b.id, value: depth });
    }
  // sinking below ground
  for (const [id, box] of boxes) {
    const o = byId.get(id);
    if (o.below_ground_ok || (f > 0 && !dynamic.has(id))) continue;
    const y = minY(box);
    if (y < -TOL) note("below-ground", id, t, { a: id, value: -y });
  }
  // snaps
  if (prev) {
    for (const o of objs) {
      if (o.snap_ok || !dynamic.has(o.id)) continue;
      const s = st.objects[o.id];
      const q = prev.objects[o.id];
      if (!s.visibleWorld || !q.visibleWorld) continue;
      const mv = Math.hypot(s.world[12] - q.world[12], s.world[13] - q.world[13], s.world[14] - q.world[14]);
      const turn = Math.max(...s.rot.map((r, i) => Math.abs(r - q.rot[i])));
      if (mv > MAX_MOVE) note("snap-move", o.id, t, { a: o.id, value: mv });
      if (turn > MAX_TURN) note("snap-turn", o.id, t, { a: o.id, value: turn });
    }
    // camera jumps (outside declared cuts)
    const cutTimes = p.sceneSpec.camera.keys.filter((k) => k.cut).map((k) => k.t);
    const isCut = cutTimes.some((c) => c > prev_t && c <= t + 1e-9);
    const dm = Math.hypot(...st.camera.pos.map((x, i) => x - prev.camera.pos[i]));
    const dl = Math.hypot(...st.camera.look.map((x, i) => x - prev.camera.look[i]));
    if (!isCut && (dm > MAX_MOVE || dl > MAX_MOVE)) note("camera-jump", "camera", t, { a: "camera", value: Math.max(dm, dl) });
  }
  // keep_in_frame
  const aspect = width / height;
  for (const [id, box] of boxes) {
    const o = byId.get(id);
    if (!o.keep_in_frame) continue;
    const pr = project(st.camera, aspect, box.c);
    if (!pr || Math.abs(pr.x) > 1 || Math.abs(pr.y) > 1) note("out-of-frame", id, t, { a: id, value: pr ? Math.max(Math.abs(pr.x), Math.abs(pr.y)) : 99 });
    else if (pr.y > 1 - 2 * STRIP_FRAC) note("under-caption-strip", id, t, { a: id, value: pr.y });
  }
  prev = st;
  var prev_t = t;
}

const sev = new Set(["overlap", "below-ground", "snap-move", "snap-turn", "camera-jump", "out-of-frame", "under-caption-strip"]);
const report = findings.map((f) => ({ type: f.type, a: f.a, b: f.b, from: +f.t0.toFixed(3), to: +f.last.toFixed(3), worst: +f.max.toFixed(3) }));
if (args.json) writeJSON(path.resolve(args.json), { frames, findings: report });
for (const f of report) {
  const who = f.b ? `${f.a} x ${f.b}` : f.a;
  log(`FAIL  ${f.type.padEnd(19)} ${who.padEnd(22)} t=${f.from}-${f.to} s  worst=${f.worst}`);
}
if (report.length) {
  log(`\n${report.length} finding(s). Fix the motion, or mark intentional cases with overlap_ok / snap_ok / below_ground_ok.`);
  process.exit(1);
}
log(`PASS  geometry gate: ${frames} frames, ${objs.length} objects, no overlap, sinking, snap or framing problems (tol ${TOL} m)`);
