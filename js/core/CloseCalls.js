// Presentation only: the racers who escaped by a hair.
// The log says who escaped an attack or a surge, not how close it came, so
// replay the race once and measure how near each escaper's edge came to a
// struck tile (Hunter), to the flood front (Alive surge) or to a blade.
import { SIM_HZ } from '../config/presets.js';
import { Simulation } from './Simulation.js';

// A blade dodge outranks the common attacks, not the rare ones.
export const TIER_RANK = { common: 0, uncommon: 1, blade: 1.5, rare: 2, epic: 3, legendary: 4 };
export const CLOSE_GAP = 8;   // px from the racer's edge to a strike or surge it escaped
export const BLADE_GAP = 4;   // px between the racer and the blade holder's edges
const SURVIVE = 1.5 * SIM_HZ; // an escape only counts if the racer lives on
const REACH = 6;              // tiles searched around the racer
const LET_GO = SIM_HZ / 4;    // a brush with the blade ends after this long apart

// Distance from the racer's edge to the nearest tile the strike has reached.
function strikeGap(sim, c) {
  const dz = sim.danger, f = sim.field, T = f.tile;
  const tx = Math.floor(c.x / T), ty = Math.floor(c.y / T);
  let best = Infinity, bx = 0, by = 0;
  for (let y = Math.max(0, ty - REACH); y <= Math.min(f.rows - 1, ty + REACH); y++) {
    for (let x = Math.max(0, tx - REACH); x <= Math.min(f.cols - 1, tx + REACH); x++) {
      const at = dz.arrival.get(y * f.cols + x);
      if (at === undefined || at > dz.sweep) continue;
      const dx = Math.max(0, Math.abs((x + 0.5) * T - c.x) - T / 2);
      const dy = Math.max(0, Math.abs((y + 0.5) * T - c.y) - T / 2);
      const d = Math.hypot(dx, dy);
      if (d < best) { best = d; bx = (x + 0.5) * T; by = (y + 0.5) * T; }
    }
  }
  return { gap: best - c.r, x: bx, y: by };
}

// The flood front sits dangerGap behind the racer's centre, against the push.
function floodGap(sim, c) {
  const f = sim.field, i = f.idxAt(c.x, c.y), g = Math.max(0, c.dangerGap);
  return { gap: c.dangerGap - c.r, x: c.x - f.pushX[i] * g, y: c.y - f.pushY[i] * g };
}

// [{ id, kind, attack, tier, rank, tick, gap, x, y, by? }] sorted by tick: the
// closest moment of every close escape. kind: 'attack' | 'surge' | 'blade';
// x/y is the threat at that moment, by the blade holder.
export function findCloseCalls(result, level, maxGap = CLOSE_GAP) {
  const died = Object.fromEntries(result.contestants.map((c) => [c.id, c.alive ? Infinity : Math.round(c.deathTime * SIM_HZ)]));
  const lives = (id, tick) => died[id] > tick + SURVIVE;
  const windows = [];
  for (const e of result.log) {
    if (e.type !== 'attackEscape' && e.type !== 'surgeEscape') continue;
    if (!lives(e.actor, e.tick)) continue;
    const hunter = e.type === 'attackEscape';
    const from = result.log.findLast((s) => s.tick <= e.tick && s.type === (hunter ? 'attack' : 'surge'));
    if (!from) continue;
    windows.push({
      id: e.actor, kind: hunter ? 'attack' : 'surge', attack: hunter ? e.attack : 'surge', tier: hunter ? e.tier : 'common',
      from: from.tick, to: e.tick, best: { gap: Infinity },
    });
  }
  const calls = [], brush = {};
  const settle = (id) => {
    const e = brush[id];
    brush[id] = null;
    if (e && lives(id, e.last)) calls.push({ id, kind: 'blade', attack: 'blade', tier: 'blade', tick: e.tick, gap: e.gap, x: e.x, y: e.y, by: e.by });
  };
  const sim = new Simulation(level);
  while (!sim.ended) {
    sim.step();
    const dz = sim.danger;
    for (const w of windows) {
      if (sim.tick < w.from || sim.tick > w.to) continue;
      const c = sim.contestants.find((k) => k.id === w.id);
      if (!c.active) continue;
      if (w.kind === 'attack' ? dz.phase !== 'strike' || !dz.arrival : dz.phase !== 'surge') continue;
      const m = w.kind === 'attack' ? strikeGap(sim, c) : floodGap(sim, c);
      if (m.gap < w.best.gap) w.best = { ...m, tick: sim.tick };
    }
    const w = sim.weapon;
    const holder = w && w.state === 'held' ? sim.contestants.find((k) => k.id === w.holder) : null;
    // While a Hunter attack is told the blade cannot cut: touching then is no escape.
    const blunt = sim.hunter && (dz.locked || dz.phase === 'tell');
    for (const c of sim.contestants) {
      if (blunt && c.active && holder && c !== holder) continue;
      if (holder && (dz.held?.id === holder.id || dz.held?.id === c.id || sim.tick < c.safeUntil || sim.tick < holder.safeUntil)) {
        brush[c.id] = null;
        continue;
      }
      const e = brush[c.id];
      if (!c.active || !holder || c === holder) {
        // Cut down (or the blade gone mid-brush): not an escape.
        if (e) brush[c.id] = null;
        continue;
      }
      const gap = Math.hypot(c.x - holder.x, c.y - holder.y) - c.r - holder.r;
      if (gap <= BLADE_GAP) {
        if (!e) brush[c.id] = { gap, tick: sim.tick, last: sim.tick, x: holder.x, y: holder.y, by: holder.id };
        else {
          e.last = sim.tick;
          if (gap < e.gap) Object.assign(e, { gap, tick: sim.tick, x: holder.x, y: holder.y });
        }
      } else if (e && sim.tick - e.last > LET_GO) settle(c.id);
    }
  }
  for (const id of Object.keys(brush)) if (brush[id]) settle(id);
  for (const w of windows) {
    if (w.best.gap > maxGap) continue;
    const { id, kind, attack, tier, best: { tick, gap, x, y } } = w;
    calls.push({ id, kind, attack, tier, tick, gap, x, y });
  }
  return calls.map((c) => ({ ...c, rank: TIER_RANK[c.tier] })).sort((a, b) => a.tick - b.tick || a.rank - b.rank);
}
