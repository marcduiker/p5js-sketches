// DataStore — loads commits.json, builds CommitModels, indexes by year/week,
// and computes the shared max week values used for hand normalization.
// Pure logic, no p5 dependencies.

class DataStore {
  constructor(json) {
    this.repo = json.repo || '';
    this.generatedAt = json.generatedAt || '';
    this.commits = (json.commits || []).map((c) => new CommitModel(c));
    this.byYear = new Map();
    for (const c of this.commits) {
      if (!this.byYear.has(c.year)) this.byYear.set(c.year, []);
      this.byYear.get(c.year).push(c);
    }
    this._weekStatsCache = new Map();
  }

  years() {
    return [...this.byYear.keys()].sort((a, b) => b - a);
  }

  commitsFor(year) {
    return this.byYear.get(year) || [];
  }

  // 52 buckets per year: { count, lines, ai, bot }.
  weekStats(year) {
    if (this._weekStatsCache.has(year)) return this._weekStatsCache.get(year);
    const buckets = Array.from({ length: 52 }, () => ({ count: 0, lines: 0, ai: 0, bot: 0 }));
    for (const c of this.commitsFor(year)) {
      const b = buckets[c.weekIndex()];
      b.count += 1;
      b.lines += c.magnitude;
      if (c.kind === 'ai') b.ai += 1;
      else if (c.kind === 'bot') b.bot += 1;
    }
    this._weekStatsCache.set(year, buckets);
    return buckets;
  }

  // Shared maximum weekly commit count across the given years — both dials
  // normalize hand length against this so lengths are comparable.
  sharedMaxWeekCount(years) {
    let max = 0;
    for (const y of years) {
      for (const b of this.weekStats(y)) max = Math.max(max, b.count);
    }
    return max;
  }

  // Same for the weekly changed lines, used when the hand shows lines.
  sharedMaxWeekLines(years) {
    let max = 0;
    for (const y of years) {
      for (const b of this.weekStats(y)) max = Math.max(max, b.lines);
    }
    return max;
  }

  // Cumulative commit counts for a year up to a year-fraction (0..1),
  // split by human, AI-assisted and bot, plus the changed lines (insertions +
  // deletions) of all three kinds together.
  cumulativeUpTo(year, fraction) {
    let human = 0;
    let ai = 0;
    let bot = 0;
    let lines = 0;
    for (const c of this.commitsFor(year)) {
      if (c.fraction > fraction) continue;
      if (c.kind === 'ai') ai += 1;
      else if (c.kind === 'bot') bot += 1;
      else human += 1;
      lines += c.magnitude;
    }
    return { human, ai, bot, total: human + ai + bot, lines };
  }
}
