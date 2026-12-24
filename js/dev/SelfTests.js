// Deterministic self-tests. Runs in Node (tests/run-tests.mjs, CI) and in the
// browser (developer panel). No DOM required.
import { Renderer } from '../rendering/Renderer.js';
import { generateLevel } from '../generation/LevelGenerator.js';
import { rollsEscape } from '../generation/EscapeWing.js';
import { validateStructure } from '../generation/LevelValidator.js';
import { evaluateRace } from '../generation/EntertainmentEvaluator.js';
import { buildCourseField } from '../generation/CourseField.js';
import { Simulation } from '../core/Simulation.js';
import { Game, GameState } from '../core/Game.js';
import { formatLine, momentExtra, planLastWords, shotAt, tickSeconds, readTime, MIN_TEXT_GAP } from '../core/LastWords.js';
import { FRAME_CX, FRAME_CY } from '../rendering/Camera.js';
import { BLADE_GAP, CLOSE_GAP, findCloseCalls } from '../core/CloseCalls.js';
import { EventBus } from '../core/EventBus.js';
import { bindSoundEvents } from '../audio/SoundMap.js';
import { RNG, randomSeedString, seedFromIndex } from '../core/RNG.js';
import { buildQuery, parseQuery } from '../core/Share.js';
import { LAYOUT, DT, SIM_HZ, CONTESTANTS, PHYSICS, resolveRaceConfig } from '../config/presets.js';
import { PERSONAS } from '../config/personas.js';
import { LINES, PAIRS, RELATIONS } from '../config/dialogue.js';
import { PHEW } from '../config/phew.js';
import { TALKS, LIMITS, MEMORY, TURNS } from '../config/talks.js';
import { ESCAPE, PANIC } from '../config/escape.js';
import { planTalks, talkAt, talkTime, memoryTalks } from '../core/Talks.js';
import { SERIES, tableAt } from '../core/SeriesTable.js';
import { makeWall } from '../entities/Wall.js';
import { makeBarrier } from '../entities/Barrier.js';
import { recordingSupport } from '../recording/Recorder.js';
import { stallRounds } from '../generation/StartStalls.js';
import { MIN_GAP } from '../generation/Pieces.js';
import { smoothIntensity } from '../core/Intensity.js';
import { levelFor, rootFor, scheduleStep } from '../audio/Music.js';
import { normalize } from '../audio/OfflineMixer.js';

// Synthetic single-room arena for rule tests.
export function makeArena({ w = 300, h = 300, walls = [], barriers = [], bumpers = [], spawns, finish, weapon = null, params = {} } = {}) {
  const x0 = 120, y0 = 200, t = LAYOUT.wallT;
  const route = [{ index: 0, c: 0, r: 0, x: x0, y: y0, w, h, entrySide: null, exitSide: null, doors: {}, stage: 'START', template: 'TEST', shape: 'START' }];
  const boundary = [
    makeWall(x0 - t / 2, y0 - t / 2, w + t, t), makeWall(x0 - t / 2, y0 + h - t / 2, w + t, t),
    makeWall(x0 - t / 2, y0 - t / 2, t, h + t), makeWall(x0 + w - t / 2, y0 - t / 2, t, h + t),
  ];
  const level = {
    seed: 'TEST', attempt: 0, width: 540, height: 960, route, doors: [],
    walls: boundary.concat(walls), bumpers, barriers: barriers.map((b, i) => ({ ...b, id: i })), weapon,
    finish: finish || { x: x0 + w - 40, y: y0 + h - 40, w: 30, h: 30 },
    startPoint: { x: x0 + 30, y: y0 + 30 }, grid: { ...LAYOUT }, config: {}, style: 'test',
  };
  level.field = buildCourseField(level, LAYOUT.contestantSize / 2);
  if (!level.field.ok) throw new Error('test arena invalid: ' + level.field.reason);
  level.spawns = spawns;
  level.params = {
    danger: { v0: 0, accel: 0, delay: 999, catchGap: 1e9, catchK: 0, maxRate: 0, scale: 1 },
    pull: 0, bounceBias: 0, weaponKills: 2, raceMode: 'first', timeout: 60, ...params,
  };
  return level;
}

const spawn = (id, x, y, angle, speed = 165) => ({ id, x: 120 + x, y: 200 + y, angle, speed });

function fingerprint(level) {
  const r = (v) => Math.round(v * 100) / 100;
  return JSON.stringify({
    walls: level.walls.map((w) => [r(w.x), r(w.y), r(w.w), r(w.h)]),
    bumpers: level.bumpers.map((b) => [r(b.x), r(b.y), r(b.r)]),
    barriers: level.barriers.map((b) => [r(b.x), r(b.y), b.color, b.hp]),
    spawns: level.spawns.map((s) => [s.id, r(s.x), r(s.y), r(s.angle), r(s.speed)]),
    weapon: level.weapon, finish: level.finish, route: level.route.map((c) => [r(c.x), r(c.y), r(c.w), c.kind]),
  });
}

function runFor(sim, seconds) { const n = Math.round(seconds / DT); for (let i = 0; i < n && !sim.ended; i++) sim.step(); return sim; }

// Let the first post-opening roll choose an attack in a flat, quiet room.
function hunterRoom(seed, options = {}) {
  const level = makeArena({ spawns: [spawn('ivory', 100, 70, 0, 1), spawn('blue', 225, 70, 0, 1),
    spawn('green', 190, 190, 0, 1)], ...options });
  level.seed = seed;
  level.params.danger.mode = 'hunter';
  level.config.arsenal = true;
  const sim = new Simulation(level);
  sim.danger.dist = 61;
  sim.danger.opened = -3 * SIM_HZ;
  sim.step(); // sample gaps
  sim.step(); // tell
  return sim;
}

export const TESTS = [
  ['lead changes break quiet stretches and sustained inactivity costs points', () => {
    const cfg = resolveRaceConfig('expedition');
    const gen = generateLevel('14964612894527886425', cfg);
    const lead = { type: 'leadChange' };
    const scoreWithBeats = (times) => evaluateRace({
      ...gen.result, duration: 30, log: times.map((time) => ({ ...lead, time })),
    }, gen.level, cfg);
    const active = scoreWithBeats([5, 10, 15, 20, 25]);
    const quiet = scoreWithBeats([]);
    return (active.longestQuiet === 5 && active.penalties.deadAir === 0 &&
      quiet.longestQuiet === 30 && quiet.penalties.deadAir === -20 && quiet.score < active.score) ||
      'quiet-time penalty does not reflect the events';
  }],
  ['64-bit seeds retain every digit through sharing and generation', () => {
    const cfg = resolveRaceConfig('expedition', { racers: 8, validateRace: false });
    const random = randomSeedString();
    if (!/^\d{20}$/.test(random) || BigInt(random) >= 2n ** 64n) return 'random seed out of range';
    const seeds = ['18446744073709551614', '18446744073709551615', '00000000000000000007'];
    const layouts = new Set();
    for (const seed of seeds) {
      const link = parseQuery(buildQuery(seed, 'expedition', cfg));
      const restored = resolveRaceConfig(link.preset, link.overrides);
      if (link.seed !== seed || restored.racers !== 8) return 'share link lost the seed or roster';
      const original = fingerprint(generateLevel(seed, cfg).level);
      if (original !== fingerprint(generateLevel(link.seed, restored).level)) return 'shared layout differs';
      layouts.add(original);
    }
    return layouts.size === seeds.length || 'distinct seeds produced identical layouts';
  }],
  ['every roster has a solvable start and gates owned by active racers', () => {
    for (let racers = 4; racers <= 8; racers++) {
      for (let i = 0; i < 6; i++) {
        const cfg = resolveRaceConfig('medium', { racers, validateRace: false });
        const level = generateLevel(seedFromIndex('ROSTER', i), cfg).level;
        const ids = new Set(level.spawns.map((s) => s.id));
        const { lanes, bricks } = level.stall;
        if (ids.size !== racers || new Set(bricks).size !== racers || bricks.at(-1) === lanes.at(-1) ||
            stallRounds(lanes, bricks) < 2 || level.barriers.some((b) => b.color && !ids.has(b.color))) {
          return `invalid start for ${racers} racers on seed ${level.seed}`;
        }
      }
    }
    return [0, 3, 4.5, 9, 100].every((racers) => resolveRaceConfig('expedition', { racers }).racers === 6) || 'invalid count accepted';
  }],
  ['Expedition keeps both landmarks and a reachable finish at all three sizes', () => {
    for (const [complexity, halls] of [['low', 14], ['medium', 17], ['high', 20]]) {
      const cfg = resolveRaceConfig('expedition', { complexity, racers: 8 });
      const level = generateLevel('XL-STUDIO', cfg).level;
      if (!level || !validateStructure(level).ok || level.route.length !== halls || !level.weapon ||
          !['SWITCHYARD', 'GALLERY'].every((kind) => level.route.some((hall) => hall.kind === kind))) return complexity;
    }
    return true;
  }],
  ['Escape: rare is a pure one-in-twenty seed roll', () => {
    const cfg = resolveRaceConfig('medium');
    let hits = 0;
    for (let i = 0; i < 10000; i++) {
      const seed = 'ESC' + i, hit = rollsEscape(seed, cfg);
      if (hit !== new RNG(seed + '/escape').chance(0.05) || hit !== rollsEscape(seed, { ...cfg, racers: 8 })) return seed;
      if (hit) hits++;
    }
    return (hits > 400 && hits < 600) || `${hits}/10000`;
  }],
  ['Escape: two fronts, a safe passage, then boarding at 30, 59.94 and 144 fps', () => {
    const cfg = resolveRaceConfig('medium', { racers: 8, escape: 'on' });
    const { level, result: r, accepted } = generateLevel('ESC51', cfg);
    const e = r?.escape;
    if (!accepted || !e || r.endReason !== 'van' || !e.boarded.length) return 'no van';
    if (e.breachTick !== e.wakeTick + 432 || e.chaseTick <= e.breachTick || e.chaseTick > e.breachTick + 480 ||
        e.boardTick <= e.chaseTick || e.leaveTick < e.boardTick || e.leaveTick > e.boardTick + 720 ||
        r.endTick !== e.leaveTick + 288) return 'bad timing';
    if (e.boarded.join() !== r.finishOrder.join() || e.boarded[0] !== r.winner ||
        e.boarded.some((id, k) => r.contestants.find((c) => c.id === id).place !== k + 1)) return 'places';
    if (r.contestants.some((c) => c.alive && !c.finished) && e.leaveTick !== e.boardTick + 720) return 'left early';
    for (const event of r.log) {
      if (['kill', 'dangerDeath'].includes(event.type) && ((event.tick >= e.wakeTick && event.tick < e.chaseTick) ||
          event.tick > e.leaveTick)) return `unsafe tick ${event.tick}`;
    }
    for (const fps of [30, 59.94, 144]) {
      const sim = new Simulation(level), phases = ['calm'];
      let acc = 0;
      while (!sim.ended && sim.time < 55) {
        acc += 1 / fps;
        while (acc >= DT && !sim.ended) {
          sim.step(); acc -= DT;
          if (phases.at(-1) !== sim.escape.phase) phases.push(sim.escape.phase);
          if (sim.field !== (sim.tick < e.breachTick ? level.field : level.escape.field)) return 'wrong field';
        }
      }
      if (phases.join() !== 'calm,awake,open,chase,leaving' || JSON.stringify(sim.result()) !== JSON.stringify(r)) return `${fps} fps`;
    }
    return true;
  }],
  ['Escape: only eligible seeds roll, with a separate, reachable wing', () => {
    const cfg = resolveRaceConfig('medium', { racers: 8, validateRace: false });
    const { level } = generateLevel('ESC51', cfg);
    if (!level?.escape) return 'missing wing';
    const { breach, field, boarding, route } = level.escape;
    const x = breach.x + breach.w / 2, y = breach.y + breach.h / 2;
    const length = field.distF[field.idxAt(x, y)];
    if (!(length >= 900 && length <= 1100) || breach.h !== 64 || route.length !== 4 ||
        !isFinite(field.distAt(boarding.x + 24, boarding.y + 24)) || isFinite(level.field.distAt(x, y))) return 'bad connection';
    for (const change of [{ purple: 'alive' }, { mapLength: 'long' }, { raceMode: 'survivors' }]) {
      if (generateLevel('ESC51', { ...cfg, escape: 'on', ...change }).level.escape) return 'ineligible escape';
    }
    return true;
  }],
  ['Escape: new links round-trip; old links keep the 7262315 tower outcomes', () => {
    const read = (query) => resolveRaceConfig('medium', parseQuery(query).overrides);
    if (read('').escape !== 'rare' || read('?seed=ESC51&p=2').escape !== 'off') return 'wrong default';
    for (const escape of ['off', 'rare', 'on']) {
      const query = buildQuery('ESC51', 'medium', resolveRaceConfig('medium', { escape }));
      if (read(query).escape !== escape) return query;
    }
    for (const [seed, racers, winner, end, order, deaths] of [
      ['B-OLD-0', 4, 'green', 3868, ['green'], [null, 3392, 3413, 2040]],
      ['B-OLD-1', 8, 'red', 3590, ['red', 'blue'], [2826, 2841, 1012, null, null, null, 2845, null]],
      ['B-OLD-2', 4, 'blue', 3500, ['blue', 'yellow'], [null, null, 1351, 1761]],
      ['B-OLD-3', 8, 'red', 5056, ['red', 'orange', 'pink'], [null, 3938, null, 4274, null, 4268, null, 2142]],
      ['B-OLD-4', 4, 'yellow', 2888, ['yellow', 'blue', 'green'], [null, 1432, null, null]],
      ['B-OLD-5', 8, 'orange', 4948, ['orange', 'ivory'], [null, 4811, 4190, 2202, 3093, null, 2198, 1968]],
    ]) {
      const cfg = read(`?seed=${seed}&n=${racers}&p=2&s2=1&ip=1`);
      const { result: r, level } = generateLevel(seed, cfg);
      const ticks = r.contestants.map((c) => c.deathTime === null ? null : Math.round(c.deathTime * SIM_HZ));
      if (r.escape !== null || level.escape !== null || r.winner !== winner || r.endTick !== end ||
          r.finishOrder.join() !== order.join() || JSON.stringify(ticks) !== JSON.stringify(deaths)) return seed;
      const rare = generateLevel(seed, { ...cfg, escape: 'rare' });
      if (fingerprint(rare.level) !== fingerprint(level) || JSON.stringify(rare.result) !== JSON.stringify(r)) return `miss changed ${seed}`;
    }
    return true;
  }],
  ['purple defaults to Hunter and old seeded links keep their modes', () => {
    const mode = (query) => {
      const { preset, overrides } = parseQuery(query);
      return resolveRaceConfig(preset, overrides).purple;
    };
    if (mode('') !== 'hunter' || mode('?preset=short') !== 'hunter') return 'fresh race not Hunter';
    if (mode('?seed=ABC123&preset=medium') !== 'classic' || mode('?seed=ABC123') !== 'classic') return 'legacy replay changed';
    for (const [purple, p] of [['classic', null], ['alive', '1'], ['hunter', '2']]) {
      const link = buildQuery('ABC123', 'medium', resolveRaceConfig('medium', { purple }));
      if (mode(link) !== purple || new URLSearchParams(link).get('p') !== p) return link;
    }
    return true;
  }],
  ['second place and Ivory parry round-trip independently, off in old links', () => {
    const read = (query) => {
      const { preset, overrides } = parseQuery(query);
      return resolveRaceConfig(preset, overrides);
    };
    const fresh = read('?preset=medium'), old = read('?seed=S1D1-59&preset=medium&n=8&p=2');
    if (!fresh.decideSecond || !fresh.ivoryParry) return 'new races missing rules';
    if (old.decideSecond !== false || old.ivoryParry !== false) return 'legacy rules changed';
    for (const decideSecond of [true, false]) for (const ivoryParry of [true, false]) {
      const link = buildQuery('S1D1-59', 'medium', { ...old, decideSecond, ivoryParry, parryChance: 1 });
      const cfg = read(link), q = new URLSearchParams(link);
      if (cfg.decideSecond !== decideSecond || cfg.ivoryParry !== ivoryParry || link.includes('parryChance') ||
          (decideSecond && q.get('s2') !== '1') || (ivoryParry && q.get('ip') !== '1')) return link;
    }
    return true;
  }],
  ['third place is opt-in: off by default and in old links, s3=1 round-trips', () => {
    const read = (query) => {
      const { preset, overrides } = parseQuery(query);
      return resolveRaceConfig(preset, overrides);
    };
    if (resolveRaceConfig('medium').decideThird !== false) return 'default must stay off';
    if (read('?preset=medium').decideThird !== false) return 'fresh link opted in';
    const league = '?seed=S1D4-22&preset=medium&n=8&p=2&s2=1&ip=1&ar=1';
    if (read(league).decideThird !== false) return 'Season 1 link opted in';
    const s1 = resolveRaceConfig('medium', { racers: 8, purple: 'hunter', escape: 'off' });
    if (buildQuery('S1D4-22', 'medium', s1) !== league.slice(1)) return `Season 1 query changed: ${buildQuery('S1D4-22', 'medium', s1)}`;
    if (buildQuery('S1D4-22', 'medium', { ...s1, decideThird: false }) !== league.slice(1)) return 'explicit off changed the query';
    for (const decideThird of [true, false]) {
      const link = buildQuery('S2D1-01', 'medium', { ...s1, decideThird });
      if (read(link).decideThird !== decideThird || (new URLSearchParams(link).get('s3') === '1') !== decideThird) return link;
    }
    const level = generateLevel('S2D1-01', { ...s1, decideThird: true, validateRace: false }).level;
    return level.params.decideThird === true || 'decideThird not passed to the simulation';
  }],
  ['third place: Season-1 league races replay unchanged with decideThird off (510d238)', () => {
    // Published Season-1 heats, exactly as linked from the ledger.
    for (const [seed, keys, ...expected] of [
      ['S1D1-59', 'n=8&p=2', 'orange', 4998, ['orange'], [2602, null, 3791, null, 2258, 4575, 3399, 3201]],
      ['S1D2-30', 'n=8&p=2&s2=1&ip=1&ar=1', 'pink', 4293, ['pink', 'green', 'red', 'ivory', 'orange'], [null, null, 1883, null, 2330, null, 2354, null]],
      ['S1D3-21', 'n=8&p=2&s2=1&ip=1&ar=1', 'green', 4470, ['green', 'teal', 'ivory'], [null, null, null, null, 3827, 1833, 1999, null]],
      ['S1D4-22', 'n=8&p=2&s2=1&ip=1&ar=1', 'red', 4425, ['red', 'pink'], [2805, 1939, 2824, null, null, 1917, 2821, null]],
    ]) {
      const { preset, overrides } = parseQuery(`?seed=${seed}&preset=medium&${keys}`);
      const cfg = resolveRaceConfig(preset, overrides);
      const r = generateLevel(seed, cfg).result;
      const deaths = r.contestants.map((c) => c.alive ? null : Math.round(c.deathTime * SIM_HZ));
      if (JSON.stringify([r.winner, r.endTick, r.finishOrder, deaths]) !== JSON.stringify(expected)) return `${seed}: ${r.finishOrder} ${r.endTick}`;
    }
    // A config without the key (old runtime) and one that says false produce the same race, byte for byte.
    for (const seed of ['S1D4-22', 'S1D5-03', 'S1D6-07']) {
      const base = resolveRaceConfig('medium', { racers: 8, purple: 'hunter', escape: 'off' });
      const { decideThird, ...old } = base;
      const a = generateLevel(seed, old, { forceTestRun: true }), b = generateLevel(seed, { ...base, decideThird: false }, { forceTestRun: true });
      if (JSON.stringify(a.result) !== JSON.stringify(b.result) || a.score?.score !== b.score?.score) return `${seed}: missing key differs from false`;
    }
    return true;
  }],
  ['third place leaves the escape race alone (the van decides who gets out)', () => {
    let escapes = 0;
    for (const seed of ['S1D1-01', 'S1D1-02', 'S1D1-03', 'S1D1-04']) {
      const cfg = resolveRaceConfig('medium', { racers: 8, purple: 'hunter', escape: 'on' });
      const off = generateLevel(seed, cfg, { forceTestRun: true }), on = generateLevel(seed, { ...cfg, decideThird: true }, { forceTestRun: true });
      if (off.result.escape) escapes++;
      if (JSON.stringify(off.result) !== JSON.stringify(on.result)) return `${seed}: escape race changed`;
    }
    return escapes >= 2 || `only ${escapes} escape races checked`;
  }],
  ['third place: S2D1-01 decides a 3rd and the result card names it', () => {
    const card = (decideThird) => {
      const game = new Game({ getContext: () => null }, new EventBus());
      game.generate('S2D1-01', resolveRaceConfig('medium', { racers: 8, purple: 'hunter', escape: 'off', decideThird }), 'medium');
      game.sim.runToEnd();
      game.state = GameState.FINISHED;
      return [game.sim.finishOrder.join(), game.presentation().card];
    };
    const [onOrder, on] = card(true), [offOrder, off] = card(false);
    if (onOrder !== 'teal,ivory,yellow' || on.second !== 'ivory' || on.third !== 'yellow') return `on: ${onOrder} card ${on.second}/${on.third}`;
    if (offOrder !== 'teal,ivory' || off.second !== 'ivory' || off.third !== null) return `off: ${offOrder} card ${off.second}/${off.third}`;
    return true;
  }],
  ['Arsenal: new links opt in, old links and saved configs replay 7262315', () => {
    const fresh = resolveRaceConfig('medium', { racers: 8 });
    if (!fresh.arsenal) return 'new races missing arsenal';
    for (const arsenal of [true, false]) {
      const query = buildQuery('SHARE', 'medium', { ...fresh, arsenal });
      if (parseQuery(query).overrides.arsenal !== arsenal || (arsenal && !query.includes('ar=1'))) return query;
    }
    const league = 'n=8&p=2&s2=1&ip=1';
    for (const [seed, keys, ...expected] of [
      ['S1D1-59', league, 'orange', 5118, ['orange', 'teal'], [2602, null, 3791, null, 2258, 4575, 3399, 3201]],
      ['S1D2-01', league, 'green', 4911, ['green', 'yellow'], [1759, 4155, 3220, null, 3595, null, 4162, 2542]],
      ['S1D3-10', league, 'blue', 4724, ['blue', 'yellow'], [3998, 4009, 4618, 3056, null, null, null, null]],
      ['S1D4-35', league, 'pink', 4869, ['pink'], [4072, 2728, 4797, 4642, 2061, null, 3374, 1624]],
      ['S1D5-09', league, 'yellow', 5192, ['yellow', 'red'], [null, 4559, null, 3091, null, 3923, null, null]],
      ['S1D6-20', league, 'orange', 2951, ['orange', 'ivory', 'yellow'], [null, null, 2413, null, 1755, 2396, null, null]],
      ['ARS-OLD', 'p=2', 'red', 3731, ['red'], [2301, null, 2957, 1836]],
      ['ALIVE', 'p=1', 'green', 4602, ['green'], [null, 2329, null, 3092]],
      ['CLASSIC', '', 'green', 4309, ['green', 'blue'], [null, null, null, 3029]],
    ]) {
      const { preset, overrides } = parseQuery(`?seed=${seed}&preset=medium&${keys}`);
      const cfg = resolveRaceConfig(preset, overrides);
      if (cfg.arsenal !== false) return `old link opted in: ${seed}`;
      const r = generateLevel(seed, cfg).result;
      const deaths = r.contestants.map((c) => c.alive ? null : Math.round(c.deathTime * SIM_HZ));
      if (JSON.stringify([r.winner, r.endTick, r.finishOrder, deaths]) !== JSON.stringify(expected)) return seed;
      delete cfg.arsenal;
      if (buildQuery(seed, preset, cfg).includes('ar=1') || generateLevel(seed, cfg).level.config.arsenal) return `saved config: ${seed}`;
    }
    return true;
  }],
  ['old Hunter links reproduce eight-racer heats (7ed2a94)', () => {
    for (const [seed, expected] of [
      ['S1D1-59', ['orange', 4998, ['orange'], [2602, null, 3791, null, 2258, 4575, 3399, 3201]]],
      ['S1D1-02', ['pink', 4495, ['pink', 'yellow'], [null, null, 2085, null, null, 1922, 1419, null]]],
      ['S1D1-03', ['ivory', 3458, ['ivory'], [1860, null, 1637, 2269, 2269, 2949, null, null]]],
    ]) {
      const { preset, overrides } = parseQuery(`?seed=${seed}&preset=medium&n=8&p=2`);
      const r = generateLevel(seed, resolveRaceConfig(preset, overrides)).result;
      const deaths = r.contestants.map((c) => c.deathTime === null ? null : Math.round(c.deathTime * SIM_HZ));
      const actual = [r.winner, r.endTick, r.finishOrder, deaths];
      if (JSON.stringify(actual) !== JSON.stringify(expected)) return `${seed}: ${JSON.stringify(actual)}`;
    }
    return true;
  }],
  ['Alive replays are unchanged by Hunter (bece98d)', () => {
    for (const [seed, preset, expected] of [
      ['ABC123', 'medium', ['blue', 3893, ['blue', 'red'], [14.4, null, 8.8, null]]],
      ['FPS001', 'short', ['blue', 3202, ['blue'], [null, 14.475, null, 14.7]]],
      ['XL-STUDIO', 'expedition', ['orange', 13326, ['orange'], [26.95, 52.78333333333333, 26.041666666666668, null, 44.891666666666666, 26.441666666666666]]],
    ]) {
      const r = generateLevel(seed, resolveRaceConfig(preset, { purple: 'alive', decideSecond: false, ivoryParry: false })).result;
      const actual = [r.winner, r.endTick, r.finishOrder, r.contestants.map((c) => c.deathTime)];
      if (JSON.stringify(actual) !== JSON.stringify(expected)) return `${seed}: ${JSON.stringify(actual)}`;
    }
    return true;
  }],
  ['classic purple reproduces pre-surge replays (7aaa870)', () => {
    for (const [seed, preset, expected] of [
      ['ABC123', 'medium', ['blue', 4205, ['blue'], [14.4, null, 8.8, 30.9]]],
      ['FPS001', 'short', ['red', 3116, ['red', 'blue'], [null, null, null, 19.8]]],
      ['XL-STUDIO', 'expedition', ['green', 16461, ['green', 'pink'], [27.691666666666666, null, null, null, null, 43.016666666666666]]],
    ]) {
      const r = generateLevel(seed, resolveRaceConfig(preset, { purple: 'classic', decideSecond: false, ivoryParry: false })).result;
      const actual = [r.winner, r.endTick, r.finishOrder, r.contestants.map((c) => c.deathTime)];
      if (JSON.stringify(actual) !== JSON.stringify(expected)) return `${seed}: ${JSON.stringify(actual)}`;
    }
    return true;
  }],
  ['custom race settings round-trip against their original preset', () => {
    const cfg = resolveRaceConfig('long', { difficulty: 'hard', contestantSpeed: 1.07, weaponEnabled: false });
    const link = buildQuery('SHARE-1', 'long', cfg);
    const { seed, preset, overrides } = parseQuery(link);
    const restored = resolveRaceConfig(preset, overrides);
    return (seed === 'SHARE-1' && preset === 'long' && JSON.stringify(restored) === JSON.stringify(cfg)) || link;
  }],
  ['malformed link settings fall back to the selected preset', () => {
    const { preset, overrides } = parseQuery('?preset=short&d=constructor&cx=bogus&rm=bogus&ds=Infinity&cs=&w=maybe&wk=0');
    const cfg = resolveRaceConfig(preset, overrides);
    const expected = resolveRaceConfig('short', { weaponKills: 0 });
    return (JSON.stringify(cfg) === JSON.stringify(expected) && parseQuery('?preset=constructor').preset === null) || JSON.stringify(cfg);
  }],
  ['turning off race rejection keeps the first valid layout and still scores it', () => {
    const cfg = resolveRaceConfig('short', { minDuration: 76, maxDuration: 77 });
    const first = generateLevel('UNFILTERED', { ...cfg, validateRace: false });
    const scored = generateLevel('UNFILTERED', { ...cfg, validateRace: false }, { forceTestRun: true });
    const filtered = generateLevel('UNFILTERED', cfg, { forceTestRun: true, maxAttempts: 3 });
    return (scored.accepted && scored.level.attempt === first.level.attempt && scored.result && scored.score &&
      !scored.verdict.ok && !filtered.accepted && filtered.attempts === 3) || 'race rejection or scoring did not respect the setting';
  }],
  ['same seed -> same map', () => {
    const cfg = resolveRaceConfig('medium');
    const a = generateLevel('SAME01', cfg), b = generateLevel('SAME01', cfg);
    return fingerprint(a.level) === fingerprint(b.level) || 'fingerprints differ';
  }],
  ['same seed -> same winner and duration', () => {
    const cfg = resolveRaceConfig('medium');
    const a = generateLevel('SAME02', cfg).level, b = generateLevel('SAME02', cfg).level;
    const ra = new Simulation(a).runToEnd(90), rb = new Simulation(b).runToEnd(90);
    return (ra.winner === rb.winner && ra.endTick === rb.endTick) || `${ra.winner}/${ra.endTick} vs ${rb.winner}/${rb.endTick}`;
  }],
  ['same seed -> same major event timeline', () => {
    const cfg = resolveRaceConfig('chaos');
    const lvl = generateLevel('SAME03', cfg).level;
    const la = new Simulation(lvl).runToEnd(90).log, lb = new Simulation(lvl).runToEnd(90).log;
    const s = (log) => log.map((e) => `${e.tick}:${e.type}:${e.actor || ''}:${e.target || ''}`).join('|');
    return (la.length > 0 && s(la) === s(lb)) || 'timelines differ';
  }],
  ['Last words: all dialogue is distinct, short and correctly cased after substitution', () => {
    const seen = new Set();
    for (const { id } of CONTESTANTS) {
      const p = PERSONAS[id];
      if (p.lines) return 'duplicate dialogue source';
      for (const { id: other } of CONTESTANTS) {
        const pair = id !== other;
        const pools = pair ? PAIRS[id][other] : { ...LINES[id], ...PHEW[id] };
        const min = pair ? { blade: 2, taunt: 2, react: 1 }
          : { danger: 16, blade: 12, taunt: 12, react: 12, close: 8, phew: 12, big: 6, dodge: 10, ...(id === 'ivory' ? { parry: 10 } : {}) };
        for (const [pool, n] of Object.entries(min)) {
          if (pools[pool].length < n) return `${id}: ${pool} pool size`;
          for (const line of pools[pool]) {
            const token = !pair && { blade: '{killer}', dodge: '{killer}', taunt: '{victim}', react: '{victim}' }[pool];
            const raw = token ? line.replaceAll(token, 'YELLOW') : line;
            const expected = p.case === 'upper' ? raw.toUpperCase() : p.case === 'lower' ? raw.toLowerCase() : raw;
            const key = line.toLowerCase().replace(/[^a-z0-9{}]/g, '');
            if (!key || seen.has(key) || /[{}]/.test(raw) || expected.length > 28 ||
                formatLine(p, line, 'yellow') !== expected) return `${id}: ${line}`;
            seen.add(key);
          }
        }
      }
    }
    return true;
  }],
  ['Last words: seeded pair lines preferred for both sides of a blade exchange', () => {
    const log = [{ type: 'kill', actor: 'red', target: 'blue', tick: 360 }];
    const pick = (seed) => planLastWords({ seed, endTick: 600, log }, 'first')[0];
    let blade = 0, taunt = 0;
    for (let i = 0; i < 120; i++) {
      const m = pick(`LINES${i}`);
      if (m.reply?.id !== 'red' || JSON.stringify(m) !== JSON.stringify(pick(`LINES${i}`))) return 'missing or unseeded reply';
      if (PAIRS.blue.red.blade.includes(m.text)) blade++;
      if (PAIRS.red.blue.taunt.includes(m.reply.text)) taunt++;
    }
    return [blade, taunt].every((n) => n > 60 && n < 105) || `${blade} blade, ${taunt} taunt`;
  }],
  ['Last words: no reply near another death, within the cooldown or without a full tail', () => {
    const log = [{ type: 'kill', tick: 360, actor: 'green', target: 'yellow' }];
    const plan = (endTick, gap) => planLastWords({ seed: 'GAP', endTick, log: gap ? log.concat({
      type: 'kill', tick: 360 + gap, actor: 'red', target: 'blue',
    }) : log }, 'first');
    if (plan(400)[0].reply || plan(1500, 299)[0].reply || plan(1500, 330)[0].reply) return 'crowded reply';
    const short = plan(1500, 719), long = plan(1500, 720);
    return !!(short[0].reply && !short[1].reply && long[0].reply && long[1].reply) || '6 s cooldown';
  }],
  ['Last words: smooth tick clock', () => {
    for (const moment of [{ reply: false }, { reply: true }, { kind: 'near' }, { kind: 'parry' }]) {
      let speed = 1, extra = 0;
      for (const seconds of [...tickSeconds(moment), DT]) {
        if (Math.abs(DT / seconds - speed) > 0.1) return 'speed jump';
        speed = DT / seconds;
        extra += seconds - DT;
      }
      const budget = momentExtra(moment);
      const limit = moment.kind === 'parry' ? 3.2 : 5 / 3 + 1e-6;
      if (Math.abs(extra - budget) > 1e-8 || budget > limit) return `time budget: ${extra}`;
    }
    return true;
  }],
  ['Last words: group clusters give every victim a line, every death gets a shot, stop at first win only in First wins', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    const gen = generateLevel('LW11', resolveRaceConfig('short', { purple: 'alive' }));
    game.loadGenerated(gen);
    const deathMoments = () => game.moments.filter((m) => m.kind === 'death' || m.kind === 'group');
    const allVictims = () => deathMoments().flatMap((m) => m.victims.map((v) => v.id)).join(',');
    // LW11 has two deaths 4 ticks apart: both merge into one group shot with a line each, plus red's later death.
    if (deathMoments().length !== 2 || deathMoments()[0].kind !== 'group' || allVictims() !== 'yellow,green,red') {
      return `LW11 deaths: ${deathMoments().map((m) => `${m.kind}:${m.victims.map((v) => v.id).join('+')}`).join(',')}`;
    }
    if (!deathMoments()[0].victims.every((v) => v.text && v.text.length > 0)) return 'missing victim line in cluster';
    const death = (actor, tick) => ({ type: 'dangerDeath', actor, tick, x: 200, y: 300 });
    const log = [death('red', 300), { type: 'finish', tick: 500, place: 1 }, death('green', 540), death('blue', 545)];
    const result = { ...gen.result, log, endTick: 572 };
    game.loadGenerated({ ...gen, result });
    if (allVictims() !== 'red') return 'wind-down got a bubble';
    const level = { ...gen.level, config: { ...gen.level.config, raceMode: 'survivors' } };
    game.loadGenerated({ level, result: { ...result, endTick: 900, log: [...log, death('yellow', 750)] } });
    return (deathMoments().length === 3 && deathMoments()[1].kind === 'group' && allVictims() === 'red,green,blue,yellow') ||
      `survivors wrong: ${allVictims()}`;
  }],
  ['Last words: same race, readable bubbles and babble at 30, 59.94 and 144 fps', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    const gen = game.generate('LW363', resolveRaceConfig('short', { purple: 'alive' }));
    if (game.view.talk !== 'full') return 'Full is not the default';
    const voices = [];
    bindSoundEvents(game.bus, (name, params) => {
      if (name === 'babble') voices.push(params);
    });
    let reference, normal;
    for (const [talk, fps] of [['off', 60], ['last', 60], ['full', 30], ['full', 59.94], ['full', 144], ['full', 60]]) {
      game.view.talk = talk;
      game.restart();
      voices.length = 0;
      const seen = new Map();
      for (let f = 0; !game.sim.ended && f < fps * 45; f++) {
        game.update(1 / fps);
        const { pres, camera } = game.frameArgs();
        const lw = pres.lastWords;
        if (game.moment && pres.callouts.length) return 'stacked callout';
        if (!lw) continue;
        const key = `${game.moment.tick}/${lw.kind}/${lw.id}`;
        if (!seen.has(key)) {
          if (!lw.alive || lw.shown >= lw.text.length) return 'missing type-in';
          const open = game.goT - lw.age;
          if (lw.kind === 'reply') {
            const last = seen.get(`${game.moment.tick}/last/${game.moment.id}`);
            if (!last?.dead || Math.abs(open - last.close - 0.12) > 1e-6 || lw.dur < readTime(lw.text) || lw.dur > 1.8) return 'reply timing';
          }
          seen.set(key, { open, close: open + lw.dur, id: lw.id, kind: lw.kind });
        }
        const s = seen.get(key);
        if (camera.zoom <= 2.4 || !camera.visible(game.subject(lw.id), lw.size / 2)) return 'missed zoom';
        if (lw.shown === lw.text.length) s.full ??= f;
        if (!lw.alive) {
          s.dead ??= f;
          s.tick ??= game.sim.tick;
        }
      }
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `race changed at ${fps}`;
      if (talk === 'off') {
        if (seen.size || voices.length) return 'off still plays';
        normal = game.goT;
        continue;
      }
      const extra = game.goT - normal;
      const budget = game.moments.reduce((sum, m) => sum + momentExtra(m), 0);
      if (extra < budget - 1 / 3 || extra > budget + 2 / fps) return `extra time ${extra}`;
      const speakers = [...seen.values()];
      const kinds = game.moments.map((m) => `${m.kind}:${m.id}`).join(',');
      if (kinds !== 'death:green,death:red,near:yellow') return `moments: ${kinds}`;
      // In full mode yellow's close call also speaks (no 4-bubble cap); last-only drops replies and close-call quips.
      const expected = talk === 'full' ? 'green,blue,red,blue,yellow' : 'green,red';
      if (speakers.map((s) => s.id).join(',') !== expected || voices.filter((v) => !v.syllable).length !== seen.size) return 'missing speech';
      for (const s of speakers) {
        if (s.kind === 'reply' || s.kind === 'near') {
          if (s.dead || !s.full) return 'lost reply or near';
          continue;
        }
        const victim = gen.result.contestants.find((c) => c.id === s.id);
        // At 3/8 speed a 30 fps frame spans 1.5 ticks: the first dead frame may be one tick late.
        const lag = s.tick - Math.round(victim.deathTime / DT);
        if (lag < 0 || lag > 1 || !(s.dead - s.full >= fps * 0.6)) return `late line: ${s.id}`;
      }
      if (talk === 'last') continue;
      const opens = speakers.map((s) => s.open.toFixed(6));
      const key = JSON.stringify([opens, game.moments, voices]);
      reference ??= key;
      if (key !== reference) return `schedule changed at ${fps}`;
    }
    return true;
  }],
  ['Last words: cluster death frames every victim and shows every line without changing the race', () => {
    for (const [seed, racers] of [['RE508M', 4], ['WZ6YB5', 8]]) {
      const game = new Game({ getContext: () => null }, new EventBus());
      const gen = game.generate(seed, resolveRaceConfig('medium', { purple: 'hunter', racers }));
      const group = game.moments.find((m) => m.kind === 'group');
      if (!group || group.victims.length < 2) return `${seed}: expected a group moment`;
      game.restart();
      const spoken = new Map();
      let maxSimultaneous = 0;
      for (let f = 0; !game.sim.ended && f < 60 * 90; f++) {
        game.update(1 / 60);
        if (game.moment !== group) continue;
        const { pres, camera } = game.frameArgs();
        const list = pres.lastWordsList || [];
        maxSimultaneous = Math.max(maxSimultaneous, list.length);
        for (const lw of list) {
          const entry = spoken.get(lw.id) || { text: lw.text, full: false, visible: true };
          if (lw.shown === lw.text.length) entry.full = true;
          if (!camera.visible(game.subject(lw.id), 4)) entry.visible = false;
          spoken.set(lw.id, entry);
        }
      }
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `${seed}: race changed`;
      for (const v of group.victims) {
        const s = spoken.get(v.id);
        if (!s || !s.full || !s.visible) return `${seed}: victim ${v.id} missing/unseen (${JSON.stringify(s)})`;
      }
      if (maxSimultaneous < 2) return `${seed}: cluster bubbles never overlapped in group shot`;
    }
    return true;
  }],
  ['Last words: synthetic parry triggers Ivory slap moment without changing the race', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    const cfg = resolveRaceConfig('medium', { purple: 'hunter', racers: 8, arsenal: false });
    const gen = generateLevel('NBDN3G', cfg);
    const ivoryDeath = gen.result.log.find((e) => e.type === 'dangerDeath' && e.actor === 'ivory');
    if (!ivoryDeath) return 'fixture missing ivory strike';
    // Inject a synthetic parry right before Ivory's death (keeping the real race simulation untouched).
    const parryTick = ivoryDeath.tick - 120;
    const parryEntry = { type: 'parry', tick: parryTick, actor: 'ivory', attack: ivoryDeath.attack || 'lunge', x: ivoryDeath.x, y: ivoryDeath.y };
    const result = { ...gen.result, log: [...gen.result.log, parryEntry].sort((a, b) => a.tick - b.tick) };
    game.loadGenerated({ ...gen, result });
    const pm = game.moments.find((m) => m.kind === 'parry');
    if (!pm || pm.id !== 'ivory' || !LINES.ivory.parry.includes(pm.text)) return 'missing parry moment or line';
    const parrySounds = [];
    bindSoundEvents(game.bus, (name) => { if (name === 'parry') parrySounds.push(name); });
    game.restart();
    let sawStamp = false, sawFullLine = false, maxZoom = 0;
    for (let f = 0; !game.sim.ended && f < 60 * 90; f++) {
      game.update(1 / 60);
      const { pres, camera } = game.frameArgs();
      if (pres.parry) {
        maxZoom = Math.max(maxZoom, camera.zoom);
        if (pres.parry.hit >= 0.02 && pres.parry.stamp === 'SLAP!') sawStamp = true;
      }
      if (pres.lastWords?.kind === 'parry' && pres.lastWords.shown === pres.lastWords.text.length) sawFullLine = true;
    }
    if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return 'parry changed race result';
    if (!sawStamp || !sawFullLine || maxZoom < 4.0 || parrySounds.length !== 1) {
      return `parry playback: stamp=${sawStamp} line=${sawFullLine} zoom=${maxZoom.toFixed(2)} sounds=${parrySounds.length}`;
    }
    return true;
  }],
  ['Last words: every death gets a shot and extra time stays within budget over 50 medium/hunter seeds', () => {
    for (const racers of [4, 8]) {
      const cfg = resolveRaceConfig('medium', { purple: 'hunter', racers });
      const extras = [];
      for (let i = 0; i < 50; i++) {
        const { level, result } = generateLevel(seedFromIndex('MEAS', i), cfg);
        const moments = planLastWords(result, cfg.raceMode, level);
        // Every moment non-overlapping and smooth.
        for (let j = 0; j < moments.length; j++) {
          const m = moments[j];
          if (j && moments[j - 1].end > m.start) return `${racers}r seed ${i}: overlapping moments`;
          let spd = 1;
          for (const sec of [...tickSeconds(m), DT]) {
            if (Math.abs(DT / sec - spd) > 0.105) return `${racers}r seed ${i}: speed jump`;
            spd = DT / sec;
          }
        }
        // Every pre-win death (clear of the finish guard) is covered by a death or group shot.
        const win = result.log.find((e) => e.type === 'finish');
        const deaths = result.log.filter((e) => (e.type === 'kill' || e.type === 'dangerDeath') && (!win || e.tick < win.tick - 18));
        const covered = moments.filter((m) => m.kind === 'death' || m.kind === 'group').reduce((n, m) => n + m.victims.length, 0);
        if (covered !== deaths.length) return `${racers}r seed ${i}: ${covered}/${deaths.length} deaths covered`;
        extras.push(moments.reduce((s, m) => s + momentExtra(m), 0));
      }
      extras.sort((a, b) => a - b);
      const p95 = extras[Math.floor(0.95 * extras.length)];
      if (p95 > 12) return `${racers}r p95 extra time ${p95.toFixed(2)}s > 12s`;
    }
    return true;
  }],
  ['Last words: pause and playback speeds preserve a post-finish Survivors shot', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    const { result } = game.generate('LW54', resolveRaceConfig('short', { purple: 'alive', raceMode: 'survivors' }));
    let opening, count;
    for (const speed of [0.25, 0.5, 1, 2, 4, 8]) {
      game.view.speed = speed;
      game.restart();
      let paused = false, blips = 0;
      const off = game.bus.on('speech:blip', () => blips++);
      for (let f = 0; !game.sim.ended && f < 6000; f++) {
        game.update(1 / 30);
        const line = game.presentation().lastWords;
        if (paused || !line || !line.shown || line.kind === 'near') continue;
        if (!game.sim.winner) return 'expected a later death';
        opening ??= game.goT - line.age;
        if (Math.abs(game.goT - line.age - opening) > 1e-6) return `opening moved at ${speed}x`;
        const before = blips;
        game.pause();
        game.update(1);
        if (before !== blips || game.presentation().lastWords.age !== line.age) return 'speech advanced on pause';
        game.play();
        paused = true;
      }
      off();
      count ??= blips;
      if (!paused || !blips || count !== blips || JSON.stringify(game.sim.result()) !== JSON.stringify(result)) return `changed at ${speed}x`;
    }
    return true;
  }],
  ['Close calls: measured escapes that live on, read-only replay, pinned outcomes', () => {
    const pins = {
      CC78: 'lunge:yellow@1782 blade:green@1855<red jaws:blue@2438',
      CC26: 'blade:green@1449<red blade:yellow@1493<red lunge:yellow@1854',
    };
    const runs = [...Array(12)].map((_, i) => [`CC${i * 13}`, 'hunter']).concat(
      [...Array(6)].map((_, i) => [`LW${i * 61}`, 'alive']), [['CC78', 'hunter'], ['CC26', 'hunter']]);
    let total = 0;
    for (const [seed, purple] of runs) {
      const { level, result } = generateLevel(seed, resolveRaceConfig('short', { purple, arsenal: false, escape: 'off' }));
      const before = JSON.stringify(result);
      const calls = findCloseCalls(result, level);
      if (JSON.stringify(result) !== before || JSON.stringify(findCloseCalls(result, level)) !== JSON.stringify(calls)) {
        return `${seed}: replay not read-only or not repeatable`;
      }
      const tag = calls.map((c) => `${c.attack}:${c.id}@${c.tick}${c.by ? '<' + c.by : ''}`).join(' ');
      if (pins[seed] && tag !== pins[seed]) return `${seed}: ${tag}`;
      for (const [i, c] of calls.entries()) {
        const racer = result.contestants.find((k) => k.id === c.id);
        if (!racer.alive && racer.deathTime * SIM_HZ < c.tick + 1.5 * SIM_HZ) return `${seed}: ${c.id} died right after`;
        if (c.gap > (c.kind === 'blade' ? BLADE_GAP : CLOSE_GAP) || (i && calls[i - 1].tick > c.tick)) return `${seed}: ${tag}`;
        const escape = { attack: 'attackEscape', surge: 'surgeEscape' }[c.kind];
        if (escape && !result.log.some((e) => e.type === escape && e.actor === c.id && e.tick >= c.tick && e.tick < c.tick + SIM_HZ)) {
          return `${seed}: ${c.id} has no logged escape`;
        }
        if (c.kind === 'blade' && (!c.by || c.by === c.id)) return `${seed}: blade without holder`;
      }
      total += calls.length;
    }
    return total > runs.length / 2 || `only ${total} close calls`;
  }],
  ['Close calls: highest-priority close calls get readable shots, right pool, non-overlapping', () => {
    const phew = (id, pool, by) => PHEW[id][pool].map((s) => formatLine(PERSONAS[id], s, by));
    const plan = (seed, purple, raceMode = 'first') => {
      const { level, result } = generateLevel(seed, resolveRaceConfig('short', { purple, raceMode, arsenal: false, escape: 'off' }));
      return { result, calls: findCloseCalls(result, level), moments: planLastWords(result, raceMode, level) };
    };
    // CC78: rare jaws (blue) and blade dodge (green) keep readable shots; overlapping lower-priority lunge yields.
    const cc78 = plan('CC78', 'hunter').moments.filter((m) => m.kind === 'near');
    const jaws = cc78.find((m) => m.attack === 'jaws');
    const blade78 = cc78.find((m) => m.attack === 'blade');
    if (jaws?.id !== 'blue' || !phew('blue', 'big').includes(jaws.text)) return 'CC78 jaws shot';
    if (blade78?.id !== 'green' || !phew('green', 'dodge', 'red').includes(blade78.text)) return 'CC78 blade shot';
    // CC26: simultaneous blade dodges pick the primary escaper (green) so stamp and bubble name the same racer.
    const cc26 = plan('CC26', 'hunter').moments;
    const blade26 = cc26.find((m) => m.kind === 'near');
    if (blade26?.id !== 'green' || blade26.by !== 'red' || !phew('green', 'dodge', 'red').includes(blade26.text) ||
        blade26.escapers.length !== 1 || blade26.escapers[0].id !== blade26.id) return 'CC26 blade shot';
    let shots = 0;
    for (let i = 0; i < 30; i++) {
      for (const [purple, mode] of [['hunter', 'first'], ['alive', 'survivors']]) {
        const { result, moments } = plan(`NEAR${i}`, purple, mode);
        const win = result.log.find((e) => e.type === 'finish');
        if (moments.some((m, j) => j && moments[j - 1].end > m.start)) return `NEAR${i}: overlapping moments`;
        const near = moments.filter((m) => m.kind === 'near');
        shots += near.length;
        for (const n of near) {
          if (mode === 'first' && win && n.end > win.tick) return `NEAR${i}: after the win`;
          if (n.clock.close - n.clock.open < readTime(n.text)) return `NEAR${i}: close call bubble too brief`;
        }
      }
    }
    return shots >= 15 || `only ${shots} close-call shots`;
  }],
  ['Speaker camera: centres on active speaker and multi-speaker centroid without jumps', () => {
    for (const [seed, preset, racers] of [['S1D2-14', 'medium', 8], ['WZ6YB5', 'medium', 8], ['ZUXM1Z', 'medium', 8]]) {
      const game = new Game({ getContext: () => null }, new EventBus());
      const cfg = resolveRaceConfig(preset, { purple: 'hunter', racers });
      const gen = game.generate(seed, cfg, preset);
      game.restart();
      let prevCx = null, prevCy = null, prevZ = null;
      let prevKey = null, sinceChange = 99;
      let checkedSolo = 0, checkedMulti = 0, checkedChanges = 0;
      for (let f = 0; !game.sim.ended && f < 60 * 120; f++) {
        game.update(1 / 60);
        const { pres, camera } = game.frameArgs();
        const cx = camera.x + FRAME_CX / camera.zoom;
        const cy = camera.y + FRAME_CY / camera.zoom;
        const list = pres.lastWordsList || (pres.lastWords ? [pres.lastWords] : []);
        const seen = new Set();
        const all = [];
        for (const b of list) {
          if (!seen.has(b.id)) { seen.add(b.id); all.push({ id: b.id, ...game.subject(b.id) }); }
        }
        const living = all.filter((r) => r.alive);
        const spks = living.length ? living : all;
        const key = spks.map((r) => r.id).sort().join(',');
        if (key !== prevKey) {
          if (prevKey !== null && (key || prevKey)) checkedChanges++;
          sinceChange = 0;
          prevKey = key;
        } else {
          sinceChange += 1 / 60;
        }
        if (prevCx !== null) {
          const stepPx = Math.hypot(cx - prevCx, cy - prevCy) * Math.min(camera.zoom, prevZ);
          if (stepPx > 42) return `${seed}: camera jumped ${stepPx.toFixed(1)} screen px at t=${game.goT.toFixed(2)}`;
        }
        prevCx = cx; prevCy = cy; prevZ = camera.zoom;
        if (spks.length && sinceChange >= 0.45) {
          const tx = spks.reduce((s, r) => s + r.x, 0) / spks.length;
          const ty = spks.reduce((s, r) => s + r.y, 0) / spks.length;
          const err = Math.hypot(cx - tx, cy - ty);
          if (err > 3.0) return `${seed}: centre off by ${err.toFixed(2)} world px for [${key}]`;
          if (spks.length === 1) checkedSolo++; else checkedMulti++;
        }
      }
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `${seed}: race changed`;
      if (!checkedSolo || !checkedChanges) return `${seed}: insufficient speaker frames (${checkedSolo}/${checkedChanges})`;
      if (seed === 'ZUXM1Z' && !checkedMulti) return 'ZUXM1Z: never checked multi-speaker centroid';
    }
    return true;
  }],
  ['Finish camera: first and second place cross the line on screen, without jumps', () => {
    // 03, 31 and 58 have a close-up that runs right up to the win.
    for (const n of ['03', '14', '31', '58', '01', '02', '04', '05']) {
      const seed = `S1D2-${n}`;
      const game = new Game({ getContext: () => null }, new EventBus());
      const gen = game.generate(seed, resolveRaceConfig('medium', { purple: 'hunter', racers: 8, escape: 'off' }), 'medium');
      const due = gen.result.log.filter((e) => e.type === 'finish').slice(0, 2);
      game.restart();
      let prev = null;
      for (let f = 0; game.state !== 'FINISHED' && f < 60 * 120; f++) {
        game.update(1 / 60);
        const camera = game.shotCamera();
        const at = { x: camera.x + FRAME_CX / camera.zoom, y: camera.y + FRAME_CY / camera.zoom, z: camera.zoom };
        const step = prev ? Math.hypot(at.x - prev.x, at.y - prev.y) * Math.min(at.z, prev.z) : 0;
        if (step > 45) return `${seed}: camera jumped ${step.toFixed(1)} px at t=${game.goT.toFixed(2)}`;
        prev = at;
        while (due.length && game.sim.tick >= due[0].tick) {
          const e = due.shift();
          if (!camera.visible(e, 0)) return `${seed}: ${e.actor} finished off screen (place ${e.place})`;
        }
      }
      if (due.length) return `${seed}: finish not reached`;
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `${seed}: race changed`;
      if (game.presentation().card.second !== (gen.result.finishOrder[1] || null)) return `${seed}: wrong runner-up on the card`;
    }
    return true;
  }],
  ['Finish camera: with decideThird the third place crosses the line on screen too', () => {
    for (const seed of ['S2D1-01', 'S2D1-07', 'S2D1-11', 'S2D1-17']) {
      const game = new Game({ getContext: () => null }, new EventBus());
      const gen = game.generate(seed, resolveRaceConfig('medium', { purple: 'hunter', racers: 8, escape: 'off', decideThird: true }), 'medium');
      const due = gen.result.log.filter((e) => e.type === 'finish').slice(0, 3);
      if (due.length !== 3) return `${seed}: no third place`;
      game.restart();
      let prev = null;
      for (let f = 0; game.state !== 'FINISHED' && f < 60 * 120; f++) {
        game.update(1 / 60);
        const camera = game.shotCamera();
        const at = { x: camera.x + FRAME_CX / camera.zoom, y: camera.y + FRAME_CY / camera.zoom, z: camera.zoom };
        const step = prev ? Math.hypot(at.x - prev.x, at.y - prev.y) * Math.min(at.z, prev.z) : 0;
        if (step > 45) return `${seed}: camera jumped ${step.toFixed(1)} px at t=${game.goT.toFixed(2)}`;
        prev = at;
        while (due.length && game.sim.tick >= due[0].tick) {
          const e = due.shift();
          if (!camera.visible(e, 0)) return `${seed}: ${e.actor} finished off screen (place ${e.place})`;
        }
      }
      if (due.length) return `${seed}: finish not reached`;
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `${seed}: race changed`;
      if (game.presentation().card.third !== gen.result.finishOrder[2]) return `${seed}: wrong third on the card`;
    }
    return true;
  }],
  ['Text pacing: Hakan expedition seed keeps read time and spacing with no stacked texts', () => {
    const q = parseQuery('?seed=07332751835493337330&preset=expedition&n=8&p=2&ml=long&s2=1&ip=1&dmin=30&dmax=72');
    const cfg = resolveRaceConfig(q.preset, q.overrides);
    const game = new Game({ getContext: () => null }, new EventBus());
    const gen = game.generate(q.seed, cfg, q.preset);
    const win = gen.result.log.find((e) => e.type === 'finish');
    const deaths = gen.result.log.filter((e) => (e.type === 'kill' || e.type === 'dangerDeath') && (!win || e.tick < win.tick - 18));
    const covered = game.moments.filter((m) => m.kind === 'death' || m.kind === 'group').reduce((n, m) => n + m.victims.length, 0);
    if (covered !== deaths.length) return `only ${covered}/${deaths.length} deaths covered`;
    game.restart();
    const active = new Map();
    const finished = [];
    const touch = (k, kind, text, t) => {
      if (!active.has(k)) active.set(k, { k, kind, text, start: t, end: t });
      else active.get(k).end = t;
    };
    for (let f = 0; !game.sim.ended && f < 60 * 180; f++) {
      game.update(1 / 60);
      const t = game.goT;
      const { pres } = game.frameArgs();
      const now = new Set();
      if (pres.hook && pres.hook.alpha > 0.05) { now.add('hook'); touch('hook', 'hook', pres.hook.title || 'WHO ESCAPES THE FLOOD?', t); }
      if (pres.attackBanner) {
        const k = `atk:${game.attackBanner?.start}`;
        now.add(k); touch(k, 'attack', `PURPLE: ${pres.attackBanner.name} ${pres.attackBanner.tier}`, t);
      }
      for (const c of pres.callouts || []) {
        const txt = c.parts.map((p) => p[0]).join('');
        const k = `co:${txt}:${Math.round((t - c.age) * 10)}`;
        now.add(k); touch(k, 'callout', txt, t);
      }
      if (pres.closeCall && !pres.closeCall.bracketsOnly) {
        const k = `cc:${game.moment.tick}`;
        now.add(k); touch(k, 'stamp', `${pres.closeCall.name} ${pres.closeCall.label}`, t);
      }
      const list = pres.lastWordsList || (pres.lastWords ? [pres.lastWords] : []);
      for (const b of list) {
        const k = `b:${game.moment.tick}:${b.kind}:${b.id}`;
        now.add(k); touch(k, `bubble-${b.kind}`, b.text, t);
      }
      if (now.size > 1) return `stacked texts at t=${t.toFixed(2)}: ${[...now].join(', ')}`;
      for (const [k, rec] of [...active.entries()]) {
        if (!now.has(k)) { finished.push(rec); active.delete(k); }
      }
    }
    for (const rec of active.values()) finished.push(rec);
    finished.sort((a, b) => a.start - b.start);
    for (let i = 0; i < finished.length; i++) {
      const tx = finished[i];
      const dur = tx.end - tx.start;
      const need = readTime(tx.text);
      if (dur < need - 0.04) return `too brief [${tx.kind}] "${tx.text}": ${dur.toFixed(2)}s < ${need.toFixed(2)}s`;
      if (i > 0 && tx.start - finished[i - 1].start < MIN_TEXT_GAP - 0.02) {
        return `tight start ${(tx.start - finished[i - 1].start).toFixed(2)}s between "${finished[i - 1].text}" and "${tx.text}"`;
      }
    }
    if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return 'race changed';
    return finished.length >= 6 || `too few texts: ${finished.length}`;
  }],
  ['Close calls: stamp and bubble always name the same racer', () => {
    let checked = 0;
    for (const [seed, preset] of [['RE508M', 'medium'], ['CC78', 'short'], ['CC26', 'short']]) {
      const game = new Game({ getContext: () => null }, new EventBus());
      game.generate(seed, resolveRaceConfig(preset, { purple: 'hunter' }), preset);
      game.restart();
      let stampT = null, bubbleT = null;
      for (let f = 0; !game.sim.ended && f < 60 * 90; f++) {
        game.update(1 / 60);
        const { pres } = game.frameArgs();
        if (game.moment?.kind !== 'near') { stampT = bubbleT = null; continue; }
        if (pres.closeCall && !pres.closeCall.bracketsOnly && stampT === null) stampT = game.goT;
        const list = pres.lastWordsList || (pres.lastWords ? [pres.lastWords] : []);
        for (const b of list) {
          if (b.kind !== 'near') continue;
          if (bubbleT === null) bubbleT = game.goT;
          if (!pres.closeCall || pres.closeCall.name !== b.name) {
            return `${seed}: stamp "${pres.closeCall?.name}" != bubble "${b.name}"`;
          }
          if (stampT !== null && bubbleT - stampT < MIN_TEXT_GAP - 0.02) {
            return `${seed}: close-call bubble opened ${(bubbleT - stampT).toFixed(2)}s after stamp`;
          }
          checked++;
        }
      }
    }
    return checked >= 30 || `only ${checked} close-call bubble frames checked`;
  }],
  ['Follow camera: steady pans, no snaps, the pack stays in view, the race untouched', () => {
    // Screen-space motion of the frame centre while racing (shots excluded).
    let quick = 0, fast = 0, frames = 0, seen = 0, minutes = 0;
    for (const seed of ['CAM3', 'CAM7']) {
      const game = new Game({ getContext: () => null }, new EventBus());
      const gen = game.generate(seed, resolveRaceConfig('medium', { purple: 'hunter' }));
      game.view.talk = 'off';
      game.restart();
      const xs = [];
      let prev = null;
      for (let f = 0; f < 60 * 120 && game.state !== 'FINISHED'; f++) {
        game.update(1 / 60);
        if (game.state !== 'RUNNING' || game.shot) { prev = null; continue; }
        const c = game.camera, cx = c.x + 270 / c.zoom, cy = c.y + 480 / c.zoom;
        if (prev) {
          if (Math.hypot(cx - prev[0], cy - prev[1]) * c.zoom * 60 > 700) fast++;
          xs.push(xs.at(-1) + (cx - prev[0]) * c.zoom);
        } else if (!xs.length) xs.push(0);
        prev = [cx, cy];
        const act = game.sim.contestants.filter((r) => r.active);
        if (act.length) { frames++; seen += act.filter((r) => c.visible(r, 0)).length / act.length; }
      }
      minutes += xs.length / 3600;
      // Reversals of more than 40 px whose leg took under 1.5 s.
      let ext = xs[0], at = 0, dir = 0;
      xs.forEach((v, k) => {
        if (!dir) { if (Math.abs(v - ext) > 40) { dir = Math.sign(v - ext); ext = v; at = k; } return; }
        if (dir > 0 ? v > ext : v < ext) { ext = v; at = k; } else if (Math.abs(v - ext) > 40) { if (k - at < 90) quick++; dir = -dir; ext = v; at = k; }
      });
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `${seed}: race changed`;
    }
    if (fast) return `${fast} frames panned faster than 700 px/s`;
    if (quick / minutes > 12) return `${(quick / minutes).toFixed(1)} quick side-to-side swings a minute`;
    return seen / frames >= 0.85 || `only ${(100 * seen / frames).toFixed(0)}% of racers in view`;
  }],
  ['Tension camera: the purple\'s target is on screen when it strikes, the race untouched', () => {
    // Seeds where the pack-only camera looked away from at least one strike.
    let strikes = 0, shown = 0;
    for (const seed of ['TN10', 'TN13', 'TN22']) {
      const game = new Game({ getContext: () => null }, new EventBus());
      const gen = game.generate(seed, resolveRaceConfig('medium', { purple: 'hunter' }));
      game.view.talk = 'off';
      game.restart();
      let was = false;
      for (let f = 0; f < 60 * 120 && game.state !== 'FINISHED'; f++) {
        game.update(1 / 60);
        const dz = game.sim.danger, now = game.state === 'RUNNING' && dz.phase === 'strike';
        if (now && !was && dz.event?.targets?.length) {
          strikes++;
          if (dz.event.targets.every((id) => game.camera.visible(game.sim.contestants.find((c) => c.id === id), 0))) shown++;
        }
        was = now;
      }
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `${seed}: race changed`;
    }
    return (strikes >= 6 && shown === strikes) || `${shown}/${strikes} strikes on screen`;
  }],
  ['Close calls: stamp and callouts in play, the race untouched', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    const gen = game.generate('CC78', resolveRaceConfig('short', { purple: 'hunter' }));
    const calls = [], stamps = new Set();
    game.bus.on('danger:closeCall', (c) => calls.push(c.id));
    for (const talk of ['off', 'full']) {
      game.view.talk = talk;
      game.restart();
      calls.length = 0;
      for (let f = 0; !game.sim.ended && f < 60 * 60; f++) {
        game.update(1 / 60);
        const { pres } = game.frameArgs();
        for (const c of pres.callouts) stamps.add(c.parts.map((p) => p[0]).join(''));
        if (pres.closeCall) {
          if (talk === 'off' || pres.callouts.length) return 'stamp outside its shot';
          stamps.add(`STAMP ${pres.closeCall.name} ${pres.closeCall.label}`);
        }
      }
      if (JSON.stringify(game.sim.result()) !== JSON.stringify(gen.result)) return `race changed with talk ${talk}`;
      if (calls.join(',') !== 'yellow,green,blue') return `close calls: ${calls}`;
    }
    const want = ['YELLOW DODGED THE LUNGE', 'GREEN DODGED THE BLADE', 'BLUE ESCAPED THE JAWS', 'STAMP BLUE ESCAPED THE JAWS'];
    return want.every((w) => stamps.has(w)) || `saw ${[...stamps]}`;
  }],
  ...['alive', 'hunter'].map((purple) => [`${purple} is deterministic at 30, 59.94 and 144 fps`, () => {
    const lvl = generateLevel('FPS001', resolveRaceConfig('short', { purple, arsenal: false, escape: 'off' })).level;
    const run = (frameDt) => {
      const sim = new Simulation(lvl); let acc = 0; let guard = 0;
      while (!sim.ended && guard++ < 1e6) { acc += frameDt; while (acc >= DT && !sim.ended) { sim.step(); acc -= DT; } }
      return sim.result();
    };
    const a = run(1 / 30), b = run(1 / 144), c = run(1 / 59.94);
    const strike = purple === 'alive' ? 'surge' : 'attack';
    if (!a.log.some((e) => e.type === strike)) return `race did not exercise ${strike}`;
    return (JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a) === JSON.stringify(c)) || 'results depend on frame dt';
  }]),
  ['Ivory parries a lethal Hunter strike once, on screen and headless at 30, 59.94 and 144 fps', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    const cfg = resolveRaceConfig('medium', { racers: 8, parryChance: 1 });
    const { level, result } = game.generate('S1D1-59', cfg);
    const off = generateLevel('S1D1-59', { ...cfg, ivoryParry: false }).result;
    const kill = off.log.find((e) => e.type === 'dangerDeath' && e.actor === 'ivory');
    if (kill?.attack !== 'lunge' || kill.tick !== 3791) return 'parry off did not restore the lethal lunge';
    const events = result.log.filter((e) => e.type === 'parry'), hit = events[0];
    if (events.length !== 1 || hit.actor !== 'ivory' || hit.attack !== kill.attack || hit.tick !== kill.tick ||
        !Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return `unexpected parry: ${JSON.stringify(events)}`;
    const sim = runFor(new Simulation(level), hit.time);
    const ivory = sim.contestants.find((c) => c.id === 'ivory');
    if (!ivory.active || ivory.x !== hit.x || ivory.y !== hit.y) return 'Ivory did not survive the hit';
    sim.step();
    if (!ivory.active || sim.danger.phase !== 'recover') return 'strike did not fizzle';
    if (result.finishOrder[1] !== 'ivory' || result.endReason !== 'winner') return 'Ivory did not take second';
    const seen = [];
    game.bus.on('danger:parry', (e) => seen.push(e));
    for (const [fps, speed] of [[30, 2], [59.94, 1], [144, 0.5]]) {
      game.view.speed = speed;
      game.restart();
      seen.length = 0;
      for (let i = 0; !game.sim.ended && i < fps * 60 / speed; i++) game.update(1 / fps);
      if (JSON.stringify(seen) !== JSON.stringify(events) || JSON.stringify(game.sim.result()) !== JSON.stringify(result))
        return `parry replay changed at ${fps} fps`;
    }
    return true;
  }],
  ['Arsenal: Undertow pulls back without killing or crediting an escape', () => {
    const sim = hunterRoom('ROOM0'), dz = sim.danger;
    if (dz.spec?.id !== 'undertow' || dz.spec.lethal !== false || !dz.arrival.size) return 'missing current';
    const front = dz.dist;
    for (const [i, strength] of dz.arrival) {
      const gap = sim.field.danger[i] - front;
      if (gap < 24 || gap > dz.spec.range || strength < 0 || strength > 1) return 'bad current tile';
    }
    while (dz.phase === 'tell') sim.step();
    const c = sim.contestants.find((r) => r.active && dz.arrival.has(sim.field.idxAt(r.x, r.y)));
    if (!c) return 'nobody in current';
    const i = sim.field.idxAt(c.x, c.y), x = sim.field.pushX[i], y = sim.field.pushY[i];
    c.vx = -y * c.speed; c.vy = x * c.speed;
    sim.move(c);
    if (c.vx * x + c.vy * y >= 0) return 'did not pull toward purple';
    while (dz.phase === 'strike') {
      if (dz.dist !== front) return 'moving front';
      sim.step();
    }
    return !sim.log.some((e) => e.attack === 'undertow' && ['dangerDeath', 'attackEscape'].includes(e.type)) || 'lethal current';
  }],
  ['Arsenal: fixed Spitball, elastic hit and short-lived splat', () => {
    const sim = hunterRoom('ROOM5'), dz = sim.danger;
    if (dz.spec?.id !== 'spit' || dz.spec.lethal !== false || dz.arrival.size || !dz.aim || dz.ball !== null) return 'missing aim';
    const { dx, dy, path } = dz.aim;
    if (Math.abs(Math.hypot(dx, dy) - 1) > 1e-6 || !path.length) return 'missing trajectory';
    const aim = JSON.stringify(dz.aim), c = sim.contestants[0];
    c.vx = -dx; c.vy = -dy;
    runFor(sim, dz.spec.tell);
    if (JSON.stringify(dz.aim) !== aim || dz.ball?.born !== sim.tick) return 'retargeted';
    runFor(sim, 0.15);
    const hits = sim.log.filter((e) => e.type === 'spitHit');
    if (hits.length !== 1 || hits[0].actor !== c.id || dz.ball?.pop !== hits[0].tick || c.vx * dx + c.vy * dy <= 0 ||
        Math.abs(Math.hypot(c.vx, c.vy) - c.speed) > 1e-6) return 'bad hit';
    runFor(sim, 0.4);
    return (dz.ball === null && sim.aliveCount === 3 && sim.log.filter((e) => e.type === 'spitPop').length === 1 &&
      !sim.log.some((e) => e.type === 'attackEscape')) || 'lingering or lethal ball';
  }],
  ['Arsenal: Spitball bounces off closed bricks, bumpers and hall walls', () => {
    for (const options of [{ barriers: [makeBarrier(250, 205, 10, 280, null)] },
      { bumpers: [{ x: 250, y: 270, r: 22 }] }, {}]) {
      const sim = hunterRoom('ROOM5', options), dz = sim.danger, hall = sim.level.route[0];
      if (!dz.aim) return 'no trajectory';
      const predicted = dz.aim.path;
      for (const c of sim.contestants) c.y = 420;
      let bounces = 0;
      for (let i = 0; i < 3 * SIM_HZ; i++) {
        sim.step();
        const b = dz.ball;
        if (!b) continue;
        if (b.r !== 12 || b.x < hall.x + b.r || b.y < hall.y + b.r ||
            b.x > hall.x + hall.w - b.r || b.y > hall.y + hall.h - b.r) return 'left hall';
        for (const e of sim.events) if (e.type === 'spitBounce') {
          const p = predicted[bounces++];
          if (!p || p.x !== e.x || p.y !== e.y || bounces > 3) return 'wrong bounce';
          if (bounces === 1 && options.barriers && e.x > 238) return 'crossed brick';
          if (bounces === 1 && options.bumpers && e.x >= 250) return 'crossed bumper';
        }
        if (b.pop !== null) break;
      }
      if (!bounces || !dz.ball?.pop || sim.barriers.some((b) => !b.alive)) return 'no bounce or bad pop';
    }
    return true;
  }],
  ['Arsenal: Grab holds on contact, drags, parries or releases the last racer', () => {
    for (const outcome of ['drag', 'parry', 'last']) {
      const sim = hunterRoom('ROOM11'), dz = sim.danger, c = sim.contestants[0];
      const pad = dz.pad, front = dz.dist;
      if (dz.spec?.id !== 'grab' || !pad || !dz.arrival.has(sim.field.idxAt(pad.x, pad.y))) return 'missing pad';
      const gap = sim.field.dangerAt(pad.x, pad.y) - front;
      if (gap < 24 || gap > 72) return 'pad out of reach';
      const { x, y } = pad;
      c.x = x; c.y = y;
      runFor(sim, dz.spec.tell);
      const held = dz.held, caught = sim.log.find((e) => e.type === 'grab');
      if (dz.phase !== 'hold' || held?.id !== c.id || held.since !== sim.tick || caught?.actor !== c.id ||
          dz.pad.x !== x || dz.pad.y !== y || held.until - held.since !== Math.round(dz.spec.hold * SIM_HZ)) return 'bad capture';
      sim.level.config.ivoryParry = true;
      sim.level.config.parryChance = outcome === 'parry' ? 1 : 0;
      if (outcome === 'last') for (const other of sim.contestants.slice(1)) sim.kill(other, 'danger', null);
      while (sim.tick < held.until - 1) {
        sim.step();
        if (outcome !== 'last' && (c.x !== caught.x || c.y !== caught.y || dz.dist !== front || !c.alive)) return 'moved while held';
      }
      sim.step();
      if (dz.held || c.alive === (outcome === 'drag') || sim.log.some((e) => e.type === 'attackEscape')) return outcome;
      if (outcome === 'drag' && (c.deathAttack !== 'grab' || !sim.log.some((e) => e.attack === 'grab' && e.type === 'dangerDeath'))) return 'untagged drag';
      if (outcome === 'parry' && !sim.log.some((e) => e.attack === 'grab' && e.type === 'parry' && e.tick === held.until)) return 'no parry';
    }
    return true;
  }],
  ['Arsenal: rescue precedes blade cuts and protects both racers for 0.2 s', () => {
    for (const armed of [0, 1]) {
      const sim = hunterRoom('ROOM11'), dz = sim.danger, [a, b] = sim.contestants;
      if (!dz.pad) return 'no grab';
      a.x = dz.pad.x; a.y = dz.pad.y;
      runFor(sim, dz.spec.tell + 0.25);
      if (!dz.held) return 'not held';
      const until = dz.held.until;
      sim.contestants[armed].hasWeapon = true;
      const touch = () => { b.x = a.x + 11; b.y = a.y; sim.step(); };
      touch();
      const e = sim.log.find((e) => e.type === 'rescue');
      if (e?.actor !== b.id || e.target !== a.id || Math.abs(e.left - (until - sim.tick) * DT) > 1e-6 ||
          dz.held || dz.freed?.id !== a.id || dz.freed.by !== b.id || dz.freed.tick !== sim.tick) return 'missing rescue';
      while (sim.tick < e.tick + 0.2 * SIM_HZ - 1) touch();
      if (sim.aliveCount !== 3 || sim.log.some((e) => e.type === 'attackEscape')) return 'bad immunity or false escape';
      touch();
      if (sim.aliveCount !== 2) return 'blade stayed blunt';
    }
    return true;
  }],
  ['Arsenal: score contacts, especially rescues, not casts or bounces', () => {
    const cfg = resolveRaceConfig('medium');
    const { level, result } = generateLevel('SCORE', cfg);
    const score = (type) => evaluateRace({ ...result, duration: 10, log: [{ type, time: 5 }] }, level, cfg);
    const quiet = score('attack');
    if (quiet.score !== score('spitBounce').score) return 'free points for a wall hit';
    for (const type of ['grab', 'spitHit', 'rescue']) {
      const beat = score(type);
      if (beat.penalties.deadAir || beat.parts.tension <= quiet.parts.tension) return type;
    }
    return score('rescue').score > score('grab').score || 'rescue not a highlight';
  }],
  ['Hunter rewards rarer escapes and kills, not warnings', () => {
    const cfg = resolveRaceConfig('medium');
    const { level, result } = generateLevel('SCORE', cfg);
    const parts = (tier, type) => evaluateRace({ ...result, log: [{ type, tier, time: 6, actor: result.winner }] }, level, cfg).parts;
    return (parts('legendary', 'attackTell').tension === 0 &&
      parts('rare', 'attackEscape').tension > parts('common', 'attackEscape').tension &&
      parts('epic', 'dangerDeath').conflict > parts('uncommon', 'dangerDeath').conflict) || 'incorrect tier bonus';
  }],
  ['only a close surge escape survived for 1.5s adds tension', () => {
    const cfg = resolveRaceConfig('medium');
    const { level, result } = generateLevel('ABC123', cfg);
    const actor = result.winner;
    const escape = { type: 'surgeEscape', time: 5, actor };
    const score = (log, deathTime) => evaluateRace({ ...result, log,
      contestants: result.contestants.map((c) => c.id === actor ? { ...c, deathTime } : c),
    }, level, cfg).parts.tension;
    return (score([escape], null) > 0 && score([escape], 6) === 0 &&
      score([{ ...escape, type: 'surge' }], null) === 0) || 'incorrect escape credit';
  }],
  ['Alive purple holds below a locked eight-racer puzzle even at top speed', () => {
    const cfg = resolveRaceConfig('chaos', { purple: 'alive', racers: 8, dangerSpeed: 1.6, contestantSpeed: 0.8, validateRace: false });
    const sim = runFor(new Simulation(generateLevel('80W40F', cfg).level), 10);
    return (sim.stallCols.some((col) => col.every((b) => b.alive)) && sim.danger.dist === 20 &&
      sim.aliveCount === 8 && !sim.log.some((e) => e.type === 'surgeTell')) || 'unsafe start';
  }],
  ['Alive purple backs off at the finish instead of pinning survivors in a side pocket', () => {
    const cfg = resolveRaceConfig('medium', { purple: 'alive', validateRace: false });
    const sim = new Simulation(generateLevel('8G8M6A', cfg).level);
    sim.runToEnd();
    return (sim.winner && sim.danger.dist <= sim.danger.limit - 36) || 'front did not release the racers';
  }],
  ['Alive purple warns before a lethal surge', () => {
    const sim = new Simulation(generateLevel('71X7P9', resolveRaceConfig('medium', { purple: 'alive' })).level);
    let warned = 0;
    while (!sim.ended) {
      sim.step();
      if (sim.danger.phase === 'tell') warned++;
      if (sim.danger.phase === 'chase') warned = 0;
      if (sim.danger.phase === 'surge' && sim.events.some((e) => e.type === 'dangerDeath')) {
        return (warned >= 60 && sim.activeCount > 0) || `only ${warned} ticks of warning or no survivors`;
      }
    }
    return 'fixture did not exercise a lethal surge';
  }],
  ['Alive purple gives a full tell before a bounded surge and keeps the finish clear', () => {
    const sim = new Simulation(generateLevel('ABC123', resolveRaceConfig('medium', { purple: 'alive' })).level);
    const d = sim.danger, f = sim.field, end = sim.level.finish;
    let tell = null, launches = 0;
    while (!sim.ended) {
      sim.step();
      const death = sim.events.some((e) => e.type === 'dangerDeath');
      if (death && sim.stallCols.some((col) => col.every((b) => b.alive))) return 'crush before stall puzzle opened';
      if (sim.events.some((e) => e.type === 'surgeTell')) {
        if (sim.contestants.some((c) => c.active && sim.inStall(c))) return 'attacked the starting lanes';
        tell = { tick: sim.tick, from: d.dist, to: d.reach };
      }
      if (d.phase === 'tell' && (!tell || death || d.dist !== tell.from)) return 'front attacked during warning';
      if (d.phase === 'surge') {
        if (!tell || sim.tick - tell.tick < 60) return 'missing or short warning';
        if (!(d.dist > tell.from && d.dist <= tell.to && tell.to <= tell.from + 36)) return 'missed the marked range';
        if (sim.events.some((e) => e.type === 'surge')) launches++;
      }
      if (d.phase === 'recover') tell = null;
    }
    for (let y = end.y; y <= end.y + end.h; y++) for (let x = end.x; x <= end.x + end.w; x++) {
      if (d.limit >= f.danger[f.idxAt(x, y)]) return 'finish can flood';
    }
    return launches > 0 || 'no surge';
  }],
  ['different seeds -> meaningful map variation', () => {
    const cfg = resolveRaceConfig('medium');
    const prints = new Set();
    const routes = new Set();
    for (let i = 0; i < 12; i++) {
      const l = generateLevel(seedFromIndex('VAR', i), cfg, { maxAttempts: 3 }).level;
      prints.add(fingerprint(l));
      routes.add(l.layout + '|' + l.route.map((c) => Math.round(c.x) + ',' + Math.round(c.w)).join(';'));
    }
    return (prints.size === 12 && routes.size >= 10) || `unique maps ${prints.size}/12, unique routes ${routes.size}/12`;
  }],
  ['contestant cannot pass through walls (even at 6x speed)', () => {
    // A thin wall sealing the arena into two halves; nobody may ever reach the right half.
    const wall = makeWall(120 + 150, 200 - 3, 4, 306);
    const spawns = [];
    const rng = new RNG('walls');
    for (const id of ['red', 'blue', 'yellow', 'green']) spawns.push(spawn(id, rng.range(30, 120), rng.range(40, 260), rng.range(-0.6, 0.6), 1000));
    const lvl = makeArena({ walls: [wall], finish: { x: 130, y: 476, w: 12, h: 12 } });
    lvl.spawns = spawns;
    const sim = new Simulation(lvl);
    for (let i = 0; i < 1200 && !sim.ended; i++) {
      sim.step();
      for (const c of sim.contestants) {
        if (c.x > 120 + 150) return `${c.id} crossed the wall at tick ${sim.tick}`;
        if (c.x < 120 || c.x > 420 || c.y < 200 || c.y > 500) return `${c.id} escaped the arena`;
      }
    }
    return true;
  }],
  ['colour barrier breaks only for its colour', () => {
    const bar = makeBarrier(120 + 140, 200, 10, 300, 'red', 1, 'gate');
    const lvlBlue = makeArena({ barriers: [bar] }); lvlBlue.spawns = [spawn('blue', 60, 150, 0.2)];
    const s1 = runFor(new Simulation(lvlBlue), 3);
    if (!s1.barriers[0].alive) return 'blue broke a red barrier';
    if (s1.contestants[0].x > 120 + 140) return 'blue passed through a red barrier';
    const lvlRed = makeArena({ barriers: [bar] }); lvlRed.spawns = [spawn('red', 60, 150, 0.2)];
    const s2 = runFor(new Simulation(lvlRed), 3);
    return (!s2.barriers[0].alive && s2.contestants[0].blocksDestroyed === 1) || 'red did not break its barrier';
  }],
  ['neutral final barrier accepts all colours', () => {
    for (const id of ['red', 'blue', 'yellow', 'green']) {
      const bar = makeBarrier(120 + 140, 200, 10, 300, null, 2, 'final');
      const lvl = makeArena({ barriers: [bar] }); lvl.spawns = [spawn(id, 60, 150, 0.1)];
      const sim = runFor(new Simulation(lvl), 8);
      if (sim.barriers[0].alive) return `${id} could not break a grey block`;
      if (!sim.log.some((e) => e.type === 'finalBreak' && e.actor === id)) return 'no finalBreak event';
    }
    return true;
  }],
  ['orphaned colour barriers turn neutral', () => {
    const bar = makeBarrier(120 + 200, 200, 10, 300, 'green', 1, 'gate');
    const lvl = makeArena({ barriers: [bar], params: { danger: { v0: 5000, accel: 0, delay: 0, catchGap: 1e9, catchK: 0, maxRate: 5000, scale: 1 } } });
    lvl.spawns = [spawn('green', 40, 150, 0)];
    const sim = runFor(new Simulation(lvl), 0.5);
    return (!sim.contestants[0].alive && sim.barriers[0].color === null && sim.barriers[0].hp === 1) || 'barrier not orphaned';
  }],
  ['weapon ownership: first touch equips, others cannot take it', () => {
    const lvl = makeArena({ weapon: { x: 120 + 150, y: 200 + 150 } });
    lvl.spawns = [spawn('red', 100, 150, 0), spawn('blue', 250, 60, Math.PI / 2 + 0.3)];
    const sim = runFor(new Simulation(lvl), 1.5);
    const red = sim.contestants[0];
    if (!red.hasWeapon || sim.weapon.holder !== 'red') return 'red did not equip the weapon';
    if (sim.contestants[1].hasWeapon) return 'blue also holds a weapon';
    return sim.log.filter((e) => e.type === 'weaponPickup').length === 1 || 'multiple pickups';
  }],
  ['armed collision eliminates the unarmed target', () => {
    const lvl = makeArena({ weapon: { x: 120 + 60, y: 200 + 150 } });
    lvl.spawns = [spawn('red', 40, 150, 0), spawn('blue', 200, 150, Math.PI)];
    const sim = runFor(new Simulation(lvl), 2);
    const blue = sim.contestants[1], red = sim.contestants[0];
    return (red.alive && !blue.alive && blue.deathCause === 'kill' && blue.killedBy === 'red' && red.kills === 1) || 'kill not resolved';
  }],
  ['purple crushes racers against a gate they cannot open', () => {
    // A green gate seals the arena; only red/yellow race, so nobody can open it.
    const gate = makeBarrier(120 + 200, 197, 8, 306, 'green', 1, 'gate');
    const lvl = makeArena({ barriers: [gate], finish: { x: 120 + 240, y: 200 + 130, w: 40, h: 40 },
      params: { danger: { v0: 60, accel: 0, delay: 0.2, catchGap: 1e9, catchK: 0, maxRate: 60, scale: 1 } } });
    lvl.spawns = [spawn('yellow', 60, 150, 1), spawn('red', 100, 100, 2)];
    const sim = runFor(new Simulation(lvl), 12);
    return sim.contestants.every((c) => !c.alive && c.deathCause === 'danger') || 'racers were not crushed';
  }],
  ['touching purple bounces (it only kills by crushing)', () => {
    const lvl = makeArena({ finish: { x: 120 + 250, y: 200 + 130, w: 40, h: 40 },
      params: { danger: { v0: 40, accel: 0, delay: 0.1, catchGap: 1e9, catchK: 0, maxRate: 40, scale: 1 } } });
    lvl.spawns = [spawn('blue', 70, 150, Math.PI + 0.3)];
    const sim = new Simulation(lvl);
    let touched = false;
    for (let i = 0; i < 900 && !sim.ended; i++) { sim.step(); if (sim.events.some((e) => e.type === 'bounce' && e.on === 'purple')) touched = true; }
    return (touched && sim.contestants[0].alive) || `touched=${touched} alive=${sim.contestants[0].alive}`;
  }],
  ['matching colour breaks its block and still bounces', () => {
    const bar = makeBarrier(120 + 140, 200, 10, 300, 'red', 1, 'gate');
    const lvl = makeArena({ barriers: [bar] }); lvl.spawns = [spawn('red', 60, 150, 0)];
    const sim = new Simulation(lvl);
    for (let i = 0; i < 240; i++) {
      sim.step();
      if (!sim.barriers[0].alive) return (sim.contestants[0].vx < 0) || 'red kept going after breaking its block';
    }
    return 'block never broke';
  }],
  ['starting stalls are solvable and chained (every racer needs another)', () => {
    for (let i = 0; i < 40; i++) {
      const l = generateLevel(seedFromIndex('STALL', i), resolveRaceConfig('medium', { validateRace: false })).level;
      const { lanes, bricks } = l.stall;
      const rounds = stallRounds(lanes, bricks);
      if (rounds < 2) return `seed ${i}: rounds=${rounds}`;
      if (bricks[3] === lanes[3]) return `seed ${i}: exit brick belongs to its neighbour`;
      if (l.barriers.filter((b) => b.role === 'stall').length !== 12) return `seed ${i}: expected 12 stall bricks`;
      if (new Set(l.spawns.map((sp) => Math.round(sp.x))).size !== 4) return `seed ${i}: racers not in separate lanes`;
    }
    // The example from the reference: RED BLUE YELLOW GREEN lanes, bricks Y B G R.
    return stallRounds(['red', 'blue', 'yellow', 'green'], ['yellow', 'blue', 'green', 'red']) === 3 || 'reference stall not solved in 3 rounds';
  }],
  ['every course has a gate of every colour', () => {
    for (const p of ['short', 'medium', 'chaos']) for (let i = 0; i < 15; i++) {
      const l = generateLevel(seedFromIndex('GATES' + p, i), resolveRaceConfig(p, { validateRace: false })).level;
      const colors = new Set(l.barriers.filter((b) => b.role === 'gate' || b.role === 'stall').map((b) => b.color));
      if (colors.size < 4) return `${p} seed ${i}: gate colours ${[...colors].join(',')}`;
    }
    return true;
  }],
  ['First wins keeps the course and gives Teal time for second place', () => {
    const { result: r, accepted } = generateLevel('S1D1-59', resolveRaceConfig('medium', { racers: 8 }), { forceTestRun: true });
    const second = r.log.find((e) => e.type === 'finish' && e.place === 2);
    return (accepted && r.winner === 'orange' && second?.actor === 'teal' && second.tick === 5046 &&
      r.endTick === second.tick + 72 && r.endReason === 'winner') || `${r.finishOrder} at ${r.endTick}`;
  }],
  ['First wins lets Hunter catch the last challenger, then runs the short tail', () => {
    const r = generateLevel('TKRVBC', resolveRaceConfig('medium')).result;
    const caught = r.log.find((e) => e.type === 'dangerDeath' && e.time > r.winTime);
    return (caught?.actor === 'blue' && caught.attack === 'lunge' && r.finishOrder.length === 1 &&
      r.endTick === caught.tick + 72) || 'last challenger not caught';
  }],
  ['third place: race stays open after 2nd until a 3rd finishes (decideThird)', () => {
    const run = (decideThird) => new Simulation(makeArena({ params: { decideSecond: true, decideThird },
      spawns: [spawn('red', 270, 270, 0), spawn('blue', 180, 230, 0.443), spawn('green', 40, 100, 0.64)] })).runToEnd();
    const off = run(false), on = run(true);
    const at = (r, place) => r.log.find((e) => e.type === 'finish' && e.place === place)?.tick;
    if (off.finishOrder.join() !== 'red,blue' || off.endTick !== at(off, 2) + 72) return `off: ${off.finishOrder} end ${off.endTick}`;
    if (on.finishOrder.join() !== 'red,blue,green' || on.endTick !== at(on, 3) + 72 || on.endReason !== 'winner') return `on: ${on.finishOrder} end ${on.endTick}`;
    return true;
  }],
  ['third place: the window after 2nd is capped at thirdPlaceSeconds plus the tail', () => {
    const r = new Simulation(makeArena({ params: { decideSecond: true, decideThird: true },
      spawns: [spawn('red', 270, 270, 0), spawn('blue', 180, 230, 0.443), spawn('green', 40, 40, 0, 1)] })).runToEnd();
    const second = r.log.find((e) => e.type === 'finish' && e.place === 2)?.tick;
    return (r.finishOrder.join() === 'red,blue' && r.endTick === second + Math.round((PHYSICS.thirdPlaceSeconds + PHYSICS.postWinSeconds) * SIM_HZ)) ||
      `${r.finishOrder} 2nd ${second} end ${r.endTick}`;
  }],
  ['third place needs the second-place window: decideThird alone changes nothing', () => {
    const run = (decideThird) => JSON.stringify(new Simulation(makeArena({ params: { decideSecond: false, decideThird },
      spawns: [spawn('red', 270, 270, 0), spawn('blue', 180, 230, 0.443), spawn('green', 40, 100, 0.64)] })).runToEnd());
    return run(false) === run(true) || 'decideThird without decideSecond changed the race';
  }],
  ['First wins caps the chase at 3 seconds plus the tail', () => {
    const level = makeArena({ params: { decideSecond: true },
      spawns: [spawn('red', 270, 270, 0), spawn('blue', 40, 40, 0, 1)] });
    const r = new Simulation(level).runToEnd();
    return (r.winner === 'red' && r.finishOrder.length === 1 && r.endTick === 1 + 3.6 * SIM_HZ) || `ended at ${r.endTick}`;
  }],
  ['finish detection ends the race (FIRST WINS)', () => {
    const lvl = makeArena({ finish: { x: 120 + 220, y: 200 + 100, w: 60, h: 100 } });
    lvl.spawns = [spawn('blue', 60, 150, 0), spawn('red', 60, 40, Math.PI / 2 + 0.4)];
    const sim = new Simulation(lvl);
    sim.runToEnd(20);
    return (sim.winner === 'blue' && sim.contestants[0].finished && sim.ended && sim.endReason === 'winner') || `winner=${sim.winner} reason=${sim.endReason}`;
  }],
  ['recording support detection handles unsupported browsers', () => {
    const none = recordingSupport({});
    if (none.ok || !none.reason) return 'empty environment reported as supported';
    function FakeCanvas() {}
    FakeCanvas.prototype.captureStream = () => null;
    const noCodec = recordingSupport({ HTMLCanvasElement: FakeCanvas, MediaRecorder: { isTypeSupported: () => false } });
    if (noCodec.ok || noCodec.mimes.length) return 'no-codec environment reported as supported';
    const webm = recordingSupport({ HTMLCanvasElement: FakeCanvas, MediaRecorder: { isTypeSupported: (m) => m.startsWith('video/webm') } });
    return (webm.ok && webm.mimes[0] === 'video/webm;codecs=vp9,opus') || 'codec preference order wrong';
  }],

  ['tower structure: stalls at the bottom, finish on top, plug before the finish', () => {
    const KINDS = new Set(['STALLS', 'SCATTER', 'SLALOM', 'PILLARS', 'LANES', 'FUNNEL', 'ARMORY', 'SPRINT', 'FINISH']);
    for (const p of ['short', 'medium', 'chaos', 'long']) for (let i = 0; i < 12; i++) {
      const l = generateLevel(seedFromIndex('TW' + p, i), resolveRaceConfig(p, { validateRace: false })).level;
      const r = l.route;
      if (r[0].kind !== 'STALLS' || r[r.length - 1].kind !== 'FINISH') return `${p} ${i}: bad ends`;
      if (r.some((c) => !KINDS.has(c.kind))) return `${p} ${i}: unknown hall kind`;
      for (let k = 1; k < r.length; k++) if (!(r[k].y + r[k].h <= r[k - 1].y + 1)) return `${p} ${i}: hall ${k} is not above hall ${k - 1}`;
      // Each door must lie inside the x-range of both halls it joins, and halls flow in alternating directions.
      for (const d of l.doors) {
        const lo = r[d.index - 1], hi = r[d.index];
        if (d.a < Math.max(lo.x, hi.x) || d.b > Math.min(lo.x + lo.w, hi.x + hi.w)) return `${p} ${i}: door ${d.index} outside a hall`;
        if (lo.dir === hi.dir) return `${p} ${i}: halls ${d.index - 1}/${d.index} do not alternate`;
      }
      if (l.barriers.filter((b) => b.role === 'final').length !== l.plug.blocks) return `${p} ${i}: plug block count`;
      if (l.weaponIndex < 1 && l.config.weaponEnabled) return `${p} ${i}: no armory hall`;
      const mids = r.length - 2;
      const want = { short: [2, 2], medium: [3, 3], chaos: [4, 4], long: [7, 7] }[p];
      if (mids < want[0] || mids > want[1]) return `${p} ${i}: ${mids} halls`;
    }
    return true;
  }],
  ['set pieces keep clear gaps between obstacles (racers never get wedged)', () => {
    for (let i = 0; i < 40; i++) {
      const l = generateLevel(seedFromIndex('CLR', i), resolveRaceConfig('chaos', { validateRace: false })).level;
      for (let a = 0; a < l.bumpers.length; a++) for (let b = a + 1; b < l.bumpers.length; b++) {
        const A = l.bumpers[a], B = l.bumpers[b];
        const gap = Math.hypot(A.x - B.x, A.y - B.y) - A.r - B.r;
        if (gap < MIN_GAP - 0.6) return `seed ${i}: bumpers ${gap.toFixed(1)}px apart`;
      }
    }
    return true;
  }],
  ['purple pushes along its own front normal (regression: no crush with room above)', () => {
    // Inside a stall lane the course flow points sideways at brick height, but the
    // purple rises from the bottom, so its push must point up the lane.
    for (let i = 0; i < 15; i++) {
      const l = generateLevel(seedFromIndex('PSH', i), resolveRaceConfig('medium', { validateRace: false })).level;
      const f = l.field, sr = l.stallRect, y0 = sr.y, H = sr.h;
      let n = 0, up = 0;
      for (const lane of l.stallGeo.lanes) {
        for (let fy = 0.3; fy <= 0.85; fy += 0.05) {
          const idx = f.idxAt(lane.x + lane.w / 2, y0 + H * fy);
          if (!f.free[idx]) continue;
          n++;
          if (f.pushY[idx] < -0.6) up++;
        }
      }
      if (n < 20 || up / n < 0.95) return `seed ${i}: only ${up}/${n} lane samples push upward`;
    }
    return true;
  }],
  ['the purple moves a racer along ITS normal, not along the course flow', () => {
    // Find, in real stall lanes, a free spot where the course flow and the purple's
    // normal disagree (flow points sideways at brick height, purple rises upward).
    // Put the purple's front onto a racer there and check which way it is shoved.
    let tested = 0;
    for (let i = 0; i < 12 && tested < 6; i++) {
      const l = generateLevel(seedFromIndex('NRM', i), resolveRaceConfig('medium', { validateRace: false })).level;
      const f = l.field, sr = l.stallRect;
      const spots = [];
      for (const lane of l.stallGeo.lanes) {
        for (let fy = 0.2; fy <= 0.8; fy += 0.02) {
          const x = lane.x + lane.w / 2, y = sr.y + sr.h * fy;
          const idx = f.idxAt(x, y);
          if (!f.free[idx] || !f.isFreeAt(x, y - 5) || !f.isFreeAt(x, y + 5)) continue;
          const dot = f.flowX[idx] * f.pushX[idx] + f.flowY[idx] * f.pushY[idx];
          if (dot < 0.3 && f.pushY[idx] < -0.7) spots.push({ x, y, idx });
        }
      }
      if (!spots.length) continue;
      const sp = spots[Math.floor(spots.length / 2)];
      const sim = new Simulation(l);
      const c = sim.contestants[0];
      c.x = sp.x; c.y = sp.y; c.px = sp.x; c.py = sp.y; c.vx = 0; c.vy = 0.001;
      sim.danger.dist = f.danger[sp.idx] + 1;           // the front has just passed the racer
      sim.checkDanger(c);
      const dx = c.x - sp.x, dy = c.y - sp.y, len = Math.hypot(dx, dy);
      if (!c.alive) return `seed ${i}: racer crushed with free space above it`;
      if (len < 0.5) return `seed ${i}: racer not moved at all`;
      const cos = (dx * f.pushX[sp.idx] + dy * f.pushY[sp.idx]) / len;
      if (cos < 0.9) return `seed ${i}: shoved with cos ${cos.toFixed(2)} to the purple's normal (flow=(${f.flowX[sp.idx].toFixed(2)},${f.flowY[sp.idx].toFixed(2)}), push=(${f.pushX[sp.idx].toFixed(2)},${f.pushY[sp.idx].toFixed(2)}))`;
      // Sweep: the front now rises through the lane at 1.5 px/tick (a fast purple). The
      // racer is pushed up ahead of it and must survive until it is nearly at the ceiling.
      const sim2 = new Simulation(l);
      const c2 = sim2.contestants[0];
      const lane = l.stallGeo.lanes.find((ln) => sp.x >= ln.x && sp.x <= ln.x + ln.w);
      c2.x = c2.px = lane.x + lane.w / 2; c2.y = c2.py = sr.y + sr.h * 0.8; c2.vx = 0; c2.vy = 0.001;
      sim2.danger.dist = 0;
      for (let t = 0; t < 400 && c2.y - sr.y > 24; t++) {
        sim2.danger.dist += 1.5;
        sim2.checkDanger(c2);
        if (!c2.alive) return `seed ${i}: sweep crushed the racer at ${(c2.y - sr.y).toFixed(0)}px below the ceiling (front ${sim2.danger.dist.toFixed(0)})`;
      }
      tested++;
    }
    return tested >= 3 || `only ${tested} suitable lane spots found`;
  }],
  ['tension curve is deterministic, bounded and rises toward the finish', () => {
    const lvl = generateLevel('TEN001', resolveRaceConfig('medium')).level;
    const run = () => {
      const sim = new Simulation(lvl); let v = 0.12; const out = [];
      while (!sim.ended && sim.tick < 120 * 80) { sim.step(); if (sim.tick % 4 === 0) { v = smoothIntensity(v, sim, 4 / 120); out.push(v); } }
      return out;
    };
    const a = run(), b = run();
    if (a.length !== b.length || a.some((x, i) => x !== b[i])) return 'not deterministic';
    if (a.some((x) => x < 0 || x > 1 || !isFinite(x))) return 'out of range';
    const k = Math.floor(a.length / 5), mean = (arr) => arr.reduce((s, x) => s + x, 0) / arr.length;
    return mean(a.slice(-k)) > mean(a.slice(0, k)) + 0.05 || `start ${mean(a.slice(0, k)).toFixed(2)} end ${mean(a.slice(-k)).toFixed(2)}`;
  }],
  ['score: intensity levels, seeded key, layered arrangement', () => {
    if ([0.05, 0.3, 0.6, 0.9].map(levelFor).join() !== '0,1,2,3') return 'level thresholds';
    const roots = new Set();
    for (let i = 0; i < 40; i++) { const r = rootFor('K' + i); if (r < 43 || r > 49) return 'root out of range'; roots.add(r); }
    if (roots.size < 4) return 'key does not vary with the seed';
    if (rootFor('SAME') !== rootFor('SAME')) return 'key not deterministic';
    // Count the nodes one bar creates at each level with a recording mock: more layers = more voices.
    const voices = (level, seed) => {
      let n = 0;
      const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
      const node = () => ({ connect() {}, start() { n++; }, stop() {}, frequency: param(), gain: param(), Q: param(), detune: param(), type: '' });
      const ctx = { createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node };
      const e = { ctx, music: {}, noise: {}, rand: () => 0.3, rumble: null, intensityNow: 0.5 };
      for (let bar = 0; bar < 4; bar++) for (let st = 0; st < 16; st++) scheduleStep(e, 10 + bar * 2 + st * 0.1, st, bar, level, rootFor(seed), seed);
      return n;
    };
    const v = [0, 1, 2, 3].map((lv) => voices(lv, 'ARR'));
    if (!(v[0] < v[1] && v[1] < v[2] && v[2] < v[3])) return `voices per level ${v.join(',')} are not increasing`;
    return voices(2, 'ARR') === voices(2, 'ARR') || 'not deterministic';
  }],
  ['audio normalisation reaches the target loudness and never clips', () => {
    const mk = (amp) => { const L = new Float32Array(48000), R = new Float32Array(48000); for (let i = 0; i < L.length; i++) { L[i] = amp * Math.sin(i * 0.05); R[i] = amp * Math.sin(i * 0.05 + 1); } return { numberOfChannels: 2, length: L.length, getChannelData: (c) => (c ? R : L) }; };
    for (const amp of [0.02, 0.1, 0.9, 3]) {
      const buf = mk(amp);
      normalize(buf);
      let peak = 0, sum = 0;
      for (const ch of [buf.getChannelData(0), buf.getChannelData(1)]) for (const x of ch) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
      if (peak > 0.92 + 1e-6) return `amp ${amp}: peak ${peak}`;
      const rms = Math.sqrt(sum / (2 * 48000));
      const inRms = amp / Math.SQRT2;                      // rms of the input sine
      const want = Math.min(0.1, inRms * 3.2);             // target loudness, limited by the max gain
      if (amp <= 0.1 && rms < want * 0.9) return `amp ${amp}: rms ${rms.toFixed(3)} below ${want.toFixed(3)}`;
    }
    return true;
  }],
  ['HUD: names the attack of whoever strikes, the purple or the awake finish', () => {
    const said = [], ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    const hud = { ctx, text: (s) => said.push(s), richText: (parts) => said.push(parts.map((p) => p[0]).join('')), drawPresentation() {} };
    const spec = (name) => ({ name, tier: 'rare' }), calm = { phase: 'calm', spec: null };
    const show = (danger, checker, who, name) => {
      said.length = 0;
      Renderer.prototype.drawHud.call(hud, { sim: { danger, escape: checker && { checker } }, view: { textOverlays: true }, pres: { attackBanner: { who, name, tier: 'rare' } } });
      return said.join('|');
    };
    const tell = (name) => ({ phase: 'tell', charge: 0.5, sweep: 0, spec: spec(name) });
    const a = show(calm, tell('Checkmate'), 'FINISH', 'Checkmate'), b = show(tell('Grab'), calm, 'PURPLE', 'Grab'), c = show(tell('Grab'), null, 'PURPLE', 'Grab');
    if (a !== 'CHECKMATE|FINISH: CHECKMATE  RARE') return a || 'the finish strikes without a name';
    return (b === c && b === 'GRAB|PURPLE: GRAB  RARE') || `${b} / ${c}`;
  }],
  ['Escape lines: short, in character and never said twice', () => {
    const seen = new Set();
    for (const src of [LINES, PHEW]) for (const { id } of CONTESTANTS) for (const lines of Object.values(src[id])) for (const l of lines) seen.add(l.toLowerCase().replace(/[^a-z0-9{}]/g, ''));
    for (const { id } of CONTESTANTS) {
      const { case: c } = PERSONAS[id];
      const cased = (s) => { const r = s.replace(/\{\w+\}/g, ''); return r === (c === 'upper' ? r.toUpperCase() : c === 'lower' ? r.toLowerCase() : r); };
      for (const [pool, min] of Object.entries({ held: 4, saved: 4, rescuer: 4, wake: 3, way: 2, board: 3, checker: 3, left: 2 })) {
        if (ESCAPE[id][pool].length < min) return `${id}: ${pool} pool size`;
        for (const l of ESCAPE[id][pool]) {
          const key = l.toLowerCase().replace(/[^a-z0-9{}]/g, '');
          if (seen.has(key) || !cased(l) || /[^\x20-\x7e]/.test(l) || l.replace(/\{\w+\}/g, 'YELLOW').length > 28) return `${id}: ${l}`;
          seen.add(key);
        }
      }
      if (!cased(PANIC[id]) || PANIC[id].length > (LIMITS[id] || LIMITS.default)) return `${id}: ${PANIC[id]}`;
    }
    return true;
  }],
  ['Escape moments: a rescue is a dialogue, the finish waking and the wall breaking are always shown', () => {
    const ids = CONTESTANTS.map((c) => c.id);
    const log = [{ type: 'grab', actor: 'teal', tick: 500, x: 100, y: 100 }, { type: 'rescue', actor: 'pink', target: 'teal', tick: 600, x: 100, y: 100 },
      { type: 'finishWakes', tick: 1500, x: 200, y: 40 }, { type: 'passage', tick: 1980, x: 20, y: 400 },
      { type: 'dangerDeath', actor: 'red', attack: 'grab', tick: 1100, x: 90, y: 200 }, { type: 'dangerDeath', actor: 'blue', attack: 'checkmate', tick: 3000, x: 90, y: 200 },
      { type: 'finish', actor: 'pink', tick: 4200, x: 5, y: 700, place: 1 }, { type: 'vanLeaves', tick: 4680, x: 5, y: 700 }].sort((a, b) => a.tick - b.tick);
    const result = { seed: 'VAN', endTick: 4968, log, contestants: ids.map((id) => ({ id })) };
    const moments = planLastWords(result, 'first');
    const rescue = moments.find((m) => m.kind === 'rescue'), scenes = moments.filter((m) => m.kind === 'scene').map((m) => m.scene).join();
    if (!rescue || rescue.id !== 'teal' || rescue.by !== 'pink' || !rescue.cry) return 'no rescue';
    if (scenes !== 'wake,way') return `scenes ${scenes}`;
    const has = (id, pool) => moments.some((m) => m.kind === 'death' && m.id === id && ESCAPE[id][pool].includes(m.text));
    if (!has('red', 'held') || !has('blue', 'checker')) return 'last words of another death';
    for (const m of moments.filter((x) => x.kind === 'rescue')) {
      let t = 0; const read = {};
      for (let i = 0; i < m.clock.costs.length; i++) { const cost = m.clock.costs[i]; for (const b of shotAt(m, m.start + i, 0).bubbles) if (b.age >= 0 && b.age < b.dur) read[b.key] = (read[b.key] || 0) + cost; t += cost; }
      for (const [key, text] of [['cry', m.cry], ['saved', m.text], ['answer', m.answer]]) if (!(read[key] >= readTime(text) - 0.05)) return `${key}: ${read[key]} s for "${text}"`;
      if (t > 5) return `rescue takes ${t} s`;
    }
    const talks = planTalks(result, moments, { finish: log.find((e) => e.type === 'finish'), memory: { escaped: ['pink'] } });
    for (const id of ['escape-wake', 'escape-way', 'escape-board', 'escape-left']) if (!talks.some((k) => k.id === id)) return `no ${id}`;
    const sorted = [...talks].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].start < sorted[i - 1].end) return `${sorted[i].id} over ${sorted[i - 1].id}`;
    for (const k of talks) for (const m of moments) if (k.start < m.end * DT && k.end > m.start * DT) return `${k.id} during ${m.kind}`;
    return memoryTalks({ escaped: ['pink'] }, ids, 'VAN')[0]?.id.startsWith('van-pink-') || 'the van is forgotten';
  }],
  ['Talks: every script is short, in character and never speaks for an unknown racer', () => {
    const ids = CONTESTANTS.map((c) => c.id);
    const seen = new Set();
    const bad = (id, text) => text.length > (LIMITS[id] || LIMITS.default) || /[^\x20-\x7e]/.test(text) ||
      (PERSONAS[id].case === 'upper' && text.replace(/\{\w+\}/g, '') !== text.replace(/\{\w+\}/g, '').toUpperCase()) ||
      (PERSONAS[id].case === 'lower' && text !== text.toLowerCase());
    for (const t of TALKS) {
      if (seen.has(t.id)) return `duplicate ${t.id}`;
      seen.add(t.id);
      if (t.lines.length < 3 || t.lines.length > 8) return `${t.id} has ${t.lines.length} lines`;
      for (const [id, text] of t.lines) {
        if (!ids.includes(id)) return `${t.id}: who is ${id}?`;
        if (bad(id, text)) return `${t.id}: ${text}`;
        if (text.includes('{dead}') && t.when !== 'loss') return `${t.id}: {dead} without a loss`;
      }
    }
    for (const a of ids) {
      if (TALKS.filter((t) => t.lines.every(([id]) => id === a)).length < 3) return `${a} has no talks alone`;
      for (const b of ids) if (a < b && !TALKS.some((t) => new Set(t.lines.map(([id]) => id)).size === 2 && [a, b].every((x) => t.lines.some(([id]) => id === x)))) return `${a} and ${b} never talk`;
      for (const kind of Object.keys(MEMORY)) {
        const turns = MEMORY[kind][a];
        if (!turns || turns.length < 3 || turns.length > TURNS.length) return `${kind}/${a} is incomplete`;
        for (const text of turns.flat()) if (bad(a, text)) return `${kind}/${a}: ${text}`;
      }
    }
    return true;
  }],
  ['Talks: nobody speaks after leaving, lines are readable and stay clear of the moments', () => {
    const memory = { cuts: [{ by: 'red', of: 'teal' }], winner: 'orange', second: 'pink', champion: 'blue', final: true };
    let talks = 0, remembered = 0;
    for (let i = 0; i < 12; i++) {
      const { level, result } = generateLevel(`TALK-${i}`, resolveRaceConfig('medium', { racers: 8, purple: 'hunter' }), { forceTestRun: true });
      const moments = planLastWords(result, 'first', level);
      const finish = result.log.find((e) => e.type === 'finish');
      const plan = planTalks(result, moments, { finish, memory });
      if (JSON.stringify(plan) !== JSON.stringify(planTalks(result, moments, { finish, memory }))) return 'not deterministic';
      const out = Object.fromEntries(result.contestants.map((c) => [c.id, Infinity]));
      for (const e of result.log) if (e.type === 'kill') out[e.target] = Math.min(out[e.target], e.tick * DT); else if (e.type === 'dangerDeath' || e.type === 'finish') out[e.actor] = Math.min(out[e.actor], e.tick * DT);
      let free = 2.8;
      for (const t of plan) {
        talks++;
        if (/^(grudge|streak|rival|doomed|crown)-/.test(t.id)) remembered++;
        const last = /^escape-(board|left)$/.test(t.id) ? result.endTick * DT : finish.tick * DT - 3; // the van is the ending
        if (t.start < free || t.end > last + 1e-9) return `${t.id} is outside the quiet time`;
        if (moments.some((m) => t.start < m.end * DT && t.end > m.start * DT)) return `${t.id} runs into a close-up`;
        for (const l of t.lines) {
          if (l.dur < talkTime(l.text) || l.type > l.dur / 2) return `${t.id}: too fast`;
          if (out[l.id] <= l.at + l.dur && t.id !== 'escape-board') return `${t.id}: ${l.id} speaks after leaving`; // aboard: talks out of the window
          if (/[{}]/.test(l.text)) return `${t.id}: empty slot`;
          if (talkAt(plan, l.at + 0.01)?.text !== l.text) return `${t.id}: line not shown`;
        }
        free = t.end;
      }
    }
    if (talks < 12 || !remembered) return `${talks} talks, ${remembered} about earlier races`;
    const told = memoryTalks({ cuts: [{ by: 'red', of: 'teal' }] }, ['red', 'teal'], 'X')[0];
    return (told.id === 'grudge-teal-red' && told.lines[0][0] === 'teal' && told.lines[1][0] === 'red') || 'the wrong racer holds the grudge';
  }],
  ['Talks: same race with or without them, same lines at 30 and 144 fps, one text at a time', () => {
    const game = new Game({ getContext: () => null }, new EventBus());
    game.generate('TALK-1', resolveRaceConfig('medium', { racers: 8, purple: 'hunter' }));
    let blips = 0;
    game.bus.on('speech:blip', (e) => { if (e.quiet) blips++; });
    const runs = [];
    for (const [talk, fps] of [['off', 60], ['full', 30], ['full', 144]]) {
      game.view.talk = talk;
      blips = 0;
      game.restart();
      const lines = new Set();
      while (game.state === 'RUNNING') {
        game.update(1 / fps);
        const { pres } = game.frameArgs();
        if (!pres.talk) continue;
        if (game.moment || pres.hook || pres.callouts.length || pres.attackBanner || pres.lastWords) return `${talk} ${fps}: talk on top of another text`;
        lines.add(pres.talk.text);
      }
      runs.push({ lines: [...lines].join('|'), end: game.sim.tick, order: game.sim.finishOrder.join(), blips });
    }
    const [off, slow, fast] = runs;
    if (off.lines || off.blips) return 'off still talks';
    if (!slow.lines || slow.lines !== fast.lines || !slow.blips || slow.blips !== fast.blips) return 'frame rate changes the talk';
    return (off.end === slow.end && off.end === fast.end && off.order === slow.order && off.order === fast.order) || 'talks changed the race';
  }],
  ['Series ending: the table and the party change nothing in the race, and the table ends right', () => {
    const rows = [['green', 9, 5, 2], ['orange', 7, 0, 0], ['pink', 6, 3, 3], ['blue', 5, 0, 1]].map(([id, points, gain, was]) => ({ id, points, gain, was }));
    const table = { title: 'TABLE', cta: 'FOLLOW', rows, champion: null };
    const early = tableAt(table, 0), late = tableAt(table, SERIES.table);
    if (early.map((r) => `${r.id}${r.points}@${r.place}`).join() !== 'green4@2,orange7@0,pink3@3,blue5@1') return 'starts with the new table';
    if (late.map((r) => `${r.id}${r.points}@${r.place}`).join() !== 'green9@0,orange7@1,pink6@2,blue5@3') return 'ends with a wrong table';
    if (tableAt({ ...table, rows: rows.map((r) => ({ ...r, was: null })) }, 0).some((r, i) => r.place !== i || r.up)) return 'the first race has earlier places';
    const game = new Game({ getContext: () => null }, new EventBus());
    game.generate('TALK-1', resolveRaceConfig('medium', { racers: 8, purple: 'hunter' }));
    let heard = [], done = 0;
    for (const n of ['party:burst', 'table:points', 'table:order', 'table:crown']) game.bus.on(n, () => heard.push(n));
    game.bus.on('presentation:complete', () => done++);
    const runs = [];
    for (const [view, fps] of [[{}, 60], [{ table }, 60], [{ party: true, table: { ...table, champion: { id: 'green', title: 'CHAMPION', line: '' } } }, 30], [{ party: true, table: { ...table, champion: { id: 'green', title: 'CHAMPION', line: '' } } }, 144]]) {
      Object.assign(game.view, { table: null, party: false }, view);
      heard = []; done = 0;
      game.restart();
      let ended = 0, seen = '';
      for (let f = 0; f < fps * 200 && !done; f++) {
        game.update(1 / fps);
        if (game.state !== 'FINISHED') continue;
        ended++;
        const s = game.presentation().card.series;
        const now = !s ? 'card' : s.champion ? 'champion' : 'table';
        if (!seen.endsWith(now)) seen += ' ' + now;
      }
      if (!done || Math.abs(ended / fps - game.endingLength()) > 2.5 / fps) return `ending of ${ended / fps} s instead of ${game.endingLength()} s`;
      runs.push({ seen: seen.trim(), heard: heard.join(), race: `${game.sim.tick} ${game.sim.finishOrder.join()}` });
    }
    const [plain, series, slow, fast] = runs;
    if (plain.seen !== 'card' || plain.heard) return 'an ordinary race has a series ending';
    if (series.seen !== 'card table' || series.heard !== 'table:points,table:order') return `series: ${series.seen} / ${series.heard}`;
    if (slow.seen !== 'card table champion' || !slow.heard.includes('table:crown') || !slow.heard.startsWith('party:burst')) return `final: ${slow.seen} / ${slow.heard}`;
    if (slow.heard !== fast.heard) return 'frame rate changes the sounds';
    return runs.every((r) => r.race === plain.race) || 'the ending changed the race';
  }],
  ['generated maps pass structural validation (30 seeds, all presets)', () => {
    for (const p of ['short', 'medium', 'chaos', 'long']) {
      for (let i = 0; i < 30; i++) {
        const g = generateLevel(seedFromIndex('VAL' + p, i), resolveRaceConfig(p, { validateRace: false }));
        if (!g.level) return `${p} seed ${i}: no valid map`;
        const v = validateStructure(g.level);
        if (!v.ok) return `${p} seed ${i}: ${v.problems.join(', ')}`;
      }
    }
    return true;
  }],
];

export function runSelfTests(filter = null) {
  const results = [];
  for (const [name, fn] of TESTS) {
    if (filter && !name.includes(filter)) continue;
    const t0 = Date.now();
    let pass = false, detail = '';
    try {
      const r = fn();
      pass = r === true;
      if (!pass) detail = String(r);
    } catch (e) { detail = 'threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' ') : e); }
    results.push({ name, pass, detail, ms: Date.now() - t0 });
  }
  return results;
}
