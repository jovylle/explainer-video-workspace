#!/usr/bin/env node
// Subtitles (captions) from voice word timings. Falls back to evenly spread narration when there is no voice yet.
// usage: node tools/subtitles.mjs <project-dir>
// Writes build/subtitles.json (used by both engines) and build/subtitles.srt
import fs from "node:fs";
import path from "node:path";
import { loadProject, readJSON, writeJSON, die, log } from "./lib/common.mjs";
import { validateSubtitles } from "./lib/spec.mjs";

const dir = process.argv[2];
if (!dir) die("usage: node tools/subtitles.mjs <project-dir>");
const p = loadProject(dir);
const v = p.videoSpec;
const voiceFile = path.join(p.build, "voice.json");
const voice = fs.existsSync(voiceFile) ? readJSON(voiceFile) : null;
const MAXLINE = 28;
const SENT_END = /[.!?…]$/;

function evenWords(text, a, b) {
  const ws = text.split(/\s+/).filter(Boolean);
  const total = ws.reduce((n, w) => n + w.length + 1, 0) || 1;
  let t = a;
  return ws.map((w) => {
    const d = ((w.length + 1) / total) * (b - a);
    const o = { word: w, start: t, end: t + d * 0.92 };
    t += d;
    return o;
  });
}

/** Greedy: fill up to 2 lines of MAXLINE chars; break after sentence end. */
function chunk(words) {
  const out = [];
  let lines = [""];
  let ws = [];
  const flush = () => {
    if (!ws.length) return;
    out.push({ start: ws[0].start, end: ws[ws.length - 1].end, lines: lines.filter(Boolean), ws });
    lines = [""];
    ws = [];
  };
  for (const w of words) {
    const cur = lines[lines.length - 1];
    const next = cur ? cur + " " + w.word : w.word;
    if (next.length <= MAXLINE) lines[lines.length - 1] = next;
    else if (lines.length < 2) lines.push(w.word);
    else {
      flush();
      lines = [w.word];
    }
    ws.push(w);
    if (SENT_END.test(w.word)) flush();
  }
  flush();
  // a lone last word on its own caption looks bad: pull one word over from the caption before it
  for (let i = 1; i < out.length; i++) {
    const p = out[i - 1], c = out[i];
    if (c.ws.length === 1 && p.ws.length > 2 && !SENT_END.test(p.ws[p.ws.length - 1].word)) {
      c.ws.unshift(p.ws.pop());
      for (const x of [p, c]) {
        const l = [""];
        for (const w of x.ws) { const n = l[l.length - 1] ? l[l.length - 1] + " " + w.word : w.word; if (n.length <= MAXLINE || l.length > 1) l[l.length - 1] = n; else l.push(w.word); }
        x.lines = l; x.start = x.ws[0].start; x.end = x.ws[x.ws.length - 1].end;
      }
    }
  }
  return out.map(({ ws, ...r }) => r);
}

const subs = [];
for (const s of v.shots) {
  if (!s.narration.trim()) continue;
  const vs = voice?.shots?.[s.id];
  const words = vs ? vs.words : evenWords(s.narration.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim(), s.start + 0.12, s.end - 0.1);
  for (const c of chunk(words)) {
    const nextLimit = s.end;
    subs.push({ start: +c.start.toFixed(3), end: +Math.min(c.end + 0.25, nextLimit - 0.02).toFixed(3), lines: c.lines });
  }
}
// make sure entries never overlap
for (let i = 1; i < subs.length; i++) if (subs[i].start < subs[i - 1].end) subs[i - 1].end = Math.max(subs[i - 1].start + 0.1, subs[i].start - 0.02);

const errors = validateSubtitles(subs, v);
if (errors.length) {
  for (const e of errors) log("FAIL  " + e);
  process.exit(1);
}
writeJSON(path.join(p.build, "subtitles.json"), subs);
const ts = (t) => {
  const ms = Math.round(t * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
  const sec = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, "0")}`;
};
fs.writeFileSync(path.join(p.build, "subtitles.srt"), subs.map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.lines.join("\n")}\n`).join("\n"));
log(`PASS  subtitles: ${subs.length} entries (${voice ? "from voice timings" : "spread evenly, no voice yet"}) -> build/subtitles.json, build/subtitles.srt`);
