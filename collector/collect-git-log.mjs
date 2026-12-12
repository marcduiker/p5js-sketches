#!/usr/bin/env node
// Collector CLI: turns a git repository into the commits.json file consumed
// by the p5.js fireworks-clock visualization. Zero dependencies (Node >= 18).
//
// Usage:
//   node collector/collect-git-log.mjs --repo <path> --out <commits.json> [options]

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseMetadata, parseNumstat } from './lib/git-log-parser.mjs';
import { mergeCommits } from './lib/merge.mjs';
import { DEFAULT_AI_PATTERNS } from './lib/ai-detect.mjs';

const HELP = `Usage: node collector/collect-git-log.mjs --repo <path> --out <file> [options]

Options:
  --repo <path>           Repository to scan (default: .)
  --out <file>            Output JSON path (default: commits.json)
  --branch <ref>          Ref to walk (default: HEAD)
  --since <date>          Only commits after this date
  --until <date>          Only commits before this date
  --max-commits <n>       Cap commit count (most recent N)
  --include-merges        Include merge commits (excluded by default)
  --ai-patterns <file>    JSON file with regex strings overriding AI detection
  --pretty                Pretty-print the JSON output
  --help                  Show this help
`;

function parseArgs(argv) {
  const args = {
    repo: '.', out: 'commits.json', branch: 'HEAD',
    includeMerges: false, pretty: false, aiPatterns: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case '--repo': args.repo = next(); break;
      case '--out': args.out = next(); break;
      case '--branch': args.branch = next(); break;
      case '--since': args.since = next(); break;
      case '--until': args.until = next(); break;
      case '--max-commits': args.maxCommits = parseInt(next(), 10); break;
      case '--include-merges': args.includeMerges = true; break;
      case '--ai-patterns': args.aiPatterns = next(); break;
      case '--pretty': args.pretty = true; break;
      case '--help': console.log(HELP); process.exit(0);
      default: console.error(`Unknown argument: ${a}\n${HELP}`); process.exit(1);
    }
  }
  return args;
}

function assertGitRepo(repo) {
  const r = spawnSync('git', ['-C', repo, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  if (r.error && r.error.code === 'ENOENT') {
    console.error('Error: git binary not found on PATH.');
    process.exit(1);
  }
  if (r.status !== 0 || r.stdout.trim() !== 'true') {
    console.error(`Error: ${repo} is not a git repository.`);
    process.exit(1);
  }
}

function hasCommits(repo, branch) {
  const r = spawnSync('git', ['-C', repo, 'rev-parse', '--verify', '--quiet', branch], { encoding: 'utf8' });
  return r.status === 0;
}

// Detects partial (promisor) clones: metadata is local but blobs are fetched
// on demand, which makes the numstat pass fail or crawl when the
// promisor remote is unreachable or the object database is damaged.
function checkPartialClone(repo) {
  const promisor = spawnSync('git', ['-C', repo, 'config', '--get', 'remote.origin.promisor'], { encoding: 'utf8' });
  const filter = spawnSync('git', ['-C', repo, 'config', '--get', 'remote.origin.partialclonefilter'], { encoding: 'utf8' });
  const shallow = spawnSync('git', ['-C', repo, 'rev-parse', '--is-shallow-repository'], { encoding: 'utf8' });
  const isPartial = promisor.status === 0 && promisor.stdout.trim() === 'true';
  const isShallow = shallow.stdout.trim() === 'true';
  if (isPartial || isShallow) {
    console.error('[collector] WARNING: this is a ' +
      (isPartial ? `partial clone (filter: ${(filter.stdout || '').trim() || 'unknown'})` : 'shallow clone') + '.');
    console.error('[collector] Blob objects may be missing locally; the numstat pass will try to fetch them on demand.');
    console.error('[collector] If a pass fails with "not in the object database" / "could not fetch", copy-paste one of:');
    console.error(`[collector]   git -C ${repo} fetch --refetch origin    # repair in place (downloads all missing objects)`);
    console.error(`[collector]   git clone --no-filter https://github.com/dapr/dapr ${repo}-full   # or re-clone fully, then use ${repo}-full as --repo`);
    console.error('[collector] Continuing with degraded data if the numstat pass fails.');
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  assertGitRepo(args.repo);

  // Empty repo (no commits yet): write valid JSON with an empty commits array.
  if (!hasCommits(args.repo, args.branch)) {
    const outPath = resolve(args.out);
    const tmpPath = outPath + '.tmp';
    writeFileSync(tmpPath, JSON.stringify({
      repo: resolve(args.repo).split('/').pop(),
      generatedAt: new Date().toISOString(),
      commits: [],
    }));
    renameSync(tmpPath, outPath);
    console.error(`[collector] repo has no commits; wrote empty ${outPath}`);
    return;
  }

  let aiPatterns = DEFAULT_AI_PATTERNS;
  if (args.aiPatterns) {
    const raw = JSON.parse(readFileSync(args.aiPatterns, 'utf8'));
    aiPatterns = raw.map((s) => new RegExp(s, 'i'));
  }

  // Bounding args are forwarded to git itself so huge repos never get walked fully.
  const logArgs = [args.branch];
  if (!args.includeMerges) logArgs.push('--no-merges');
  if (args.since) logArgs.push(`--since=${args.since}`);
  if (args.until) logArgs.push(`--until=${args.until}`);
  if (args.maxCommits) logArgs.push(`--max-count=${args.maxCommits}`);

  checkPartialClone(args.repo);

  const warnings = [];
  const repoName = resolve(args.repo).split('/').pop();
  console.error(`[collector] pass 1/2 metadata (${repoName})...`);
  const metadata = await parseMetadata(args.repo, logArgs); // fatal on failure
  console.error(`[collector] pass 2/2 numstat... (${metadata.size} commits)`);
  let stats;
  try {
    stats = await parseNumstat(args.repo, logArgs);
  } catch (err) {
    warnings.push(`numstat pass failed: ${err.message}`);
    console.error(`[collector] WARNING: ${err.message}`);
    console.error('[collector] Continuing without line stats (insertions/deletions = 0). To fix, run:');
    console.error(`[collector]   git -C ${args.repo} fetch --refetch origin`);
    stats = new Map();
  }

  const commits = mergeCommits(metadata, stats, aiPatterns);
  const aiCount = commits.filter((c) => c.aiAssisted).length;
  console.error(`[collector] merged ${commits.length} commits (${aiCount} AI-assisted flagged${warnings.length ? ', DEGRADED: ' + warnings.length + ' pass(es) failed' : ''})`);

  const output = {
    repo: repoName,
    generatedAt: new Date().toISOString(),
    warnings,
    commits,
  };
  const outPath = resolve(args.out);
  const tmpPath = outPath + '.tmp';
  writeFileSync(tmpPath, JSON.stringify(output, null, args.pretty ? 2 : 0));
  renameSync(tmpPath, outPath); // atomic: no partial output on failure
  console.error(`[collector] wrote ${outPath}`);
  if (warnings.length > 0) {
    console.error('[collector] Next steps — fix the repo, then re-run:');
    console.error(`[collector]   git -C ${args.repo} fetch --refetch origin`);
    console.error(`[collector]   node collector/collect-git-log.mjs --repo ${args.repo} --out ${args.out}` +
      (args.since ? ` --since ${args.since}` : '') + (args.maxCommits ? ` --max-commits ${args.maxCommits}` : ''));
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
