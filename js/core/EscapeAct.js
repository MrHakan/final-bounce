// The finish wakes up. All changing state belongs to one replay; both
// course fields and the two versions of the side wall are read-only.
import { DT, SIM_HZ, PHYSICS } from '../config/presets.js';
import { Checker } from '../entities/Checker.js';
import { ATTACKS, ARSENAL } from '../entities/Hunter.js';
import { FinishZone } from '../entities/FinishZone.js';

const RIDER = [60, 112];  // px behind the purple's edge where the checker rides in the wing
const STOP = 64, COOLDOWN = 4.5 * SIM_HZ;
// Measured on 500 seeds: about 3 of 8 get into the van, 3.9 are caught, 93% of the races end within 50 s (all within 52 s).
const PANIC_SPEED = 1.25, FRONT_SPEED = 1.5;
export const VAN_WAIT = 6 * SIM_HZ;
export const PANIC = 3.6 * SIM_HZ; // from the first look of the finish to the way out: long enough to see that there is none
// In the wing: only attacks a glance can read next to the checker's own two.
const pick = (specs, weights) => specs.filter((s, i) => weights[s.id] && specs.findIndex((o) => o.id === s.id) === i).map((s) => [s, weights[s.id]]);
const CHASE = {
  false: pick(ATTACKS, { lunge: 45, lash: 35, wave: 20 }),
  true: pick(ARSENAL.map(([s]) => s), { lunge: 35, lash: 30, wave: 15, spit: 10, grab: 10 }),
};
const chaseAttack = (table) => (rng, count) => rng.weighted(count < 3 ? table.filter(([s]) => s.id !== 'grab') : table);
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export class EscapeAct {
  constructor(level) {
    this.wing = level.escape;
    this.tower = level.field;
    this.phase = 'calm';
    this.wakeTick = this.breachTick = this.chaseTick = this.boardTick = this.leaveTick = null;
    this.boarded = [];
    this.checker = new Checker(level);
    const { x, y } = centre(this.wing.breach);
    const i = this.tower.idxAt(x - 12 * this.wing.side, y);
    this.lower = this.tower.danger[i];
    this.upper = this.tower.distF[i];
    this.join = this.wing.field.totalLength - this.wing.length;
    this.split = this.lower / (this.lower + this.wing.length);
  }

  canWake(sim, count) {
    const dz = sim.danger;
    // Leave room for the descent and boarding window on a standard reel.
    if (sim.time > 24 || count < 4 || sim.winner || dz.locked || dz.phase !== 'chase' || dz.dist > this.lower - STOP) return false;
    const ps = [];
    for (const c of sim.contestants) if (c.active) {
      if (sim.inStall(c)) return false;
      const i = this.tower.idxAt(c.x, c.y);
      if (this.tower.distF[i] < 100) return false;
      const p = this.tower.progressAt(c.x, c.y);
      if (p > 0.8) return false;
      ps.push(p);
    }
    ps.sort((a, b) => a - b);
    const median = (ps[count >> 1] + ps[(count - 1) >> 1]) / 2;
    return median >= 0.45 && median <= 0.62;
  }

  wake(sim) {
    this.phase = 'awake';
    this.wakeTick = sim.tick;
    const dz = sim.danger;
    dz.rate = 0;
    dz.dist = Math.max(0, dz.dist - 12);
    dz.spec = dz.cut = null;
    dz.target = centre(sim.level.finish); // it looks up
    dz.aim = dz.ball = dz.pad = dz.held = dz.freed = null;
    dz.arrival?.clear();
    dz.threatened.clear();
    sim.finish = new FinishZone(this.wing.boarding);
    sim.params = { ...sim.params, pull: 0, bounceBias: 0 };
    if (sim.weapon) sim.weapon.state = 'gone';
    for (const c of sim.contestants) c.hasWeapon = false;
    sim.emit('finishWakes', centre(sim.level.finish));
  }

  open(sim) {
    this.phase = 'open';
    this.breachTick = sim.tick;
    const w = this.wing, dz = sim.danger;
    sim.field = w.field;
    sim.stallRect = null;
    sim.params.pull = PHYSICS.pull;
    sim.params.bounceBias = PHYSICS.bounceBias * 1.35;
    for (const b of sim.barriers) if (b.alive && b.role === 'gate') {
      b.color = null; b.hp = b.maxHp = 1; b.role = 'orphan';
    }
    sim.installCourse(w.openWalls, sim.level.bumpers.concat(w.bumpers));
    this.purple = dz.dist;
    dz.field = w.field;
    dz.target = centre(w.breach);
    dz.level = { ...sim.level, field: w.field, route: w.route, walls: w.openWalls, bumpers: sim.bumpers };
    dz.limit = w.field.finishDanger - 16;
    dz.chaseAttack = chaseAttack(CHASE[!!sim.level.config.arsenal]);
    dz.grid = sim.grid;
    dz.dist = this.join - (this.lower - this.purple);
    sim.leader = null;
    for (const c of sim.contestants) if (c.active) {
      c.stuckCount = c.stuckHead = 0;
      c.baseSpeed *= PANIC_SPEED;
      c.atBreach = c.progress;
      c.toBreach = Math.max(1, this.join - w.field.distAt(c.x, c.y));
      sim.updateProgress(c);
    }
    sim.emit('passage', { ...centre(w.breach), side: w.side });
  }

  // Keep each marker at its current position on the switch. Both arms
  // then run to the same mark at the breach; from there everyone shares an axis.
  progress(c) {
    if (this.breachTick === null) return this.split * this.tower.progressAt(c.x, c.y);
    const ahead = c.courseDist - this.join;
    if (ahead < 0) return this.split + (this.split - c.atBreach) * Math.max(-1, ahead / c.toBreach);
    return Math.min(0.999, this.split + (1 - this.split) * ahead / this.wing.length);
  }

  // Until the convergence, use the original distances on each side. Their
  // union remains painted behind the joined front even in side pockets.
  coverAt(i, dz) {
    if (this.tower.danger[i] <= (this.purple ?? dz.dist)) return 1;
    if (this.checker.dist > 0 && this.tower.distF[i] <= this.checker.dist) return 2;
    if (this.chaseTick === null || this.wing.field.danger[i] > dz.dist) return 0;
    if (this.tower.floor[i]) return this.checkerSide(i) ? 2 : 1;
    const deep = dz.dist - this.wing.field.danger[i];
    return deep >= RIDER[0] && deep < RIDER[1] ? 2 : 1;
  }

  // Drawing only: px between tile i and the purple's edge (positive: covered).
  purpleDepth(i, dz) {
    const tower = (this.purple ?? dz.dist) - this.tower.danger[i];
    if (this.chaseTick === null || this.checkerSide(i)) return tower;
    return Math.max(tower, dz.dist - this.wing.field.danger[i]);
  }

  checkerSide(i) {
    return this.tower.floor[i] && this.tower.distF[i] - this.upper < this.tower.danger[i] - this.lower;
  }

  gap(x, y, dz) {
    const f = this.tower;
    const a = f.dangerAt(x, y) - (this.purple ?? dz.dist);
    const b = this.checker.dist > 0 ? f.dangerAt(x, y, f.distF) - this.checker.dist : Infinity;
    if (this.breachTick === null) return Math.min(a, b);
    const joined = this.wing.field.dangerAt(x, y) - dz.dist;
    return this.chaseTick !== null || !isFinite(Math.min(a, b)) ? Math.min(a, b, joined) : Math.min(a, b);
  }

  update(sim, rear, count, canHunt) {
    const dz = sim.danger, tick = sim.tick, check = this.checker;
    if (this.phase === 'calm') {
      if (!this.canWake(sim, count)) return dz.update(tick, rear, canHunt);
      this.wake(sim);
    }
    const age = tick - this.wakeTick;
    if (age === 0.4 * SIM_HZ) {
      for (const b of sim.barriers) if (b.role === 'final') b.alive = false;
      check.phase = 'chase';
      const d = sim.level.doors.at(-1);
      sim.emit('checkerBreaks', { x: (d.a + d.b) / 2, y: d.pos });
    }
    if (age === PANIC) this.open(sim);
    if (this.breachTick !== null && tick === this.breachTick + 2 * SIM_HZ) sim.params.bounceBias = PHYSICS.bounceBias;
    if (this.chaseTick === null) {
      if (check.phase === 'chase') check.dist = Math.min(this.upper - STOP, check.dist + 110 * DT);
      check.target = sim.contestants.find((c) => c.id === sim.leader && c.active) || rear;
      if (this.phase === 'awake') return;
      this.purple = Math.min(this.lower - STOP, this.purple + 140 * DT);
      dz.dist = this.join - (this.lower - this.purple);
      if (tick < this.breachTick + 4 * SIM_HZ) return;
      this.chase(sim);
    }
    const elapsed = tick - this.chaseTick;
    if (elapsed <= SIM_HZ) {
      dz.rate = STOP;
      dz.dist = this.join - STOP + STOP * elapsed * DT;
      check.dist = this.upper - STOP + STOP * elapsed * DT;
      return;
    }
    const hunt = count > 1 || !!sim.winner;
    const turn = this.checkTurn && tick >= dz.ready;
    if (turn && hunt && rear && rear.dangerGap <= 100 && dz.dist + 104 < dz.limit && check.cast(sim, rear)) {
      this.checkTurn = false;
      dz.ready = tick + COOLDOWN;
    }
    check.update(sim, rear);
    if (check.phase === 'tell' || check.phase === 'strike') { dz.rate = 0; return; }
    dz.update(tick, rear, hunt && !turn);
    if (dz.phase === 'tell' && dz.start === tick) {
      dz.ready = tick + COOLDOWN;
      this.checkTurn = true;
    }
  }

  chase(sim) {
    this.phase = 'chase';
    this.chaseTick = sim.tick;
    const dz = sim.danger, p = dz.p;
    dz.p = { ...p, v0: p.v0 * FRONT_SPEED, maxRate: p.maxRate * FRONT_SPEED, catchK: p.catchK * FRONT_SPEED };
    dz.ready = sim.tick + SIM_HZ;
    sim.emit('chase', {});
  }

  inWing(c) {
    const { side, breach } = this.wing;
    return (c.x - breach.x - breach.w / 2) * side >= c.r + breach.w / 2 && !this.tower.floor[this.tower.idxAt(c.x, c.y)];
  }

  afterMove(sim) {
    if (this.phase === 'open' && sim.contestants.every((c) => !c.active || this.inWing(c))) this.chase(sim);
    if (this.boardTick === null || (sim.activeCount && sim.tick < this.boardTick + VAN_WAIT)) return;
    this.phase = 'leaving';
    this.leaveTick = sim.tick;
    sim.danger.rate = 0;
    sim.emit('vanLeaves', { ...centre(this.wing.van), boarded: this.boarded.length });
    sim.scheduleEnd(2.4, 'van'); // it has to get out of the picture
  }

  result() {
    const { wakeTick, breachTick, chaseTick, boardTick, leaveTick } = this;
    return { side: this.wing.side, wakeTick, breachTick, chaseTick, boardTick, leaveTick, boarded: this.boarded.slice() };
  }
}
