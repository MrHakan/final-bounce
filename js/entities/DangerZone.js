// The purple pursuit field. It is not a shape moving across the screen: it is a
// threshold on geodesic course distance (distance from START measured through
// the corridors), so it follows the route through every turn.
import { DT, SIM_HZ } from '../config/presets.js';

const TELL = 0.75 * SIM_HZ, LUNGE = 0.3 * SIM_HZ, RECOVER = 0.6 * SIM_HZ;

export class DangerZone {
  constructor(params, field) {
    this.p = params;          // { v0, accel, delay, catchGap, catchK, maxRate, scale }
    this.field = field;
    this.dist = 0;            // current front, in course px
    this.rate = 0;
    this.alive = params.mode === 'alive' || params.mode === 'hunter';
    this.limit = this.alive ? field.finishDanger - 16 : field.totalLength - 34;
    this.phase = 'chase';
    this.target = null;
    this.ready = 0;
    this.reach = 0;
    this.locked = false;
  }

  update(tick, rear, canHunt) {
    // Leave a way out of side pockets beside the finish instead of pinning
    // survivors against the last bend once the front hits its limit.
    if (this.alive && (this.dist >= this.limit || this.phase === 'retreat')) {
      this.phase = 'retreat';
      const stop = Math.max(0, this.limit - 36);
      this.rate = this.dist > stop ? -60 : 0;
      this.dist = Math.max(stop, this.dist + this.rate * DT);
      return;
    }
    const time = tick * DT, rearDist = rear ? rear.courseDist : Infinity;
    const p = this.p;
    let rate = 0;
    if (time >= p.delay) rate = (p.v0 + p.accel * (time - p.delay)) * p.scale;
    // Catch-up: if every survivor is far ahead, the field hurries (never slows).
    if (rearDist !== Infinity && time >= p.delay) {
      const gap = rearDist - this.dist;
      if (gap > p.catchGap) rate += (gap - p.catchGap) * p.catchK;
    }
    if (rate > p.maxRate * p.scale) rate = p.maxRate * p.scale;
    this.rate = rate;
    if (this.alive) this.hunt(tick, rear, canHunt);
    const limit = this.locked ? 20 : this.phase === 'surge' ? this.reach : this.limit;
    this.dist = Math.min(limit, this.dist + this.rate * DT);
  }

  hunt(tick, rear, canHunt) {
    if (this.phase === 'chase') {
      this.target = rear;
      if (!canHunt || tick < this.ready) return;
      // Only spring when the straggler is inside the marked reach. Commit to
      // that endpoint: no catch-up or retargeting mid-lunge.
      const speed = Math.min(120, this.p.maxRate * this.p.scale);
      const range = speed * LUNGE * DT;
      if (rear.dangerGap < range * 2 / 3 || rear.dangerGap > range ||
          this.dist + range > this.limit || speed <= this.rate) return;
      this.start = tick;
      this.ready = tick + 5 * SIM_HZ;
      this.reach = this.dist + range;
      this.surgeRate = speed;
    }
    const age = tick - this.start;
    if (age < TELL) {
      this.phase = 'tell';
      this.charge = age / TELL;
      this.rate = 0;
    } else if (age < TELL + LUNGE) {
      this.phase = 'surge';
      this.rate = this.surgeRate;
    } else if (age < TELL + LUNGE + RECOVER) {
      this.phase = 'recover';
      this.rate *= 0.5;
    } else {
      this.phase = 'chase';
    }
  }

  get active() { return this.dist > 0; }
  get progress() { return this.dist / this.field.totalLength; }
}
