// Pure time -> value evaluation for the spec contract (docs/spec.md).
// No DOM, no Three.js, no wall-clock, no randomness: only `t` drives state.

export const MAX_LINE = 28;
export const MAX_LINES = 2;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function srgbHexToRgb(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex ?? '').trim());
  if (!m) return [204, 204, 204];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Ease of the segment that STARTS at a key.
export function ease(name, u) {
  switch (name) {
    case 'in':
      return u * u;
    case 'out':
      return 1 - (1 - u) * (1 - u);
    case 'inout':
      return u * u * (3 - 2 * u);
    case 'hold':
      return 0; // stays at v_i until the next key time
    default:
      return u; // linear (and unknown names fall back to linear)
  }
}

// Stable sort by key time (copy).
export function sortKeys(keys) {
  return (keys || [])
    .map((k, i) => ({ k, i }))
    .sort((a, b) => Number(a.k.t) - Number(b.k.t) || a.i - b.i)
    .map((x) => x.k);
}

// Index i with keys[i].t <= t < keys[i+1].t  (assumes sorted, keys[0].t <= t < last.t).
function segmentIndex(keys, t) {
  let lo = 0;
  let hi = keys.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (keys[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function lerp(a, b, k) {
  return a + (b - a) * k;
}

function lerp3(a, b, k) {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

// Vector (pos / rot / scale) track. Holds first value before the first key, last value after the last.
export function evalVec(keys, t) {
  const n = keys.length;
  if (!n) return null;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  const i = segmentIndex(keys, t);
  const a = keys[i];
  const b = keys[i + 1];
  const dt = b.t - a.t;
  const u = dt > 0 ? (t - a.t) / dt : 1;
  return lerp3(a.v, b.v, ease(a.ease, u));
}

// Numeric (emissive) track.
export function evalNum(keys, t) {
  const n = keys.length;
  if (!n) return null;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  const i = segmentIndex(keys, t);
  const a = keys[i];
  const b = keys[i + 1];
  const dt = b.t - a.t;
  const u = dt > 0 ? (t - a.t) / dt : 1;
  return lerp(a.v, b.v, ease(a.ease, u));
}

// Color track: keys carry [r, g, b] in sRGB 0..255; lerped per channel in sRGB.
export function evalColorAt(keys, t) {
  const n = keys.length;
  if (!n) return null;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  const i = segmentIndex(keys, t);
  const a = keys[i];
  const b = keys[i + 1];
  const dt = b.t - a.t;
  const u = dt > 0 ? (t - a.t) / dt : 1;
  return lerp3(a.v, b.v, ease(a.ease, u));
}

// visible is always a step: value of the latest key with t_key <= t.
// Before the first key it holds the first key's value (spec: tracks hold the first key before it).
export function evalStep(keys, t) {
  if (!keys.length) return undefined;
  let v = keys[0].v;
  for (const k of keys) {
    if (k.t <= t) v = k.v;
    else break;
  }
  return v;
}

// Camera keys: { t, pos, look, ease?, cut? }.
// - ease belongs to the segment that starts at the key.
// - A key with cut: true is jumped to at its time t; the segment before it does not interpolate
//   toward it (it holds the previous key's value until the cut time).
export function evalCamera(keys, t) {
  const n = keys.length;
  if (!n) return { pos: [0, 3, 11], look: [0, 3, 0] };
  const at = (k) => ({ pos: k.pos, look: k.look });
  if (t <= keys[0].t) return at(keys[0]);
  if (t >= keys[n - 1].t) return at(keys[n - 1]);
  const i = segmentIndex(keys, t);
  const a = keys[i];
  const b = keys[i + 1];
  if (b.cut) return at(a);
  const dt = b.t - a.t;
  const u = dt > 0 ? (t - a.t) / dt : 1;
  const k = ease(a.ease, u);
  return { pos: lerp3(a.pos, b.pos, k), look: lerp3(a.look, b.look, k) };
}

// Word-wrap to lines of at most `max` characters. Single words longer than `max` are hard-split.
export function wrapLines(text, max = MAX_LINE) {
  const words = [];
  for (const w of String(text ?? '').trim().split(/\s+/)) {
    if (!w) continue;
    if (w.length <= max) {
      words.push(w);
    } else {
      for (let i = 0; i < w.length; i += max) words.push(w.slice(i, i + max));
    }
  }
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= max) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

// Fallback captions when build/subtitles.json does not exist:
// each shot's narration is spread evenly across the shot (2 lines x 28 chars per entry).
export function fallbackSubtitles(video) {
  const out = [];
  for (const shot of video?.shots || []) {
    const text = String(shot?.narration ?? '').replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim(); // voice tags like [chuckling] are never shown
    if (!text) continue;
    const start = Number(shot.start);
    const end = Number(shot.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const lines = wrapLines(text, MAX_LINE);
    const chunks = [];
    for (let i = 0; i < lines.length; i += MAX_LINES) chunks.push(lines.slice(i, i + MAX_LINES));
    const span = (end - start) / chunks.length;
    chunks.forEach((c, j) =>
      out.push({ start: start + j * span, end: start + (j + 1) * span, lines: c })
    );
  }
  return out;
}

// Normalise entries from build/subtitles.json: [{ start, end, lines: [...] }] (or { start, end, text }).
export function normalizeSubtitles(subs) {
  const out = [];
  if (!Array.isArray(subs)) return out;
  for (const e of subs) {
    if (!e || typeof e !== 'object') continue;
    const start = Number(e.start);
    const end = Number(e.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    let lines;
    if (Array.isArray(e.lines)) lines = e.lines.map((l) => String(l));
    else if (typeof e.lines === 'string') lines = wrapLines(e.lines, MAX_LINE);
    else if (typeof e.text === 'string') lines = wrapLines(e.text, MAX_LINE);
    else continue;
    lines = lines.filter((l) => l.length > 0).slice(0, MAX_LINES);
    if (!lines.length) continue;
    out.push({ start, end, lines });
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}
