// Git Fireworks Clock — p5 entry point. Loads commits.json (produced by
// collector/collect-git-log.mjs), wires the classes, runs the frame loop.
//
// Serve over HTTP (loadJSON is blocked on file://), e.g.:
//   python3 -m http.server 8000   (from the repo root)
//   open http://localhost:8000/2D/2026-12-12%20git-fireworks-clock/?data=commits.json

// Set this to the repo being visualized; shown in the title.
const REPO_LABEL = 'dapr/dapr';

let store;
let transport;
let compare;
let tooltip;
let rawData;
let dataError = null;

const dataParam = new URLSearchParams(location.search).get('data') || 'commits.json';

function preload() {
  try {
    rawData = loadJSON(dataParam);
  } catch (e) {
    dataError = String(e);
  }
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  textFont('monospace');

  if (!rawData) {
    store = new DataStore({ repo: dataParam, commits: [] });
  } else {
    store = new DataStore(rawData);
  }

  transport = new Transport();
  compare = new YearCompare(store, transport);
  compare.layout(windowWidth, windowHeight);
  tooltip = new Tooltip();

  // Transport controls (bottom center).
  const bar = createDiv('');
  bar.style('position', 'absolute');
  bar.style('bottom', '12px');
  bar.style('left', '50%');
  bar.style('transform', 'translateX(-50%)');
  bar.style('display', 'flex');
  bar.style('gap', '8px');
  bar.style('align-items', 'center');
  const mkBtn = (label, fn) => {
    const b = createButton(label);
    b.mousePressed(fn);
    b.style('background', '#111');
    b.style('color', '#eee');
    b.style('border', '1px solid #444');
    b.style('padding', '4px 12px');
    b.style('border-radius', '4px');
    bar.child(b);
    return b;
  };
  mkBtn('play/pause', () => transport.toggle());
  mkBtn('stop', () => { transport.stop(); });
  // Hand and trail: weekly commits (default) or weekly changed lines.
  const metricBtn = mkBtn('hand: commits', () => {
    metricBtn.html(`hand: ${compare.toggleMetric()}`);
  });
  const scrub = createSlider(0, 1000, 0, 0);
  scrub.style('width', '220px');
  scrub.input(() => transport.seek(scrub.value() / 1000));
  bar.child(scrub);
  const speed = createSlider(10, 300, 100, 0);
  speed.style('width', '90px');
  speed.input(() => { transport.speed = speed.value() / 100 / 60; });
  bar.child(speed);

  if (dataError || !rawData) {
    console.warn('Could not load', dataParam, dataError);
  }
}

function draw() {
  background(16);

  // Title, top center.
  push();
  noStroke();
  fill(255, 220);
  textAlign(CENTER, CENTER);
  textSize(18);
  textStyle(BOLD);
  const what = compare.metric === 'lines' ? 'changed lines' : 'commits';
  text(`Weekly repo ${what} for ${REPO_LABEL}`, windowWidth / 2, 28);
  textStyle(NORMAL);
  pop();

  const dt = deltaTime / 1000;
  transport.update(dt);
  compare.update(dt);
  compare.draw();

  if (!rawData) {
    push();
    fill(255, 120);
    textAlign(CENTER, CENTER);
    textSize(16);
    text(`No data loaded — expected ${dataParam} next to this sketch.\nRun: node collector/collect-git-log.mjs --repo . --out "2D/2026-12-12 git-fireworks-clock/commits.json"`,
      windowWidth / 2, windowHeight / 2);
    pop();
  }
}

function mouseMoved() {
  const c = compare.pickCommit(mouseX, mouseY);
  if (c) tooltip.show(c, mouseX, mouseY);
  else tooltip.hide();
}

function mousePressed() {
  const c = compare.pickCommit(mouseX, mouseY);
  if (c) tooltip.pin(c, mouseX, mouseY);
  else tooltip.unpin();
}

function keyPressed() {
  if (key === ' ') { transport.toggle(); return false; }
  if (key === 's') { saveCanvas('git-fireworks-clock', 'png'); }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  compare.layout(windowWidth, windowHeight);
}
