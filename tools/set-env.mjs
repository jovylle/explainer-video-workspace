#!/usr/bin/env node
// usage: node tools/set-env.mjs NAME --from-file <path>     (secret: reads the value from a file, deletes the file)
//        node tools/set-env.mjs NAME --value <text>         (not secret, e.g. ELEVENLABS_VOICE_ID)
// Writes NAME=value into .env (creates it from .env.example if missing). Never prints the value.
import fs from "node:fs";
import path from "node:path";
import { ROOT, parseArgs } from "./lib/common.mjs";

const flags = parseArgs(process.argv.slice(2));
const name = flags._[0];
const ALLOWED = ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID", "GODOT", "FFMPEG", "CHROME_PATH"];
if (!name || !ALLOWED.includes(name) || (!flags["from-file"] && (flags.value === undefined || flags.value === true))) {
  console.error(`usage: node tools/set-env.mjs <${ALLOWED.join("|")}> --from-file <path> | --value <text>`);
  process.exit(2);
}

let value;
const fromFile = flags["from-file"];
if (fromFile) {
  value = fs.readFileSync(fromFile, "utf8").trim();
} else {
  value = String(flags.value).trim();
}
if (!value || /[\r\n]/.test(value)) {
  console.error("The value is empty or has more than one line. Nothing written.");
  process.exit(1);
}

const envFile = path.join(ROOT, ".env");
const example = path.join(ROOT, ".env.example");
let text = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : fs.existsSync(example) ? fs.readFileSync(example, "utf8") : "";
const line = `${name}=${value}`;
const re = new RegExp(`^${name}=.*$`, "m");
text = re.test(text) ? text.replace(re, () => line) : text.replace(/\n*$/, "\n") + line + "\n";
fs.writeFileSync(envFile, text, { mode: 0o600 });
if (fromFile) {
  try { fs.unlinkSync(fromFile); } catch { /* the user can delete it */ }
}
console.log(`PASS  ${name} saved to .env (value not shown)${fromFile ? ", source file deleted" : ""}`);
