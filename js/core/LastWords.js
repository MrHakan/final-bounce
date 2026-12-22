// Presentation only. The generator's highlight log has exact contact ticks.
import { DT, SIM_HZ, contestantById } from '../config/presets.js';
import { personaById } from '../config/personas.js';
import { LINES, PAIRS, RELATIONS } from '../config/dialogue.js';
import { PHEW } from '../config/phew.js';
import { ESCAPE } from '../config/escape.js';
import { TIER_RANK, findCloseCalls } from './CloseCalls.js';
import { Camera, FRAME } from '../rendering/Camera.js';
import { Simulation } from './Simulation.js';
import { hashSeed } from './RNG.js';

const REPLY_GAP = 0.12;
const CLUSTER_GAP = 90;       // 0.75 s: consecutive deaths within this merge into a group shot
const MAX_CLUSTER_SPAN = 140; // 1.17 s: cap single cluster span so long chains split cleanly
const NEAR_CLUSTER_GAP = 66;  // 0.55 s: overlapping close calls merge into one shot
const ATTACH_GAP = 60;        // 0.50 s: close call during a death/group/parry shot yields to it
const FINISH_GUARD = 18;      // 0.15 s: never zoom away from a winning finish
const SOFT_BUDGET = 7.6;      // cap (s) on non-parry slow-motion extra time per race
const NEAR_ZOOM = 2.6;
const PARRY_ZOOM = 4.6;
const RESCUE_ZOOM = 3.1;
const RESCUE_STAGGER = 0.78;  // s between the thanks and the answer
const SCENE = { before: 8, after: 62, open: 0.3 }; // ticks around the finish waking up / the wall breaking; s until the words
const MAX_TICK_DV = 0.095;    // keeps every generated clock smooth (|dv| < 0.1 per tick)

export const MIN_READ_S = 1.2;
export const WORD_READ_S = 0.25;
export const MIN_TEXT_GAP = 0.35; // minimum video seconds between two new texts starting

export function wordCount(text) {
  return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

export function readTime(text) {
  return Math.max(MIN_READ_S, wordCount(text) * WORD_READ_S);
}

// Small framing margin above readTime so frame quantization (even at 30 fps) never dips below it.
const bubbleDurFor = (text) => readTime(text) + 0.06;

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
const SOLO = clock(56, 32, 28, 1 / 6, 0.34, 0.5, 0.22);
const DUET = clock(78, 108, 33, 0.415, 0.24, 0.35, 0.18);
const NEAR = clock(38, 104, 26, 0.41, 0, 0.36, 0);
NEAR.zoomIn = NEAR.elapsed[NEAR.before] * 0.8;
NEAR.open = NEAR.elapsed[NEAR.before] + 0.38;
NEAR.close = Math.min(NEAR.duration - 0.14, NEAR.open + 1.32);

// Ivory's parry: the biggest moment of the video — deepest zoom and slowest slap.
const PARRY = clock(44, 72, 34, 1 / 6.5, 0, 0.38, 0);
PARRY.zoomIn = PARRY.elapsed[PARRY.before] * 0.72;
PARRY.open = PARRY.elapsed[PARRY.before] + 0.40;
PARRY.close = Math.max(PARRY.open + 1.32, PARRY.duration - PARRY.elapsed[PARRY.ramp] * 0.38);

// What killed a racer (event `attack`, or `by` for a crush) -> pool in config/escape.js.
const ESCAPE_DEATHS = { grab: 'held', checkmate: 'checker', checker: 'checker' };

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

// Lines of the Grab and of the race in which the finish wakes up (config/escape.js).
export function chooseEscape(seed, tick, id, pool, other = null, used = new Set()) {
  const lines = ESCAPE[id][pool].map((s) => formatLine(personaById(id), s.replace(/\{by\}|\{to\}/g, '{killer}'), other));
  const fresh = lines.filter((s) => !used.has(s)), from = fresh.length ? fresh : lines;
  const text = from[hashSeed(`${seed}/${id}/${tick}/${pool}`)[0] % from.length];
  used.add(text);
  return text;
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

// Binary-search plateau speed in [lo, hi] so predicate(clock) holds with minimal extra time.
function solveClock(before, after, ramp, lo, hi, open, type, linger, ok) {
  let a = lo, b = hi, best = null;
  for (let it = 0; it < 14; it++) {
    const mid = (a + b) * 0.5;
    const c = clock(before, after, ramp, mid, open, type, linger);
    if (ok(c)) { best = c; a = mid; }
    else b = mid;
  }
  return best || clock(before, after, ramp, lo, open, type, linger);
}

// Build a clock for any moment given pace (0.42..1) and optional trimmed bounds.
// Every shown line is guaranteed >= readTime(text) (+ small frame buffer).
function makeMomentClock(m, pace = 1, maxBefore = Infinity, maxAfter = Infinity) {
  const span = m.lastTick - m.firstTick;
  if (m.kind === 'parry') {
    const need = bubbleDurFor(m.text);
    const before = Math.min(PARRY.before, maxBefore);
    const after = Math.min(PARRY.after, maxAfter);
    const ramp = Math.min(PARRY.ramp, Math.floor((before + after) / 2));
    const check = (c) => c.duration - c.elapsed[c.before] >= 0.40 + need + 0.18;
    const base = before === PARRY.before && after === PARRY.after
      ? PARRY
      : clock(before, after, ramp, PARRY.speed, 0, PARRY.type, 0);
    const c = check(base)
      ? (base === PARRY ? { ...PARRY } : base)
      : solveClock(before, after, ramp, 1 / 7.5, PARRY.speed, 0, PARRY.type, 0, check);
    c.zoomIn = c.elapsed[c.before] * 0.72;
    c.open = c.elapsed[c.before] + 0.40;
    c.close = Math.min(c.duration - 0.14, Math.max(c.open + need, c.duration - c.elapsed[c.ramp] * 0.36));
    return c;
  }
  if (m.kind === 'scene') {
    // The camera is on its way for the first part; the words need the rest.
    const before = Math.min(maxBefore, SCENE.before), after = Math.min(maxAfter, SCENE.after);
    const need = SCENE.open + bubbleDurFor(m.stamp) + 0.1;
    const c = solveClock(before, after, Math.min(24, Math.floor((before + after) / 2)), 0.2, 0.7, 0, 0.3, 0, (probe) => (
      probe.duration - probe.elapsed[probe.before] >= need
    ));
    c.zoomIn = c.elapsed[c.before];
    c.open = c.elapsed[c.before] + SCENE.open;
    c.close = Math.min(c.duration, c.open + bubbleDurFor(m.stamp));
    return c;
  }
  if (m.kind === 'rescue') {
    // "HELP!" while the hand still holds on, SAVED! at the bump, thanks, and the answer over its tail.
    const cry = m.cry ? bubbleDurFor(m.cry) : 0, thanks = bubbleDurFor(m.text), answer = bubbleDurFor(m.answer);
    const before = Math.min(maxBefore, m.cry ? Math.min(m.held, 80) : 34), after = Math.min(maxAfter, 104);
    const wantPost = Math.max(0.38 + thanks, 0.38 + RESCUE_STAGGER + answer) + 0.18;
    const c = solveClock(before, after, Math.min(26, Math.floor((before + after) / 2)), 0.18, 0.6, 0, 0.32, 0, (probe) => (
      probe.duration - probe.elapsed[probe.before] >= wantPost && probe.elapsed[probe.before] >= (cry ? cry + 0.12 : 0)
    ));
    c.zoomIn = c.elapsed[c.before] * (cry ? 0.3 : 0.8);
    c.open = c.elapsed[c.before] + 0.38;
    c.close = Math.min(c.duration - 0.12, c.open + thanks);
    return c;
  }
  if (m.kind === 'near') {
    const need = bubbleDurFor(m.text);
    const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(32, NEAR.before, pace))));
    const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(88, NEAR.after, pace))));
    const totalAfter = span + after;
    const ramp = Math.min(26, Math.floor((before + totalAfter) / 2));
    const type = lerp(0.32, 0.38, pace);
    const stampToBubble = 0.38; // >= MIN_TEXT_GAP after CLOSE CALL! stamp
    const wantPost = stampToBubble + need + 0.18;
    const c = solveClock(before, totalAfter, ramp, 0.18, 0.56, 0, type, 0, (probe) => (
      probe.duration - probe.elapsed[probe.before] >= wantPost
    ));
    c.zoomIn = c.elapsed[c.before] * 0.8;
    c.open = c.elapsed[c.before] + stampToBubble;
    c.close = Math.min(c.duration - 0.12, c.open + need);
    return c;
  }
  if (m.kind === 'group') {
    const k = m.victims.length;
    const stagger = 0.42; // >= MIN_TEXT_GAP between consecutive bubbles opening
    const open0 = 0.28;
    const type = 0.36;
    let needEnd = 0;
    for (let j = 0; j < k; j++) {
      needEnd = Math.max(needEnd, open0 + j * stagger + bubbleDurFor(m.victims[j].text));
    }
    const targetDur = Math.max(2.05, needEnd + 0.26);
    const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(42, 50, pace))));
    const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(30, 38, pace))));
    const totalAfter = span + after;
    const ramp = Math.min(28, Math.floor((before + totalAfter) / 2));
    const c = solveClock(before, totalAfter, ramp, 0.15, 0.62, open0, type, 0.22, (probe) => (
      probe.duration >= targetDur && probe.elapsed[probe.before] >= open0 + type + 0.48
    ));
    c.zoomIn = Math.min(c.open, c.elapsed[c.before] * 0.72);
    return c;
  }
  // Single death ('death')
  if (m.reply) {
    const needV = bubbleDurFor(m.text);
    const needR = bubbleDurFor(m.reply.text);
    const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(66, DUET.before, pace))));
    const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(96, DUET.after, pace))));
    const ramp = Math.min(DUET.ramp, Math.floor((before + after) / 2));
    const open = 0.22;
    const type = 0.35;
    const linger = 0.18;
    const ok = (probe) => {
      const deathT = probe.elapsed[probe.before];
      if (deathT < open + type + 0.64) return false;
      const vClose = Math.max(deathT + linger, open + needV);
      const rOpen = vClose + REPLY_GAP;
      return probe.duration - 0.14 >= rOpen + needR;
    };
    const c = solveClock(before, after, ramp, 0.18, 0.52, open, type, linger, ok);
    const deathT = c.elapsed[c.before];
    c.close = Math.max(deathT + linger, open + needV);
    const rOpen = c.close + REPLY_GAP;
    c.replyDur = Math.max(needR, Math.min(needR + 0.06, c.duration - 0.12 - rOpen));
    return c;
  }
  const need = bubbleDurFor(m.text);
  const before = Math.min(maxBefore, Math.max(1, Math.round(lerp(46, SOLO.before, pace))));
  const after = Math.min(maxAfter, Math.max(1, Math.round(lerp(24, SOLO.after, pace))));
  const ramp = Math.min(SOLO.ramp, Math.floor((before + after) / 2));
  const open = lerp(0.22, SOLO.open, pace);
  const type = lerp(0.36, SOLO.type, pace);
  const linger = lerp(0.18, 0.22, pace);
  if (pace === 1 && before === SOLO.before && after === SOLO.after && SOLO.close - SOLO.open >= need) {
    return SOLO;
  }
  const maxSpd = lerp(0.46, 1 / 6, pace);
  const c = solveClock(before, after, ramp, 1 / 6, Math.max(1 / 6, maxSpd), open, type, linger, (probe) => {
    const deathT = probe.elapsed[probe.before];
    if (deathT < open + type + 0.64) return false;
    const closeT = Math.max(deathT + linger, open + need);
    return probe.duration - 0.12 >= closeT;
  });
  c.close = Math.min(c.duration - 0.12, Math.max(c.elapsed[c.before] + linger, open + need));
  return c;
}

// Compute deterministic staggered open/close timings for group victims and parry victims.
function scheduleBubbles(m) {
  const C = m.clock;
  const endClear = C.duration - 0.14;
  if (m.kind === 'parry' && m.victims?.length) {
    const hitT = C.elapsed[C.before];
    let prevOpen = -Infinity;
    for (const v of m.victims) {
      const need = bubbleDurFor(v.text);
      const type = 0.34;
      let open = Math.max(0.24, prevOpen + 0.42);
      // Stay >= MIN_TEXT_GAP clear of SLAP! stamp (hitT) and Ivory's line (C.open).
      if (Math.abs(open - hitT) < MIN_TEXT_GAP + 0.03) open = hitT + MIN_TEXT_GAP + 0.04;
      if (Math.abs(open - C.open) < MIN_TEXT_GAP + 0.03) open = C.open + MIN_TEXT_GAP + 0.04;
      v.open = open;
      v.close = Math.min(endClear, Math.max(open + need, C.elapsed[Math.max(0, Math.min(C.costs.length, v.tick - m.start))] + 0.24));
      v.type = type;
      prevOpen = open;
    }
  }
  if (m.kind === 'group') {
    const k = m.victims.length;
    const stagger = 0.42;
    const type = Math.min(0.38, C.type);
    let prevOpen = -Infinity;
    for (let j = 0; j < k; j++) {
      const v = m.victims[j];
      const need = bubbleDurFor(v.text);
      const rel = Math.max(0, Math.min(C.costs.length, v.tick - m.start));
      const deathT = C.elapsed[rel];
      const open = j === 0 ? C.open : prevOpen + stagger;
      const close = Math.min(endClear, Math.max(deathT + 0.26, open + need));
      v.open = open;
      v.close = Math.max(open + need, close);
      v.type = type;
      prevOpen = open;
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
  if (m.kind === 'scene') return m;
  if (m.kind === 'rescue') return { ...m, text: null, answer: null, cry: null };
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
    escapers: [],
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

const freeOfBudget = (m) => m.kind === 'parry' || m.kind === 'scene';

export const SCENES = {
  finishWakes: { scene: 'wake', stamp: 'THE FINISH WOKE UP', zoom: 2.5 },
  passage: { scene: 'way', stamp: 'SECRET WAY OUT', zoom: 2.3 },
};

export function planLastWords(result, mode, level, calls = level ? findCloseCalls(result, level) : []) {
  const used = new Set();
  const win = mode === 'first' ? result.log.find((e) => e.type === 'finish') : null;
  const firstFinish = result.log.find((e) => e.type === 'finish') || null;
  const endCap = win ? win.tick : result.endTick;
  const cutoff = win ? win.tick - FINISH_GUARD : result.endTick;

  // Bounds helper: respect start >= 1, end <= endCap, and never straddle a finish.
  const boundsFor = (m) => {
    let minStart = 1;
    let maxEnd = endCap;
    if (firstFinish && mode !== 'first') {
      if (m.lastTick < firstFinish.tick) maxEnd = Math.min(maxEnd, firstFinish.tick);
      else if (m.firstTick >= firstFinish.tick) minStart = Math.max(minStart, firstFinish.tick);
    }
    return { maxBefore: Math.max(1, m.firstTick - minStart), maxAfter: Math.max(1, maxEnd - m.lastTick) };
  };

  // 1. Priority 5 — Parries (Ivory's slap): always kept.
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
      escapers: [],
    };
  });

  // 2. Priority 4 — Deaths: every death gets its moment (clustered when close), never dropped.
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
      const how = !killer && ESCAPE_DEATHS[e.attack ?? e.by];
      const text = how ? chooseEscape(result.seed, e.tick, id, how, null, used) : chooseLine(result.seed, e.tick, id, pool, killer, used);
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
        _candidateReply: null,
        zoom: 3.8,
      };
      // Determine candidate reply now (while shadow is at this tick), but attach only in Priority 1 pass.
      const end = v.tick + DUET.after;
      const nextStart = nextClusterTick - DUET.before;
      const crossesFinish = firstFinish && v.tick < firstFinish.tick && end >= firstFinish.tick;
      if (v.tick > DUET.before && v.tick >= nextReply && nextStart - v.tick >= 2.5 * SIM_HZ &&
          end <= endCap && !crossesFinish) {
        const speaker = v.killer || witness(result, group[0], shadow?.contestants ?? []);
        if (speaker && !result.log.some((f) => f.type === 'finish' && f.actor === speaker && f.tick <= end)) {
          m._candidateReply = { id: speaker, text: chooseLine(result.seed, v.tick, speaker, v.killer ? 'taunt' : 'react', v.id, used) };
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

  // Helper to apply clocks and resolve any adjacent boundary overlaps among a sorted list.
  const buildList = (list, paces) => {
    for (let i = 0; i < list.length; i++) {
      const { maxBefore, maxAfter } = boundsFor(list[i]);
      applyClock(list[i], paces[i], maxBefore, maxAfter);
    }
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1];
      if (a.end <= b.start) continue;
      const gap = b.firstTick - a.lastTick;
      if (gap < 2) {
        const { maxBefore: ab } = boundsFor(a);
        const { maxAfter: ba } = boundsFor(b);
        applyClock(a, paces[i], ab, 1);
        applyClock(b, paces[i + 1], Math.max(1, b.firstTick - a.end), ba);
        continue;
      }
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

  // The rare race: the finish wakes up, then the wall breaks. The viewer must see both.
  const sceneMoments = Object.entries(SCENES).flatMap(([type, scene]) => {
    const e = result.log.find((f) => f.type === type);
    return e && e.tick >= 1 && e.tick < cutoff
      ? [{ kind: 'scene', id: null, ...scene, tick: e.tick, firstTick: e.tick, lastTick: e.tick, x: e.x, y: e.y, text: null, victims: [], escapers: [] }]
      : [];
  });

  // Start with mandatory moments: Parries + Deaths (never dropped).
  const core = [...parryMoments, ...sceneMoments, ...deathMoments]
    .sort((a, b) => a.firstTick - b.firstTick || a.lastTick - b.lastTick);
  const nonParryCount = deathMoments.length;
  const deathPace = nonParryCount >= 5 ? 0.52 : nonParryCount >= 4 ? 0.68 : 1;
  buildList(core, core.map((m) => (freeOfBudget(m) ? 1 : deathPace)));

  // If mandatory deaths alone exceed SOFT_BUDGET, tighten death pace (still preserving full readTime!).
  const sumNonParryExtra = (list) => list.reduce((s, m) => s + (freeOfBudget(m) ? 0 : momentExtra(m)), 0);
  if (sumNonParryExtra(core) > SOFT_BUDGET) {
    buildList(core, core.map((m) => (freeOfBudget(m) ? 1 : 0.42)));
  }

  // 3. Priority 2 — Close calls: ranked by rarity then closest gap; dropped first when over budget.
  // Never clutter a death or parry shot with escaper bubbles.
  const validCalls = (calls || []).filter((c) => {
    if (c.tick < 1 || c.tick >= cutoff) return false;
    if (firstFinish && Math.abs(c.tick - firstFinish.tick) < FINISH_GUARD) return false;
    if (result.log.some((f) => f.type === 'finish' && f.actor === c.id && f.tick <= c.tick + 30)) return false;
    if (parryMoments.some((p) => Math.abs(p.tick - c.tick) <= ATTACH_GAP)) return false;
    if (deathMoments.some((dm) => c.tick >= dm.firstTick - ATTACH_GAP && c.tick <= dm.lastTick + ATTACH_GAP)) return false;
    return true;
  }).sort((a, b) => a.tick - b.tick || b.rank - a.rank || a.gap - b.gap);

  // Merge simultaneous close calls into one candidate represented by the primary escaper
  // (so stamp and bubble ALWAYS name the same racer).
  const nearClusters = [];
  for (const c of validCalls) {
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

  const nearCandidates = nearClusters.map((group) => {
    const primary = [...group].sort((a, b) => b.rank - a.rank || a.gap - b.gap || a.tick - b.tick)[0];
    const text = choosePhew(result.seed, primary, used);
    return {
      kind: 'near',
      id: primary.id,
      attack: primary.attack,
      tier: primary.tier,
      rank: primary.rank,
      gap: primary.gap,
      tick: primary.tick,
      firstTick: primary.tick,
      lastTick: primary.tick,
      x: primary.x,
      y: primary.y,
      by: primary.by ?? null,
      text,
      escapers: [{ ...primary, text }],
      zoom: NEAR_ZOOM,
    };
  }).sort((a, b) => b.rank - a.rank || a.gap - b.gap || a.tick - b.tick);

  // Greedily admit close calls in priority order while within SOFT_BUDGET and clear of other moments.
  const accepted = [...core];
  const minClearTicks = Math.round(MIN_TEXT_GAP * SIM_HZ);
  // A rescue from the Grab is worth more than any close call: it goes first.
  for (const e of result.log.filter((f) => f.type === 'rescue' && f.tick >= 1 && f.tick < cutoff)) {
    const held = e.tick - (result.log.findLast((f) => f.type === 'grab' && f.actor === e.target && f.tick <= e.tick)?.tick ?? e.tick);
    const m = {
      kind: 'rescue', id: e.target, by: e.actor, attack: 'grab', held, tick: e.tick, firstTick: e.tick, lastTick: e.tick, x: e.x, y: e.y,
      cry: held >= 50 ? chooseEscape(result.seed, e.tick, e.target, 'held', null, used) : null,
      text: chooseEscape(result.seed, e.tick, e.target, 'saved', e.actor, used),
      answer: chooseEscape(result.seed, e.tick, e.actor, 'rescuer', e.target, used),
      victims: [], escapers: [], zoom: RESCUE_ZOOM,
    };
    const { maxBefore, maxAfter } = boundsFor(m);
    applyClock(m, 1, maxBefore, maxAfter);
    if (m.clock.close - m.clock.open < readTime(m.text)) continue;
    if (accepted.some((o) => m.start < o.end + minClearTicks && o.start < m.end + minClearTicks)) continue;
    if (sumNonParryExtra(accepted) + momentExtra(m) > SOFT_BUDGET + 2) continue;
    accepted.push(m);
    accepted.sort((a, b) => a.firstTick - b.firstTick || a.lastTick - b.lastTick);
  }
  for (const cand of nearCandidates) {
    const { maxBefore, maxAfter } = boundsFor(cand);
    const nearPace = accepted.length >= 4 ? 0.65 : 1;
    applyClock(cand, nearPace, maxBefore, maxAfter);
    // Reject if trimmed too short to read its line cleanly.
    if (cand.clock.close - cand.clock.open < readTime(cand.text)) continue;
    // Reject if it overlaps (or crowds within MIN_TEXT_GAP) any already-accepted moment.
    const crowded = accepted.some((m) => cand.start < m.end + minClearTicks && m.start < cand.end + minClearTicks);
    if (crowded) continue;
    if (sumNonParryExtra(accepted) + momentExtra(cand) > SOFT_BUDGET) continue;
    accepted.push(cand);
    accepted.sort((a, b) => a.firstTick - b.firstTick || a.lastTick - b.lastTick);
  }

  // 4. Priority 1 — Chatter / replies on solo death moments: added only if budget and spacing allow.
  for (let i = 0; i < accepted.length; i++) {
    const m = accepted[i];
    if (m.kind !== 'death' || !m._candidateReply) continue;
    const prev = accepted[i - 1];
    const next = accepted[i + 1];
    if (next && next.start - m.tick < 2.0 * SIM_HZ) continue;
    const oldClock = m.clock, oldStart = m.start, oldEnd = m.end, oldPace = m.pace;
    const oldExtra = momentExtra(m);
    m.reply = m._candidateReply;
    const { maxBefore, maxAfter } = boundsFor(m);
    const maxB = prev ? Math.min(maxBefore, Math.max(1, m.firstTick - prev.end - minClearTicks)) : maxBefore;
    const maxA = next ? Math.min(maxAfter, Math.max(1, next.start - m.lastTick - minClearTicks)) : maxAfter;
    const duetPace = accepted.length >= 4 ? 0.72 : 1;
    applyClock(m, duetPace, maxB, maxA);
    const newExtra = momentExtra(m);
    const validDur = (m.clock.close - m.clock.open >= readTime(m.text)) && (m.clock.replyDur >= readTime(m.reply.text));
    const fitsOverlap = (!prev || m.start >= prev.end + minClearTicks) && (!next || m.end + minClearTicks <= next.start);
    const fitsBudget = sumNonParryExtra(accepted) <= SOFT_BUDGET + 0.05 || (accepted.length <= 3 && newExtra - oldExtra <= 0.45);
    if (!validDur || !fitsOverlap || !fitsBudget) {
      m.reply = null;
      m.clock = oldClock; m.start = oldStart; m.end = oldEnd; m.pace = oldPace;
    }
  }

  for (const m of accepted) delete m._candidateReply;
  return accepted;
}

// When the last bubble of a moment closes (screen time), so the camera may leave.
const lastCloseOf = (m) => shotAt(m, m.start, 0).lastClose ?? clockOf(m).duration - clockOf(m).elapsed[clockOf(m).ramp];

// A shot that ends right at the winning finish leaves no time to reach the line.
// Slow its silent tail so the camera gets `seconds` of screen time to travel.
export function leaveTimeFor(moments, tick, seconds) {
  return moments.map((m) => {
    if (m.start >= tick || tick - m.end > seconds / DT) return m;
    const C = clockOf(m), n = C.costs.length, close = lastCloseOf(m);
    const from = Math.max(0, C.elapsed.findIndex((t) => t >= close));
    const missing = seconds - (C.duration - C.elapsed[from]) - Math.max(0, tick - m.end) * DT;
    if (missing <= 0 || n - from < 2) return m;
    // A smooth bump: no sudden change of speed at either end of the tail.
    const w = C.costs.map((_, i) => (i < from ? 0 : Math.sin(Math.PI * (i - from + 0.5) / (n - from))));
    const sum = w.reduce((a, b) => a + b, 0);
    const costs = C.costs.map((c, i) => c + missing * w[i] / sum);
    const elapsed = [0];
    for (const c of costs) elapsed.push(elapsed.at(-1) + c);
    return { ...m, clock: { ...C, costs, elapsed, duration: elapsed.at(-1) } };
  });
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
    const stampDur = Math.max(MIN_READ_S, C.close - hitT);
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
    const lastClose = Math.max(C.close, ...(moment.victims || []).map((v) => v.close || 0));
    return { t, lastClose, focus, pan: 0, ...b0, bubbles, hit, stampDur };
  }

  if (moment.kind === 'scene') {
    return { t, lastClose: C.close, focus, pan: 0, key: 'scene', kind: 'scene', id: null, text: null, age: -1, dur: 0, shown: 0, bubbles: [], hit: t - C.open, stampDur: C.close - C.open };
  }

  if (moment.kind === 'rescue') {
    const savedT = C.elapsed[C.before];
    const line = (key, id, text, open, dur) => ({ key, kind: 'near', id, text, age: t - open, dur, type: C.type,
      shown: Math.ceil(text.length * Math.min(1, Math.max(0, (t - open) / C.type))) });
    const bubbles = [];
    if (moment.cry) bubbles.push(line('cry', moment.id, moment.cry, 0.06, savedT - 0.06));
    if (moment.text) bubbles.push(line('saved', moment.id, moment.text, C.open, C.close - C.open));
    let lastClose = C.close;
    if (moment.answer) {
      const open = C.open + RESCUE_STAGGER, dur = Math.min(bubbleDurFor(moment.answer), C.duration - 0.1 - open);
      lastClose = Math.max(lastClose, open + dur);
      bubbles.push(line('answer', moment.by, moment.answer, open, dur));
    }
    const active = bubbles.find((b) => b.age >= 0 && b.age < b.dur) || bubbles[0] || line('saved', moment.id, '', 0, 0);
    return { t, lastClose, focus, pan: 0, ...active, bubbles, miss: t - savedT, stampDur: Math.max(MIN_READ_S, C.close - savedT) };
  }

  if (moment.kind === 'near') {
    const missT = C.elapsed[C.before];
    const stampDur = Math.max(MIN_READ_S, C.close - missT);
    const miss = t - missT;
    const bubbles = [];
    if (moment.text) {
      const age = t - C.open;
      const dur = C.close - C.open;
      const shown = Math.ceil(moment.text.length * Math.min(1, Math.max(0, age / C.type)));
      bubbles.push({ key: 'near', kind: 'near', id: moment.id, text: moment.text, age, dur, shown, type: C.type });
    }
    const active = bubbles.find((b) => b.age >= 0 && b.age < b.dur) || bubbles[0] ||
      { kind: 'near', id: moment.id, text: '', age: -1, dur: 0, shown: 0 };
    return { t, lastClose: C.close, focus, pan: 0, ...active, bubbles, miss, stampDur };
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
    const active = bubbles.find((b) => b.age >= 0 && b.age < b.dur) || bubbles[0] ||
      { kind: 'last', id: moment.id, text: '', age: -1, dur: 0, shown: 0 };
    const lastClose = Math.max(C.close, ...moment.victims.map((v) => v.close || 0));
    return { t, lastClose, focus, pan: 0, ...active, bubbles };
  }

  // Single death ('death')
  let line = { key: 'last', kind: 'last', id: moment.id, text: moment.text, age: t - C.open, dur: C.close - C.open, type: C.type };
  let pan = 0;
  let lastClose = C.close;
  if (moment.reply) {
    pan = smooth((t - C.close) / 0.3);
    const at = C.close + REPLY_GAP;
    const dur = C.replyDur ?? Math.max(readTime(moment.reply.text), C.duration - 0.14 - at);
    lastClose = at + dur;
    if (t >= C.close) line = { key: 'reply', kind: 'reply', id: moment.reply.id, text: moment.reply.text, age: t - at, dur, type: C.type };
  }
  const shown = Math.ceil(line.text.length * Math.min(1, Math.max(0, line.age / line.type)));
  const mainBubble = { ...line, shown };
  return { t, lastClose, focus, pan, ...mainBubble, bubbles: [mainBubble] };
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
      if (i / rate > previous) bus.emit('speech:blip', { id: b.id, syllable: i, quiet: !moment });
    }
  }
}
