# Implementation Plan — p5.js Visualization

Companion to `git-fireworks-clock-spec.md` (vision) and
`git-fireworks-clock-collector-plan.md` (data side). This plan covers only the
p5.js sketch that renders `commits.json` as the dual fireworks clock. All
objects and behavior are modeled as JavaScript classes, per project preference.

## 1. Deliverable

A new sketch folder following the repo's date-named convention, e.g.
`2D/2026-01-15 git-fireworks-clock/`, served statically (the collector's
`commits.json` is fetched at runtime, so a local server is needed — see §7):

```
2D/2026-01-15 git-fireworks-clock/
  index.html          # loads local p5.min.js + class files, dark background
  p5.min.js           # copied from an existing sketch folder, as per repo convention
  sketch.js           # p5 entry point: setup/draw + wiring only
  js/
    data-store.js     # class DataStore
    commit.js         # class CommitModel
    clock-dial.js     # class ClockDial
    hand.js           # class Hand
    firework.js       # class Firework (burst + particle pool)
    particle.js       # class Particle
    transport.js      # class Transport (shared play/pause/scrub)
    filter-panel.js   # class FilterPanel
    tooltip.js        # class Tooltip
    year-compare.js   # class YearCompare (the two-dial layout)
```

## 2. Class responsibilities

| Class | Responsibility |
|---|---|
| `CommitModel` | One parsed JSON commit. Computes `angleOfYear()` (fraction-of-year mapping, leap-safe), `weekIndex()`, `magnitude` (insertions+deletions), `matchesFilters(msg, code)`. Pure data + math, no drawing. |
| `DataStore` | Loads `commits.json` (via `loadJSON`), builds `CommitModel[]`, indexes by year and by week. Provides `commitsFor(year)`, `weekStats(year, week)` (count + lines for hand length), and the shared `maxWeekCount` across selected years for hand normalization. Applies message/code filters to produce dimmed vs highlighted sets. |
| `ClockDial` | One year on screen: rim, week ticks, month labels, year label + commit count inside the circle (mirrored above/below center), fireworks, its `Hand`. Dials render at 80% of the computed layout radius so labels don't clip. Owns position/radius (for dual layout) and zoom state. `update(dt, transport)`, `draw()`. |
| `Hand` | The variable-length hand. Length from the week's commit count or changed lines (a toggle in the bottom bar; shared-max normalized per metric), lerped; the trail records both so a switch redraws it at once; fixed width of 2. Draws line + glowing tip + fading afterglow wedge. |
| `Firework` | A burst at a rim angle: spawns `Particle`s, updates/draws them with `blendMode(ADD)`. Color/behavior by `aiAssisted`; size by magnitude; white-hot core for filter matches. Static shared sprite (`p5.Graphics` radial gradient) drawn tinted per particle. |
| `Particle` | Position, velocity, life, color, size; `update(dt)`, `draw(sprite)`, `isDead()`. Pool-recycled by `Firework`. |
| `Transport` | Shared playback state: playing/paused/stopped, `dayOfYear` (0–1 fraction), speed, time-dilation. Single instance drives both dials so they stay in lockstep. Scrub = set `dayOfYear` directly. |
| `FilterPanel` | Two text inputs (message / code) drawn as DOM inputs over the canvas; pushes filter strings into `DataStore`. |
| `Tooltip` | Hover/pinned commit info (hash, message, files, +/- lines). Hit-testing against recent firework positions is owned here. |
| `YearCompare` | Layout manager: creates two `ClockDial`s from two selected years, year pickers, positions them side by side, owns the center delta readout and the optional tip-connecting line. |

## 3. Angle math (shared, leap-safe)

- `angleOfYear(date)`: `fraction = dayOfYear / daysInYear`, `angle = -HALF_PI + fraction * TWO_PI`. Jan 1 = top, clockwise.
- Week index: `floor(fraction * 52)` (week 53 folds into the last segment).
- Zoom: zooming into a month expands its arc to fill the dial — implemented as an angular remap around the zoom center, applied in `ClockDial` when converting `CommitModel.angleOfYear()` to screen angle.

## 4. Rendering & performance

- Fireworks render as small circles with a transparent fill and a colored border: white for human commits, red for AI-assisted; filter matches get a thicker border, non-matches dim. Normal blending throughout.
- Particle pool capped (default 8000), recycled.
- DataStore buckets commits per visible arc segment at the current zoom, so hit-testing and burst scheduling stay cheap at dapr/dapr scale.
- Bursts are scheduled when the transport's `dayOfYear` crosses a commit's fraction; a time-dilation factor slows the hand in dense arcs.
- Frame flow in `draw()`: `transport.update(dt)` → `yearCompare.update(dt)` → each dial: hand update, fireworks update/draw → chrome (rim, ticks, labels, hand, afterglow) → tooltip → filter panel.

## 5. Interaction mapping

- Transport buttons (DOM or drawn): play / pause / stop, scrub slider = `Transport.dayOfYear`, speed slider, time-dilation slider. All drive both dials.
- Drag on a dial = scrub (sets `Transport.dayOfYear` from pointer angle).
- Hover firework → `Tooltip`; click → pin.
- Scroll wheel over a dial → zoom into month/arc (`ClockDial.zoom`).
- `keyPressed`: space = play/pause, `f` = focus filter input, `s` = `saveCanvas()` PNG export.

## 6. Filters

`FilterPanel` holds `messageFilter` / `codeFilter` strings. `DataStore` exposes
`isHighlighted(commit)`; highlighted commits get a white-hot firework core,
others render at ~15% opacity. Both filters active → overlap commits get a
third hue.

## 7. Running it

- `commits.json` must be served over HTTP (browsers block `loadJSON` from
  `file://`). Run e.g. `npx serve .` or `python3 -m http.server` from the repo
  root and open the sketch folder URL with `?data=path/to/commits.json`
  (query param selects the data file, default `commits.json` next to the sketch).
- Collector output from `collector/collect-git-log.mjs` drops straight in.

## 8. Verification plan

1. Generate `commits.json` for this repo (85 commits) with the collector; load
   in the sketch — one dial, verify bursts appear at plausible angles and the
   hand length tracks weekly counts.
2. Dual mode: select two years present in the data; verify hands stay at the
   same angle during playback and lengths use the shared max.
3. Filters: type a known message substring and a known code substring; verify
   highlight/dim behavior.
4. Performance: generate a synthetic large `commits.json` (e.g. 30k commits)
   and check frame rate stays usable with the particle cap; confirm zoom
   separates bursts.
5. Edge cases: year with no data (ghost ring), leap year alignment, empty
   filter, missing `commits.json` (friendly error message on canvas).

## 9. Out of scope

The collector (already planned). The only contract between the two halves is
the `commits.json` shape defined in the spec.
