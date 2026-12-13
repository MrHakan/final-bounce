// Presentation only. The generator's highlight log has exact contact ticks.
import { DT, SIM_HZ, contestantById } from '../config/presets.js';
import { personaById } from '../config/personas.js';
import { LINES, PAIRS, RELATIONS } from '../config/dialogue.js';
import { PHEW } from '../config/phew.js';
import { TIER_RANK, findCloseCalls } from './CloseCalls.js';
import { Camera } from '../rendering/Camera.js';
import { Simulation } from './Simulation.js';
import { hashSeed } from './RNG.js';

const MAX_SHOTS = 2, MAX_BUBBLES = 4;
const REPLY_GAP = 0.12, REPLY_DURATION = 1.04;
function smooth(t) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

// Constant deceleration in screen time makes speed squared linear in sim ticks.
// Charge each tick separately so a frame crossing a ramp never skips the easing.
function clock(before, after, ramp, speed, open, type, linger) {
  const speedAt = (i) => {
    const edge = Math.min(i, before + after - i, ramp);
    return Math.sqrt(1 - (1 - speed ** 2) * edge / ramp);
  };
  const elapsed = [0];
  const costs = Array.from({ length: before + after }, (_, i) => {
    const dt = 2 * DT / (speedAt(i) + speedAt(i + 1));
    elapsed.push(elapsed[i] + dt);
    return dt;
  });
  return { before, after, ramp, costs, elapsed, open, type, close: elapsed[before] + linger, duration: elapsed.at(-1) };
}

// Both cost 1⅔ s extra. A longer, shallower plateau buys time for the reply
// without a second slowdown or stealing time from the next death.
const SOLO = clock(56, 32, 28, 1 / 6, 0.5, 0.55, 0.2);
const DUET = clock(78, 90, 33, 3 / 8, 0.4, 0.35, 0.16);
// A close call slows into the miss, holds while the escaper's quip types,
// then speeds back up. The camera stays wider so the attack stays in shot.
const NEAR = clock(42, 60, 30, 1 / 4, 0, 0.4, 0);
NEAR.zoomIn = NEAR.elapsed[NEAR.before] * 0.8;
NEAR.open = NEAR.elapsed[NEAR.before] + 0.12;
NEAR.close = NEAR.open + 1.0;
const NEAR_ZOOM = 2.6, NEAR_SPACE = SIM_HZ / 2;
const clockOf = (moment) => (moment.kind === 'near' ? NEAR : moment.reply ? DUET : SOLO);
export const momentExtra = (moment) => clockOf(moment).duration - clockOf(moment).costs.length * DT;
export const tickSeconds = (moment) => clockOf(moment).costs;

export function formatLine(persona, line, other) {
  const text = line.replace(/\{killer\}|\{victim\}/g, contestantById(other)?.name ?? '');
  if (persona.case === 'upper') return text.toUpperCase();
  if (persona.case === 'lower') return text.toLowerCase();
  return text;
}

function chooseLine(seed, tick, id, pool, other, used) {
  const [pick, prefer] = hashSeed(`${seed}/${id}/${tick}`);
  const pair = PAIRS[id]?.[other]?.[pool];
  const pools = pair && (pool === 'react' || prefer % 3) ? [pair, LINES[id][pool]] : [LINES[id][pool]];
  for (const lines of pools) {
    const choices = lines.map((s) => formatLine(personaById(id), s, other)).filter((s) => !used.has(s));
    if (!choices.length) continue;
    const text = choices[pick % choices.length];
    used.add(text);
    return text;
  }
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

export function lastOnly(m) {
  if (m.kind === 'near') return { ...m, text: null };
  return { ...m, reply: null, start: m.tick - SOLO.before, end: m.tick + SOLO.after };
}

// The best close call that fits between the death shots: rarest attack, then
// the narrowest gap. Its quip counts against the bubble cap.
function planCloseCall(result, mode, calls, moments, used) {
  const win = mode === 'first' ? result.log.find((e) => e.type === 'finish') : null;
  const fits = ({ id, tick }) => {
    const start = tick - NEAR.before, end = tick + NEAR.after;
    if (start < 1 || end > result.endTick || (win && end >= win.tick)) return false;
    if (result.log.some((f) => f.type === 'finish' && f.actor === id && f.tick <= end)) return false;
    return moments.every((m) => end + NEAR_SPACE <= m.start || start >= m.end + NEAR_SPACE);
  };
  const best = calls.filter(fits).sort((a, b) => b.rank - a.rank || a.gap - b.gap || a.tick - b.tick)[0];
  if (!best) return null;
  const { id, attack, tier, tick, x, y } = best;
  let text = null;
  if (used.size < MAX_BUBBLES) {
    const [pick] = hashSeed(`${result.seed}/${id}/${tick}/phew`);
    const pool = PHEW[id][best.kind === 'blade' ? 'dodge' : best.rank >= TIER_RANK.rare ? 'big' : 'phew'];
    // A line that calls out a friend by name must not land on the one holding the blade.
    const holder = best.by && contestantById(best.by).name.toLowerCase();
    const choices = pool.filter((s) => !holder || s.includes('{killer}') || !s.toLowerCase().includes(holder))
      .map((s) => formatLine(personaById(id), s, best.by)).filter((s) => !used.has(s));
    text = choices[pick % choices.length];
    used.add(text);
  }
  return { kind: 'near', id, attack, tier, tick, x, y, by: best.by ?? null, text, zoom: NEAR_ZOOM, start: tick - NEAR.before, end: tick + NEAR.after };
}

export function planLastWords(result, mode, level, calls = level ? findCloseCalls(result, level) : []) {
  const moments = [], used = new Set();
  const deaths = result.log.filter((e) => e.type === 'kill' || e.type === 'dangerDeath');
  const win = mode === 'first' ? result.log.find((e) => e.type === 'finish') : null;
  let next = SOLO.before + 1, nextReply = 0, shadow;
  for (const [i, e] of deaths.entries()) {
    const { tick, x, y } = e;
    if (win && tick >= win.tick) break;
    if (tick < next || tick + SOLO.after > result.endTick) continue;
    const killer = e.type === 'kill' ? e.actor : null;
    const id = killer ? e.target : e.actor;
    let pool = killer ? 'blade' : 'danger';
    // Only purple needs a replay: the log lacks the pack's positions and rank.
    if (!killer && level) {
      shadow ??= new Simulation(level);
      while (shadow.tick < tick - 1 && !shadow.ended) shadow.step();
      const victim = shadow.contestants.find((c) => c.id === id);
      if (shadow.leader === id || victim.progress >= 0.9) pool = 'close';
      shadow.step();
    }
    const text = chooseLine(result.seed, tick, id, pool, killer, used);
    const m = lastOnly({ id, killer, cause: killer ? 'kill' : 'danger', tick, x, y, text });
    const nextStart = (deaths[i + 1]?.tick ?? Infinity) - DUET.before;
    const end = tick + DUET.after;
    if (tick > DUET.before && tick >= nextReply && nextStart - tick >= 2.5 * SIM_HZ &&
        end <= result.endTick && (!win || end < win.tick) && used.size < MAX_BUBBLES) {
      const speaker = killer || witness(result, e, shadow?.contestants ?? []);
      if (speaker && !result.log.some((f) => f.type === 'finish' && f.actor === speaker && f.tick <= end)) {
        m.reply = { id: speaker, text: chooseLine(result.seed, tick, speaker, killer ? 'taunt' : 'react', id, used) };
        m.start = tick - DUET.before;
        m.end = end;
        nextReply = tick + 6 * SIM_HZ;
      }
    }
    moments.push(m);
    if (moments.length === MAX_SHOTS || used.size === MAX_BUBBLES) break;
    next = tick + SIM_HZ;
  }
  const near = planCloseCall(result, mode, calls, moments, used);
  if (near) moments.push(near);
  return moments.sort((a, b) => a.start - b.start);
}

// One speaker at a time: the victim's bubble closes, a short gap, then the
// reply replaces it. pan eases the camera toward the replier meanwhile.
export function shotAt(moment, tick, acc) {
  const C = clockOf(moment);
  const t = C.elapsed[Math.min(tick - moment.start, C.costs.length)] + acc;
  const focus = smooth(Math.min(t / (C.zoomIn ?? C.open), (C.duration - t) / C.elapsed[C.ramp]));
  if (moment.kind === 'near') {
    // miss: screen seconds since the closest moment; the stamp leaves as the camera pulls out.
    const stamp = { miss: t - C.elapsed[C.before], stampDur: C.duration - C.elapsed[C.before] - C.elapsed[C.ramp] * 0.5 };
    if (!moment.text) return { focus, pan: 0, kind: 'near', id: moment.id, text: '', age: -1, dur: 0, shown: 0, ...stamp };
    const age = t - C.open;
    const shown = Math.ceil(moment.text.length * Math.min(1, Math.max(0, age / C.type)));
    return { focus, pan: 0, kind: 'near', id: moment.id, text: moment.text, age, dur: C.close - C.open, shown, ...stamp };
  }
  let line = { kind: 'last', id: moment.id, text: moment.text, age: t - C.open, dur: C.close - C.open };
  let pan = 0;
  if (moment.reply) {
    pan = smooth((t - C.close) / 0.3);
    const at = C.close + REPLY_GAP;
    // The reply leaves before the camera is back at normal zoom.
    const dur = Math.min(REPLY_DURATION, C.duration - C.elapsed[C.ramp] * 0.5 - at);
    if (t >= C.close) line = { kind: 'reply', id: moment.reply.id, text: moment.reply.text, age: t - at, dur };
  }
  const shown = Math.ceil(line.text.length * Math.min(1, Math.max(0, line.age / C.type)));
  return { focus, pan, ...line, shown };
}

// Emit only syllables crossed by this update. Nothing queues past a pause.
export function babble(bus, moment, prev, shot) {
  const { type } = clockOf(moment);
  const previous = prev && prev.kind === shot.kind ? prev.age : -1;
  if (shot.age < 0 || previous >= type) return;
  const { rate } = personaById(shot.id).babble;
  for (let i = 0; i / rate < type && i / rate <= shot.age; i++) {
    if (i / rate > previous) bus.emit('speech:blip', { id: shot.id, syllable: i });
  }
}
