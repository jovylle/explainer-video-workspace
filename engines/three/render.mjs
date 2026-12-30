#!/usr/bin/env node
// evw Three.js renderer driver.
//   node engines/three/render.mjs --project <dir> [--stills 2.0,8.5] [--out <file.mp4>] [--compat]
// Serves engines/three/ + the project over a tiny 127.0.0.1 http server, drives the page in
// headless Chrome/Edge/Chromium via playwright-core, grabs PNG frames and encodes them with ffmpeg.
// Only node: modules, playwright-core and local files are used. No shell: every spawn is argv-based.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';

const ENGINE_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(ENGINE_DIR, 'src');
const NODE_MODULES = path.join(ENGINE_DIR, 'node_modules');
const FONT_FILE = [path.join(ENGINE_DIR, 'fonts', 'Lato-Regular.ttf'), path.join(ENGINE_DIR, 'Lato-Regular.ttf')].find(
  (p) => fs.existsSync(p)
);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

class CliError extends Error {}

function parseArgs(argv) {
  const out = { compat: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--compat') {
      out.compat = true;
    } else if (a === '--project' || a === '--stills' || a === '--out') {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new CliError(`${a} needs a value`);
      out[a.slice(2)] = next;
      i++;
    } else {
      throw new CliError(`unknown argument "${a}"\nusage: node render.mjs --project <dir> [--stills 2.0,8.5] [--out <file.mp4>] [--compat]`);
    }
  }
  if (!out.project) {
    throw new CliError('missing --project <dir>\nusage: node render.mjs --project <dir> [--stills 2.0,8.5] [--out <file.mp4>] [--compat]');
  }
  return out;
}

function whichOnPath(name) {
  const win = process.platform === 'win32';
  const exts = win ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean) : [''];
  const hasExt = win && /\.[A-Za-z]+$/.test(name);
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of hasExt ? [''] : exts) {
      const p = path.join(dir.replace(/^"|"$/g, ''), name + ext);
      try {
        if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
      } catch {
        /* ignore unreadable PATH entry */
      }
    }
  }
  return null;
}

function findBrowser() {
  const envPath = process.env.CHROME_PATH;
  if (envPath) {
    if (fs.existsSync(envPath)) return envPath;
    throw new CliError(`CHROME_PATH is set but not found: ${envPath}`);
  }
  const home = os.homedir();
  const cands = [];
  if (process.platform === 'darwin') {
    cands.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      path.join(home, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
      path.join(home, 'Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'),
      path.join(home, 'Applications/Chromium.app/Contents/MacOS/Chromium')
    );
  } else if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    cands.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Chromium', 'Application', 'chrome.exe'),
      path.join(local, 'Chromium', 'Application', 'chrome.exe')
    );
  } else {
    cands.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/microsoft-edge',
      '/usr/bin/microsoft-edge-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/opt/google/chrome/chrome',
      '/opt/microsoft/msedge/msedge'
    );
    for (const name of ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable', 'chromium', 'chromium-browser']) {
      const p = whichOnPath(name);
      if (p) cands.push(p);
    }
  }
  for (const c of cands) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {
      /* ignore */
    }
  }
  throw new CliError(
    'no Chrome, Edge or Chromium browser found. Install one or set CHROME_PATH to the browser executable.'
  );
}

function findFfmpeg() {
  const cands = [];
  if (process.env.FFMPEG) cands.push(process.env.FFMPEG);
  const onPath = whichOnPath('ffmpeg');
  if (onPath) cands.push(onPath);
  if (process.platform === 'darwin') cands.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg');
  else if (process.platform !== 'win32') cands.push('/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg');
  for (const c of cands) {
    try {
      if (path.isAbsolute(c) ? fs.existsSync(c) && fs.statSync(c).isFile() : true) return c;
    } catch {
      /* ignore */
    }
  }
  if (process.env.FFMPEG) return process.env.FFMPEG; // let spawn report the error
  throw new CliError('ffmpeg not found (set FFMPEG or install ffmpeg on PATH).');
}

function readJson(file, label) {
  if (!fs.existsSync(file)) throw new CliError(`${label} not found: ${file}`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new CliError(`${label} is not valid JSON (${file}): ${err.message}`);
  }
}

function runFfmpegOnce(ffmpeg, args, inputBuf) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['pipe', 'inherit', 'inherit'] });
    let done = false;
    child.on('error', (err) => {
      if (!done) {
        done = true;
        reject(new Error(`failed to start ffmpeg (${ffmpeg}): ${err.message}`));
      }
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(inputBuf);
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const compat = !!args.compat;
  const ss = compat ? 1 : 2;
  const projectDir = path.resolve(process.cwd(), args.project);
  if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
    throw new CliError(`project folder not found: ${projectDir}`);
  }
  const video = readJson(path.join(projectDir, 'video.json'), 'video.json');
  const scene = readJson(path.join(projectDir, 'scene.json'), 'scene.json');
  if (!video || typeof video !== 'object') throw new CliError('video.json must be an object');
  if (!scene || typeof scene !== 'object') throw new CliError('scene.json must be an object');
  const fmt = video.format || {};
  const W = Math.round(Number(fmt.width) || 1080);
  const H = Math.round(Number(fmt.height) || 1920);
  const fps = Number(fmt.fps) || 30;
  const duration = Number(video.duration) || 0;
  const id = String(video.id || path.basename(projectDir));

  let subtitles = null;
  const subsFile = path.join(projectDir, 'build', 'subtitles.json');
  if (fs.existsSync(subsFile)) {
    try {
      subtitles = JSON.parse(fs.readFileSync(subsFile, 'utf8'));
    } catch (err) {
      throw new CliError(`build/subtitles.json is not valid JSON: ${err.message}`);
    }
  }

  // Resolve glb sources (absolute, project-relative, project assets/, repo assets/).
  const glbRoutes = new Map();
  const glbMap = {};
  let glbIdx = 0;
  for (const obj of Array.isArray(scene.objects) ? scene.objects : []) {
    if (!obj || String(obj.shape || '').toLowerCase() !== 'glb') continue;
    const src = obj.src;
    if (!src || typeof src !== 'string') throw new CliError(`glb object "${obj.id}" has no src`);
    const cands = path.isAbsolute(src)
      ? [src]
      : [
          path.resolve(projectDir, src),
          path.resolve(projectDir, 'assets', src),
          path.resolve(ENGINE_DIR, '..', '..', 'assets', src)
        ];
    const found = cands.find((p) => {
      try {
        return fs.existsSync(p) && fs.statSync(p).isFile();
      } catch {
        return false;
      }
    });
    if (!found) throw new CliError(`glb "${obj.src}" for object "${obj.id}" not found (tried: ${cands.join(', ')})`);
    const url = `/glb/${glbIdx++}`;
    glbRoutes.set(url, found);
    glbMap[obj.id] = url;
  }

  let stills = null;
  if (args.stills !== undefined) {
    stills = String(args.stills)
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map((tok) => {
        const t = Number(tok);
        if (!Number.isFinite(t) || t < 0) throw new CliError(`invalid --stills time "${tok}"`);
        return { token: tok, t };
      });
    if (!stills.length) throw new CliError('--stills needs at least one time, e.g. --stills 2.0,8.5');
  }

  if (!fs.existsSync(NODE_MODULES)) {
    throw new CliError(`node_modules not found in ${ENGINE_DIR}. Run "npm install" in engines/three first.`);
  }
  const browserPath = findBrowser();
  const ffmpeg = findFfmpeg();

  // --- tiny static server on 127.0.0.1 with a random port ---
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, 'http://127.0.0.1');
      const p = decodeURIComponent(u.pathname);
      let filePath = null;
      if (p === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (p === '/' || p === '/index.html') filePath = path.join(SRC_DIR, 'index.html');
      else if (p === '/font') filePath = FONT_FILE || null;
      else if (glbRoutes.has(p)) filePath = glbRoutes.get(p);
      else if (p.startsWith('/src/') || p.startsWith('/node_modules/')) {
        const isSrc = p.startsWith('/src/');
        const base = isSrc ? SRC_DIR : NODE_MODULES;
        const rel = p.slice(isSrc ? '/src/'.length : '/node_modules/'.length);
        const abs = path.resolve(base, rel);
        if (abs.startsWith(base + path.sep)) filePath = abs;
      }
      if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(err && err.message ? err.message : err));
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;

  let browser = null;
  let ff = null;
  const pageErrors = [];
  try {
    const launchArgs = [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion'
    ];
    if (process.platform === 'darwin') launchArgs.unshift('--use-angle=metal');
    if (compat) launchArgs.push('--enable-unsafe-swiftshader');

    browser = await chromium.launch({ executablePath: browserPath, headless: true, args: launchArgs });
    const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') console.error(`[page ${msg.type()}] ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
      console.error(`[pageerror] ${err.message}`);
    });
    page.on('requestfailed', (req) => {
      if (req.url().startsWith(`http://127.0.0.1:${port}/`)) {
        pageErrors.push(`request failed: ${req.url()}`);
        console.error(`[requestfailed] ${req.url()}`);
      }
    });
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(`http://127.0.0.1:${port}/`) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        pageErrors.push(`blocked external request: ${url}`);
        console.error(`[external request blocked] ${url}`);
      }
    });

    const url = `http://127.0.0.1:${port}/${compat ? '?compat=1' : ''}`;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.loadSpec === 'function', null, { timeout: 60000 });

    const loadRes = await page.evaluate(
      ([v, s, subs, gm]) => window.loadSpec(v, s, subs, gm),
      [video, scene, subtitles, glbMap]
    );
    const stats = (loadRes && loadRes.stats) || (await page.evaluate(() => window.getStats()));

    const info = await page.evaluate(() => window.getRendererInfo());
    console.log(`GL renderer: ${info.renderer}`);
    if (/swiftshader/i.test(String(info.renderer)) && !compat) {
      throw new CliError(
        `WebGL fell back to software rendering (${info.renderer}). Fix the GPU/driver or pass --compat for the low-spec renderer.`
      );
    }
    console.log(`SCENE objects=${stats.objects} tris=${stats.tris} shots=${stats.shots}`);

    const grab = async (t) => {
      const b64 = await page.evaluate(async (tt) => {
        await window.setTime(tt);
        const url = document.getElementById('out').toDataURL('image/png');
        return url.slice(url.indexOf(',') + 1);
      }, t);
      return Buffer.from(b64, 'base64');
    };

    if (stills) {
      const dir = path.join(projectDir, 'out', 'stills');
      fs.mkdirSync(dir, { recursive: true });
      for (const { token, t } of stills) {
        const buf = await grab(t);
        const outPath = path.join(dir, `s_${token}_three.png`);
        if (ss !== 1) {
          await runFfmpegOnce(
            ffmpeg,
            ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', 'png', '-i', '-', '-vf', `scale=${W}:${H}:flags=lanczos`, '-frames:v', '1', outPath],
            buf
          );
        } else {
          fs.writeFileSync(outPath, buf);
        }
        console.log(`still t=${token} -> ${outPath} (${W}x${H}, ${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
      }
    } else {
      const total = Math.max(0, Math.round(duration * fps));
      if (!total) throw new CliError(`duration/fps give 0 frames (duration=${duration}, fps=${fps})`);
      const outPath = args.out
        ? path.resolve(process.cwd(), args.out)
        : path.join(projectDir, 'out', `${id}-silent.mp4`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });

      const ffArgs = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(fps), '-i', '-'];
      if (ss !== 1) ffArgs.push('-vf', `scale=${W}:${H}:flags=lanczos`);
      ffArgs.push('-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outPath);

      ff = spawn(ffmpeg, ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
      const ffDone = new Promise((resolve, reject) => {
        ff.on('error', (err) => reject(new Error(`failed to start ffmpeg (${ffmpeg}): ${err.message}`)));
        ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
      });
      ff.stdin.on('error', () => {});

      const t0 = performance.now();
      let lastLog = t0;
      for (let f = 0; f < total; f++) {
        const buf = await grab(f / fps);
        if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');
        const done = f + 1;
        const now = performance.now();
        if (done % 30 === 0 || f === total - 1 || now - lastLog > 5000) {
          const rate = done / ((now - t0) / 1000);
          const eta = (total - done) / Math.max(rate, 0.001);
          console.log(`frame ${done}/${total} t=${(f / fps).toFixed(2)}s ${rate.toFixed(2)} fps eta ${eta.toFixed(0)}s`);
          lastLog = now;
        }
      }
      ff.stdin.end();
      await ffDone;
      ff = null;
      const secs = (performance.now() - t0) / 1000;
      const size = fs.statSync(outPath).size;
      console.log(`DONE ${outPath} frames=${total} time=${secs.toFixed(1)}s size=${(size / 1048576).toFixed(2)}MB`);
    }

    const lateErrors = await page.evaluate(() => (window.getPageErrors ? window.getPageErrors() : []));
    for (const e of lateErrors) if (!pageErrors.includes(e)) pageErrors.push(e);
    if (pageErrors.length) throw new Error(`page reported errors:\n  ${pageErrors.join('\n  ')}`);
  } finally {
    try {
      if (ff) ff.kill('SIGKILL');
    } catch {
      /* ignore */
    }
    try {
      if (browser) await browser.close();
    } catch {
      /* ignore */
    }
    try {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close();
    } catch {
      /* ignore */
    }
  }
}

main().catch((err) => {
  console.error(`ERROR: ${err && err.message ? err.message : err}`);
  process.exitCode = 1;
});
