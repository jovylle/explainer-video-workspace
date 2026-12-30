#!/usr/bin/env node
// Godot renderer wrapper for the evw spec (docs/spec.md).
//
//   node engines/godot/render.mjs --project <dir> [--stills 2.0,8.5] [--out <file.mp4>] [--compat]
//
// Stills:  renders one PNG per time into <project>/out/stills/s_<t>.png and prints one line per file.
// Movie:   records every frame with Godot Movie Maker (AVI), transcodes to silent H.264 yuv420p,
//          deletes the AVI and prints the output path.
// Godot needs a real window for Movie Maker, so --headless is never passed.
//
// Only node: built-ins are used, and every child process is spawned with an argument array (no shell),
// so the same script runs on macOS, Linux and Windows.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE_DIR = path.dirname(fileURLToPath(import.meta.url));

function die(msg) {
  process.stderr.write(`render.mjs: ${msg}\n`);
  process.exit(1);
}

function usage() {
  process.stdout.write(
    'usage: node engines/godot/render.mjs --project <dir> [--stills 2.0,8.5] [--out <file.mp4>] [--compat]\n'
  );
}

function parseArgs(argv) {
  const opts = { project: null, stills: null, out: null, compat: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' || a === '--stills' || a === '--out') {
      const v = argv[i + 1];
      if (v === undefined) die(`missing value for ${a}`);
      i += 1;
      if (a === '--project') opts.project = v;
      else if (a === '--stills') opts.stills = v;
      else opts.out = v;
    } else if (a.startsWith('--project=')) {
      opts.project = a.slice('--project='.length);
    } else if (a.startsWith('--stills=')) {
      opts.stills = a.slice('--stills='.length);
    } else if (a.startsWith('--out=')) {
      opts.out = a.slice('--out='.length);
    } else if (a === '--compat') {
      opts.compat = true;
    } else if (a === '--help' || a === '-h') {
      usage();
      process.exit(0);
    } else {
      die(`unknown argument: ${a}`);
    }
  }
  return opts;
}

function isExecutableFile(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function searchDirs(names, dirs) {
  for (const d of dirs) {
    if (!d) continue;
    for (const n of names) {
      const p = path.join(d, n);
      if (isExecutableFile(p)) return p;
    }
  }
  return null;
}

// Looks up a tool from an env override, then PATH, then extra directories.
function findTool(envVar, names, extraDirs) {
  const override = process.env[envVar];
  if (override && override.trim() !== '') {
    const o = override.trim();
    if (isExecutableFile(o)) return o;
    if (!o.includes(path.sep) && !o.includes('/')) {
      // A bare command name stored in the env var: search PATH for it.
      const dirs = [path.dirname(o), ...pathDirs(), ...extraDirs];
      const found = searchDirs([path.basename(o)], dirs);
      if (found) return found;
    }
    die(`${envVar}=${o} was not found or is not executable`);
  }
  const found = searchDirs(names, [...pathDirs(), ...extraDirs]);
  return found;
}

function pathDirs() {
  const raw = process.env.PATH || process.env.Path || '';
  return raw.split(path.delimiter).filter(Boolean);
}

function resolveGodot() {
  const names = process.platform === 'win32' ? ['godot.exe', 'godot'] : ['godot', 'Godot'];
  const extra = [];
  if (process.platform === 'darwin') {
    extra.push('/opt/homebrew/bin', '/usr/local/bin', '/Applications/Godot.app/Contents/MacOS');
  }
  const g = findTool('GODOT', names, extra);
  if (!g) die('Godot 4.8 not found: set the GODOT environment variable or put godot on PATH');
  return g;
}

function resolveFfmpeg() {
  const names = process.platform === 'win32' ? ['ffmpeg.exe', 'ffmpeg'] : ['ffmpeg'];
  const extra = [];
  if (process.platform === 'darwin') extra.push('/opt/homebrew/bin', '/usr/local/bin');
  const f = findTool('FFMPEG', names, extra);
  if (!f) die('ffmpeg not found: set the FFMPEG environment variable or put ffmpeg on PATH');
  return f;
}

function run(bin, args, label) {
  const res = spawnSync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: false,
  });
  if (res.error) die(`failed to start ${label} (${bin}): ${res.error.message}`);
  return res;
}

function dumpOutput(res) {
  const out = `${res.stdout || ''}${res.stderr || ''}`.trim();
  if (out) process.stderr.write(out + '\n');
}

function sceneLineOf(text) {
  const m = /^SCENE\b.*$/m.exec(text || '');
  return m ? m[0].trim() : null;
}

function rmrf(p) {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch {
    // best effort cleanup
  }
}

function godotArgs(moviePath, fps, frames, projectDir, compat, extraUserArgs) {
  const args = [
    '--path', ENGINE_DIR,
    'res://scenes/main.tscn',
    '--write-movie', moviePath,
    '--fixed-fps', String(fps),
    '--quit-after', String(frames),
  ];
  if (compat) args.push('--rendering-method', 'gl_compatibility');
  args.push('--', `--project=${projectDir}`);
  for (const a of extraUserArgs) args.push(a);
  if (compat) args.push('--compat');
  return args;
}

function readVideoJson(projectDir) {
  const vpath = path.join(projectDir, 'video.json');
  const spath = path.join(projectDir, 'scene.json');
  if (!fs.existsSync(vpath)) die(`video.json not found in ${projectDir}`);
  if (!fs.existsSync(spath)) die(`scene.json not found in ${projectDir}`);
  let video;
  try {
    video = JSON.parse(fs.readFileSync(vpath, 'utf8'));
  } catch (err) {
    die(`video.json is not valid JSON: ${err.message}`);
  }
  const fmt = (video && typeof video.format === 'object' && video.format) || {};
  const width = Number.isFinite(Number(fmt.width)) ? Number(fmt.width) : 1080;
  const height = Number.isFinite(Number(fmt.height)) ? Number(fmt.height) : 1920;
  const fps = Number.isFinite(Number(fmt.fps)) && Number(fmt.fps) > 0 ? Number(fmt.fps) : 30;
  const duration = Number(video.duration);
  const id = typeof video.id === 'string' && video.id ? video.id : path.basename(projectDir);
  return { width, height, fps, duration, id };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.project) {
    usage();
    die('missing --project <dir>');
  }
  const projectDir = path.resolve(opts.project);
  if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
    die(`project folder not found: ${projectDir}`);
  }
  const { fps, duration, id } = readVideoJson(projectDir);
  const godot = resolveGodot();
  let scenePrinted = false;

  const emitScene = (text) => {
    if (scenePrinted) return;
    const line = sceneLineOf(text);
    if (line) {
      process.stdout.write(line + '\n');
      scenePrinted = true;
    }
  };

  // ---- stills mode -------------------------------------------------------
  if (opts.stills !== null) {
    const tokens = opts.stills.split(',').map((s) => s.trim()).filter((s) => s !== '');
    if (tokens.length === 0) die('--stills needs at least one time, e.g. --stills 2.0,8.5');
    for (const tok of tokens) {
      if (!/^-?(\d+\.?\d*|\.\d+)$/.test(tok)) die(`invalid still time: ${tok}`);
    }
    const stillsDir = path.join(projectDir, 'out', 'stills');
    fs.mkdirSync(stillsDir, { recursive: true });
    for (const tok of tokens) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evw-godot-still-'));
      try {
        const res = run(
          godot,
          godotArgs(path.join(tmp, 'frame.png'), fps, 1, projectDir, opts.compat, [`--still=${tok}`]),
          'Godot'
        );
        if (res.status !== 0) {
          dumpOutput(res);
          die(`Godot exited with code ${res.status} while rendering still t=${tok}`);
        }
        emitScene(res.stdout);
        let produced = null;
        const files = fs.readdirSync(tmp).filter((f) => f.toLowerCase().endsWith('.png'));
        const exact = path.join(tmp, 'frame.png');
        if (files.includes('frame.png')) {
          produced = exact;
        } else {
          const numbered = files.find((f) => /^frame\d+\.png$/i.test(f));
          if (numbered) produced = path.join(tmp, numbered);
        }
        if (!produced) {
          dumpOutput(res);
          die(`Godot did not write a PNG for t=${tok}`);
        }
        const outPng = path.join(stillsDir, `s_${tok}.png`);
        fs.copyFileSync(produced, outPng);
        process.stdout.write(outPng + '\n');
      } finally {
        rmrf(tmp);
      }
    }
    return;
  }

  // ---- movie mode --------------------------------------------------------
  const frames = Math.round(duration * fps);
  if (!Number.isFinite(frames) || frames <= 0) {
    die(`invalid duration/fps in video.json (duration=${duration}, fps=${fps})`);
  }
  const outPath = opts.out ? path.resolve(opts.out) : path.join(projectDir, 'out', `${id}-silent.mp4`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const ffmpeg = resolveFfmpeg();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evw-godot-movie-'));
  const avi = path.join(tmp, 'movie.avi');
  try {
    const t0 = Date.now();
    const res = run(godot, godotArgs(avi, fps, frames, projectDir, opts.compat, []), 'Godot');
    if (res.status !== 0) {
      dumpOutput(res);
      die(`Godot exited with code ${res.status} while recording the movie`);
    }
    emitScene(res.stdout);
    if (!fs.existsSync(avi) || fs.statSync(avi).size === 0) {
      dumpOutput(res);
      die('Godot did not write the movie AVI');
    }
    const tGodot = (Date.now() - t0) / 1000;
    const t1 = Date.now();
    const ff = run(
      ffmpeg,
      [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-i', avi,
        '-an',
        '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '16',
        '-movflags', '+faststart',
        outPath,
      ],
      'ffmpeg'
    );
    if (ff.status !== 0) {
      dumpOutput(ff);
      die(`ffmpeg exited with code ${ff.status}`);
    }
    const tFf = (Date.now() - t1) / 1000;
    process.stderr.write(
      `render.mjs: ${frames} frames, Godot ${tGodot.toFixed(1)} s, ffmpeg ${tFf.toFixed(1)} s\n`
    );
    process.stdout.write(outPath + '\n');
  } finally {
    rmrf(tmp);
  }
}

main();
