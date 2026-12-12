# Git Fireworks Clock — Collector

Turns a git repository into the `commits.json` file consumed by the p5.js
fireworks-clock sketch (`2D/2026-12-12 git-fireworks-clock/`). Zero npm
dependencies — Node.js >= 18 only.

## Usage

```sh
node collector/collect-git-log.mjs --repo <path> --out <file> [options]
```

Example — collect this repo into the sketch folder:

```sh
node collector/collect-git-log.mjs --repo . --out "2D/2026-12-12 git-fireworks-clock/commits.json"
```

Example — large repo, bounded to recent years (recommended for dapr/dapr scale):

```sh
node collector/collect-git-log.mjs --repo ~/src/dapr --out commits.json --since 2023-01-01
```

## Options

| Option | Default | Purpose |
|---|---|---|
| `--repo <path>` | `.` | Repository to scan |
| `--out <file>` | `commits.json` | Output JSON path (written atomically) |
| `--branch <ref>` | `HEAD` | Ref to walk |
| `--since <date>` | none | Only commits after this date |
| `--until <date>` | none | Only commits before this date |
| `--max-commits <n>` | none | Cap commit count (most recent N) |
| `--include-merges` | off | Include merge commits (excluded by default) |
| `--ai-patterns <file>` | built-in list | JSON file of regex strings overriding AI detection |
| `--pretty` | off | Pretty-print the JSON output |
| `--help` | | Show help |

## Output format

```json
{
  "repo": "dapr",
  "generatedAt": "2026-12-12T00:00:00.000Z",
  "commits": [
    {
      "hash": "04df836...",
      "date": "2026-11-18T09:50:29+01:00",
      "message": "Full commit message (subject + body)",
      "author": "...",
      "filesChanged": ["path/to/file.js"],
      "insertions": 1867,
      "deletions": 11,
      "kind": "ai",
      "aiAssisted": true,
      "aiConfidence": 1
    }
  ]
}
```

`aiAssisted` is detected from commit-message trailers/patterns
(`Co-authored-by:`, `Assisted-by:` or `Generated-by:` naming an AI tool,
`Generated with ...`, `🤖`) and from the commit author (the Copilot coding
agent and other AI agent accounts). Bots that are not AI, such as
`dependabot[bot]`, are not flagged. `aiConfidence` counts how many distinct
signals matched. `--ai-patterns` replaces the message patterns only; the
author check always runs.

`kind` is `ai`, `bot` or `human`. `ai` is any commit with `aiAssisted: true`.
`bot` is a commit whose author is an automated account that is not AI
(`dependabot[bot]` and other `[bot]` accounts, GitHub Actions); a bot only
named in a trailer, such as `Co-authored-by: Dapr Bot`, doesn't count, so a
human's squashed PR stays `human`. AI wins over bot, because AI agents such
as the Copilot coding agent are `[bot]` accounts too. Everything else is
`human`.

The visualization only reads these fields — all detection
lives here.

## How it works

Two streaming `git log` passes, parsed incrementally (never fully loaded
into memory, so huge repos stay tractable):

1. metadata (`--format` with `\x1f`/`\x1e` separators)
2. per-file stats (`--numstat`)

The passes are merged by hash into the output above. Progress goes to stderr;
only the JSON file goes to `--out`.

## Troubleshooting

**`fatal: ... is in the commit graph file but not in the object database` /
`could not fetch ... from promisor remote`** — the repo is a partial
(promisor) clone or has object corruption. The metadata pass still works, but
the numstat pass needs blob objects. Fixes, in order of preference:

```sh
git -C <repo> fetch --refetch        # repair missing objects in place
git clone --no-filter <url>          # or re-clone fully (recommended for dapr/dapr)
```

The collector detects partial/shallow clones up front and prints this advice.
If the stats pass fails anyway, it doesn't abort: it writes the JSON with
`insertions`/`deletions` = 0, records the failure in the output's `warnings`
array, and continues — so you still get the commit timeline and AI flags.

## Files

```
collector/
  collect-git-log.mjs     # CLI entry point
  lib/git-log-parser.mjs  # streaming parsers for the two git passes
  lib/ai-detect.mjs       # AI-assisted heuristics
  lib/merge.mjs           # join passes by hash into commit objects
```

See `docs/git-fireworks-clock-collector-plan.md` for the full design and
`docs/git-fireworks-clock-spec.md` for the overall project spec.
