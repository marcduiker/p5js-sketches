// YearCompare — layout manager for the dual-clock comparison. Owns two
// ClockDials (one per selected year), the year pickers, the shared transport
// wiring, the center delta readout and the optional tip-connecting line.

class YearCompare {
  constructor(store, transport) {
    this.store = store;
    this.transport = transport;
    const years = store.years(); // sorted newest first
    // Left clock = previous year, right clock = current (most recent) year.
    this.yearA = years[1] || years[0] || null;
    this.yearB = years[0] || years[1] || null;
    this.dialA = this.yearA !== null ? new ClockDial(0, 0, 100, this.yearA, store) : null;
    this.dialB = this.yearB !== null ? new ClockDial(0, 0, 100, this.yearB, store) : null;
    this.showTipLine = true;
    // What the hands and their trails show: 'commits' (default) or 'lines'.
    this.metric = 'commits';

    // Year pickers (DOM selects), positioned under each clock face in layout().
    this.selectA = createSelect();
    this.selectB = createSelect();
    for (const sel of [this.selectA, this.selectB]) {
      sel.style('background', '#111');
      sel.style('color', '#eee');
      sel.style('border', '1px solid #444');
      sel.style('padding', '4px 8px');
      sel.style('border-radius', '4px');
      sel.changed(() => this.onYearChanged());
    }
    this.refreshPickers();
  }

  refreshPickers() {
    for (const sel of [this.selectA, this.selectB]) {
      sel.html('');
      for (const y of this.store.years()) sel.option(String(y));
    }
    this.selectA.value(String(this.yearA));
    this.selectB.value(String(this.yearB));
  }

  onYearChanged() {
    const a = parseInt(this.selectA.value(), 10);
    const b = parseInt(this.selectB.value(), 10);
    if (a !== this.yearA) {
      this.yearA = a;
      this.dialA = new ClockDial(this.dialA.cx, this.dialA.cy, this.dialA.radius, a, this.store);
    }
    if (b !== this.yearB) {
      this.yearB = b;
      this.dialB = new ClockDial(this.dialB.cx, this.dialB.cy, this.dialB.radius, b, this.store);
    }
    this.layout(windowWidth, windowHeight);
  }

  layout(w, h) {
    const top = 70;
    const bottom = 60;
    const usableH = h - top - bottom;
    const radius = Math.min(usableH / 2, w / 4 - 40) * 0.8; // 80% scale keeps labels on screen
    const cy = top + usableH / 2;
    if (this.dialA) this.dialA.setPosition(w / 4, cy, radius);
    if (this.dialB) this.dialB.setPosition((3 * w) / 4, cy, radius);
    // The year dropdowns sit underneath each clock face, clear of the month
    // labels (which sit at radius * 1.09, so JUL at the bottom extends past the
    // rim). drawCumulative() places them, centered with their counts.
  }

  sharedMax() {
    const years = [this.yearA, this.yearB].filter((y) => y !== null);
    return { commits: this.store.sharedMaxWeekCount(years), lines: this.store.sharedMaxWeekLines(years) };
  }

  toggleMetric() {
    this.metric = this.metric === 'commits' ? 'lines' : 'commits';
    return this.metric;
  }

  update(dt) {
    const max = this.sharedMax();
    if (this.dialA) this.dialA.update(dt, this.transport, max);
    if (this.dialB) this.dialB.update(dt, this.transport, max);
  }

  draw() {
    if (this.dialA) this.dialA.draw(this.transport, this.metric);
    if (this.dialB) this.dialB.draw(this.transport, this.metric);

    // Faint elastic line connecting the two hand tips.
    if (this.showTipLine && this.dialA && this.dialB) {
      push();
      stroke(255, 40);
      strokeWeight(1);
      drawingContext.setLineDash([4, 6]);
      line(this.dialA.hand.tipX, this.dialA.hand.tipY, this.dialB.hand.tipX, this.dialB.hand.tipY);
      drawingContext.setLineDash([]);
      pop();
    }

    // Cumulative commit counts (human / AI / bot) to the right of each year selector.
    if (this.dialA) this.drawCumulative(this.yearA, this.dialA, this.selectA);
    if (this.dialB) this.drawCumulative(this.yearB, this.dialB, this.selectB);
  }

  // The year selector and the year's counts so far (human / ai / bot, then the
  // changed lines), as one row centered under the clock face. The row's width
  // changes as the counts grow, so it is re-centered every frame.
  drawCumulative(year, dial, select) {
    const c = this.store.cumulativeUpTo(year, this.transport.dayFraction);
    const top = dial.cy + dial.radius * 1.09 + 18; // the selector's top edge
    const y = top + 12; // text baseline row, aligned with the selector
    const GAP = 14; // between the parts of the row
    const parts = [
      [`${c.human} human`, ...KIND_RGB.human, 200],
      [`${c.ai} ai`, ...KIND_RGB.ai, 200],
      [`${c.bot} bot`, ...KIND_RGB.bot, 200],
      [`${formatCount(c.lines)} lines`, 255, 255, 255, 140],
    ];
    push();
    noStroke();
    textAlign(LEFT, CENTER);
    textSize(12);
    const textW = parts.reduce((w, [t]) => w + textWidth(t), 0) + GAP * (parts.length - 1);
    const selectW = select.elt.offsetWidth || 70;
    const x0 = Math.round(dial.cx - (selectW + 20 + textW) / 2);
    if (select._x !== x0 || select._y !== top) {
      select.position(x0, top);
      select._x = x0;
      select._y = top;
    }
    let x = x0 + selectW + 20;
    for (const [t, r, g, b, a] of parts) {
      fill(r, g, b, a);
      text(t, x, y);
      x += textWidth(t) + GAP;
    }
    pop();
  }

  // Hit-test for tooltips: most recent firework near the pointer.
  pickCommit(mx, my) {
    for (const dial of [this.dialA, this.dialB]) {
      if (!dial) continue;
      for (let i = dial.fireworks.length - 1; i >= 0; i--) {
        const fw = dial.fireworks[i];
        if (dist(mx, my, fw.x, fw.y) < 16) return fw.commit;
      }
    }
    return null;
  }
}
