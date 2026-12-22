// Extra Hunter attacks. Everything visible during the warning is fixed here.
import { DT, SIM_HZ } from '../config/presets.js';
import { circleCircle, circleRect, contact } from '../physics/Collision.js';

const undertow = { id: 'undertow', name: 'Undertow', tier: 'uncommon', weight: 12, tell: 0.7, strike: 1.6, cooldown: 4, range: 176, lethal: false };
const spit = { id: 'spit', name: 'Spitball', tier: 'uncommon', weight: 10, tell: 0.8, strike: 1.8, cooldown: 5, lethal: false };
const grab = { id: 'grab', name: 'Grab', tier: 'rare', weight: 9, tell: 0.8, strike: 0.45, hold: 1.5, cooldown: 6 };

// Keep the rare tail and share the old Lunge band with the new attacks.
// Slightly longer reach offsets the two strikes that can't kill anyone.
export function arsenalTable([lunge, lash, jaws, wave, eruption]) {
  const thrust = { ...lunge, weight: 34 };
  return [spit, thrust, undertow, thrust, grab, { ...lash, weight: 20, range: 108 },
    { ...jaws, range: 96 }, { ...wave, range: 120 }, eruption]
    .map((s) => [s, s === thrust ? s.weight / 2 : s.weight]);
}

export function rollArsenal(rng, table, spent, count) {
  return rng.weighted(table.filter(([s]) => !(spent && s.id === 'eruption') && !(count < 3 && s === grab)));
}

export function currentTiles(dz) {
  const f = dz.field, arrival = new Map();
  for (let i = 0; i < f.floor.length; i++) {
    const gap = f.danger[i] - dz.dist;
    if (f.floor[i] && gap >= 24 && gap <= undertow.range && f.danger[i] < dz.limit) {
      arrival.set(i, (gap - 24) / (undertow.range - 24));
    }
  }
  return arrival;
}

export function pullBack(dz, c, i) {
  // At constant speed only the transverse component turns the racer. Keep
  // the pull strong through the middle, then ease off toward the far edge.
  const force = 520 * (1 - dz.arrival.get(i) ** 4) * DT;
  c.vx -= dz.field.pushX[i] * force;
  c.vy -= dz.field.pushY[i] * force;
}

// Aim down the route in front of the rear racer. Snap to the tile grid so
// the visible pad and the square used for contact agree exactly.
export function markPad(dz, rear) {
  const f = dz.field, arrival = new Map(), size = 28, r = size / 2;
  let best = Infinity, pad = null;
  for (let i = 0; i < f.free.length; i++) {
    const gap = f.danger[i] - dz.dist;
    if (!f.free[i] || gap < 24 || gap > 72 || f.danger[i] >= dz.limit) continue;
    const x = (i % f.cols + 0.5) * f.tile, y = (Math.floor(i / f.cols) + 0.5) * f.tile;
    const cost = Math.hypot(x - rear.x, y - rear.y) + 1.5 * Math.abs(gap - 64) + 0.8 * f.distF[i];
    if (cost >= best || dz.grid.query(x - r, y - r, size, size).some((o) => touches(x, y, r, o))) continue;
    best = cost;
    pad = { x, y, size };
  }
  if (!pad) return arrival;
  dz.pad = pad;
  dz.padRect = { x: pad.x - r, y: pad.y - r, w: size, h: size };
  for (let y = -r; y < r; y += f.tile) for (let x = -r; x < r; x += f.tile) {
    const i = f.idxAt(pad.x + x, pad.y + y);
    if (f.floor[i]) arrival.set(i, 0);
  }
  return arrival;
}

function release(dz, tick) {
  dz.held = null;
  dz.cut = tick - dz.start;
  dz.phase = 'recover';
  dz.recede = 1;
}

export function rescue(sim, caught, by) {
  const { danger: dz, tick } = sim, { id, x, y } = caught;
  const left = (dz.held.until - tick) * DT;
  dz.freed = { id, by: by.id, tick, x, y };
  caught.safeUntil = by.safeUntil = tick + 0.2 * SIM_HZ;
  sim.emit('rescue', { actor: by.id, target: id, left, x, y });
  release(dz, tick);
}

// Before ANY blade pair: a third racer cannot cut the rescuer on this tick.
export function stepGrab(sim) {
  const { danger: dz, tick, contestants: cs } = sim;
  if (dz.phase === 'tell' || dz.phase === 'strike') {
    for (let k = 0; k < cs.length; k++) {
      const c = cs[(k + tick) % cs.length];
      if (!c.active || !circleRect(c.x, c.y, c.r, dz.padRect)) continue;
      dz.threatened.add(c.id);
      if (dz.phase === 'tell') continue;
      dz.held = { id: c.id, since: tick, until: tick + Math.round(grab.hold * SIM_HZ) };
      dz.phase = 'hold';
      sim.emit('grab', { actor: c.id, x: c.x, y: c.y });
      for (const other of cs) if (other.active && dz.threatened.has(other.id) &&
          !circleRect(other.x, other.y, other.r, dz.padRect)) {
        sim.emit('attackEscape', { ...dz.event, actor: other.id });
      }
      break;
    }
  }
  if (!dz.held) return;
  const c = cs.find((r) => r.id === dz.held.id);
  for (const other of cs) {
    if (other.active && c !== other && circleCircle(c.x, c.y, c.r, other.x, other.y, other.r)) {
      rescue(sim, c, other);
      return;
    }
  }
}

export function finishGrab(sim) {
  const { danger: dz, tick } = sim;
  if (!sim.winner && sim.activeCount === 1) return release(dz, tick);
  if (tick < dz.held.until) return;
  const c = sim.contestants.find((r) => r.id === dz.held.id);
  sim.strikeRacer(c);
  release(dz, tick);
}

const RADIUS = 12, SPEED = 200;

function touches(x, y, r, o) {
  if (o.kind === 'bumper') return circleCircle(x, y, r, o.x, o.y, o.r);
  return o.alive !== false && circleRect(x, y, r, o);
}

function launch({ x, y, dx, dy }, born) {
  return { x, y, px: x, py: y, r: RADIUS, vx: dx * SPEED, vy: dy * SPEED, bounces: 0, born, pop: null };
}

// The warning traces exactly the same flight, with today's closed bricks but no racers.
export function aimSpit(dz, rear) {
  const hall = dz.level.route.find((h) => rear.y >= h.y && rear.y < h.y + h.h && rear.x >= h.x && rear.x < h.x + h.w);
  if (!hall) return null;
  const f = dz.field, r = RADIUS;
  let best = Infinity, aim = null;
  for (let i = 0; i < f.free.length; i++) {
    const gap = Math.abs(f.danger[i] - dz.dist);
    if (!f.free[i] || gap > r) continue;
    const x = (i % f.cols + 0.5) * f.tile, y = (Math.floor(i / f.cols) + 0.5) * f.tile;
    if (x < hall.x + r || x > hall.x + hall.w - r || y < hall.y + r || y > hall.y + hall.h - r) continue;
    const d = Math.hypot(rear.x - x, rear.y - y), cost = d + 3 * gap;
    if (!d || cost >= best || dz.grid.query(x - r, y - r, r * 2, r * 2).some((o) => touches(x, y, r, o))) continue;
    best = cost;
    aim = { x, y, dx: (rear.x - x) / d, dy: (rear.y - y) / d, path: [] };
  }
  if (!aim) return null;
  dz.hall = hall;
  const b = launch(aim, 0);
  for (let t = 1; t <= spit.strike * SIM_HZ && b.bounces < 3; t++) {
    if (fly(dz, b)) aim.path.push({ x: b.x, y: b.y });
  }
  return aim;
}

function fly(dz, b) {
  b.px = b.x; b.py = b.y;
  b.x += b.vx * DT; b.y += b.vy * DT;
  const h = dz.hall, r = b.r;
  let bounced = false;
  for (const o of dz.grid.query(b.x - r, b.y - r, 2 * r, 2 * r)) {
    if (!touches(b.x, b.y, r, o)) continue;
    const { nx, ny, depth } = contact;
    b.x += nx * depth; b.y += ny * depth;
    const vn = nx * b.vx + ny * b.vy;
    if (vn < 0) {
      b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny;
      bounced = true;
    }
  }
  // Doorways are solid for the ball only. A corner counts as one impact.
  const x = Math.max(h.x + r, Math.min(h.x + h.w - r, b.x));
  const y = Math.max(h.y + r, Math.min(h.y + h.h - r, b.y));
  if (x !== b.x) { b.vx = Math.sign(x - b.x) * Math.abs(b.vx); b.x = x; bounced = true; }
  if (y !== b.y) { b.vy = Math.sign(y - b.y) * Math.abs(b.vy); b.y = y; bounced = true; }
  if (bounced) b.bounces++;
  return bounced;
}

export function stepSpit(sim) {
  const { danger: dz, tick } = sim;
  if (!dz.ball && dz.phase === 'strike') dz.ball = launch(dz.aim, tick);
  const b = dz.ball;
  if (!b) return;
  if (b.pop !== null) {
    if (tick - b.pop >= 0.4 * SIM_HZ) dz.ball = null;
    return;
  }
  if (tick > b.born && fly(dz, b)) sim.emit('spitBounce', { x: b.x, y: b.y });
  for (const c of dz.racers) {
    if (!c.active || !circleCircle(c.x, c.y, c.r, b.x, b.y, b.r)) continue;
    // Exchange the normal component as for two racers. The ball then bursts.
    const { nx, ny } = contact;
    const impulse = (b.vx - c.vx) * nx + (b.vy - c.vy) * ny;
    if (impulse > 0) {
      c.vx += impulse * nx; c.vy += impulse * ny;
      sim.normalize(c);
    }
    sim.emit('spitHit', { actor: c.id, x: b.x, y: b.y });
    b.pop = tick;
    break;
  }
  if (b.pop !== null || b.bounces === 3 || dz.phase !== 'strike') {
    b.pop = tick;
    dz.cut ??= tick - dz.start;
    sim.emit('spitPop', { x: b.x, y: b.y });
  }
}
