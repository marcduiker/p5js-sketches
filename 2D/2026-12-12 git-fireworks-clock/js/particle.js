// Particle — one firework spark, plus a shared recycled pool so bursts at
// dapr/dapr scale don't allocate constantly.
//
// Ownership: a particle belongs to the Firework that obtained it until that
// Firework releases it. A particle never releases itself: it only goes
// inactive, and its Firework drops it and returns it to the pool. That way
// a recycled particle is never updated by two bursts, and never sits in the
// pool twice.

const PARTICLE_POOL = [];
const MAX_PARTICLES = 8000;

class Particle {
  constructor() {
    this.active = false;
  }

  reset(x, y, vx, vy, life, col, size, jitter, weight = 1.2) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.life = life; this.maxLife = life;
    this.col = col; this.size = size;
    this.jitter = jitter;
    this.weight = weight;
    this.active = true;
  }

  update(dt) {
    if (!this.active) return;
    if (this.jitter > 0 && Math.random() < this.jitter) {
      this.vx += (Math.random() - 0.5) * 60;
      this.vy += (Math.random() - 0.5) * 60;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vx *= 0.985; // drag
    this.vy = this.vy * 0.985 + 25 * dt; // slight gravity
    this.life -= dt;
    if (this.life <= 0) this.active = false;
  }

  // Small circle, transparent fill, colored border (white = human commit,
  // red = AI-assisted, blue = bot). Fades out over its lifetime.
  draw() {
    if (!this.active) return;
    const fade = this.life / this.maxLife;
    push();
    noFill();
    stroke(red(this.col), green(this.col), blue(this.col), alpha(this.col) * fade);
    strokeWeight(this.weight);
    circle(this.x, this.y, this.size * (0.4 + fade * 0.6));
    pop();
  }
}

function obtainParticle() {
  if (PARTICLE_POOL.length > 0) return PARTICLE_POOL.pop();
  if (Particle.count >= MAX_PARTICLES) return null; // pool exhausted: skip
  const p = new Particle();
  Particle.count++;
  return p;
}

function releaseParticle(p) {
  p.active = false;
  PARTICLE_POOL.push(p);
}

Particle.count = 0;
