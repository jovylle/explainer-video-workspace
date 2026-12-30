// Reference evaluation of scene.json at time t (same rules as docs/spec.md).
// Engines re-implement this in their own language; keep behaviour identical.

const EASE = {
  linear: (u) => u,
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  inout: (u) => u * u * (3 - 2 * u),
};

const lerp = (a, b, u) => a + (b - a) * u;
const lerpVec = (a, b, u) => a.map((x, i) => lerp(x, b[i], u));
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) => "#" + c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("");

/** Value of a keyed track at t. kind: "vec" | "color" | "num" | "bool". keyField: "v" or a field list for camera. */
export function sampleKeys(keys, t, kind, field = "v") {
  if (t <= keys[0].t) return keys[0][field];
  const last = keys[keys.length - 1];
  if (t >= last.t) return last[field];
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].t <= t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  if (kind === "bool") return a[field];
  if (b.cut) return a[field];
  const ease = a.ease || "linear";
  if (ease === "hold") return a[field];
  const u = EASE[ease]((t - a.t) / (b.t - a.t));
  if (kind === "vec") return lerpVec(a[field], b[field], u);
  if (kind === "num") return lerp(a[field], b[field], u);
  if (kind === "color") return rgb2hex(lerpVec(hex2rgb(a[field]), hex2rgb(b[field]), u));
  throw new Error("bad kind " + kind);
}

const KIND = { pos: "vec", rot: "vec", scale: "vec", color: "color", emissive: "num", visible: "bool" };

// --- tiny 4x4 matrix helpers (column-major, like Three.js and Godot)
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
const rad = (d) => (d * Math.PI) / 180;
function rotMat(x, y, z) {
  // R = Ry * Rx * Rz (YXZ order)
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rad(x)), Math.sin(rad(x)), Math.cos(rad(y)), Math.sin(rad(y)), Math.cos(rad(z)), Math.sin(rad(z))];
  const Rx = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
  const Ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const Rz = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return mul(Ry, mul(Rx, Rz));
}
export function trs(pos, rot, scale) {
  const R = rotMat(rot[0], rot[1], rot[2]);
  const M = ident();
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] = R[c * 4 + r] * scale[c];
  M[12] = pos[0];
  M[13] = pos[1];
  M[14] = pos[2];
  return M;
}

/** Evaluate the whole scene at time t. Returns { objects: {id: state}, camera }. */
// Still objects (no track on them or on a parent) never change: compute them once per scene and reuse them.
const stillCache = new WeakMap();
function stillSet(scene) {
  let c = stillCache.get(scene);
  if (c) return c;
  const tracked = new Set((scene.tracks || []).map((t) => t.target));
  const byId = new Map(scene.objects.map((o) => [o.id, o]));
  const moving = (o) => {
    for (let c2 = o; c2; c2 = c2.parent ? byId.get(c2.parent) : null) if (tracked.has(c2.id)) return true;
    return false;
  };
  c = { still: new Set(scene.objects.filter((o) => !moving(o)).map((o) => o.id)), done: new Map() };
  stillCache.set(scene, c);
  return c;
}

export function evalScene(scene, t) {
  const tracks = new Map();
  for (const tr of scene.tracks || []) tracks.set(`${tr.target}.${tr.prop}`, tr);
  const out = {};
  const sc = stillSet(scene);
  for (const o of scene.objects) {
    if (sc.still.has(o.id) && sc.done.has(o.id)) {
      out[o.id] = sc.done.get(o.id);
      continue;
    }
    const get = (prop, dflt) => {
      const tr = tracks.get(`${o.id}.${prop}`);
      if (tr) return sampleKeys(tr.keys, t, KIND[prop]);
      return o[prop] !== undefined ? o[prop] : dflt;
    };
    const st = {
      id: o.id,
      def: o,
      pos: get("pos", [0, 0, 0]),
      rot: get("rot", [0, 0, 0]),
      scale: get("scale", [1, 1, 1]),
      color: get("color", "#cccccc"),
      emissive: get("emissive", 0),
      visible: get("visible", true),
    };
    const local = trs(st.pos, st.rot, st.scale);
    const parent = o.parent ? out[o.parent] : null;
    st.world = parent ? mul(parent.world, local) : local;
    st.visibleWorld = st.visible && (!parent || parent.visibleWorld);
    out[o.id] = st;
    if (sc.still.has(o.id)) sc.done.set(o.id, st);
  }
  const cam = scene.camera;
  const pos = sampleKeys(cam.keys, t, "vec", "pos");
  const look = sampleKeys(cam.keys, t, "vec", "look");
  return { objects: out, camera: { fov: cam.fov ?? 45, pos, look } };
}
