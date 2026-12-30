# Worker brief template

For a person or an orchestrator agent handing the work to a cheaper model. A worker sees only the brief.

```
TASK: Follow AGENTS.md in this repo. Make a <seconds> second <language> explainer video about <topic>.
Machine: <OS and chip, graphics card or integrated>. Engine: <godot|three>, flags: <--compat or none>.
Project folder: projects/<id>. Edit only this folder.

STORY: <two to four sentences, one idea per shot>

MUST HAVE: <labels you want, colors, characters, anything fixed>

DONE MEANS: `npm run make -- projects/<id> --engine <engine>` exits 0, stills looked at, `npm run qa projects/<id>`
shows no FAIL. Show the real output of each command. Do not write "done" or "verified" without naming the command.

LIMITS: One heavy job at a time. Stop if free disk is under 5 GB. Delete only your own files.
No installs, no new domains, no secrets in files or chat. No AI or tool attribution in any file.

STOP AND HAND OFF (format in AGENTS.md) if a check fails twice for the same reason.
```

## Lessons baked in

- Name the machine and chip. A worker told "Linux" by mistake wasted effort on Vulkan packages.
- Say "do not stop at a partial result". One worker quit after a single framing error in a test render.
- Cap parallel heavy builds. One machine ran out of disk and swap building a Rust engine.
- Spread workers across providers when one has a quota limit.
