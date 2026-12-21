// Presentation only. The generator's highlight log has exact contact ticks.
import { DT, SIM_HZ, contestantById } from '../config/presets.js';
import { personaById } from '../config/personas.js';
import { LINES, PAIRS, RELATIONS } from '../config/dialogue.js';
import { PHEW } from '../config/phew.js';
import { TIER_RANK, findCloseCalls } from './CloseCalls.js';
import { Camera, FRAME } from '../rendering/Camera.js';
import { Simulation } from './Simulation.js';
import { hashSeed } from './RNG.js';

const REPLY_GAP = 0.12, REPLY_DURATION = 1.04;
const CLUSTER_GAP = 90;       // 0.75 s: consecutive deaths within this merge into a group shot
const MAX_CLUSTER_SPAN = 140; // 1.17 s: cap single cluster span so long chains split cleanly
const NEAR_CLUSTER_GAP = 54;  // 0.45 s: overlapping close calls merge into one shot
const ATTACH_GAP = 48;        // 0.40 s: close call during a death/group shot attaches to it
const FINISH_GUARD = 18;      // 0.15 s: never zoom away from a winning finish
const SOFT_BUDGET = 9.2;      // soft cap (s) on non-parry slow-motion extra time per race
const NEAR_ZOOM = 2.6;
const PARRY_ZOOM = 4.6;
const MAX_TICK_DV = 0.095;    // keeps every generated clock smooth (|dv| < 0.1 per tick)

function smooth(t) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

const lerp = (a, b, k) => a + (b - a) * k;

// Minimum plateau speed so the ramp's steepest tick step never exceeds MAX_TICK_DV.
function safeSpeed(ramp, speed) {
  const s = Math.min(1, Math.max(0.1, speed));
  if (ramp <= 0) return 1;
  const dv = Math.sqrt(s * s + (1 - s * s) / ramp) - s;
  if (dv <= MAX_TICK_DV) return s;
  const a = 1 / ramp, b = 2 * MAX_TICK_DV, c = MAX_TICK_DV * MAX_TICK_DV - 1 / ramp;
  const disc = Math.max(0, b * b - 4 * a * c);
  return Math.min(1, Math.max(s, (-b + Math.sqrt(disc)) / (2 * a)));
}

// Constant deceleration in screen time makes speed squared linear in sim ticks.
// Charge each tick separately so a frame crossing a ramp never skips the easing.
function clock(before, after, ramp, speed, open, type, linger) {
  const total = Math.max(2, before + after);
  const b = Math.max(1, Math.min(total - 1, before));
  const a = total - b;
  const r = Math.max(1, Math.min(ramp, Math.floor(total / 2)));
  const sp = safeSpeed(r, speed);
  const speedAt = (i) => {
    const edge = Math.min(i, total - i, r);
    return Math.sqrt(1 - (1 - sp * sp) * edge / r);
  };
  const elapsed = [0];
  const costs = Array.from({ length: total }, (_, i) => {
    const dt = 2 * DT / (speedAt(i) + speedAt(i + 1));
    elapsed.push(elapsed[i] + dt);
    return dt;
  });
  return { before: b, after: a, ramp: r, speed: sp, costs, elapsed, open, type, close: elapsed[b] + linger, duration: elapsed.at(-1) };
}

// Default clocks at full pace (pace = 1).
const SOLO = clock(56, 32, 28, 1 / 6, 0.5, 0.55, 0.2);
const DUET = clock(78, 90, 33, 3 / 8, 0.4, 0.35, 0.16);
const NEAR = clock(42, 60, 30, 1 / 4, 0, 0.4, 0);
NEAR.zoomIn = NEAR.elapsed[NEAR.before] * 0.8;
NEAR.open = NEAR.elapsed[NEAR.before] + 0.12;
NEAR.close = NEAR.open + 1.0;

// Ivory's parry: the biggest moment of the video — deepest zoom and slowest slap.
const PARRY = clock(44, 68, 34, 1 / 6.5, 0, 0.38, 0);
PARRY.zoomIn = PARRY.elapsed[PARRY.before] * 0.72;
PARRY.open = PARRY.elapsed[PARRY.before] + 0.36;
PARRY.close = Math.max(PARRY.open + 1.15, PARRY.duration - PARRY.elapsed[PARRY.ramp] * 0.45);

const clockOf = (moment) => moment.clock ?? (moment.kind === 'parry' ? PARRY : moment.kind === 'near' ? NEAR : moment.reply ? DUET : SOLO);
export const momentExtra = (moment) => clockOf(moment).duration - clockOf(moment).costs.length * DT;
export const tickSeconds = (moment) => clockOf(moment).costs;

export function formatLine(persona, line, other) {
  const text = line.replace(/\{killer\}|\{victim\}/g, contestantById(other)?.name ?? '');
  if (persona.case === 'upper') return text.toUpperCase();
  if (persona.case === 'lower') return text.toLowerCase();
  return text;
}

function chooseLine(seed, tick, id, pool, other, used, salt = '') {
  const [pick, prefer] = hashSeed(`${seed}/${id}/${tick}${salt}`);
  const pair = other ? PAIRS[id]?.[other]?.[pool] : null;
  const fallback = LINES[id]?.[pool] ?? LINES.ivory[pool];
  const pools = pair && (pool === 'react' || prefer % 3) ? [pair, fallback] : [fallback];
  for (const lines of pools) {
    if (!lines?.length) continue;
    const choices = lines.map((s) => formatLine(personaById(id), s, other)).filter((s) => !used.has(s));
    if (!choices.length) continue;
    const text = choices[pick % choices.length];
    used.add(text);
    return text;
  }
  const all = (fallback || []).map((s) => formatLine(personaById(id), s, other));
  return all.length ? all[pick % all.length] : '';
}

function choosePhew(seed, call, used) {
  const { id, tick } = call;
  const [pick] = hashSeed(`${seed}/${id}/${tick}/phew`);
  const pool = PHEW[id][call.kind === 'blade' ? 'dodge' : call.rank >= TIER_RANK.rare ? 'big' : 'phew'];
  // A line that calls out a friend by name must not land on the one holding the blade.
  const holder = call.by && contestantById(call.by).name.toLowerCase();
  const filtered = pool.filter((s) => !holder || s.includes('{killer}') || !s.toLowerCase().includes(holder))
    .map((s) => formatLine(personaById(id), s, call.by));
  const fresh = filtered.filter((s) => !used.has(s));
  const choices = fresh.length ? fresh : filtered;
  const text = choices[pick % choices.length];
  used.add(text);
  return text;
}

// At full focus the camera is independent of the underlying pack, shake and fps.
function witness(result, e, racers) {
  const cam = new Camera().closeUp(e, null, e, 1);
  let best = null, priority = -1, distance = Infinity;
  for (const c of racers) {
    if (!c.active || c.id === e.actor || !cam.visible(c, c.r * cam.zoom + 4)) continue;
    if (result.log.some((f) => f.type === 'finish' && f.actor === c.id && f.tick <= e.tick + DUET.after)) continue;
    const named = RELATIONS[`${c.id}-${e.actor}`] || RELATIONS[`${e.actor}-${c.id}`];
    const rank = named ? 2 : RELATIONS[`${c.id}-everyone`] ? 1 : 0;
    const d = Math.hypot(c.x - e.x, c.y - e.y);
    if (rank > priority || (rank === priority && d < distance)) {
      best = c.id; priority = rank; distance = d;
    }
  }
  if (!best || (!priority && hashSeed(`${result.seed}/${best}/${e.tick}`)[2] % 2)) return null;
  return best;
}

// Compute a bounding-box centroid and comfortable zoom so every point stays framed.
function framePoints(points, maxZoom, minZoom = 1.5) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    if (p.x === undefined || p.y === undefined) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  if (!isFinite(x0)) return { x: 0, y: 0, zoom: maxZoom };
  const spanX = x1 - x0, spanY = y1 - y0;
  const zx = (FRAME.w * 0.58) / Math.max(48, spanX + 36);
  const zy = (FRAME.h * 0.38) / Math.max(48, spanY + 36);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: Math.max(minZoom, Math.min(maxZoom, zx, zy)) };
}

// Build a clock for any moment given pace (0.42..1) and optional trimmed bounds.
function makeMomentClock(m, pace = 1, maxBefore = Infinity, maxAfter = Infinity) {
  const span = m.lastTick - m.firstTick;
  if (m.kind === 'parry') {
    const before = Math.min(PARRY.before, maxBefore);
    const after = Math.min(PARRY.after, maxAfter);
    if (before === PARRY.before && after === PARRY.after) return PARRY;
    const c = clock(before, after, Math.min(PARRY.ramp, before, after), PARRY.speed, 0, PARRY.type, 0);
    c.zoomIn = c.elapsed[c.before] * 0.72;
    c.open = c.elapsed[c.before] + 0.36;
    c.close = Math.max(c.open + 0.9, c.duration - c.elapsed[c.ramp] * 0.45);
    return c;
  }
  if (m.kind === 'near') {
    const k = m.escapers?.length || 1;
    const baseBefore = Math.round(lerp(28, NEAR.before, pace));
    const baseAfter = Math.round(lerp(38, NEAR.after, pace));
    const before = Math.min(maxBefore, Math.max(1, baseBefore));
    const after = Math.min(maxAfter, Math.max(1, baseAfter));
    if (pace === 1 && span === 0 && k === 1 && before === NEAR.before && after === NEAR.after) return NEAR;
    const totalAfter = span + after;
    const ramp = Math.min(30, Math.floor((before + totalAfter) / 2));
    let speed = lerp(0.42, 1 / 4, pace);
    if (k > 1 || span > 0) {
      const targetDur = lerp(1.5, 2.25, pace) + lerp(0.2, 0.35, pace) * Math.min(k - 1, 2) + span * DT * 0.35;
      let lo = 1 / 5, hi = 0.58;
      for (let it = 0; it < 12; it++) {
        const mid = (lo + hi) * 0.5;
        if (clock(before, totalAfter, ramp, mid, 0, 0.35, 0).duration > targetDur) lo = mid; else hi = mid;
      }
      speed = (lo + hi) * 0.5;
    }
    const type = lerp(0.28, 0.4, pace);
    const c = clock(before, totalAfter, ramp, speed, 0, type, 0);
    c.zoomIn = c.elapsed[c.before] * 0.8;
    c.open = c.elapsed[c.before] + lerp(0.08, 0.12, pace);
    c.close = Math.min(c.duration - c.elapsed[c.ramp] * 0.4, c.open + lerp(0.75, 1.0, pace));
    return c;
  }
  if (m.kind === 'parry' && m.victims?.length) {
    for (const v of m.victims) {
      const rel = Math.max(0, Math.min(C.costs.length, v.tick - m.start));
      const deathT = C.elapsed[rel];
      const type = 0.34;
      const open = Math.max(0.28, Math.min(deathT - type - 0.35, C.open - 0.25));
      v.open = open;
      v.close = Math.min(endClear, Math.max(deathT + 0.3, open + 0.95));
      v.type = type;
    }
  }
  if (m.kind === 'group') {
    const k = m.victims.length;
    const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(34, 50, pace))));
    const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(24, 34, pace))));
    const totalAfter = span + after;
    const ramp = Math.min(28, Math.floor((before + totalAfter) / 2));
    const targetDur = lerp(1.55, 2.35, pace) + lerp(0.22, 0.36, pace) * Math.min(k - 1, 3) + span * DT * 0.35;
    // Binary-search plateau speed in [1/6, 0.58] to hit targetDur cleanly.
    let lo = 1 / 6, hi = 0.58;
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) * 0.5;
      const probe = clock(before, totalAfter, ramp, mid, 0.36, 0.4, 0.2);
      if (probe.duration > targetDur) lo = mid; else hi = mid;
    }
    const speed = (lo + hi) * 0.5;
    const open = lerp(0.26, 0.38, pace);
    const type = lerp(0.3, 0.42, pace);
    const c = clock(before, totalAfter, ramp, speed, open, type, 0.2);
    c.zoomIn = Math.min(c.open, c.elapsed[c.before] * 0.72);
    return c;
  }
  // Single death ('death')
  if (m.reply) {
    const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(50, DUET.before, pace))));
    const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(56, DUET.after, pace))));
    if (pace === 1 && before === DUET.before && after === DUET.after) return DUET;
    const speed = lerp(0.5, 3 / 8, pace);
    const open = lerp(0.28, DUET.open, pace);
    const type = lerp(0.26, DUET.type, pace);
    const c = clock(before, after, Math.min(DUET.ramp, before, after), speed, open, type, lerp(0.12, 0.16, pace));
    if (c.open + c.type > c.elapsed[c.before] - 0.42) {
      c.open = Math.max(0.16, c.elapsed[c.before] - c.type - 0.48);
    }
    return c;
  }
  const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(36, SOLO.before, pace))));
  const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(20, SOLO.after, pace))));
  if (pace === 1 && before === SOLO.before && after === SOLO.after) return SOLO;
  const speed = lerp(0.36, 1 / 6, pace);
  const open = lerp(0.3, SOLO.open, pace);
  const type = lerp(0.3, SOLO.type, pace);
  const c = clock(before, after, Math.min(SOLO.ramp, before, after), speed, open, type, lerp(0.14, 0.2, pace));
  if (c.open + c.type > c.elapsed[c.before] - 0.45) {
    c.open = Math.max(0.16, c.elapsed[c.before] - c.type - 0.52);
  }
  return c;
}

// Compute deterministic staggered open/close timings for group victims and any attached escapers.
function scheduleBubbles(m) {
  const C = m.clock;
  const endClear = C.duration - C.elapsed[C.ramp] * 0.42;
  if (m.kind === 'parry' && m.victims?.length) {
    for (const v of m.victims) {
      const rel = Math.max(0, Math.min(C.costs.length, v.tick - m.start));
      const deathT = C.elapsed[rel];
      const type = 0.34;
      const open = Math.max(0.28, Math.min(deathT - type - 0.35, C.open - 0.25));
      v.open = open;
      v.close = Math.min(endClear, Math.max(deathT + 0.3, open + 0.95));
      v.type = type;
    }
  }
  if (m.kind === 'group') {
    const k = m.victims.length;
    const stagger = Math.min(0.28, Math.max(0.16, 0.82 / k));
    const type = Math.min(0.42, C.type);
    const maxHold = k >= 5 ? 1.1 : 1.75;
    let prevOpen = -Infinity;
    for (let j = 0; j < k; j++) {
      const v = m.victims[j];
      const rel = Math.max(0, Math.min(C.costs.length, v.tick - m.start));
      const deathT = C.elapsed[rel];
      // Aim to open ~0.9s before this victim's death (staggered when deaths are simultaneous).
      const ideal = Math.max(C.open, deathT - type - 0.58);
      let open = j === 0 ? C.open : Math.max(prevOpen + 0.16, Math.min(ideal, Math.max(C.open + j * stagger, deathT - type - 0.9)));
      open = Math.min(open, Math.max(C.open, endClear - type - 0.52));
      if (j > 0 && open < prevOpen + 0.12) open = Math.min(endClear - 0.52, prevOpen + 0.12);
      const close = Math.min(endClear, Math.max(deathT + 0.34, open + type + 0.72), open + maxHold);
      v.open = open;
      v.close = Math.max(open + 0.45, close);
      v.type = type;
      prevOpen = open;
    }
  }
  if (m.kind === 'near' && m.escapers?.length > 1) {
    const k = m.escapers.length;
    const type = C.type;
    let prevOpen = -Infinity;
    for (let j = 0; j < k; j++) {
      const e = m.escapers[j];
      const rel = Math.max(0, Math.min(C.costs.length, e.tick - m.start));
      const missT = C.elapsed[rel];
      let open = j === 0 ? missT + 0.1 : Math.max(prevOpen + 0.18, missT + 0.1);
      open = Math.min(open, Math.max(0.2, endClear - 0.6));
      const close = Math.min(endClear, open + 0.95);
      e.open = open;
      e.close = Math.max(open + 0.45, close);
      e.type = type;
      prevOpen = open;
    }
  } else if (m.escapers?.length && (m.kind === 'death' || m.kind === 'group')) {
    // Attached close-call escapers inside a death/group shot: brief quip after their brush.
    for (const e of m.escapers) {
      const rel = Math.max(0, Math.min(C.costs.length, e.tick - m.start));
      const missT = C.elapsed[rel];
      const open = Math.min(Math.max(C.open + 0.22, missT + 0.08), Math.max(C.open, endClear - 0.55));
      e.open = open;
      e.close = Math.max(open + 0.42, Math.min(endClear, open + 0.9));
      e.type = Math.min(0.32, C.type);
    }
  }
}

function applyClock(m, pace, maxBefore = Infinity, maxAfter = Infinity) {
  m.pace = pace;
  m.clock = makeMomentClock(m, pace, maxBefore, maxAfter);
  m.start = m.firstTick - m.clock.before;
  m.end = m.start + m.clock.costs.length;
  scheduleBubbles(m);
}

export function lastOnly(m) {
  if (m.kind === 'near') {
    return {
      ...m,
      text: null,
      escapers: m.escapers?.map((e) => ({ ...e, text: null })),
    };
  }
  if (m.kind === 'parry') return { ...m, text: null };
  const stripped = {
    ...m,
    reply: null,
    escapers: m.escapers?.map((e) => ({ ...e, text: null })),
  };
  if (m.kind === 'death' && m.reply) {
    const maxBefore = m.firstTick - m.start;
    const maxAfter = m.end - m.lastTick;
    applyClock(stripped, m.pace ?? 1, Math.min(SOLO.before, maxBefore), Math.min(SOLO.after, maxAfter));
  }
  return stripped;
}

// Direction from Ivory toward the purple threat at (x, y) using the course field.
function parryDirection(level, x, y) {
  const f = level?.field;
  if (f && x !== undefined && y !== undefined) {
    const i = f.idxAt(x, y);
    const px = f.pushX[i], py = f.pushY[i];
    const len = Math.hypot(px, py);
    if (len > 1e-4) return { dirX: -px / len, dirY: -py / len };
  }
  return { dirX: 0, dirY: 1 };
}

export function planLastWords(result, mode, level, calls = level ? findCloseCalls(result, level) : []) {
  const used = new Set();
  const win = mode === 'first' ? result.log.find((e) => e.type === 'finish') : null;
  const firstFinish = result.log.find((e) => e.type === 'finish') || null;
  const endCap = win ? win.tick : result.endTick;
  const cutoff = win ? win.tick - FINISH_GUARD : result.endTick;

  // 1. Parries (Ivory's slap): highest priority, read from result.log.
  const rawParries = result.log.filter((e) => e.type === 'parry' && e.tick >= 1 && e.tick < cutoff &&
    (!firstFinish || Math.abs(e.tick - firstFinish.tick) >= FINISH_GUARD));
  const parryMoments = rawParries.map((e) => {
    const id = e.actor || 'ivory';
    const text = chooseLine(result.seed, e.tick, id, 'parry', null, used, '/parry');
    const dir = parryDirection(level, e.x, e.y);
    return {
      kind: 'parry',
      id,
      attack: e.attack || 'lunge',
      tick: e.tick,
      firstTick: e.tick,
      lastTick: e.tick,
      x: e.x ?? 0,
      y: e.y ?? 0,
      ...dir,
      text,
      stamp: 'SLAP!',
      zoom: PARRY_ZOOM,
      victims: [],
    };
  });

  // 2. Deaths: cluster simultaneous/close deaths into group shots so every victim speaks.
  // Any death happening right inside a parry strike attaches to the parry shot so it never cuts the parry short.
  const rawDeaths = result.log.filter((e) => (e.type === 'kill' || e.type === 'dangerDeath') &&
    e.tick >= 1 && e.tick < cutoff &&
    (!firstFinish || mode === 'first' || Math.abs(e.tick - firstFinish.tick) >= 12));

  const standaloneDeaths = [];
  for (const e of rawDeaths) {
    const hostParry = parryMoments.find((p) => e.tick >= p.tick - PARRY.before && e.tick <= p.tick + PARRY.after);
    if (hostParry) {
      const killer = e.type === 'kill' ? e.actor : null;
      const id = killer ? e.target : e.actor;
      const text = chooseLine(result.seed, e.tick, id, killer ? 'blade' : 'danger', killer, used);
      hostParry.victims.push({ id, killer, cause: killer ? 'kill' : 'danger', tick: e.tick, x: e.x, y: e.y, text });
    } else {
      standaloneDeaths.push(e);
    }
  }

  const clusters = [];
  for (const e of standaloneDeaths) {
    const prev = clusters.at(-1);
    const sameSideOfFinish = !firstFinish || !prev ||
      (prev[0].tick < firstFinish.tick) === (e.tick < firstFinish.tick);
    if (prev && sameSideOfFinish &&
        e.tick - prev.at(-1).tick <= CLUSTER_GAP &&
        e.tick - prev[0].tick <= MAX_CLUSTER_SPAN) {
      prev.push(e);
    } else {
      clusters.push([e]);
    }
  }

  let shadow = null;
  const simAt = (targetTick) => {
    if (!level) return null;
    shadow ??= new Simulation(level);
    while (shadow.tick < targetTick && !shadow.ended) shadow.step();
    return shadow;
  };

  let nextReply = 0;
  const deathMoments = [];
  for (let ci = 0; ci < clusters.length; ci++) {
    const group = clusters[ci];
    const nextClusterTick = clusters[ci + 1]?.[0]?.tick ?? Infinity;
    const victims = [];
    for (const e of group) {
      const killer = e.type === 'kill' ? e.actor : null;
      const id = killer ? e.target : e.actor;
      let pool = killer ? 'blade' : 'danger';
      if (!killer && level) {
        const s = simAt(e.tick - 1);
        const victim = s?.contestants.find((c) => c.id === id);
        if (s && (s.leader === id || (victim && victim.progress >= 0.9))) pool = 'close';
        if (s && !s.ended) s.step();
      }
      const text = chooseLine(result.seed, e.tick, id, pool, killer, used);
      victims.push({ id, killer, cause: killer ? 'kill' : 'danger', tick: e.tick, x: e.x, y: e.y, text });
    }
    if (victims.length === 1) {
      const v = victims[0];
      const m = {
        kind: 'death',
        id: v.id,
        killer: v.killer,
        cause: v.cause,
        tick: v.tick,
        firstTick: v.tick,
        lastTick: v.tick,
        x: v.x,
        y: v.y,
        text: v.text,
        victims,
        escapers: [],
        reply: null,
        zoom: 3.8,
      };
      const end = v.tick + DUET.after;
      const nextStart = nextClusterTick - DUET.before;
      const crossesFinish = firstFinish && v.tick < firstFinish.tick && end >= firstFinish.tick;
      if (v.tick > DUET.before && v.tick >= nextReply && nextStart - v.tick >= 2.5 * SIM_HZ &&
          end <= endCap && !crossesFinish) {
        const speaker = v.killer || witness(result, group[0], shadow?.contestants ?? []);
        if (speaker && !result.log.some((f) => f.type === 'finish' && f.actor === speaker && f.tick <= end)) {
          m.reply = { id: speaker, text: chooseLine(result.seed, v.tick, speaker, v.killer ? 'taunt' : 'react', v.id, used) };
          nextReply = v.tick + 6 * SIM_HZ;
        }
      }
      deathMoments.push(m);
    } else {
      const framed = framePoints(victims, 3.35, 1.5);
      deathMoments.push({
        kind: 'group',
        id: victims[0].id,
        killer: victims[0].killer,
        cause: victims[0].cause,
        tick: victims[0].tick,
        firstTick: victims[0].tick,
        lastTick: victims.at(-1).tick,
        x: framed.x,
        y: framed.y,
        text: victims[0].text,
        victims,
        escapers: [],
        reply: null,
        zoom: framed.zoom,
      });
    }
  }

  // 3. Close calls: every real close call gets a zoom-in (attaching to a simultaneous
  // death/group shot if it happens during the same strike, or merging overlapping ones).
  const validCalls = (calls || []).filter((c) => {
    if (c.tick < 1 || c.tick >= cutoff) return false;
    if (firstFinish && Math.abs(c.tick - firstFinish.tick) < FINISH_GUARD) return false;
    if (result.log.some((f) => f.type === 'finish' && f.actor === c.id && f.tick <= c.tick + 30)) return false;
    if (parryMoments.some((p) => p.id === c.id && Math.abs(p.tick - c.tick) <= 60)) return false;
    return true;
  }).sort((a, b) => a.tick - b.tick || b.rank - a.rank || a.gap - b.gap);

  const standaloneCalls = [];
  for (const c of validCalls) {
    // If a close call happens right inside a parry window, parry owns the spotlight.
    const nearParry = parryMoments.find((p) => Math.abs(p.tick - c.tick) <= ATTACH_GAP);
    if (nearParry) continue;
    // If a close call happens during the same strike/moment as a death/group shot, attach it!
    const host = deathMoments.find((dm) => c.tick >= dm.firstTick - ATTACH_GAP && c.tick <= dm.lastTick + ATTACH_GAP);
    if (host) {
      const text = choosePhew(result.seed, c, used);
      host.escapers.push({ ...c, text });
      // Widen group/death zoom if needed so the escaper is also framed when close.
      const pts = [...host.victims, ...host.escapers];
      const framed = framePoints(pts, host.kind === 'group' ? 3.35 : 3.5, 1.6);
      host.zoom = Math.min(host.zoom, framed.zoom);
      continue;
    }
    standaloneCalls.push(c);
  }

  // Merge overlapping standalone close calls into group near-miss shots.
  const nearClusters = [];
  for (const c of standaloneCalls) {
    const prev = nearClusters.at(-1);
    const sameSideOfFinish = !firstFinish || !prev ||
      (prev[0].tick < firstFinish.tick) === (c.tick < firstFinish.tick);
    if (prev && sameSideOfFinish &&
        c.tick - prev.at(-1).tick <= NEAR_CLUSTER_GAP &&
        c.tick - prev[0].tick <= MAX_CLUSTER_SPAN) {
      prev.push(c);
    } else {
      nearClusters.push([c]);
    }
  }

  const nearMoments = nearClusters.map((group) => {
    // Primary escaper for stamp: rarest attack, then narrowest gap.
    const primary = [...group].sort((a, b) => b.rank - a.rank || a.gap - b.gap || a.tick - b.tick)[0];
    const escapers = group.map((c) => ({ ...c, text: choosePhew(result.seed, c, used) }));
    const primWithText = escapers.find((e) => e.id === primary.id && e.tick === primary.tick) || escapers[0];
    const framed = group.length > 1 ? framePoints(group, NEAR_ZOOM, 1.6) : { x: primary.x, y: primary.y, zoom: NEAR_ZOOM };
    return {
      kind: 'near',
      id: primary.id,
      attack: primary.attack,
      tier: primary.tier,
      tick: primary.tick,
      firstTick: group[0].tick,
      lastTick: group.at(-1).tick,
      x: framed.x,
      y: framed.y,
      by: primary.by ?? null,
      text: primWithText.text,
      escapers,
      zoom: framed.zoom,
    };
  });

  // 4. Combine all moments, sort by tick, enforce boundaries and non-overlap, and pace to budget.
  const moments = [...parryMoments, ...deathMoments, ...nearMoments]
    .sort((a, b) => a.firstTick - b.firstTick || a.lastTick - b.lastTick);
  if (!moments.length) return [];

  // Bounds helper: respect start >= 1, end <= result.endTick, and never straddle a finish.
  const boundsFor = (m) => {
    let minStart = 1;
    let maxEnd = endCap;
    if (firstFinish && mode !== 'first') {
      if (m.lastTick < firstFinish.tick) maxEnd = Math.min(maxEnd, firstFinish.tick);
      else if (m.firstTick >= firstFinish.tick) minStart = Math.max(minStart, firstFinish.tick);
    }
    return { maxBefore: Math.max(1, m.firstTick - minStart), maxAfter: Math.max(1, maxEnd - m.lastTick) };
  };

  // Compute local density pace: shorten clocks when many moments arrive in a row.
  const basePaces = moments.map((m, i) => {
    if (m.kind === 'parry') return 1;
    if (moments.length <= 3) return 1;
    const gapPrev = i > 0 ? m.firstTick - moments[i - 1].lastTick : Infinity;
    const gapNext = i + 1 < moments.length ? moments[i + 1].firstTick - m.lastTick : Infinity;
    const crowded = Math.min(gapPrev, gapNext) < 3.0 * SIM_HZ;
    const densityScale = moments.length >= 6 ? 0.72 : moments.length >= 4 ? 0.85 : 1;
    return crowded ? densityScale * 0.88 : densityScale;
  });

  // First pass: assign clocks and resolve any adjacent overlaps cleanly.
  const buildAll = (paces) => {
    for (let i = 0; i < moments.length; i++) {
      const { maxBefore, maxAfter } = boundsFor(moments[i]);
      applyClock(moments[i], paces[i], maxBefore, maxAfter);
    }
    // Resolve any overlapping boundaries between consecutive moments.
    for (let i = 0; i + 1 < moments.length; i++) {
      const a = moments[i], b = moments[i + 1];
      if (a.end <= b.start) continue;
      const gap = b.firstTick - a.lastTick;
      if (gap < 2) {
        // Extreme edge case: ensure strictly non-overlapping windows.
        const { maxBefore: ab } = boundsFor(a);
        const { maxAfter: ba } = boundsFor(b);
        applyClock(a, paces[i], ab, 1);
        applyClock(b, paces[i + 1], Math.max(1, b.firstTick - a.end), ba);
        continue;
      }
      // Give parry its preferred room; otherwise split proportionally to desired tail/lead.
      let cut;
      if (a.kind === 'parry' && b.kind !== 'parry') cut = Math.min(a.end, b.firstTick - 12);
      else if (b.kind === 'parry' && a.kind !== 'parry') cut = Math.max(a.lastTick + 12, b.start);
      else {
        const wantA = a.end - a.lastTick, wantB = b.firstTick - b.start;
        cut = a.lastTick + Math.max(1, Math.min(gap - 1, Math.round(gap * wantA / (wantA + wantB))));
      }
      const { maxBefore: ab } = boundsFor(a);
      const { maxAfter: ba } = boundsFor(b);
      applyClock(a, paces[i], ab, Math.max(1, cut - a.lastTick));
      applyClock(b, paces[i + 1], Math.max(1, b.firstTick - Math.max(cut, a.end)), ba);
    }
  };

  buildAll(basePaces);

  // Soft extra-time budget: scale down non-parry clocks smoothly if the race is packed.
  const nonParryExtra = moments.reduce((s, m) => s + (m.kind === 'parry' ? 0 : momentExtra(m)), 0);
  if (nonParryExtra > SOFT_BUDGET) {
    const ratio = SOFT_BUDGET / nonParryExtra;
    const scaled = basePaces.map((p, i) => (moments[i].kind === 'parry' ? 1 : Math.max(0.35, p * ratio)));
    buildAll(scaled);
  }

  return moments;
}

// Compute active bubbles and camera/stamp state at screen time (tick, acc).
export function shotAt(moment, tick, acc) {
  const C = clockOf(moment);
  const t = C.elapsed[Math.min(Math.max(0, tick - moment.start), C.costs.length)] + acc;
  const zoomIn = C.zoomIn ?? C.open;
  const focus = smooth(Math.min(zoomIn > 0 ? t / zoomIn : 1, (C.duration - t) / C.elapsed[C.ramp]));

  if (moment.kind === 'parry') {
    const hitT = C.elapsed[C.before];
    const hit = t - hitT;
    const stampDur = C.duration - hitT - C.elapsed[C.ramp] * 0.45;
    const bubbles = [];
    if (moment.text) {
      const age = t - C.open;
      const dur = C.close - C.open;
      const shown = Math.ceil(moment.text.length * Math.min(1, Math.max(0, age / C.type)));
      bubbles.push({ key: 'parry', kind: 'parry', id: moment.id, text: moment.text, age, dur, shown, type: C.type });
    }
    if (moment.victims?.length) {
      for (let i = 0; i < moment.victims.length; i++) {
        const v = moment.victims[i];
        if (!v.text) continue;
        const age = t - v.open;
        const dur = v.close - v.open;
        const shown = Math.ceil(v.text.length * Math.min(1, Math.max(0, age / v.type)));
        bubbles.push({ key: `pv:${v.id}:${i}`, kind: 'last', id: v.id, text: v.text, age, dur, shown, type: v.type });
      }
    }
    const b0 = bubbles.find((b) => b.kind === 'parry' && b.age >= 0 && b.age < b.dur) ||
      bubbles.find((b) => b.age >= 0 && b.age < b.dur) ||
      bubbles[0] || { kind: 'parry', id: moment.id, text: '', age: -1, dur: 0, shown: 0 };
    return { focus, pan: 0, ...b0, bubbles, hit, stampDur };
  }

  if (moment.kind === 'near') {
    const missT = C.elapsed[C.before];
    const stampDur = C.duration - missT - C.elapsed[C.ramp] * 0.5;
    const miss = t - missT;
    const bubbles = [];
    const list = moment.escapers?.length > 1 ? moment.escapers : null;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e.text) continue;
        const age = t - e.open;
        const dur = e.close - e.open;
        const shown = Math.ceil(e.text.length * Math.min(1, Math.max(0, age / e.type)));
        bubbles.push({ key: `near:${e.id}:${i}`, kind: 'near', id: e.id, text: e.text, age, dur, shown, type: e.type });
      }
    } else if (moment.text) {
      const age = t - C.open;
      const dur = C.close - C.open;
      const shown = Math.ceil(moment.text.length * Math.min(1, Math.max(0, age / C.type)));
      bubbles.push({ key: 'near', kind: 'near', id: moment.id, text: moment.text, age, dur, shown, type: C.type });
    }
    const active = bubbles.find((b) => b.age >= 0 && b.age < b.dur) || bubbles[0] ||
      { kind: 'near', id: moment.id, text: '', age: -1, dur: 0, shown: 0 };
    return { focus, pan: 0, ...active, bubbles, miss, stampDur };
  }

  if (moment.kind === 'group') {
    const bubbles = [];
    for (let i = 0; i < moment.victims.length; i++) {
      const v = moment.victims[i];
      if (!v.text) continue;
      const age = t - v.open;
      const dur = v.close - v.open;
      const shown = Math.ceil(v.text.length * Math.min(1, Math.max(0, age / v.type)));
      bubbles.push({ key: `v:${v.id}:${i}`, kind: 'last', id: v.id, text: v.text, age, dur, shown, type: v.type });
    }
    if (moment.escapers?.length) {
      for (let i = 0; i < moment.escapers.length; i++) {
        const e = moment.escapers[i];
        if (!e.text) continue;
        const age = t - e.open;
        const dur = e.close - e.open;
        const shown = Math.ceil(e.text.length * Math.min(1, Math.max(0, age / e.type)));
        bubbles.push({ key: `e:${e.id}:${i}`, kind: 'near', id: e.id, text: e.text, age, dur, shown, type: e.type });
      }
    }
    const active = bubbles.find((b) => b.age >= 0 && b.age < b.dur) || bubbles[0] ||
      { kind: 'last', id: moment.id, text: '', age: -1, dur: 0, shown: 0 };
    const esc0 = moment.escapers?.[0];
    const extra = esc0 ? {
      miss: t - C.elapsed[Math.max(0, Math.min(C.costs.length, esc0.tick - moment.start))],
      stampDur: C.duration - C.elapsed[Math.max(0, Math.min(C.costs.length, esc0.tick - moment.start))] - C.elapsed[C.ramp] * 0.45,
    } : {};
    return { focus, pan: 0, ...active, bubbles, ...extra };
  }

  // Single death ('death')
  let line = { key: 'last', kind: 'last', id: moment.id, text: moment.text, age: t - C.open, dur: C.close - C.open, type: C.type };
  let pan = 0;
  if (moment.reply) {
    pan = smooth((t - C.close) / 0.3);
    const at = C.close + REPLY_GAP;
    // The reply leaves before the camera is back at normal zoom.
    const dur = Math.min(REPLY_DURATION, C.duration - C.elapsed[C.ramp] * 0.5 - at);
    if (t >= C.close) line = { key: 'reply', kind: 'reply', id: moment.reply.id, text: moment.reply.text, age: t - at, dur, type: C.type };
  }
  const shown = Math.ceil(line.text.length * Math.min(1, Math.max(0, line.age / line.type)));
  const mainBubble = { ...line, shown };
  const bubbles = [mainBubble];
  if (moment.escapers?.length) {
    for (let i = 0; i < moment.escapers.length; i++) {
      const e = moment.escapers[i];
      if (!e.text) continue;
      const age = t - e.open;
      const dur = e.close - e.open;
      const eshown = Math.ceil(e.text.length * Math.min(1, Math.max(0, age / e.type)));
      bubbles.push({ key: `e:${e.id}:${i}`, kind: 'near', id: e.id, text: e.text, age, dur, shown: eshown, type: e.type });
    }
  }
  const esc0 = moment.escapers?.[0];
  const extra = esc0 ? {
    miss: t - C.elapsed[Math.max(0, Math.min(C.costs.length, esc0.tick - moment.start))],
    stampDur: C.duration - C.elapsed[Math.max(0, Math.min(C.costs.length, esc0.tick - moment.start))] - C.elapsed[C.ramp] * 0.45,
  } : {};
  return { focus, pan, ...mainBubble, bubbles, ...extra };
}

// Emit only syllables crossed by this update. Nothing queues past a pause.
export function babble(bus, moment, prev, shot) {
  const list = shot.bubbles || [shot];
  const prevList = prev ? (prev.bubbles || [prev]) : [];
  for (const b of list) {
    if (!b.text || b.age < 0 || b.age >= b.dur) continue;
    const type = b.type ?? clockOf(moment).type;
    const match = prevList.find((p) => (p.key ?? p.kind) === (b.key ?? b.kind));
    const previous = match && match.age >= 0 ? match.age : -1;
    if (previous >= type) continue;
    const { rate } = personaById(b.id).babble;
    for (let i = 0; i / rate < type && i / rate <= b.age; i++) {
      if (i / rate > previous) bus.emit('speech:blip', { id: b.id, syllable: i });
    }
  }
}
