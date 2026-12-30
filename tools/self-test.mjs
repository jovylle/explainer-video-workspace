#!/usr/bin/env node
// The single check command for this repo: `npm run check`.
// Tests the tools against a local mock of the ElevenLabs API (no network, no real key) and checks every example.
// It does NOT test the real ElevenLabs API and does NOT render pictures (that needs an engine; see docs/qa.md).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { ROOT, run, ffmpegPath, readJSON, writeJSON, mediaDuration } from "./lib/common.mjs";

const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? "\n      " + detail : ""}`);
};
const node = (script, args, env = {}) =>
  new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(ROOT, "tools", script), ...args], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => resolve({ code, out }));
  });

const FF = ffmpegPath();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "evw-selftest-"));
const KEY = "test-key-not-real-12345";

// ---- mock ElevenLabs server
function tone(seconds, noise = false) {
  const src = noise ? `anoisesrc=d=${seconds}:c=pink:r=44100` : `sine=f=220:d=${seconds}:r=44100`;
  const f = path.join(tmp, `mock-${Math.random().toString(36).slice(2)}.mp3`);
  const r = run(FF, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", src, "-ac", "1", f]);
  if (r.code !== 0) throw new Error("mock tone failed: " + r.stderr);
  const b = fs.readFileSync(f);
  fs.rmSync(f);
  return b;
}
let slowFirst = false;
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    if (req.headers["xi-api-key"] !== KEY) {
      res.writeHead(401, { "content-type": "application/json" });
      return res.end('{"detail":"invalid key"}');
    }
    const j = body ? JSON.parse(body) : {};
    if (req.url.startsWith("/v1/text-to-speech/") && req.url.includes("/with-timestamps")) {
      const text = j.text;
      const speed = j.voice_settings?.speed || 1;
      const secs = (text.length * 0.07) / speed + (slowFirst && text.startsWith("Una") && speed === 1 ? 4 : 0);
      const n = text.length;
      const al = { characters: [...text], character_start_times_seconds: [], character_end_times_seconds: [] };
      for (let i = 0; i < n; i++) {
        al.character_start_times_seconds.push((i / n) * secs);
        al.character_end_times_seconds.push(((i + 1) / n) * secs);
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ audio_base64: tone(secs).toString("base64"), alignment: al }));
    }
    if (req.url.startsWith("/v1/sound-generation")) {
      res.writeHead(200, { "content-type": "audio/mpeg" });
      return res.end(tone(j.duration_seconds || 1, true));
    }
    res.writeHead(404);
    res.end();
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const env = { ELEVENLABS_API_KEY: KEY, ELEVENLABS_BASE_URL: base, ELEVENLABS_VOICE_ID: "voice123" };

try {
  // ---- 1. examples pass the structure and geometry checks
  const examples = fs.readdirSync(path.join(ROOT, "examples"), { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, "examples", d.name, "video.json")));
  for (const ex of examples) {
    const dir = path.join(ROOT, "examples", ex.name);
    let r = await node("spec-check.mjs", [dir]);
    check(`example ${ex.name}: spec-check`, r.code === 0, r.out);
    r = await node("geometry-gate.mjs", [dir]);
    check(`example ${ex.name}: geometry-gate`, r.code === 0, r.out);
  }

  // ---- 2. full audio chain against the mock API
  const proj = path.join(tmp, "p1");
  fs.mkdirSync(proj);
  for (const f of ["video.json", "scene.json"]) fs.copyFileSync(path.join(ROOT, "examples", "ulan", f), path.join(proj, f));
  let r = await node("voice.mjs", [proj], env);
  check("voice: elevenlabs path writes voice.json with word timings", r.code === 0 && fs.existsSync(path.join(proj, "build", "voice.json")), r.out);
  const voice = fs.existsSync(path.join(proj, "build", "voice.json")) ? readJSON(path.join(proj, "build", "voice.json")) : { shots: {} };
  check("voice: every shot has words with start < end", Object.values(voice.shots).length === 4 && Object.values(voice.shots).every((s) => s.words.length > 3 && s.words.every((w) => w.end > w.start)));
  r = await node("subtitles.mjs", [proj]);
  const subs = readJSON(path.join(proj, "build", "subtitles.json"));
  check("subtitles: lines are at most 28 characters and at most 2 per entry", r.code === 0 && subs.every((s) => s.lines.length <= 2 && s.lines.every((l) => l.length <= 28)), r.out);
  check("subtitles: srt written", fs.existsSync(path.join(proj, "build", "subtitles.srt")));
  r = await node("sfx.mjs", [proj, "--provider", "elevenlabs"], env);
  check("sfx: elevenlabs path writes every cue and the ambience", r.code === 0 && readJSON(path.join(proj, "build", "sfx.json")).cues.length === 6, r.out);
  r = await node("mix.mjs", [proj]);
  const dur = fs.existsSync(path.join(proj, "build", "audio.m4a")) ? mediaDuration(path.join(proj, "build", "audio.m4a")) : -1;
  check("mix: audio is exactly the video duration (24 s)", r.code === 0 && Math.abs(dur - 24) < 0.05, r.out + ` duration=${dur}`);

  // ---- 3. caching: a second run makes no new requests
  r = await node("voice.mjs", [proj], env);
  check("voice: second run uses the cache", r.code === 0 && !r.out.includes("spoke "), r.out);

  // ---- 4. failure paths
  r = await node("voice.mjs", [proj, "--force"], { ...env, ELEVENLABS_API_KEY: "wrong-key" });
  check("voice: a rejected key stops with the HTTP status", r.code !== 0 && r.out.includes("HTTP 401"), r.out);
  check("voice: the key value is never printed", !r.out.includes("wrong-key") && !r.out.includes(KEY));
  slowFirst = true;
  const proj2 = path.join(tmp, "p2");
  fs.mkdirSync(proj2);
  for (const f of ["video.json", "scene.json"]) fs.copyFileSync(path.join(ROOT, "examples", "ulan", f), path.join(proj2, f));
  const v2 = readJSON(path.join(proj2, "video.json"));
  v2.shots[0].narration = "Una, iniinit ng araw ang tubig sa dagat at sa lahat ng dako ng mundo ngayon din.";
  writeJSON(path.join(proj2, "video.json"), v2);
  r = await node("voice.mjs", [proj2, "--no-fit"], env);
  check("voice: narration too long for its shot is rejected", r.code !== 0 && r.out.includes("must end by"), r.out);
  slowFirst = false;

  // ---- 4b. manual workflow: the user makes audio on the ElevenLabs website, no key
  const man = path.join(tmp, "manual");
  fs.mkdirSync(path.join(man, "voice"), { recursive: true });
  for (const f of ["video.json", "scene.json"]) fs.copyFileSync(path.join(ROOT, "examples", "ulan", f), path.join(man, f));
  const noKey = { ELEVENLABS_API_KEY: "", ELEVENLABS_VOICE_ID: "" };
  r = await node("script-sheet.mjs", [man], noKey);
  check("script sheet: lists every line, file names and the playground link", r.code === 0 && r.out.includes("speech-synthesis/text-to-speech") && r.out.includes("ONE narration") && r.out.includes("init, akyat, ulap, ulan") && r.out.includes("done download") && r.out.includes("```"), r.out);
  r = await node("script-sheet.mjs", [man, "--copy"], noKey);
  check("script sheet: --copy copies the whole narration", r.code === 0 && r.out.includes("4 paragraphs"), r.out);
  r = await node("voice.mjs", [man], noKey);
  check("voice manual: missing files stop with exit code 3 and name the file", r.code === 3 && r.out.includes("missing  init"), r.out);
  const mshots = readJSON(path.join(man, "video.json")).shots;
  for (const s of mshots) fs.writeFileSync(path.join(man, "voice", `${s.id}.mp3`), tone(3));
  r = await node("voice.mjs", [man], noKey);
  check("voice manual: uses the user's files without any key", r.code === 0 && readJSON(path.join(man, "build", "voice.json")).provider === "manual", r.out);
  fs.writeFileSync(path.join(man, "voice", `${mshots[0].id}.mp3`), tone(7));
  r = await node("voice.mjs", [man], noKey);
  check("voice manual: a slightly long file is sped up, a far too long one is rejected", r.code !== 0 && r.out.includes("must end by"), r.out);
  fs.writeFileSync(path.join(man, "voice", `${mshots[0].id}.mp3`), tone(5.7));
  r = await node("voice.mjs", [man], noKey);
  check("voice manual: speeds up a file that is a little too long", r.code === 0 && r.out.includes("sped up"), r.out);
  r = await node("sfx.mjs", [man], noKey);
  check("sfx manual: placeholders fill in when you made no files", r.code === 0 && readJSON(path.join(man, "build", "sfx.json")).cues.length === 6, r.out);

  // ---- 4c. collecting the user's downloads
  const col = path.join(tmp, "collect");
  fs.mkdirSync(col, { recursive: true });
  for (const f of ["video.json", "scene.json"]) fs.copyFileSync(path.join(ROOT, "examples", "ulan", f), path.join(col, f));
  const dl = path.join(tmp, "downloads");
  fs.mkdirSync(dl);
  const now = Date.now() / 1000;
  fs.writeFileSync(path.join(dl, "old.mp3"), tone(3));
  fs.utimesSync(path.join(dl, "old.mp3"), now - 86400, now - 86400);
  fs.writeFileSync(path.join(dl, "notes.txt"), "not audio");
  r = await node("collect-audio.mjs", [col, "--per-line", "--from", dl], noKey);
  check("collect: nothing recent in the folder gives exit code 4", r.code === 4, r.out);
  for (let i = 0; i < 4; i++) {
    const f = path.join(dl, `ElevenLabs_test_${i}.mp3`);
    fs.writeFileSync(f, tone(3));
    fs.utimesSync(f, now - 400 + i * 60, now - 400 + i * 60);
  }
  r = await node("collect-audio.mjs", [col, "--per-line", "--from", dl], noKey);
  check("collect: shows the plan and copies nothing without --apply", r.code === 0 && r.out.includes("init  <-  ElevenLabs_test_0.mp3") && !fs.existsSync(path.join(col, "voice")), r.out);
  r = await node("collect-audio.mjs", [col, "--per-line", "--from", dl, "--apply"], noKey);
  check("collect: --apply copies oldest download to the first line", r.code === 0 && fs.existsSync(path.join(col, "voice", "init.mp3")) && fs.existsSync(path.join(dl, "ElevenLabs_test_0.mp3")), r.out);
  fs.writeFileSync(path.join(dl, "ElevenLabs_test_extra.mp3"), tone(3));
  fs.rmSync(path.join(col, "voice", "ulap.mp3"));
  r = await node("collect-audio.mjs", [col, "--per-line", "--from", dl], noKey);
  check("collect: a different number of files and lines stops with exit code 5", r.code === 5, r.out);
  r = await node("voice.mjs", [col], noKey);
  check("collect then voice: the copied files are accepted", r.code === 3 && r.out.includes("missing  ulap"), r.out);

  // ---- 4d. one whole narration file is cut into the shots
  const one = path.join(tmp, "onefile");
  fs.mkdirSync(path.join(one, "voice"), { recursive: true });
  for (const f of ["video.json", "scene.json"]) fs.copyFileSync(path.join(ROOT, "examples", "ulan", f), path.join(one, f));
  const fullArgs = [];
  for (let i = 0; i < 4; i++) fullArgs.push("-f", "lavfi", "-t", "2.5", "-i", "sine=f=220:r=44100", "-f", "lavfi", "-t", "0.5", "-i", "anullsrc=r=44100:cl=mono");
  const fl = "[0][1][2][3][4][5][6][7]concat=n=8:v=0:a=1[a]";
  r = run(FF, ["-y", "-loglevel", "error", ...fullArgs, "-filter_complex", fl, "-map", "[a]", path.join(one, "voice", "full.mp3")]);
  check("full narration: test file made", r.code === 0, r.stderr);
  r = await node("voice.mjs", [one], noKey);
  const vj = fs.existsSync(path.join(one, "build", "voice.json")) ? readJSON(path.join(one, "build", "voice.json")) : null;
  check("full narration: one file is split into one clip per shot", r.code === 0 && r.out.includes("split") && vj && Object.keys(vj.shots).length === 4, r.out);

  // ---- 4d2. voice tags never reach captions
  const tg = path.join(tmp, "tags");
  fs.mkdirSync(tg, { recursive: true });
  const tv = readJSON(path.join(ROOT, "examples", "ulan", "video.json"));
  tv.shots[0].narration = "[chuckling] Una, iniinit ng araw ang tubig sa dagat.";
  writeJSON(path.join(tg, "video.json"), tv);
  fs.copyFileSync(path.join(ROOT, "examples", "ulan", "scene.json"), path.join(tg, "scene.json"));
  r = await node("subtitles.mjs", [tg], noKey);
  const tsub = fs.existsSync(path.join(tg, "build", "subtitles.json")) ? fs.readFileSync(path.join(tg, "build", "subtitles.json"), "utf8") : "";
  check("subtitles: [voice tags] are not shown in captions", r.code === 0 && tsub.includes("Una") && !tsub.includes("chuckling"), r.out + tsub.slice(0, 200));

  // ---- 4e. environment kit
  for (const biome of ["barrio", "bundok"]) {
    const ev = path.join(tmp, "env-" + biome);
    fs.mkdirSync(ev, { recursive: true });
    for (const f of ["video.json", "scene.json"]) fs.copyFileSync(path.join(ROOT, "examples", "ulan", f), path.join(ev, f));
    r = await node("env-kit.mjs", [ev, "--biome", biome, "--seed", "2"], noKey);
    check(`env-kit ${biome}: writes environment objects`, r.code === 0 && r.out.includes("environment objects"), r.out);
    r = await node("spec-check.mjs", [ev], noKey);
    check(`env-kit ${biome}: scene passes spec-check`, r.code === 0, r.out);
    r = await node("geometry-gate.mjs", [ev], noKey);
    check(`env-kit ${biome}: scene passes the geometry gate (nothing overlaps, nothing sinks)`, r.code === 0, r.out.slice(-400));
  }

  // ---- 4f. face kit: faces on two heads (woman with emotion changes and talking, man with a salakot)
  {
    const fc = path.join(tmp, "faces");
    fs.mkdirSync(fc);
    fs.copyFileSync(path.join(ROOT, "examples", "ulan", "video.json"), path.join(fc, "video.json"));
    const s0 = readJSON(path.join(ROOT, "examples", "ulan", "scene.json"));
    s0.objects.push({ id: "head_a", shape: "sphere", size: [0.8, 0.9, 0.8], pos: [-3, 2, 3], color: "#c68a5a", segments: 10 });
    s0.objects.push({ id: "head_b", shape: "sphere", size: [0.8, 0.9, 0.8], pos: [3, 2, 3], color: "#7a4a2c", segments: 10 });
    writeJSON(path.join(fc, "scene.json"), s0);
    r = await node("face-kit.mjs", [fc, "--parent", "head_a", "--name", "lola", "--style", "woman", "--timeline", "0:neutral,3:laughing,8:sad,14:surprised", "--talk", "all"]);
    const r2 = await node("face-kit.mjs", [fc, "--parent", "head_b", "--name", "ben", "--style", "man", "--hat", "salakot", "--emotion", "thinking"]);
    const sf = readJSON(path.join(fc, "scene.json"));
    const nA = sf.objects.filter((o) => o.id.startsWith("face_lola_")).length, nB = sf.objects.filter((o) => o.id.startsWith("face_ben_")).length;
    check("face-kit: writes two faces (25 to 45 parts each, parented to the head, with tracks)", r.code === 0 && r2.code === 0 && nA >= 25 && nA <= 45 && nB >= 25 && nB <= 45 && sf.objects.filter((o) => o.id.startsWith("face_")).every((o) => o.parent) && sf.tracks.some((t) => t.target === "face_lola_mouth"), r.out + r2.out + ` parts=${nA},${nB}`);
    await node("face-kit.mjs", [fc, "--parent", "head_a", "--name", "lola", "--style", "woman", "--timeline", "0:neutral,3:laughing,8:sad,14:surprised", "--talk", "all"]);
    check("face-kit: running again replaces the face instead of adding a second one", readJSON(path.join(fc, "scene.json")).objects.filter((o) => o.id.startsWith("face_lola_")).length === nA);
    r = await node("spec-check.mjs", [fc]);
    check("face-kit: scene passes spec-check", r.code === 0, r.out);
    r = await node("geometry-gate.mjs", [fc]);
    check("face-kit: scene passes the geometry gate (woman + man with salakot)", r.code === 0, r.out.slice(-400));
    for (const lk of ["anime-soft", "anime-sparkle", "anime-sharp", "chibi", "anime-calm"]) {
      const la = await node("face-kit.mjs", [fc, "--parent", "head_a", "--name", "lola", "--style", "woman", "--look", lk, "--timeline", "0:neutral,3:happy,8:angry,14:surprised", "--talk", "all"]);
      const n = readJSON(path.join(fc, "scene.json")).objects.filter((o) => o.id.startsWith("face_lola_")).length;
      const sp = await node("spec-check.mjs", [fc]), gt = await node("geometry-gate.mjs", [fc]);
      check(`face-kit --look ${lk}: builds (25 to 90 parts), spec-check ok, gate ok`, la.code === 0 && n >= 25 && n <= 90 && sp.code === 0 && gt.code === 0, la.out + sp.out + gt.out.slice(-300) + ` parts=${n}`);
    }
    for (const [k, hs] of ["long", "bob", "short", "spiky", "ponytail", "twintails", "bun"].entries()) {
      const hat = ["none", "salakot", "straw", "cap"][k % 4];
      const la = await node("face-kit.mjs", [fc, "--parent", "head_a", "--name", "lola", "--style", "woman", "--look", "anime-soft", "--hair-style", hs, "--hat", hat, "--timeline", "0:neutral,3:embarrassed,8:sleepy,14:surprised", "--talk", "all"]);
      const n = readJSON(path.join(fc, "scene.json")).objects.filter((o) => o.id.startsWith("face_lola_")).length;
      const sp = await node("spec-check.mjs", [fc]), gt = await node("geometry-gate.mjs", [fc]);
      check(`face-kit --hair-style ${hs} (hat ${hat}): builds (under 90 parts), spec-check ok, gate ok`, la.code === 0 && n <= 90 && sp.code === 0 && gt.code === 0, la.out + sp.out + gt.out.slice(-300) + ` parts=${n}`);
    }
    r = await node("face-kit.mjs", [fc, "--parent", "head_a", "--name", "lola", "--hair-style", "mohawk"]);
    check("face-kit: an unknown --hair-style is rejected", r.code !== 0 && r.out.includes("--hair-style"), r.out);
    r = await node("face-kit.mjs", [fc, "--parent", "head_a", "--name", "lola", "--emotion", "grumpy"]);
    check("face-kit: an unknown emotion is rejected", r.code !== 0 && r.out.includes("unknown emotion"), r.out);
  }

  // ---- 5. the gates catch deliberate defects
  const bad = path.join(tmp, "bad");
  fs.mkdirSync(bad);
  fs.copyFileSync(path.join(ROOT, "examples", "ulan", "video.json"), path.join(bad, "video.json"));
  const sc = readJSON(path.join(ROOT, "examples", "ulan", "scene.json"));
  sc.objects.push({ id: "crate1", shape: "box", size: [1, 1, 1], pos: [3, 0.5, 0], color: "#aa5522" });
  sc.objects.push({ id: "crate2", shape: "box", size: [1, 1, 1], pos: [3.4, 0.5, 0.2], color: "#aa5522" });
  sc.objects.push({ id: "ball", shape: "sphere", size: [1, 1, 1], pos: [-3, -1, 0], color: "#ffffff" });
  sc.objects.push({ id: "mover", shape: "box", size: [0.4, 0.4, 0.4], pos: [0, 2, 0], color: "#00ff00" });
  sc.tracks.push({ target: "mover", prop: "pos", keys: [{ t: 0, v: [-2, 2, 0] }, { t: 10, v: [-2, 2, 0] }, { t: 10.01, v: [2, 2, 0] }] });
  writeJSON(path.join(bad, "scene.json"), sc);
  r = await node("geometry-gate.mjs", [bad]);
  check("gate: catches overlapping crates", r.code !== 0 && r.out.includes("crate1 x crate2"), r.out);
  check("gate: catches a ball below the ground", r.out.includes("below-ground") && r.out.includes("ball"), r.out);
  check("gate: catches a one-frame snap", r.out.includes("snap-move") && r.out.includes("mover"), r.out);
  const gap = readJSON(path.join(ROOT, "examples", "ulan", "video.json"));
  gap.shots[1].start = 6.5;
  fs.mkdirSync(path.join(tmp, "gap"));
  writeJSON(path.join(tmp, "gap", "video.json"), gap);
  fs.copyFileSync(path.join(ROOT, "examples", "ulan", "scene.json"), path.join(tmp, "gap", "scene.json"));
  r = await node("spec-check.mjs", [path.join(tmp, "gap")]);
  check("spec-check: catches a gap between shots", r.code !== 0 && r.out.includes("must equal the previous end"), r.out);
} finally {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
