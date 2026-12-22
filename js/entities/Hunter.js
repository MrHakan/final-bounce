// A strike is a temporary layer over the solid flood. Commit the tiles and
// their arrival times once: neither a moving target nor the camera can move it.
import { SIM_HZ } from '../config/presets.js';
import { RNG } from '../core/RNG.js';
import { DangerZone } from './DangerZone.js';
import { arsenalTable, rollArsenal, currentTiles, aimSpit, markPad } from './Arsenal.js';

const IVORY_PARRY_CHANCE = 0.005; // 0.5% per lethal strike on Ivory (Hakan); about once every 1-2 months of daily heats

export const ATTACKS = [
  { id: 'lunge', name: 'Lunge', tier: 'common', weight: 60, tell: 0.75, strike: 0.3, cooldown: 5, range: 36 },
  { id: 'lash', name: 'Lash', tier: 'uncommon', weight: 25, tell: 0.85, strike: 0.35, cooldown: 5, range: 92 },
  { id: 'jaws', name: 'Jaws', tier: 'rare', weight: 10, tell: 1, strike: 0.3, cooldown: 6, range: 84 },
  { id: 'wave', name: 'Tidal wave', tier: 'epic', weight: 4, tell: 1.2, strike: 0.5, cooldown: 8, range: 108 },
  { id: 'eruption', name: 'Eruption', tier: 'legendary', weight: 1, tell: 1.4, strike: 0.65, cooldown: 10, range: 72 },
];

export const ARSENAL = arsenalTable(ATTACKS);

export function rollAttack(rng, early, spent) {
  const choices = ATTACKS.slice(0, early ? 2 : spent ? 4 : 5);
  return rng.weighted(choices.map((a) => [a, a.weight]));
}

// Trace back to the flood and forward toward the finish through the target.
function lashPath(f, target) {
  const tiles = new Set();
  for (const dist of [f.distS, f.distF]) {
    let i = f.idxAt(target.x, target.y);
    for (let step = 0; step < 28; step++) {
      let next = i;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
        const j = i + y * f.cols + x;
        if (x * x + y * y <= 5) tiles.add(j);
        if (Math.abs(x) <= 1 && Math.abs(y) <= 1 && f.free[j] && dist[j] < dist[next]) next = j;
      }
      if (next === i) break;
      i = next;
    }
  }
  return tiles;
}

// Aim at open floor in the middle racer's hall, not across the next wall.
function vent(level, pack) {
  const f = level.field;
  const c = pack[Math.floor(pack.length / 2)];
  const hall = level.route.find((h) => c.y >= h.y && c.y < h.y + h.h);
  if (!hall) return null;
  let best = Infinity, spot = null;
  for (let i = 0; i < f.free.length; i++) {
    if (!f.free[i] || f.danger[i] <= c.courseDist || f.danger[i] >= f.finishDanger - 16) continue;
    const y = (Math.floor(i / f.cols) + 0.5) * f.tile;
    if (y < hall.y || y >= hall.y + hall.h) continue;
    const x = (i % f.cols + 0.5) * f.tile;
    const cost = Math.abs(f.danger[i] - c.courseDist - 88) + Math.abs(y - c.y);
    if (cost < best) { best = cost; spot = { x, y, hall }; }
  }
  return spot;
}

function mark(level, front, spec, target, pack) {
  const f = level.field, { id, range } = spec;
  const path = id === 'lash' && lashPath(f, target);
  const spot = id === 'eruption' && vent(level, pack);
  const arrival = new Map();
  for (let i = 0; i < f.floor.length; i++) {
    if (!f.floor[i] || f.danger[i] < front || f.danger[i] >= f.finishDanger - 16) continue;
    const gap = f.danger[i] - front;
    if (id === 'eruption') {
      if (!spot) break;
      const y = (Math.floor(i / f.cols) + 0.5) * f.tile;
      if (y < spot.hall.y || y >= spot.hall.y + spot.hall.h) continue;
      const x = (i % f.cols + 0.5) * f.tile;
      const r = Math.hypot(x - spot.x, y - spot.y);
      if (r <= range) arrival.set(i, 0.35 * r / range);
    } else if (gap <= range && (!path || path.has(i))) {
      if (id === 'jaws') {
        if (gap >= 16) arrival.set(i, Math.min(gap - 16, range - gap) / (range - 16));
      } else {
        const sweep = id === 'lunge' ? 1 : id === 'wave' ? 0.7 : 0.45;
        arrival.set(i, sweep * gap / range);
      }
    }
  }
  return arrival;
}

export class Hunter extends DangerZone {
  constructor(level, racers, grid) {
    super(level.params.danger, level.field);
    this.grid = grid;
    this.aim = this.ball = this.pad = this.held = this.freed = null;
    this.level = level;
    this.racers = racers;
    this.rng = new RNG(`${level.seed}#${level.attempt}/hunter`);
    this.spent = false;
    this.threatened = new Set();
  }

  // One roll per lethal strike, independent of the attack selection stream.
  tryParry(tick) {
    const { ivoryParry, parryChance = IVORY_PARRY_CHANCE } = this.level.config;
    if (!ivoryParry || !this.rng.fork(`parry/${this.start}`).chance(parryChance)) return false;
    // Finish simultaneous hits normally. Recovery starts on the next tick.
    this.cut = tick - this.start;
    return true;
  }

  hunt(tick, rear, canHunt) {
    if (!this.locked) this.opened ??= tick;
    if (this.phase === 'chase') {
      this.target = rear;
      if (!canHunt || tick < this.ready || rear.dangerGap < 24 || rear.dangerGap > 36 ||
          this.dist + 108 > this.limit) return;
      const early = tick - this.opened < 3 * SIM_HZ;
      const pack = this.racers.filter((c) => c.active).sort((a, b) => a.courseDist - b.courseDist);
      const spec = this.chaseAttack ? this.chaseAttack(this.rng, pack.length) : this.level.config.arsenal && !early ? rollArsenal(this.rng, ARSENAL, this.spent, pack.length)
        : rollAttack(this.rng, early, this.spent);
      if (spec.id === 'spit') {
        this.aim = aimSpit(this, rear);
        if (!this.aim) return;
        this.arrival = new Map();
      } else {
        if (spec.id === 'grab') this.arrival = markPad(this, rear);
        else if (spec.id === 'undertow') this.arrival = currentTiles(this);
        else this.arrival = mark(this.level, this.dist, spec, rear, pack);
        if (!this.arrival.size) return;
      }
      this.freed = null;
      this.spec = spec;
      this.spent ||= spec.id === 'eruption';
      this.start = tick;
      this.ready = tick + spec.cooldown * SIM_HZ;
      this.threatened.clear();
      // The camera follows the targets. A current holds half the hall: only the racer it pulls hardest counts.
      const targets = spec.id === 'undertow' ? [rear.id] : pack.filter((c) => this.arrival.has(this.field.idxAt(c.x, c.y))).map((c) => c.id);
      this.event = { attack: spec.id, tier: spec.tier, actor: rear.id, targets, area: [...this.arrival.keys()] };
    }
    if (this.held) { this.rate = 0; return; }
    const age = tick - this.start;
    const tell = Math.round(this.spec.tell * SIM_HZ), strike = Math.round(this.spec.strike * SIM_HZ);
    // Once launched the ball lives independently, even if the pack thins out.
    const flying = this.ball && this.ball.pop === null;
    if (age < tell + strike && (canHunt || flying) && this.cut == null) {
      this.rate = this.spec.id === 'spit' && age >= tell ? this.rate * 0.5 : 0;
      this.phase = age < tell ? 'tell' : 'strike';
      this.charge = Math.min(1, age / tell);
      this.sweep = (age - tell + 1) / strike;
      return;
    }
    // A strike cut short (one racer left, a winner) still recedes on screen
    // instead of vanishing in one frame.
    this.cut ??= Math.min(age, tell + strike);
    const since = age - this.cut;
    if (since < 0.6 * SIM_HZ) {
      this.phase = 'recover';
      this.recede = Math.max(0, 1 - since / (0.25 * SIM_HZ));
      this.rate *= 0.5;
    } else {
      this.phase = 'chase';
      this.spec = null;
      this.pad = this.padRect = this.aim = this.hall = null;
      this.cut = null;
    }
  }
}
