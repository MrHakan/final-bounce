// Orchestrates one "episode": level -> intro -> countdown -> race -> result card.
// Owns the presentation timeline (which is pure display) and forwards
// simulation events to the EventBus so audio/particles/UI stay decoupled.
import { DT, VIEW_DEFAULTS, contestantById, resolveRaceConfig } from '../config/presets.js';
import { Simulation } from './Simulation.js';
import { personaById } from '../config/personas.js';
import { planLastWords, lastOnly, tickSeconds, shotAt, babble } from './LastWords.js';
import { findCloseCalls } from './CloseCalls.js';
import { generateLevel } from '../generation/LevelGenerator.js';
import { Renderer } from '../rendering/Renderer.js';
import { Camera } from '../rendering/Camera.js';
import { Particles } from '../rendering/Particles.js';
import { smoothIntensity } from './Intensity.js';

export const GameState = Object.freeze({
  IDLE: 'IDLE',             // nothing generated yet
  GENERATED: 'GENERATED',   // level ready, race at t=0, waiting for play
  COUNTDOWN: 'COUNTDOWN',   // intro + 3-2-1-GO
  RUNNING: 'RUNNING',       // simulation stepping
  FINISHED: 'FINISHED',     // result card
  REPLAY: 'REPLAY',         // session mode: re-running the same seed + config
  RECORDING: 'RECORDING',   // session mode: canvas + audio being captured
});

// Simulation event type -> public bus event name.
export const EVENT_MAP = {
  bounce: 'contestant:bounce',
  bumper: 'contestant:bumper',
  collision: 'contestant:collision',
  barrierDamage: 'barrier:damage',
  barrierBreak: 'barrier:destroy',
  finalBreak: 'barrier:destroy',
  orphan: 'barrier:orphan',
  weaponPickup: 'weapon:pickup',
  weaponBreak: 'weapon:break',
  weaponLost: 'weapon:lost',
  eliminated: 'contestant:killed',
  nearMiss: 'danger:nearMiss',
  surgeTell: 'danger:surgeTell',
  surge: 'danger:surge',
  surgeEscape: 'danger:surgeEscape',
  attackTell: 'danger:attackTell',
  attack: 'danger:attack',
  attackEscape: 'danger:attackEscape',
  parry: 'danger:parry',
  finish: 'contestant:finish',
  leadChange: 'race:leadChange',
  antiStuck: 'debug:antiStuck',
  raceEnd: 'race:end',
};

// What a close call escaped, after the racer's name.
export const DODGED = {
  lunge: 'DODGED THE LUNGE', lash: 'DODGED THE LASH', jaws: 'ESCAPED THE JAWS',
  wave: 'OUTRAN THE TIDAL WAVE', eruption: 'SURVIVED THE ERUPTION', surge: 'DODGED THE SURGE',
  blade: 'DODGED THE BLADE',
};

// What a parry slapped back, after the racer's name.
export const PARRIED = {
  lunge: 'PARRIED THE LUNGE', lash: 'PARRIED THE LASH', jaws: 'PARRIED THE JAWS',
  wave: 'PARRIED THE TIDAL WAVE', eruption: 'PARRIED THE ERUPTION', surge: 'PARRIED THE SURGE',
};

export function courseBounds(level) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of level.route) { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + c.w); y1 = Math.max(y1, c.y + c.h); }
  const m = 6;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
}

// Non-blocking title over the first seconds of the race (seconds since GO).
const HOOK = { fadeIn: 0.18, hold: 2.0, fadeOut: 0.4, total: 2.4 };
function hookAlpha(t) {
  if (t < HOOK.fadeIn) return t / HOOK.fadeIn;
  if (t < HOOK.hold) return 1;
  return Math.max(0, 1 - (t - HOOK.hold) / HOOK.fadeOut);
}

const INTRO = 1.0;
const COUNT_STEP = 0.3;
const COUNTDOWN = 4 * COUNT_STEP; // 3, 2, 1, GO  (~1.2 s)
const CARD = 1.8;
const SLOWMO = { factor: 0.25, seconds: 0.4 };

export class Game {
  constructor(canvas, bus) {
    this.canvas = canvas;
    this.bus = bus;
    this.renderer = new Renderer(canvas);
    this.camera = new Camera();
    this.particles = new Particles();
    this.view = { ...VIEW_DEFAULTS };
    this.presetId = 'medium';
    this.raceConfig = resolveRaceConfig('medium');
    this.seed = null;
    this.level = null;
    this.gen = null;
    this.sim = null;
    this.state = GameState.IDLE;
    this.mode = 'live';          // 'live' | 'replay'
    this.recording = false;
    this.paused = false;
    this.acc = 0;
    this.presT = 0;
    this.goT = 0;
    this.cardT = 0;
    this.slowmoLeft = 0;
    this.callouts = [];
    this.pulse = 0;
    this.clock = 0;
    this.completeSent = false;
    this.lastEvents = [];
    this.fps = 0;
    this.maxStepsPerFrame = 160;
    this.intensity = 0.12;       // 0..1 race tension, drives the score
    this.exporting = false;      // true while the video exporter drives update()/render itself
  }

  setState(s) {
    if (this.state === s) return;
    const prev = this.state;
    this.state = s;
    this.bus.emit('state:change', { state: s, prev, mode: this.mode, recording: this.recording });
  }

  get sessionState() {
    if (this.exporting) return 'RENDERING';
    if (this.recording) return GameState.RECORDING;
    if (this.mode === 'replay' && (this.state === GameState.RUNNING || this.state === GameState.COUNTDOWN)) return GameState.REPLAY;
    return this.state;
  }

  // ---------- level lifecycle ----------
  generate(seed, raceConfig = this.raceConfig, presetId = this.presetId) {
    const t0 = performance.now();
    const gen = generateLevel(seed, raceConfig, { forceTestRun: true });
    gen.ms = Math.round(performance.now() - t0);
    return this.loadGenerated(gen, presetId);
  }

  loadGenerated(gen, presetId = this.presetId) {
    if (!gen.level) throw new Error('Could not generate a valid course for seed ' + gen.seed);
    this.gen = gen;
    this.level = gen.level;
    this.seed = gen.level.seed;
    this.presetId = presetId;
    this.raceConfig = { ...gen.level.config };
    const result = gen.result || new Simulation(this.level).runToEnd();
    this.closeCalls = findCloseCalls(result, this.level);
    const full = planLastWords(result, this.raceConfig.raceMode, this.level, this.closeCalls);
    this.talkPlans = { full, last: full.map(lastOnly), off: [] };
    this.renderer.setLevel(this.level);
    this.camera.setWorld(this.level.width, this.level.height, courseBounds(this.level), this.level.config.mapLength !== 'standard');
    this.mode = 'live';
    this.resetRace();
    this.bus.emit('level:generated', { seed: this.seed, gen });
    return gen;
  }

  get moments() { return this.talkPlans?.[this.view.talk] ?? this.talkPlans?.full ?? []; }

  resetRace() {
    if (!this.level) return;
    this.sim = new Simulation(this.level);
    this.particles.reset(this.seed);
    this.renderer.resetTrails();
    this.acc = 0; this.presT = 0; this.goT = 0; this.cardT = 0; this.slowmoLeft = 0;
    this.intensity = 0.12;
    this.callouts = [];
    this.completeSent = false;
    this.paused = false;
    this.moment = this.shot = null;
    this.parryDir = null;
    this.nextClose = 0;
    this.parryPlayedTick = -1;
    this.finishUntil = 0;
    this.tickDt = DT;
    this.camera.shakeAmp = 0;
    this.camera.shakePhase = 0;
    this.camera.pip = null;
    this.camera.closeCam = this.view.closeCam;
    this.camera.update(this.sim, this.view.camera, 0, true);
    this.setState(GameState.GENERATED);
    this.bus.emit('race:reset', { seed: this.seed });
  }

  play() {
    if (!this.sim) return;
    if (this.paused) { this.paused = false; this.bus.emit('race:resume', {}); return; }
    if (this.state === GameState.GENERATED) {
      this.presT = 0;
      const skip = !this.view.intro && !this.view.countdown;
      if (skip) { this.goT = 0; this.setState(GameState.RUNNING); this.bus.emit('race:go', {}); }
      else this.setState(GameState.COUNTDOWN);
    } else if (this.state === GameState.FINISHED) {
      this.replay();
    }
  }

  pause() {
    if (this.state === GameState.RUNNING || this.state === GameState.COUNTDOWN) {
      this.paused = true;
      this.bus.emit('race:pause', {});
    }
  }

  restart(autoplay = true) {
    this.mode = 'live';
    this.resetRace();
    if (autoplay) this.play();
  }

  replay() {
    this.resetRace();
    this.mode = 'replay';
    this.play();
  }

  // ---------- per-frame update ----------
  update(realDt) {
    this.clock += realDt;
    const speed = this.recording ? 1 : this.view.speed;
    const dt = this.paused ? 0 : realDt * speed;
    this.pulse += dt;

    if (this.state === GameState.COUNTDOWN) {
      this.presT += dt;
      const introLen = this.view.intro ? INTRO : 0;
      const cdLen = this.view.countdown ? COUNTDOWN : 0;
      const prevStep = this._cdStep;
      if (this.presT >= introLen && this.view.countdown) {
        const step = Math.min(3, Math.floor((this.presT - introLen) / COUNT_STEP));
        if (step !== prevStep) { this._cdStep = step; this.bus.emit('race:countdown', { step, label: ['3', '2', '1', 'GO!'][step] }); }
      } else this._cdStep = -1;
      // The race starts the moment "GO!" appears.
      const goAt = introLen + (this.view.countdown ? cdLen - COUNT_STEP : 0);
      if (this.presT >= goAt) {
        this.goT = 0;
        this.setState(GameState.RUNNING);
        this.bus.emit('race:go', {});
      }
    } else if (this.state === GameState.RUNNING) {
      this.goT += dt;
      let scale = 1;
      if (this.slowmoLeft > 0) { scale = SLOWMO.factor; this.slowmoLeft -= dt; }
      this.acc += dt * scale;
      let steps = 0;
      while (this.acc >= this.tickDt && steps < this.maxStepsPerFrame) {
        this.acc -= this.tickDt;
        this.sim.step();
        steps++;
        const tick = this.sim.tick;
        // Latch the setting at the start, never cut into or out of a shot.
        if (this.moment && tick === this.moment.end) { this.moment = this.shot = null; this.parryDir = null; }
        if (!this.moment) {
          this.moment = this.moments.find((m) => m.start === tick);
          if (this.moment?.kind === 'parry') this.parryDir = this.resolveParryDir(this.moment);
        }
        if (this.sim.events.length) this.dispatch(this.sim.events);
        if (this.moment && this.moment.kind === 'parry' && tick === this.moment.tick) {
          this.parryDir = this.resolveParryDir(this.moment);
          this.triggerParry(this.moment);
        }
        this.closeCallsAt(tick);
        this.tickDt = this.moment ? tickSeconds(this.moment)[tick - this.moment.start] : tick < this.finishUntil ? DT / SLOWMO.factor : DT;
        if (this.sim.ended) break;
      }
      if (steps >= this.maxStepsPerFrame) this.acc = 0; // never spiral
      if (this.moment && dt) {
        const previous = this.shot;
        this.shot = shotAt(this.moment, this.sim.tick, this.acc);
        babble(this.bus, this.moment, previous, this.shot);
      }
      this.updateIntensity(dt);
      if (this.sim.ended) { this.cardT = 0; this.setState(GameState.FINISHED); }
    } else if (this.state === GameState.FINISHED) {
      this.cardT += dt;
      if (this.cardT >= CARD && !this.completeSent) {
        this.completeSent = true;
        this.bus.emit('presentation:complete', { seed: this.seed, result: this.sim.result() });
      }
    }

    const pdt = this.state === GameState.RUNNING && this.slowmoLeft > 0 ? dt * SLOWMO.factor : dt;
    this.particles.update(this.moment ? pdt * DT / this.tickDt : pdt);
    for (const c of this.callouts) c.age += dt;
    this.callouts = this.callouts.filter((c) => c.age < c.dur);
    this.camera.closeCam = this.view.closeCam;
    this.camera.shotSpot = this.moment;
    if (this.sim) this.camera.update(this.sim, this.view.camera, dt);
  }

  updateIntensity(dt) {
    this.intensity = smoothIntensity(this.intensity, this.sim, dt);
  }

  dispatch(events) {
    for (const e of events) {
      if (e.type === 'parry') {
        if (this.parryPlayedTick === e.tick) continue;
        this.parryPlayedTick = e.tick;
      }
      this.react(e);
      const name = EVENT_MAP[e.type];
      if (name) this.bus.emit(name, e);
    }
  }

  resolveParryDir(m) {
    const c = this.sim.contestants.find((r) => r.id === m.id);
    const ix = c ? c.x : m.x, iy = c ? c.y : m.y;
    const dz = this.sim.danger, f = this.sim.field;
    if (dz?.arrival?.size && f) {
      let bestD = 56, bx = 0, by = 0;
      const T = f.tile;
      for (const [idx, at] of dz.arrival) {
        if (dz.phase === 'strike' && at > dz.sweep + 0.3) continue;
        const wx = (idx % f.cols) * T + T * 0.5, wy = ((idx / f.cols) | 0) * T + T * 0.5;
        const d = Math.hypot(wx - ix, wy - iy);
        if (d > 2 && d < bestD) { bestD = d; bx = wx - ix; by = wy - iy; }
      }
      if (bestD < 56) return { dirX: bx / bestD, dirY: by / bestD };
    }
    return { dirX: m.dirX ?? 0, dirY: m.dirY ?? 1 };
  }

  triggerParry(m) {
    if (this.parryPlayedTick === m.tick) return;
    this.parryPlayedTick = m.tick;
    const c = this.sim.contestants.find((r) => r.id === m.id);
    const ix = c ? c.x : m.x, iy = c ? c.y : m.y;
    const dir = this.parryDir || m;
    const hx = ix + (dir.dirX || 0) * 10, hy = iy + (dir.dirY || 0) * 10;
    this.particles.burst(hx, hy, '#ffca54', 10, 125, 0.55, 3.2);
    this.particles.burst(hx, hy, '#9468d8', 8, 105, 0.5, 3.0);
    this.particles.burst(hx, hy, '#fffdf6', 6, 90, 0.4, 2.4);
    if (this.view.shake) this.camera.shake(4);
    this.bus.emit('danger:parry', { actor: m.id, attack: m.attack, tick: m.tick, x: hx, y: hy });
  }

  // A racer's closest brush with a strike, surge or blade it escaped (planned
  // from the result). The best one also gets its own slow-motion shot.
  closeCallsAt(tick) {
    const calls = this.closeCalls || [];
    while (this.nextClose < calls.length && calls[this.nextClose].tick <= tick) {
      const c = calls[this.nextClose++];
      if (c.tick !== tick) continue;
      const def = contestantById(c.id);
      this.particles.burst(c.x, c.y, '#ece8df', 5, 60, 0.35, 2);
      this.bus.emit('danger:closeCall', c);
      this.callout([[def.name, def.color], [' ' + DODGED[c.attack], '#ece8df']], 1.1);
    }
  }

  // parts: [[text, colour], ...] rendered on one line, name in its colour.
  callout(parts, dur = 1.0) {
    if (!this.view.textOverlays || this.moment) return;
    this.callouts.push({ parts, age: 0, dur });
    if (this.callouts.length > 2) this.callouts.shift();
  }

  // Visual reactions to gameplay events (never feed back into the simulation).
  // Deliberately small: sound carries most of the feedback.
  react(e) {
    const P = this.particles, cam = this.camera, shake = this.view.shake;
    const def = e.actor ? contestantById(e.actor) : null;
    const WHITE = '#ece8df';
    switch (e.type) {
      case 'barrierBreak': {
        const c = contestantById(e.color);
        P.burst(e.x, e.y, c.color, 6, 70, 0.4, 2.6);
        if (shake) cam.shake(1.5);
        break;
      }
      case 'barrierDamage':
        P.burst(e.x, e.y, '#76808e', 3, 50, 0.3, 2);
        break;
      case 'finalBreak':
        P.burst(e.x, e.y, '#8f99a7', 8, 80, 0.45, 2.8);
        if (shake) cam.shake(2.5);
        break;
      case 'weaponPickup':
        P.burst(e.x, e.y, '#e7eaee', 4, 50, 0.3, 2);
        this.callout([[def.name, def.color], [' GOT THE BLADE', WHITE]], 1.0);
        break;
      case 'kill': {
        const victim = contestantById(e.target);
        this.callout([[def.name, def.color], [' TOOK OUT ', WHITE], [victim.name, victim.color]], 1.0);
        break;
      }
      case 'eliminated':
        P.burst(e.x, e.y, def.color, 7, 80, 0.45, 2.8);
        if (shake) cam.shake(2);
        break;
      case 'parry':
        P.burst(e.x, e.y, '#ffca54', 10, 125, 0.55, 3.2);
        P.burst(e.x, e.y, '#9468d8', 8, 105, 0.5, 3.0);
        if (shake) cam.shake(4);
        break;
      case 'weaponBreak':
        P.burst(e.x, e.y, '#e7eaee', 5, 60, 0.35, 2);
        this.callout([['THE BLADE BROKE', WHITE]], 0.9);
        break;
      case 'finish':
        if (e.place === 1) {
          // In Survivors, don't let frame rounding at the finish move a later shot.
          const next = this.moments.find((m) => m.start > e.tick);
          if (!this.moment && next) {
            const end = e.tick + Math.round(SLOWMO.seconds * SLOWMO.factor / DT);
            if (end <= next.start) this.finishUntil = end;
          } else if (!this.moment) this.slowmoLeft = SLOWMO.seconds;
          P.burst(e.x, e.y, def.color, 8, 80, 0.5, 2.8);
        } else {
          P.burst(e.x, e.y, def.color, 4, 60, 0.4, 2.4);
        }
        break;
      default:
    }
  }

  // ---------- rendering ----------
  get alpha() {
    return this.state === GameState.RUNNING && (!this.paused || this.shot) ? Math.min(1, this.acc / this.tickDt) : 1;
  }

  // Use the same sub-tick positions as the drawn squares, even at 1/6 speed.
  subject(id) {
    const c = this.sim.contestants.find((r) => r.id === id);
    if (!c) return { x: this.moment?.x ?? 0, y: this.moment?.y ?? 0, alive: true, size: 12 };
    const a = c.alive ? this.alpha : 1;
    return { x: c.px + (c.x - c.px) * a, y: c.py + (c.y - c.py) * a, alive: c.alive, size: c.size };
  }

  shotCamera() {
    if (!this.shot) return this.camera;
    const m = this.moment;
    const { id, killer, reply } = m;
    const speaker = reply && this.shot.pan > 0 ? this.subject(reply.id) : null;
    let extras = null;
    if (m.kind === 'group' || (m.kind === 'near' && m.escapers?.length > 1) || m.escapers?.length) {
      const seen = new Set();
      extras = [];
      const add = (rid) => { if (rid && !seen.has(rid)) { seen.add(rid); extras.push(this.subject(rid)); } };
      if (m.victims) for (const v of m.victims) { add(v.id); if (v.killer) add(v.killer); }
      if (m.escapers) for (const e of m.escapers) add(e.id);
      if (!extras.length) add(id);
    }
    return this.camera.closeUp(this.subject(id), killer && this.subject(killer), m, this.shot.focus,
      speaker, this.shot.pan, extras);
  }

  presentation(camera = this.shotCamera()) {
    const pres = { intro: null, countdown: null, callouts: this.callouts, card: null };
    if (this.shot) {
      const m = this.moment;
      pres.callouts = [];
      if (m.kind === 'parry') {
        const c = this.subject(m.id), def = contestantById(m.id);
        const sc = camera.worldToScreen(c.x, c.y);
        const dir = this.parryDir || m;
        pres.parry = {
          id: m.id, name: def.name, color: def.color, light: def.light, dark: def.dark,
          attack: m.attack, label: PARRIED[m.attack] || 'PARRIED THE PURPLE',
          stamp: m.stamp || 'SLAP!', hit: this.shot.hit, stampDur: this.shot.stampDur,
          focus: this.shot.focus, worldX: c.x, worldY: c.y,
          dirX: dir.dirX ?? 0, dirY: dir.dirY ?? 1,
          x: sc.x, y: sc.y, size: c.size * camera.zoom, worldSize: c.size,
        };
      }
      if ((m.kind === 'near' || m.escapers?.length) && this.shot.miss > -0.05 && this.shot.miss < this.shot.stampDur) {
        const list = m.escapers?.length ? m.escapers : [{ id: m.id, attack: m.attack, tier: m.tier }];
        const lead = m.kind === 'near' ? { id: m.id, attack: m.attack, tier: m.tier } : list[0];
        const c = this.subject(lead.id), def = contestantById(lead.id);
        const targets = list.map((e) => {
          const ec = this.subject(e.id);
          return { id: e.id, tier: e.tier, ...camera.worldToScreen(ec.x, ec.y), size: ec.size * camera.zoom };
        });
        pres.closeCall = {
          name: def.name, color: def.color, label: DODGED[lead.attack] || 'ESCAPED', tier: lead.tier,
          age: this.shot.miss + 0.05, dur: this.shot.stampDur + 0.05,
          ...camera.worldToScreen(c.x, c.y), size: c.size * camera.zoom,
          targets, bracketsOnly: m.kind !== 'near',
        };
      }
      const rawBubbles = (this.shot.bubbles || [this.shot]).filter((b) => b && b.text && b.age >= 0 && b.age < b.dur);
      if (rawBubbles.length) {
        const list = rawBubbles.map((b) => {
          const c = this.subject(b.id);
          const { name, color, light, dark } = contestantById(b.id);
          return {
            kind: b.kind, id: b.id, name, color, light, dark, persona: personaById(b.id),
            text: b.text, shown: b.shown, age: b.age, dur: b.dur,
            ...camera.worldToScreen(c.x, c.y), size: c.size * camera.zoom, alive: c.alive,
          };
        });
        pres.lastWords = list[0];
        pres.lastWordsList = list;
        // Pass all framed subjects so multi-bubble layout avoids covering any racer.
        const subjIds = new Set(list.map((b) => b.id));
        if (m.victims) for (const v of m.victims) subjIds.add(v.id);
        if (m.escapers) for (const e of m.escapers) subjIds.add(e.id);
        pres.shotSubjects = [...subjIds].map((rid) => {
          const rc = this.subject(rid);
          return { id: rid, ...camera.worldToScreen(rc.x, rc.y), size: rc.size * camera.zoom, alive: rc.alive };
        });
      }
    }
    if (this.state === GameState.COUNTDOWN) {
      const introLen = this.view.intro ? INTRO : 0;
      if (this.presT < introLen) pres.intro = this.presT / INTRO;
      else if (this.view.countdown) {
        const t = this.presT - introLen;
        const step = Math.min(3, Math.floor(t / COUNT_STEP));
        pres.countdown = { label: ['3', '2', '1', 'GO!'][step], k: (t - step * COUNT_STEP) / COUNT_STEP };
      }
    } else if (this.state === GameState.RUNNING && this.view.countdown && this.goT < 0.45) {
      pres.countdown = { label: 'GO!', k: (this.goT + COUNT_STEP * 0) / 0.45 };
    }
    if (this.state === GameState.RUNNING && this.view.hook && this.goT < HOOK.total) pres.hook = { alpha: hookAlpha(this.goT), t: this.goT, title: this.view.hookTitle, sub: this.view.hookSub };
    if (this.state === GameState.FINISHED) {
      const r = this.sim;
      const w = r.winner ? r.contestants.find((c) => c.id === r.winner) : null;
      const lines = w ? [`TIME ${w.finishTime.toFixed(1)}s`, `KILLS ${w.kills}`] : [`TIME ${r.time.toFixed(1)}s`];
      pres.card = { t: this.cardT, winner: r.winner, stats: this.view.textOverlays ? { lines, seed: `SEED ${this.seed}`, cta: this.view.cta || '' } : null };
    }
    return pres;
  }

  debugInfo() {
    if (!this.sim) return null;
    const s = this.sim;
    return {
      fps: this.fps,
      state: this.sessionState,
      tick: s.tick,
      time: s.time.toFixed(2) + 's',
      seed: this.seed,
      attempts: this.gen ? this.gen.attempts : '-',
      score: this.gen && this.gen.score ? this.gen.score.score : '-',
      danger: (s.danger.progress * 100).toFixed(1) + '%  ' + s.danger.rate.toFixed(0) + 'px/s',
      leader: s.leader || '-',
      events: s.log.length,
      style: this.level.style,
    };
  }

  // Everything the renderer needs for the current moment. The video exporter draws
  // the same description onto its own canvas (with the creator guides stripped).
  frameArgs() {
    const camera = this.shotCamera();
    return {
      sim: this.sim,
      alpha: this.alpha,
      camera,
      view: this.view,
      particles: this.particles,
      pres: this.presentation(camera),
      pulse: this.pulse,
      clock: this.clock,
      updateTrails: !this.paused,
      debug: this.view.debug ? this.debugInfo() : null,
    };
  }

  render() {
    this.renderer.draw(this.frameArgs());
  }

  // Render an arbitrary moment of this race into a separate 1080x1920 canvas.
  renderMoment(canvas, moment, overlayText) {
    const r = new Renderer(canvas);
    r.setLevel(this.level);
    let sim;
    if (moment === 'current' && this.sim) sim = this.sim;
    else {
      sim = new Simulation(this.level);
      const endTick = this.gen && this.gen.result ? this.gen.result.endTick : null;
      const total = endTick || new Simulation(this.level).runToEnd().endTick;
      const target = moment === 'start' ? 0 : moment === 'middle' ? Math.round(total * 0.5) : Math.max(0, total - Math.round(0.35 / DT));
      while (sim.tick < target && !sim.ended) sim.step();
    }
    const cam = new Camera();
    cam.setWorld(this.level.width, this.level.height, courseBounds(this.level), this.level.config.mapLength !== 'standard');
    cam.closeCam = this.view.closeCam;
    cam.update(sim, this.view.camera, 0, true);
    r.draw({
      sim, alpha: 1, camera: cam, view: { ...this.view, safeArea: false, debug: false, trails: false },
      particles: null, pres: overlayText ? { coverText: overlayText } : null, pulse: 0, clock: 0,
    });
    return canvas;
  }
}
