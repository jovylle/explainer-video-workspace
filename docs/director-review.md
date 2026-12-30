# Director review

A second agent (or a human) reviews each render like a director. The reviewer is not the worker who built the video, and does not edit the source. It reads the video, not the worker's report.

## Inputs

- The MP4.
- A contact sheet at 1 frame per second.
- Still frames at the start, middle and end of each shot (extract with ffmpeg).
- The storyboard and `docs/style-guide.md`.

## What the reviewer checks

| Area | Question |
|---|---|
| Story | Can a first-time viewer say what happened in one sentence? |
| Clarity in 3D | Is each shot's subject obvious, whole and in frame? Is depth visible? |
| Continuity | Do shots keep direction and screen position of story objects? |
| Pacing | Does each beat hold long enough to read (captions, layers, labels)? |
| Captions | Readable, not covering the subject, timed to the shot? |
| Motion | Smooth, eased, no pops or jumps? |
| Craft | Clipping, z-fighting, shadow blotches, unreadable colors? |
| Sound (if present) | Do cues land on actions? Is voice-over clear and not clipped? |

## Report format

Write `review.md` next to the video:

```
Verdict: ship | fix and re-render | rework
Score: 1-10 (story, clarity, craft, pacing: one line each)
Shot 1: pass | fix  - what to change (one line, with timestamp)
Shot 2: ...
Top 3 fixes, in priority order
```

Rules for the reviewer:

- Cite timestamps. No vague notes like "looks off".
- Give at most 3 top fixes per round so the worker can act on them.
- Separate defects (wrong) from taste (could be better).
- Stop after 3 review rounds. If the verdict is still "rework", change the approach, not the polish.

## Worker response

The worker applies the fixes, re-renders only the changed shots when possible, and records what changed in `LEARNINGS.md`.
