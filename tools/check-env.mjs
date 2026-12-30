#!/usr/bin/env node
// Is this machine ready? Prints PASS / WARN / FAIL per check and recommends an engine.
// usage: node tools/check-env.mjs
// Reads nothing secret: it only says whether ELEVENLABS_API_KEY is set, never its value.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, IS_WIN, IS_MAC, findBin, run, loadEnv, freeDiskGB, log } from "./lib/common.mjs";

loadEnv();
let fails = 0;
const pass = (m) => log("PASS  " + m);
const warn = (m) => log("WARN  " + m);
const fail = (m) => (fails++, log("FAIL  " + m));

// --- OS, RAM, disk
const gb = (os.totalmem() / 1e9).toFixed(1);
pass(`${os.type()} ${os.release()} ${os.arch()}, ${gb} GB RAM`);
if (os.totalmem() / 1e9 < 7) warn("under 8 GB RAM: use --compat and keep renders short");
const free = freeDiskGB(ROOT);
if (free === null) warn("could not read free disk space");
else if (free < 5) fail(`only ${free.toFixed(1)} GB free disk here, need 5 GB or more`);
else pass(`${free.toFixed(1)} GB free disk`);

// --- Node
const major = parseInt(process.versions.node.split(".")[0]);
major >= 20 ? pass(`node ${process.version}`) : fail(`node ${process.version} is too old, need 20 or newer`);

// --- ffmpeg
const ffmpeg = findBin("ffmpeg", "FFMPEG");
if (!ffmpeg) fail("ffmpeg not found (SETUP.md has the install command)");
else {
  const v = run(ffmpeg, ["-version"]).stdout.split("\n")[0];
  const need = ["libx264", "aac"];
  const enc = run(ffmpeg, ["-hide_banner", "-encoders"]).stdout;
  const flt = run(ffmpeg, ["-hide_banner", "-filters"]).stdout;
  const missing = need.filter((n) => !enc.includes(n)).concat(["loudnorm", "sidechaincompress", "freezedetect", "anoisesrc"].filter((n) => !flt.includes(n)));
  missing.length ? fail(`ffmpeg lacks: ${missing.join(", ")} (${v})`) : pass(`ffmpeg ok (${v})`);
}

// --- GPU
function gpus() {
  if (IS_MAC) {
    const r = run("system_profiler", ["SPDisplaysDataType"]);
    return [...r.stdout.matchAll(/Chipset Model:\s*(.+)/g)].map((m) => m[1].trim());
  }
  if (IS_WIN) {
    const cmd = "Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }";
    const enc = Buffer.from(cmd, "utf16le").toString("base64");
    const r = run("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", enc]);
    return r.stdout.split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#<") && !s.startsWith("<"));
  }
  const r = run("sh", ["-c", "lspci 2>/dev/null | grep -i -E 'vga|3d|display'"]);
  return r.stdout.split("\n").filter(Boolean);
}
const DEDICATED = /nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|arc a|arc b/i;
const names = gpus();
let tier = "unknown";
if (names.length === 0) warn("could not detect the graphics card");
else {
  const dedicated = names.some((n) => DEDICATED.test(n));
  const apple = names.some((n) => /apple/i.test(n));
  tier = dedicated || apple ? "capable" : "integrated";
  pass(`graphics: ${names.join(" | ")}  (${tier === "capable" ? apple ? "Apple Silicon GPU" : "dedicated card" : "integrated only"})`);
}

// --- engines
const godot = findBin("godot", "GODOT") || (IS_WIN ? findBin("Godot_v4", "GODOT") : null);
godot ? pass(`godot found: ${godot}`) : warn("godot not found (only needed for --engine godot)");
const chromeCandidates = IS_WIN
  ? ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"]
  : IS_MAC
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge"];
const browser = (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH) && process.env.CHROME_PATH) || chromeCandidates.find((c) => fs.existsSync(c));
browser ? pass(`browser for Three.js: ${browser}`) : warn("no Chrome or Edge found (only needed for --engine three)");
if (!godot && !browser) fail("neither engine is usable: install Godot or Chrome/Edge");
const three = path.join(ROOT, "engines", "three", "node_modules");
fs.existsSync(three) ? pass("engines/three dependencies installed") : warn("engines/three: not installed. Ignore this if you use Godot. For Three.js: cd engines/three && npm install");

// --- ElevenLabs (name only)
if (fs.existsSync(path.join(ROOT, ".env"))) pass(".env exists");
else warn("ElevenLabs is not set up yet: ask the user to do SETUP.md section 3 before the first real video (.env is missing)");
process.env.ELEVENLABS_API_KEY ? pass("ELEVENLABS_API_KEY is set (value not shown)") : warn("ELEVENLABS_API_KEY is not set: voice and sound effects need it (offline test mode still works)");
process.env.ELEVENLABS_VOICE_ID ? pass("ELEVENLABS_VOICE_ID is set") : warn("ELEVENLABS_VOICE_ID is not set (or put voice.voice_id in video.json)");

// --- recommendation
log("");
if (tier === "capable") log("Recommended engine: godot (best look and control). three also works.");
else if (tier === "integrated") log("Recommended engine: three (runs in a browser, no special driver). godot with --compat is possible, speed untested on your machine. Always add --compat.");
else log("Recommended engine: try three first, then godot --compat.");
if (fails) {
  log(`\n${fails} blocking problem(s). Fix the FAIL lines first.`);
  process.exit(1);
}
log("\nNo blocking problems.");
