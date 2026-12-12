# Git Commit Fireworks Clock — Specification

Visualization of Git commits over time as fireworks on a radial "year clock",
built for exploring large codebases (e.g. dapr/dapr) and the impact of
AI-assisted commits (more frequent, larger changes). Fun and visual first,
analytical second.

Status: ideation / spec only. Nothing is built yet.

## 1. Goals

- Show commit activity of a repository across a year on a clock-like dial.
- Make AI-assisted commits visibly distinct from human commits (hue + behavior).
- Make commit frequency and magnitude readable at a glance.
- Allow comparing two selected years side by side with synchronized playback.
- Support optional filtering on a string in the commit message or in the code
  change (diff).

## 2. Architecture — data collection and visualization are separate

Two artifacts with a clean boundary:

1. **Collector** (runs standalone, e.g. via CLI): walks `git log` of a given
   repo, extracts per-commit data, writes a single `commits.json`. Contains no
   rendering code.
2. **Visualization** (p5.js sketch): loads `commits.json` and renders. Knows
   nothing about git.

Filtering happens live in the sketch (instant, no collector re-run). The
collector keeps the diff text capped so the JSON stays small.

### 2.1 JSON shape

```json
{
  "repo": "dapr/dapr",
  "generatedAt": "2026-01-01T00:00:00Z",
  "commits": [
    {
      "hash": "04df836",
      "date": "2026-01-09T21:14:00Z",
      "message": "Update to latest sketch",
      "author": "...",
      "filesChanged": ["2D/sketch.js"],
      "insertions": 42,
      "deletions": 7,
      "aiAssisted": true,
      "diffText": "added lines only, capped at N chars"
    }
  ]
}
```

### 2.2 AI-assisted commit detection (collector side)

Flag commits via trailers and message patterns such as `Co-authored-by:`,
`Generated with`, `Signed-off-by: ... Copilot`, etc. Store a boolean
(`aiAssisted`) plus optionally a confidence value. Exact heuristics to be
tuned against the target repo's actual commit style.

## 3. The dial (single year)

- Jan 1, 00:00 sits at 12 o'clock (-90°). Each day advances clockwise by
  `2π / daysInYear` (fraction-of-year mapping, so leap years stay aligned on
  calendar dates). Dec 31 lands back at the top.
- Weeks are the tick granularity: 52 tick marks around the rim like hour marks.
  Within a week, commits get sub-angle by day/hour.
- Month labels (JAN at top, FEB at ~30°, ...) sit just outside the rim.
- Week 53 (when present) folds into the last arc segment or gets a slightly
  wider slice.

## 4. Fireworks

- Each commit launches a burst from a point on the rim at its angle,
  exploding outward (and slightly inward).
- **Burst rate** per week arc = commit frequency (dense arcs = busy periods).
- **Burst size / particle count** = magnitude (insertions + deletions).
- **Hue + behavior** distinguish commit origin:
  - human commits: warm amber/white sparks, slow drift, gentle fade
  - AI-assisted commits: electric cyan/magenta, crackle, jitter, split into
    sub-bursts; very large AI commits get a white-hot core
- Render with `blendMode(ADD)` so overlapping bursts in dense periods bloom
  into glow instead of stacking muddily.

## 5. The hand (variable length)

- A radial hand sweeps clockwise during playback; its **length = number of
  commits in the current week**.
- Length is normalized against a **shared maximum across all selected years**
  (not per-clock), so hand length is honestly comparable between dials.
- Length lerps smoothly week to week ("breathing" hand).
- **Thickness/brightness of the hand = total lines changed that week** —
  distinguishes many small commits from few large ones.
- Hand tip rendered as a small glowing head.
- Behind the hand, a fading wedge trail (last ~2–4 weeks of angle) at low
  opacity leaves an afterglow.

## 6. Dual-clock year comparison

- Two dials side by side, each rendering one selected year (year pickers,
  e.g. 2023 and 2026). Swapping a year re-renders only that dial.
- **Shared transport**: one play / pause / stop plus one scrubber, centered
  between/below the clocks. Both hands always sit at the same angle (same
  day-of-year); scrubbing moves them in lockstep.
- Fireworks fire on each dial as its hand crosses commit angles.
- Optional light comparative touches:
  - a one-line delta readout between the dials at the hand angle
    ("week 12 — 2023: 8 commits · 2026: 143 commits")
  - a faint elastic line connecting the two hand tips during playback
- A year with no data renders as an empty dial with a ghost ring.

## 7. Filters

- Two text inputs: `message contains:` and `code contains:` (matched against
  `diffText`).
- Matching commits get a white-hot core or distinct outline; non-matching
  bursts dim to ~15% opacity. The dial keeps its shape.
- Both filters can be active at once; overlap is shown as a third hue.

## 8. Interaction

- Hover a burst → tooltip (short hash, message, files, +/- lines); click to pin.
- Drag the hand to scrub; bursts fire as the hand crosses their angle.
- Scroll-wheel zoom: zooming into a month expands its arc to fill the circle
  and separates individual bursts; zoom out for the year overview.
- Time-dilation slider: slows the hand in dense arcs so individual bursts stay
  visible instead of merging into continuous flame.
- `saveCanvas()` export of the current view as PNG.

## 9. Performance (large repos, e.g. dapr/dapr)

- Pre-render one soft radial-gradient sprite; draw it scaled/tinted per
  particle instead of stacking alpha circles — keeps additive glow cheap.
- Cap and recycle a live particle pool (e.g. 5–10k particles).
- The sketch buckets commits per arc segment based on zoom level; the JSON
  stays raw, one file serves any zoom.

## 10. Open questions

- Exact AI-detection heuristics per target repo.
- Shared-max vs per-clock hand normalization (spec recommends shared-max;
  could be a toggle).
- Whether the tip-connecting line between dual hands stays or goes.
