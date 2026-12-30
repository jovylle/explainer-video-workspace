// Validation for video.json and scene.json (see docs/spec.md).
const ID_VIDEO = /^[a-z0-9][a-z0-9-]*$/;
const ID_OBJ = /^[a-z0-9][a-z0-9_-]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
export const SHAPES = ["box", "sphere", "cylinder", "cone", "plane", "group", "glb"];
export const PROPS = ["pos", "rot", "scale", "color", "emissive", "visible"];
export const EASES = ["linear", "in", "out", "inout", "hold"];

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(isNum);

export function validateVideo(v, voiceInfo = null) {
  const e = [];
  const err = (m) => e.push(m);
  if (typeof v.id !== "string" || !ID_VIDEO.test(v.id)) err("video.id must be lowercase letters, digits and '-'");
  if (!v.format || !isNum(v.format.width) || !isNum(v.format.height) || !isNum(v.format.fps)) err("video.format needs numeric width, height, fps");
  if (!isNum(v.duration) || v.duration <= 0) err("video.duration must be a positive number");
  if (!Array.isArray(v.shots) || v.shots.length === 0) {
    err("video.shots must be a non-empty list");
    return e;
  }
  const shotIds = new Set();
  const sfxIds = new Set();
  let prevEnd = 0;
  v.shots.forEach((s, i) => {
    const w = `shot ${i + 1} (${s.id ?? "?"})`;
    if (typeof s.id !== "string" || !ID_VIDEO.test(s.id)) err(`${w}: id must be lowercase letters, digits and '-'`);
    else if (shotIds.has(s.id)) err(`${w}: duplicate shot id`);
    else shotIds.add(s.id);
    if (!isNum(s.start) || !isNum(s.end)) return err(`${w}: start and end must be numbers`);
    if (Math.abs(s.start - prevEnd) > 1e-6) err(`${w}: start ${s.start} must equal the previous end ${prevEnd}`);
    if (s.end <= s.start) err(`${w}: end must be greater than start`);
    prevEnd = s.end;
    if (typeof s.narration !== "string") err(`${w}: narration must be a string (use "" for a silent shot)`);
    for (const f of s.sfx || []) {
      if (typeof f.id !== "string" || !ID_VIDEO.test(f.id)) err(`${w}: sfx id must be lowercase letters, digits and '-'`);
      else if (sfxIds.has(f.id)) err(`${w}: duplicate sfx id ${f.id}`);
      else sfxIds.add(f.id);
      if (!isNum(f.t) || f.t < s.start || f.t >= s.end) err(`${w}: sfx ${f.id} t=${f.t} is outside the shot`);
      if (typeof f.prompt !== "string" || !f.prompt.trim()) err(`${w}: sfx ${f.id} needs a prompt`);
      if (!isNum(f.duration) || f.duration < 0.5 || f.duration > 22) err(`${w}: sfx ${f.id} duration must be 0.5 to 22`);
      if (f.gain_db !== undefined && !isNum(f.gain_db)) err(`${w}: sfx ${f.id} gain_db must be a number`);
    }
  });
  if (Math.abs(prevEnd - v.duration) > 1e-6) err(`last shot end ${prevEnd} must equal duration ${v.duration}`);
  if (voiceInfo?.shots) {
    for (const s of v.shots) {
      const vi = voiceInfo.shots[s.id];
      if (vi && vi.end > s.end - 0.4 + 1e-6) err(`shot ${s.id}: narration ends at ${vi.end.toFixed(2)} s, must end by ${(s.end - 0.4).toFixed(2)} s`);
    }
  }
  return e;
}

export function validateScene(sc, video = null) {
  const e = [];
  const err = (m) => e.push(m);
  const ids = new Map();
  for (const [i, o] of (sc.objects || []).entries()) {
    const w = `object ${i + 1} (${o.id ?? "?"})`;
    if (typeof o.id !== "string" || !ID_OBJ.test(o.id)) err(`${w}: bad id`);
    else if (ids.has(o.id)) err(`${w}: duplicate id`);
    else ids.set(o.id, o);
    if (!SHAPES.includes(o.shape)) err(`${w}: shape must be one of ${SHAPES.join(", ")}`);
    for (const k of ["size", "pos", "rot", "scale"]) if (o[k] !== undefined && !isVec3(o[k])) err(`${w}: ${k} must be [x, y, z] numbers`);
    if (o.color !== undefined && !HEX.test(o.color)) err(`${w}: color must be #RRGGBB`);
    if (o.emissive !== undefined && (!isNum(o.emissive) || o.emissive < 0 || o.emissive > 1)) err(`${w}: emissive must be 0..1`);
    if (o.segments !== undefined && (!Number.isInteger(o.segments) || o.segments < 5 || o.segments > 12)) err(`${w}: segments must be an integer 5..12`);
    if (o.shape === "glb" && typeof o.src !== "string") err(`${w}: glb needs src`);
    if (o.parent !== undefined) {
      if (!ids.has(o.parent)) err(`${w}: parent ${o.parent} must appear earlier in the list`);
    }
  }
  for (const [i, o] of (sc.objects || []).entries()) {
    for (const k of o.overlap_ok || []) if (!ids.has(k)) e.push(`object ${o.id}: overlap_ok id ${k} does not exist`);
  }
  for (const [i, t] of (sc.tracks || []).entries()) {
    const w = `track ${i + 1} (${t.target}.${t.prop})`;
    if (!ids.has(t.target)) err(`${w}: target does not exist`);
    if (!PROPS.includes(t.prop)) err(`${w}: prop must be one of ${PROPS.join(", ")}`);
    if (!Array.isArray(t.keys) || t.keys.length === 0) {
      err(`${w}: keys must be a non-empty list`);
      continue;
    }
    let prev = -Infinity;
    for (const k of t.keys) {
      if (!isNum(k.t)) err(`${w}: key t must be a number`);
      else if (k.t < prev) err(`${w}: keys must be sorted by t (${k.t} after ${prev})`);
      else prev = k.t;
      if (k.ease !== undefined && !EASES.includes(k.ease)) err(`${w}: bad ease ${k.ease}`);
      const ok =
        t.prop === "pos" || t.prop === "rot" || t.prop === "scale" ? isVec3(k.v)
        : t.prop === "color" ? HEX.test(k.v)
        : t.prop === "emissive" ? isNum(k.v)
        : t.prop === "visible" ? typeof k.v === "boolean"
        : false;
      if (!ok) err(`${w}: key at t=${k.t} has a bad value for ${t.prop}`);
    }
  }
  const cam = sc.camera;
  if (!cam || !Array.isArray(cam.keys) || cam.keys.length === 0) err("camera.keys must be a non-empty list");
  else {
    if (cam.fov !== undefined && (!isNum(cam.fov) || cam.fov < 10 || cam.fov > 120)) err("camera.fov must be 10..120");
    let prev = -Infinity;
    for (const k of cam.keys) {
      if (!isNum(k.t) || k.t < prev) err(`camera keys must be sorted by t (key t=${k.t})`);
      else prev = k.t;
      if (!isVec3(k.pos) || !isVec3(k.look)) err(`camera key t=${k.t} needs pos and look as [x, y, z]`);
      if (k.ease !== undefined && !EASES.includes(k.ease)) err(`camera key t=${k.t}: bad ease`);
    }
  }
  for (const [i, l] of (sc.labels || []).entries()) {
    const w = `label ${i + 1} (${l.text})`;
    if (typeof l.text !== "string" || !l.text) err(`${w}: text required`);
    if (!isNum(l.t0) || !isNum(l.t1) || l.t1 <= l.t0) err(`${w}: t0 and t1 must be numbers with t1 > t0`);
    if (l.anchor !== undefined && !ids.has(l.anchor)) err(`${w}: anchor ${l.anchor} does not exist`);
    if (l.anchor === undefined && !(Array.isArray(l.screen) && l.screen.length === 2)) err(`${w}: needs anchor or screen [x, y]`);
    if (video && l.t1 > video.duration + 1e-6) err(`${w}: t1 is after the video ends`);
  }
  if (video) {
    for (const t of sc.tracks || []) for (const k of t.keys || []) if (k.t > video.duration + 1e-6) e.push(`track ${t.target}.${t.prop}: key t=${k.t} is after the video ends`);
  }
  return e;
}

export function validateSubtitles(subs, video = null) {
  const e = [];
  if (!Array.isArray(subs)) return ["subtitles must be a list"];
  let prev = -Infinity;
  subs.forEach((s, i) => {
    const w = `subtitle ${i + 1}`;
    if (!isNum(s.start) || !isNum(s.end) || s.end <= s.start) e.push(`${w}: bad start/end`);
    if (s.start < prev - 1e-6) e.push(`${w}: starts before the previous one ends`);
    prev = s.end;
    if (!Array.isArray(s.lines) || s.lines.length < 1 || s.lines.length > 2) e.push(`${w}: needs 1 or 2 lines`);
    else for (const ln of s.lines) if (ln.length > 28) e.push(`${w}: line longer than 28 characters: "${ln}"`);
    if (video && s.end > video.duration + 1e-6) e.push(`${w}: ends after the video`);
  });
  return e;
}
