// Transport — shared playback state for both dials. One instance drives all
// ClockDials so the hands stay in lockstep at the same day-of-year angle.
// Pure logic, no p5 dependencies.

class Transport {
  constructor() {
    this.dayFraction = 0;      // 0..1 progress through the year
    this.playing = false;
    this.speed = 1 / 60;       // years per second at dilation 1 (60s per year)
    this.dilation = 1;         // slows the hand in dense arcs
    this.lastFraction = -1;    // to detect scrubbing backwards
  }

  update(dtSeconds) {
    if (this.playing) {
      this.dayFraction += this.speed * this.dilation * dtSeconds;
      if (this.dayFraction >= 1) this.dayFraction -= 1; // loop the year
    }
    if (this.dayFraction < this.lastFraction) this.scrubbedBack = true;
    else this.scrubbedBack = false;
    this.lastFraction = this.dayFraction;
  }

  play() { this.playing = true; }
  pause() { this.playing = false; }
  stop() { this.playing = false; this.dayFraction = 0; }
  toggle() { this.playing ? this.pause() : this.play(); }

  // Scrub: set progress directly (0..1).
  seek(fraction) {
    this.dayFraction = Math.min(1, Math.max(0, fraction));
  }

  angle() {
    return -Math.PI / 2 + this.dayFraction * Math.PI * 2;
  }

  weekIndex() {
    return Math.min(51, Math.floor(this.dayFraction * 52));
  }
}
