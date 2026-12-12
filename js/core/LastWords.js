// Presentation only. The generator's highlight log has exact contact ticks.
import { DT, SIM_HZ, contestantById } from '../config/presets.js';
import { personaById } from '../config/personas.js';
import { hashSeed } from './RNG.js';

const RAMP = 28, BEFORE = RAMP + 28, AFTER = 4 + RAMP;
const OPEN = 0.5, TYPE = 0.55, LINGER = 0.2;
const MIN_SPEED = 1 / 6;
function smooth(t) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

// Constant deceleration in screen time makes speed squared linear in sim ticks.
// Charge each tick separately so a frame crossing a ramp never skips the easing.
function speedAt(i) {
  const edge = Math.min(i, BEFORE + AFTER - i, RAMP);
  return Math.sqrt(1 - (1 - MIN_SPEED ** 2) * edge / RAMP);
}
const elapsed = [0];
export const tickSeconds = Array.from({ length: BEFORE + AFTER }, (_, i) => {
  const dt = 2 * DT / (speedAt(i) + speedAt(i + 1));
  elapsed.push(elapsed[i] + dt);
  return dt;
});
const duration = elapsed[BEFORE + AFTER];
export const extraSeconds = duration - (BEFORE + AFTER) * DT;

export function formatLine(persona, line, killer) {
  const text = line.replace('{killer}', contestantById(killer)?.name ?? '');
  if (persona.case === 'upper') return text.toUpperCase();
  if (persona.case === 'lower') return text.toLowerCase();
  return text;
}

export function planLastWords(result, mode) {
  const moments = [];
  const used = new Set();
  const win = result.log.find((e) => e.type === 'finish');
  let next = BEFORE + 1;
  for (const e of result.log) {
    if (mode === 'first' && win && e.tick >= win.tick) break;
    if (e.tick < next || e.tick + AFTER > result.endTick) continue;
    const blade = e.type === 'kill';
    if (!blade && e.type !== 'dangerDeath') continue;
    const id = blade ? e.target : e.actor, killer = blade ? e.actor : null;
    const persona = personaById(id);
    const pool = blade ? persona.lines.blade : persona.lines.danger;
    const choices = pool.map((line) => formatLine(persona, line, killer)).filter((line) => !used.has(line));
    const text = choices[hashSeed(`${result.seed}/${id}/${e.tick}`)[0] % choices.length];
    used.add(text);
    moments.push({ id, killer, cause: blade ? 'kill' : 'danger', tick: e.tick, x: e.x, y: e.y,
      start: e.tick - BEFORE, end: e.tick + AFTER, text });
    if (moments.length === 2) break;
    next = e.tick + SIM_HZ;
  }
  return moments;
}

export function shotAt(moment, tick, acc) {
  const t = elapsed[tick - moment.start] + acc;
  const age = t - OPEN, dur = elapsed[BEFORE] + LINGER - OPEN;
  const focus = smooth(Math.min(t / OPEN, (duration - t) / elapsed[RAMP]));
  const shown = Math.ceil(moment.text.length * Math.min(1, Math.max(0, age / TYPE)));
  return { focus, age, dur, shown };
}

// Emit only syllables crossed by this update. Nothing queues past a pause.
export function babble(bus, moment, previous, age) {
  if (age < 0 || previous >= TYPE) return;
  const { rate } = personaById(moment.id).babble;
  for (let i = 0; i / rate < TYPE && i / rate <= age; i++) {
    if (i / rate > previous) bus.emit('speech:blip', { id: moment.id, syllable: i });
  }
}
