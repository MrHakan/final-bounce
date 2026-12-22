// Conversations in the quiet stretches between moments. Presentation only: planned
// from the finished result, so nobody is cut off mid-sentence, and played back from
// the race clock, so every frame rate shows the same words at the same time.
import { DT } from '../config/presets.js';
import { personaById } from '../config/personas.js';
import { TALKS, MEMORY, TURNS } from '../config/talks.js';
import { ESCAPE, PANIC } from '../config/escape.js';
import { wordCount } from './LastWords.js';
import { hashSeed } from './RNG.js';

const HOOK_END = 2.8;      // s: the opening title is gone
const AFTER_MOMENT = 0.7;  // s of air after a close-up...
const BEFORE_MOMENT = 0.6; // ...and before the next one
const SPRINT = 3;          // s before the winner crosses: only the race
const LINE_GAP = 0.18;
const BETWEEN = 3;         // s of silence between two talks in one stretch
const CALLOUT = 1.75;      // s kept free for "RED GOT THE BLADE"
const PER_TALK = 13;       // s of race per talk, at most
const NAMES = /\b(red|blue|yellow|green|orange|pink|teal|ivory)\b/gi;

// Slower than the bubbles: this is read while watching a race.
export const talkTime = (text) => Math.max(1.5, 0.75 + 0.29 * wordCount(text));

const title = (id) => id[0].toUpperCase() + id.slice(1);
const nameFor = (speaker, id) => (speaker === 'ivory' ? `${id === 'pink' ? 'Miss' : 'Master'} ${title(id)}` : title(id));

export function talkLine(speaker, text, slots = {}) {
  const s = text.replace(/\{(\w+)\}/g, (_, k) => (k === 'n' ? slots.n : slots[k] ? nameFor(speaker, slots[k]) : ''));
  const { case: c } = personaById(speaker);
  return c === 'upper' ? s.toUpperCase() : c === 'lower' ? s.toLowerCase() : s;
}

const unit = (key) => hashSeed(key)[0] / 2 ** 32;

/** Talks about earlier races that `memory` allows, the strongest story first. */
export function memoryTalks(memory, ids, seed) {
  if (!memory) return [];
  const out = [];
  const add = (kind, a, b, n) => {
    if (!a || !b || a === b || !ids.includes(a) || !ids.includes(b)) return;
    const id = `${kind}-${a}-${b}`;
    const lines = TURNS.map((turn) => {
      const [me, you] = turn % 2 ? [b, a] : [a, b];
      const pool = MEMORY[kind][me][turn];
      return pool && [me, talkLine(me, pool[Math.floor(unit(`${seed}/${id}/${turn}`) * pool.length)], { you, n })];
    }).filter(Boolean);
    out.push({ id, when: 'memory', lines });
  };
  const other = (not, key) => ids.filter((id) => id !== not).sort((x, y) => unit(`${seed}/${key}/${x}`) - unit(`${seed}/${key}/${y}`))[0];
  const away = (memory.escaped || []).filter((id) => ids.includes(id));
  if (away.length) {
    const first = away[Math.floor(unit(`${seed}/van`) * away.length)];
    add('van', first, other(first, 'van'));
  }
  for (const { by, of } of memory.cuts || []) add('grudge', of, by);
  if (memory.streak) add('streak', other(memory.streak.id, 'streak'), memory.streak.id, memory.streak.n);
  if (memory.champion) add('crown', other(memory.champion, 'crown'), memory.champion);
  if (memory.doomed) add('doomed', memory.doomed, other(memory.doomed, 'doomed'));
  if (memory.winner && !memory.streak) add('rival', memory.second || other(memory.winner, 'rival'), memory.winner);
  return out;
}

// Lay the lines out from `from` (s), leaving room for blade callouts between them.
function schedule(lines, from, calls) {
  let at = from, seen = from - 1.4;
  const out = [];
  for (const [id, text] of lines) {
    if (calls.some((c) => c > seen && c <= at)) at += CALLOUT;
    seen = at;
    const dur = talkTime(text);
    out.push({ id, text, at, dur, type: Math.min(dur * 0.45, 0.12 + text.length / 48) });
    at += dur + LINE_GAP;
  }
  return out;
}

/**
 * [{ id, start, end, lines: [{ id, text, at, dur, type }] }], all in race seconds.
 * `memory` is what the league knows about earlier races (see memoryTalks), plus
 * `told`: ids of talks not to use again (recent videos), and `final`.
 */
export function planTalks(result, moments, { finish = null, memory = null } = {}) {
  const { seed, log } = result;
  const ids = result.contestants.map((c) => c.id);
  const gone = new Map(ids.map((id) => [id, Infinity]));
  const deaths = [];
  for (const e of log) {
    const id = e.type === 'kill' ? e.target : e.type === 'dangerDeath' || e.type === 'finish' ? e.actor : null;
    if (!id || !gone.has(id) || gone.get(id) < Infinity) continue;
    gone.set(id, e.tick * DT);
    if (e.type !== 'finish') deaths.push({ id, at: e.tick * DT });
  }
  const calls = log.filter((e) => e.type === 'weaponPickup').map((e) => e.tick * DT);
  const end = finish ? finish.tick * DT - SPRINT : result.endTick * DT - 1;
  const told = new Set(memory?.told || []);
  const past = memoryTalks(memory, ids, seed);
  const limit = Math.max(2, Math.round(end / PER_TALK));
  const talks = [], spoke = new Set();
  const crowd = unit(`${seed}/crowd`) < 0.45; // this race opens with everybody talking, if there is time

  const pick = (from, to, afterMoment) => {
    const room = to - from;
    const lost = deaths.filter((d) => d.at < from);
    const dead = afterMoment && lost.length ? lost.at(-1).id : null;
    const everyone = !lost.length && ![...gone.values()].some((t) => t < from);
    const options = [];
    for (const t of [...past, ...TALKS]) {
      if (told.has(t.id) || talks.some((x) => x.id === t.id)) continue;
      if (t.when === 'all' && (!everyone || ids.length < 8)) continue;
      if (t.when === 'final' && !memory?.final) continue;
      if (t.when === 'loss' && !dead) continue;
      const lines = t.when === 'memory' ? t.lines : t.lines.map(([id, s]) => [id, talkLine(id, s, { dead })]);
      const plan = schedule(lines, from, calls);
      const stop = plan.at(-1).at + plan.at(-1).dur;
      if (stop > to) continue;
      // Speakers, and racers they talk about, stay in the race until the talk is over.
      const cast = new Set(lines.map(([id]) => id));
      const named = lines.flatMap(([, s]) => (s.match(NAMES) || []).map((n) => n.toLowerCase())).filter((id) => id !== dead);
      if ([...cast].some((id) => !ids.includes(id) || gone.get(id) <= stop + 0.3)) continue;
      if (t.when !== 'memory' && named.some((id) => ids.includes(id) ? gone.get(id) <= from : id !== 'purple')) continue;
      const roll = unit(`${seed}/${Math.round(from)}/${t.id}`);
      const order = t.when === 'memory' ? 4 - past.indexOf(t) / 10
        : t.when === 'final' ? 3
        : t.when === 'loss' ? (unit(`${seed}/${Math.round(from)}/loss`) < 0.6 ? 2 : 0)
        : cast.size > 2 ? (crowd ? 1.6 : 0.3) : cast.size === 2 ? 0.2 : 0;
      const fill = Math.min(1, (stop - from) / Math.min(room, 14));
      const again = [...cast].filter((id) => spoke.has(id)).length / cast.size;
      options.push({ id: t.id, start: from, end: stop, lines: plan, cast, rank: order + roll * 0.8 + fill * 0.5 - again * 0.4 });
    }
    return options.sort((a, b) => b.rank - a.rank)[0] || null;
  };

  // The rare race: from the moment the finish wakes up, nobody has small talk left.
  const at = (type) => { const e = log.find((f) => f.type === type); return e ? e.tick * DT : null; };
  const wakes = at('finishWakes');
  // The first of `texts` that can be read before `stop`; none fits: nobody says a thing.
  const shout = (id, name, texts, start, stop) => {
    const text = texts.find((s) => talkTime(s) <= stop - start);
    if (!text) return start;
    const dur = talkTime(text);
    talks.push({ id: name, start, end: start + dur, lines: [{ id, text, at: start, dur, type: Math.min(dur * 0.45, 0.12 + text.length / 48) }] });
    return start + dur;
  };
  const lines = (id, pool) => { const all = ESCAPE[id][pool], k = Math.floor(unit(`${seed}/${id}/${pool}`) * all.length); return [...all.slice(k), ...all.slice(0, k)]; };
  const speaker = (key, t, not = []) => ids.filter((id) => gone.get(id) > t && !not.includes(id)).sort((x, y) => unit(`${seed}/${key}/${x}`) - unit(`${seed}/${key}/${y}`))[0];

  let from = HOOK_END, after = false;
  for (const m of [...moments, null]) {
    const to = Math.min(m ? m.start * DT - BEFORE_MOMENT : end, wakes ?? Infinity);
    while (talks.length < limit && to - from > 3) {
      const talk = pick(from, Math.min(to, end), after);
      if (!talk) break;
      talk.cast.forEach((id) => spoke.add(id));
      const { rank, cast, ...plan } = talk;
      talks.push(plan);
      from = talk.end + BETWEEN;
    }
    if (m) { from = m.end * DT + AFTER_MOMENT; after = true; }
  }
  if (wakes) {
    const wake = moments.find((m) => m.scene === 'wake'), way = moments.find((m) => m.scene === 'way');
    const open = way ? way.start * DT - 0.1 : at('passage') ?? end, start = wake ? wake.end * DT + 0.15 : wakes + 0.5;
    const next = (t) => (moments.find((m) => m.start * DT >= t)?.start ?? Infinity) * DT - 0.1;
    const a = speaker('panic', open);
    if (a) shout(a, 'escape-wake', [PANIC[a], ...lines(a, 'wake')], start, open);
    const seen = way ? way.end * DT + 0.15 : open + 0.5, b = speaker('way', seen + 2, [a]);
    if (b) shout(b, 'escape-way', lines(b, 'way'), seen, Math.min(end, next(seen)));
    const leaves = at('vanLeaves');
    if (finish && leaves) {
      const on = shout(finish.actor, 'escape-board', lines(finish.actor, 'board'), finish.tick * DT + 0.5, result.endTick * DT);
      const c = ids.find((id) => gone.get(id) === Infinity); // still there when it drives off
      if (c) shout(c, 'escape-left', lines(c, 'left'), Math.max(on + 0.2, leaves), result.endTick * DT);
    }
  }
  return talks;
}

/** The line on screen at race time t (s), or null. `quiet`: the box is up between two lines. */
export function talkAt(talks, t) {
  const talk = talks.find((k) => t >= k.start && t < k.end);
  if (!talk) return null;
  const { lines } = talk;
  let i = lines.length - 1;
  while (i > 0 && lines[i].at > t) i--;
  const line = lines[i], age = t - line.at, next = lines[i + 1];
  if (age < 0) return null;
  const over = age >= line.dur;
  if (over && (!next || next.at - line.at - line.dur > LINE_GAP + 0.01)) return null; // room for a callout
  const shown = Math.ceil(line.text.length * Math.min(1, age / line.type));
  // The two portraits: this speaker, and whoever else spoke most recently (or speaks next).
  const others = [...lines.slice(0, i).reverse(), ...lines.slice(i + 1)].filter((l) => l.id !== line.id);
  const cast = [...new Set(lines.map((l) => l.id))];
  let side = 0;
  for (let k = 1; k <= i; k++) if (lines[k].id !== lines[k - 1].id) side = 1 - side;
  return {
    key: `${talk.id}/${i}`, talk: talk.id, id: line.id, other: others[0]?.id ?? null, solo: cast.length === 1, side,
    text: line.text, age, dur: line.dur, type: line.type, shown,
    first: i === 0, last: i === lines.length - 1 || next.at - line.at - line.dur > LINE_GAP + 0.01,
    fresh: i === 0 || line.at - lines[i - 1].at - lines[i - 1].dur > LINE_GAP + 0.01,
  };
}
