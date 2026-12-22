// The finish rides the flood once the two fronts meet. A tell commits to
// world tiles, not the moving front or a racer's future position.
import { SIM_HZ } from '../config/presets.js';
import { RNG } from '../core/RNG.js';

export const CHECKS = [
  { id: 'checkmate', name: 'Checkmate', tier: 'rare', tell: 1, strike: 0.3, lethal: true },
  { id: 'tape', name: 'Finish tape', tier: 'uncommon', tell: 0.85, strike: 1.4, lethal: false },
];

export class Checker {
  constructor(level) {
    this.rng = new RNG(`${level.seed}#${level.attempt}/checker`);
    this.dist = 0;
    this.phase = 'calm';
    this.spec = this.start = this.target = this.board = this.tape = null;
    this.charge = this.sweep = this.recede = 0;
    this.arrival = new Map();
  }

  cast(sim, rear) {
    const f = sim.field, t = f.tile, front = sim.danger.dist;
    const spec = this.rng.pick(CHECKS), chess = spec.lethal;
    // One band in one hall. At a bend use the hall containing the centre
    // of the band, even when the last racer hasn't turned the corner yet.
    const cells = [];
    let best = Infinity, centre;
    for (const h of sim.level.escape.route) {
      for (let row = Math.floor(h.y / t); row < (h.y + h.h) / t; row++) {
        for (let col = Math.floor(h.x / t); col < (h.x + h.w) / t; col++) {
          const i = row * f.cols + col, gap = f.danger[i] - front;
          if (!f.floor[i] || gap < 40 || gap > (chess ? 104 : 100) || f.danger[i] >= sim.danger.limit) continue;
          const x = (col + 0.5) * t, y = (row + 0.5) * t;
          if (x < h.x || x >= h.x + h.w || y < h.y || y >= h.y + h.h) continue;
          const cell = { i, x, y, h };
          cells.push(cell);
          const cost = Math.abs(gap - 70) + 0.1 * Math.hypot(x - rear.x, y - rear.y);
          if (f.free[i] && cost < best) { best = cost; centre = cell; }
        }
      }
    }
    if (!centre) return false;
    this.arrival.clear();
    this.board = this.tape = null;
    if (chess) {
      const dark = new Set(), pale = new Set();
      this.board = { x0: 0, y0: 0, size: 24, dark, pale };
      for (const { i, x, y, h } of cells) if (h === centre.h) {
        const black = (Math.floor(x / 24) + Math.floor(y / 24)) % 2;
        (black ? dark : pale).add(i);
        this.arrival.set(i, black ? 0 : 1);
      }
    } else {
      // Stretch perpendicular to the current; stop at the first wall or post.
      const { x, y, i } = centre;
      const vertical = Math.abs(f.flowX[i]) >= Math.abs(f.flowY[i]);
      const step = vertical ? f.cols : 1;
      const band = new Set(cells.filter((c) => c.h === centre.h).map((c) => c.i));
      let a = 0, b = 0;
      while (band.has(i + (a - 1) * step)) a--;
      while (band.has(i + (b + 1) * step)) b++;
      for (let k = a; k <= b; k++) this.arrival.set(i + k * step, 0);
      this.tape = { x0: vertical ? x : x + (a - 0.5) * t, y0: vertical ? y + (a - 0.5) * t : y,
        x1: vertical ? x : x + (b + 0.5) * t, y1: vertical ? y + (b + 0.5) * t : y, snapped: null, by: null };
    }
    this.spec = spec;
    this.phase = 'tell';
    this.start = sim.tick;
    this.charge = this.sweep = this.recede = 0;
    this.target = rear;
    this.event = { attack: spec.id, tier: spec.tier, actor: rear.id,
      targets: sim.contestants.filter((c) => c.active && this.arrival.has(f.idxAt(c.x, c.y))).map((c) => c.id) };
    sim.emit('checkTell', this.event);
    return true;
  }

  update(sim, rear) {
    if (!this.spec) { this.target = rear; return; }
    const age = sim.tick - this.start, tell = Math.round(this.spec.tell * SIM_HZ);
    const strike = Math.round(this.spec.strike * SIM_HZ);
    this.charge = Math.min(1, age / tell);
    if (age < tell) return;
    if (age === tell) sim.emit('check', this.event);
    this.sweep = Math.min(1, (age - tell + 1) / strike);
    if (age < tell + strike && !this.tape?.snapped) { this.phase = 'strike'; return; }
    this.phase = 'recover';
    const since = this.tape?.snapped ? sim.tick - this.tape.snapped : age - tell - strike;
    this.recede = Math.max(0, 1 - since / (0.25 * SIM_HZ));
    if (since >= 0.6 * SIM_HZ) {
      this.phase = 'chase';
      this.spec = this.board = this.tape = null;
      this.arrival.clear();
    }
  }

  hit(sim, c) {
    if (this.phase !== 'strike') return;
    const f = sim.field, i = f.idxAt(c.x, c.y);
    if (this.board) {
      if (sim.tick === this.start + SIM_HZ && this.board.dark.has(i) && (sim.winner || sim.activeCount > 1)) {
        c.deathAttack = 'checkmate';
        sim.kill(c, 'danger', null);
      }
      return;
    }
    const t = this.tape;
    if (t.snapped !== null) return;
    const dx = Math.max(0, t.x0 - c.x, c.x - t.x1), dy = Math.max(0, t.y0 - c.y, c.y - t.y1);
    if (dx * dx + dy * dy > c.r * c.r) return;
    t.snapped = sim.tick; t.by = c.id;
    c.vx = -f.flowX[i] * c.speed; c.vy = -f.flowY[i] * c.speed;
    sim.axisGuard(c);
    sim.emit('tapeHit', { actor: c.id, x: c.x, y: c.y });
  }
}
