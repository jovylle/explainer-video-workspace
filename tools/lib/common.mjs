// Shared helpers. Node 20+, no dependencies, works on macOS, Windows and Linux.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const IS_WIN = process.platform === "win32";
export const IS_MAC = process.platform === "darwin";

/** Read KEY=VALUE lines from .env into process.env (never overrides real environment). Never prints values. */
export function loadEnv(file = path.join(ROOT, ".env")) {
  if (!fs.existsSync(file)) return false;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (val && process.env[key] === undefined) process.env[key] = val;
  }
  return true;
}

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) out[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) out[a.slice(2)] = argv[++i];
      else out[a.slice(2)] = true;
    } else out._.push(a);
  }
  return out;
}

export function readJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`cannot read JSON ${file}: ${e.message}`);
  }
}
export function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

export function projectPaths(dir) {
  const p = path.resolve(dir);
  return {
    dir: p,
    video: path.join(p, "video.json"),
    scene: path.join(p, "scene.json"),
    build: path.join(p, "build"),
    out: path.join(p, "out"),
  };
}

export function loadProject(dir) {
  const p = projectPaths(dir);
  if (!fs.existsSync(p.video)) throw new Error(`missing ${p.video}`);
  if (!fs.existsSync(p.scene)) throw new Error(`missing ${p.scene}`);
  return { ...p, videoSpec: readJSON(p.video), sceneSpec: readJSON(p.scene) };
}

const EXTRA_DIRS = IS_WIN
  ? ["C:\\Program Files\\ffmpeg\\bin", "C:\\ffmpeg\\bin", path.join(os.homedir(), "AppData", "Local", "Microsoft", "WinGet", "Links")]
  : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];

/** Find an executable: env var override, PATH, then common install folders. Returns a path or null. */
export function findBin(name, envVar) {
  if (envVar && process.env[envVar] && fs.existsSync(process.env[envVar])) return process.env[envVar];
  const exts = IS_WIN ? [".exe", ".cmd", ".bat", ""] : [""];
  const dirs = (process.env.PATH || "").split(path.delimiter).concat(EXTRA_DIRS);
  for (const d of dirs) {
    for (const e of exts) {
      const f = path.join(d, name + e);
      try {
        if (fs.statSync(f).isFile()) return f;
      } catch {}
    }
  }
  return null;
}

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...opts });
  return { code: r.status ?? -1, stdout: r.stdout || "", stderr: r.stderr || "", error: r.error };
}

export function ffmpegPath() {
  const f = findBin("ffmpeg", "FFMPEG");
  if (!f) throw new Error("ffmpeg not found. Install it (see SETUP.md) or set FFMPEG to its full path.");
  return f;
}
export function ffprobePath() {
  const f = findBin("ffprobe", "FFPROBE") || (process.env.FFMPEG ? path.join(path.dirname(process.env.FFMPEG), "ffprobe" + (IS_WIN ? ".exe" : "")) : null);
  if (!f || !fs.existsSync(f)) throw new Error("ffprobe not found next to ffmpeg.");
  return f;
}

/** Duration in seconds of a media file. */
export function mediaDuration(file) {
  const r = run(ffprobePath(), ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  const d = parseFloat(r.stdout);
  if (!(d >= 0)) throw new Error(`ffprobe could not read duration of ${file}`);
  return d;
}

export function sha8(...parts) {
  return crypto.createHash("sha1").update(parts.join("\u0001")).digest("hex").slice(0, 8);
}

export function freeDiskGB(dir) {
  try {
    const s = fs.statfsSync(dir);
    return (Number(s.bavail) * Number(s.bsize)) / 1e9;
  } catch {
    return null;
  }
}

export function log(...a) {
  console.log(...a);
}
export function die(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}
