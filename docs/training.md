# Making a cheap model reliable here

Goal: a low-cost model (DeepSeek V4.1 Flash is the one we use) can make a video alone, first try, with nobody reviewing the code. We do not "train" the model. We change the task until the model cannot easily get it wrong, and we measure how often it still does.

## 1. Make the work small and checkable

- The model edits two JSON files, not engine code (`docs/spec.md`). A JSON mistake is caught by a tool in seconds.
- Every mistake we have seen has a check: spec check, geometry gate, video scan (`docs/qa.md`).
- A project starts as a copy of a working example, so the model changes content, not structure.

## 2. Measure

`evals/tasks.md` lists fixed tasks (topic only, same prompt every time). After a model finishes one:

```
npm run score projects/<id> -- --log "deepseek-v4.1-flash"
```

`tools/eval-score.mjs` checks 14 machine-checkable things (spec, gate, shot count, narration length, sound effects, labels, stills rendered, final video, scan) and appends a line to `evals/results.tsv`. The score is **points passed out of 14**, plus the list of what failed.

Track two numbers per model: the average score, and how often it reaches 14/14 on the first try. Promote a model to "works alone" only when it reaches 14/14 first try on at least 8 of 10 runs across different topics.

## 3. Fix the task, not the model

When a run fails, in this order of preference:

1. **Add a check** that would have caught it (`tools/`), with a deliberate failing case in `tools/self-test.mjs`.
2. **Add a limit to the scorer** if it was a quality problem a script can measure.
3. **Change the example** or the spec so the easy path is the right one.
4. **Add one line** to the "Rules that prevent the usual failures" in `AGENTS.md` or to `docs/lessons.md`.
5. Only then, change the prompt.

A rule written only as prose is the weakest fix. Prefer a check.

## 4. Keep the context small

The model needs `AGENTS.md`, `docs/spec.md`, and the example folder. It does not need the other docs unless a step names them. If a run reads more than that and gets worse, trim.

## 5. Split roles when quality, not correctness, is the problem

DeepSeek Flash builds and runs the tools. A stronger model (or a person) reviews the stills and the final video against `docs/director-review.md` and writes the fix list. The builder applies it. This catches taste problems that no script can: awkward framing, a distorted lens, unclear story.

## 6. Run a batch

1. Pick three topics from `evals/tasks.md`.
2. Give each to a fresh agent run with only this line: "Follow `AGENTS.md`. Task: <task text>."
3. Score each, log it, read the failed lines, apply step 3 above.
4. Repeat until the first-try rate is acceptable.

## What we do not know yet

- The first-try rate of any model on these tasks: nothing has been logged yet (`evals/results.tsv` is empty).
- Whether the gates are too strict or too loose on new topics: tune `--tol` and the box shrink factors only with a real case in hand.
- How the video scan behaves on Windows or on integrated graphics.
