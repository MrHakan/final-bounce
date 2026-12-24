// Orchestrates one "episode": level -> intro -> countdown -> race -> result card.
// Owns the presentation timeline (which is pure display) and forwards
// simulation events to the EventBus so audio/particles/UI stay decoupled.
import { DT, VIEW_DEFAULTS, contestantById, resolveRaceConfig } from '../config/presets.js';
import { Simulation } from './Simulation.js';
import { personaById } from '../config/personas.js';
import { planLastWords, lastOnly, tickSeconds, shotAt, babble, readTime, leaveTimeFor, MIN_TEXT_GAP } from './LastWords.js';
import { findCloseCalls } from './CloseCalls.js';
import { planTalks, talkAt } from './Talks.js';
import { SERIES, seriesCues, seriesLength, tableAt } from './SeriesTable.js';
import { generateLevel } from '../generation/LevelGenerator.js';
import { Renderer } from '../rendering/Renderer.js';
import { Camera, FRAME } from '../rendering/Camera.js';
import { Particles } from '../rendering/Particles.js';
import { planFireworks } from '../rendering/Fireworks.js';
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
  grab: 'danger:grab',
  rescue: 'danger:rescue',
  spitBounce: 'danger:spitBounce',
  spitHit: 'danger:spitHit',
  spitPop: 'danger:spitPop',
  parry: 'danger:parry',
  finishWakes: 'escape:wake',
  checkerBreaks: 'escape:checkerBreaks',
  passage: 'escape:passage',
  checkTell: 'danger:attackTell',
  check: 'danger:attack',
  tapeHit: 'escape:tapeHit',
  vanLeaves: 'escape:vanLeaves',
  finish: 'contestant:finish',
  leadChange: 'race:leadChange',
  antiStuck: 'debug:antiStuck',
  raceEnd: 'race:end',
};

// What a close call escaped, after the racer's name.
export const DODGED = {
  lunge: 'DODGED THE LUNGE', lash: 'DODGED THE LASH', jaws: 'ESCAPED THE JAWS',
  wave: 'OUTRAN THE TIDAL WAVE', eruption: 'SURVIVED THE ERUPTION', surge: 'DODGED THE SURGE',
  blade: 'DODGED THE BLADE', grab: 'DODGED THE GRAB',
};

// What a parry slapped back, after the racer's name.
export const PARRIED = {
  grab: 'PARRIED THE GRAB',
  lunge: 'PARRIED THE LUNGE', lash: 'PARRIED THE LASH', jaws: 'PARRIED THE JAWS',
  wave: 'PARRIED THE TIDAL WAVE', eruption: 'PARRIED THE ERUPTION', surge: 'PARRIED THE SURGE',
};

// `open`: with the hidden wing, once its wall is broken.
export function courseBounds(level, open = false) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of open && level.escape ? level.route.concat(level.escape.route) : level.route) { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + c.w); y1 = Math.max(y1, c.y + c.h); }
  const m = 6;
  if (open && level.escape) { x0 = Math.min(x0, level.escape.van.x - 24); x1 = Math.max(x1, level.escape.van.x + level.escape.van.w + 24); }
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
const CARD = 1.8, PARTY_CARD = 2.6; // result card; longer with fireworks behind it
const SLOWMO = { factor: 0.25, seconds: 0.4 };

// Finish shot (First wins): the result is known up front, so the camera is on the
// line before the racer is. It aims at where they cross, not at the bouncing racer.
const FINISH = {
  lead: Math.round(0.7 / DT),  // ticks before a crossing the camera leaves for the line
  hold: Math.round(0.45 / DT), // ... and stays after it when nobody follows soon
  stay: Math.round(1.8 / DT),  // a second place this soon after the first: wait at the line
  travel: 0.65,                // s of screen time to get there from the last close-up
  zoom: 2.4, minZoom: 1.7,
};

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
    this.ending = { result: [], champion: [], cues: [] };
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
    const result = this.result = gen.result || new Simulation(this.level).runToEnd();
    this.closeCalls = findCloseCalls(result, this.level);
    const full = planLastWords(result, this.raceConfig.raceMode, this.level, this.closeCalls);
    this.finishes = this.raceConfig.raceMode === 'first' ? result.log.filter((e) => e.type === 'finish').slice(0, 2) : [];
    const win = this.finishes[0];
    const plan = (moments) => (win ? leaveTimeFor(moments, win.tick, FINISH.travel) : moments);
    this.talkPlans = { full: plan(full), last: plan(full.map(lastOnly)), off: [] };
    this.renderer.setLevel(this.level);
    this.camera.setWorld(this.level.width, this.level.height, courseBounds(this.level), this.level.config.mapLength !== 'standard');
    this.mode = 'live';
    this.resetRace();
    this.bus.emit('level:generated', { seed: this.seed, gen });
    return gen;
  }

  get moments() { return this.talkPlans?.[this.view.talk] ?? this.talkPlans?.full ?? []; }

  // The talk box line at the current race time, or null.
  get talkLine() {
    if (!this.talks?.length || this.view.talk !== 'full' || this.state !== GameState.RUNNING || this.moment || this.sim.ended) return null;
    return talkAt(this.talks, this.sim.tick * DT + Math.min(this.acc, DT));
  }

  resetRace() {
    if (!this.level) return;
    this.talks = planTalks(this.result, this.talkPlans.full, { finish: this.finishes[0], memory: this.view.memory });
    this.talking = null;
    this.sim = new Simulation(this.level);
    this.particles.reset(this.seed);
    this.renderer.resetTrails();
    this.acc = 0; this.presT = 0; this.goT = 0; this.cardT = 0; this.slowmoLeft = 0;
    this.intensity = 0.12;
    this.callouts = [];
    this.calloutQueue = [];
    this.attackBanner = null;
    this.seenAttackStart = -1;
    this.lastTextStartT = -99;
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
    this.camera.bounds = courseBounds(this.level);
    this.camera.pip = null;
    this.camera.resetShot();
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
          if (this.moment) {
            this.callouts = [];
            this.calloutQueue = [];
            this.attackBanner = null;
            if (this.moment.kind === 'parry') this.parryDir = this.resolveParryDir(this.moment);
          }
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
        // Track text start times inside moments so post-moment HUD texts never stack.
        const nowActive = (this.shot.bubbles || []).some((b) => b && b.text && b.age >= 0 && b.age < b.dur);
        const prevActive = (previous?.bubbles || []).some((b) => b && b.text && b.age >= 0 && b.age < b.dur);
        if (nowActive && !prevActive) this.lastTextStartT = this.goT;
      }
      const line = this.talkLine;
      if (line && dt) {
        babble(this.bus, null, this.talking, line);
        this.lastTextStartT = this.goT;
      }
      this.talking = line;
      this.updateIntensity(dt);
      if (this.sim.ended) { this.cardT = 0; this.planEnding(); this.setState(GameState.FINISHED); }
    } else if (this.state === GameState.FINISHED) {
      const before = this.cardT;
      this.cardT += dt;
      for (const [at, cue] of this.ending.cues) if (before < at && this.cardT >= at) this.bus.emit(cue, {});
      if (this.cardT >= this.endingLength() && !this.completeSent) {
        this.completeSent = true;
        this.bus.emit('presentation:complete', { seed: this.seed, result: this.sim.result() });
      }
    }

    const pdt = this.state === GameState.RUNNING && this.slowmoLeft > 0 ? dt * SLOWMO.factor : dt;
    this.particles.update(this.moment ? pdt * DT / this.tickDt : pdt);
    this.updateTexts(dt);
    this.camera.closeCam = this.view.closeCam;
    const target = this.shotTarget() || this.finishTarget();
    this.camera.shotSpot = target ? { x: target.cx, y: target.cy } : this.moment;
    if (this.sim) {
      this.camera.update(this.sim, this.view.camera, dt);
      this.camera.updateShot(target, dt);
    }
  }

  // True if a planned moment starts within `seconds` of simulation time.
  momentSoon(seconds) {
    if (!this.sim || !this.moments.length) return false;
    const lim = this.sim.tick + Math.round(seconds / DT);
    return this.moments.some((m) => m.start >= this.sim.tick && m.start <= lim);
  }

  // Coordinate non-moment HUD texts (attack subtitle + one-line callouts) so at
  // most one starts at a time, none overlap, and every shown text lasts >= readTime.
  updateTexts(dt) {
    if (dt <= 0) return;
    if (this.state === GameState.RUNNING && this.view.hook && this.goT <= dt * 1.5 && this.lastTextStartT < 0) {
      this.lastTextStartT = 0;
    }
    for (const c of this.callouts) c.age += dt;
    this.callouts = this.callouts.filter((c) => c.age < c.dur);
    // A callout waits for the talk box to finish its line.
    if (!this.talking) for (const q of this.calloutQueue) q.wait += dt;
    this.calloutQueue = this.calloutQueue.filter((q) => q.wait < 2.2);

    const dz = this.sim?.danger;
    const checker = this.sim?.escape?.checker;
    const atk = checker?.spec ? checker : dz, who = atk === dz ? 'PURPLE' : 'FINISH';
    const atkActive = !!(atk && !this.sim.ended && atk.spec && (atk.phase === 'tell' || atk.phase === 'surge' || atk.phase === 'strike'));
    if (this.attackBanner) {
      this.attackBanner.age += dt;
      const sameAttack = atkActive && atk.start === this.attackBanner.start;
      if (this.moment || this.talkLine || this.sim?.ended || (this.attackBanner.age >= this.attackBanner.dur && !sameAttack)) {
        this.attackBanner = null;
      }
    }

    if (this.state !== GameState.RUNNING || this.moment || this.sim?.ended || !this.view.textOverlays) {
      return;
    }

    const hookUp = !!(this.view.hook && this.goT < HOOK.total);
    const screenFree = !hookUp && !this.talking && !this.callouts.length && !this.attackBanner;
    const gapOk = this.goT - this.lastTextStartT >= MIN_TEXT_GAP;

    // 1. Callouts (queued blade/kill/close-call lines when clear of moments and hook).
    if (screenFree && gapOk && this.calloutQueue.length) {
      if (!this.momentSoon(1.35)) {
        this.calloutQueue.sort((a, b) => b.priority - a.priority || a.wait - b.wait);
        const next = this.calloutQueue.shift();
        this.callouts = [{ parts: next.parts, age: 0, dur: next.dur }];
        this.lastTextStartT = this.goT;
        return;
      }
      this.calloutQueue = [];
    }

    // 2. HUD attack subtitle (only when screen is completely free and no moment is imminent).
    if (atkActive && atk.start !== this.seenAttackStart) {
      if (this.momentSoon(1.5)) {
        this.seenAttackStart = atk.start;
      } else if (screenFree && gapOk) {
        const text = `${who}: ${atk.spec.name} ${atk.spec.tier}`;
        this.attackBanner = {
          who, start: atk.start, name: atk.spec.name, tier: atk.spec.tier,
          age: 0, dur: Math.max(1.25, readTime(text)),
        };
        this.seenAttackStart = atk.start;
        this.lastTextStartT = this.goT;
      }
    }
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
  // from the result). In Talk off, show one-line callouts; in Talk on, kept
  // close calls get their own zoom-in shot and stamp.
  closeCallsAt(tick) {
    const calls = this.closeCalls || [];
    while (this.nextClose < calls.length && calls[this.nextClose].tick <= tick) {
      const c = calls[this.nextClose++];
      if (c.tick !== tick) continue;
      const def = contestantById(c.id);
      this.particles.burst(c.x, c.y, '#ece8df', 5, 60, 0.35, 2);
      this.bus.emit('danger:closeCall', c);
      if (this.view.talk === 'off') {
        this.callout([[def.name, def.color], [' ' + (DODGED[c.attack] || 'ESCAPED'), '#ece8df']], 1.25, 2);
      }
    }
  }

  // parts: [[text, colour], ...] rendered on one line, name in its colour.
  // Queued so at most one non-moment text appears at a time and lasts >= readTime.
  callout(parts, dur = 1.25, priority = 1) {
    if (!this.view.textOverlays || this.moment) return;
    if (this.momentSoon(1.35)) return;
    const text = parts.map((p) => p[0]).join('');
    const fullDur = Math.max(dur, readTime(text) + 0.05);
    const hookUp = !!(this.view.hook && this.goT < HOOK.total);
    if (!hookUp && !this.talking && !this.callouts.length && !this.attackBanner && this.goT - this.lastTextStartT >= MIN_TEXT_GAP) {
      this.callouts = [{ parts, age: 0, dur: fullDur }];
      this.lastTextStartT = this.goT;
    } else {
      this.calloutQueue.push({ parts, dur: fullDur, priority, wait: 0 });
      if (this.calloutQueue.length > 2) {
        this.calloutQueue.sort((a, b) => b.priority - a.priority || a.wait - b.wait);
        this.calloutQueue.length = 2;
      }
    }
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
        this.callout([[def.name, def.color], [' GOT THE BLADE', WHITE]], 1.25, 2);
        break;
      case 'kill': {
        const victim = contestantById(e.target);
        this.callout([[def.name, def.color], [' TOOK OUT ', WHITE], [victim.name, victim.color]], 1.25, 3);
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
      case 'grab':
        P.burst(e.x, e.y, '#9468d8', 6, 70, 0.4, 2.6);
        break;
      case 'rescue':
        P.burst(e.x, e.y, def.color, 6, 90, 0.45, 2.6);
        P.burst(e.x, e.y, '#9468d8', 8, 100, 0.45, 2.8);
        if (shake) cam.shake(2.5);
        break;
      case 'spitBounce':
        P.burst(e.x, e.y, '#9468d8', 3, 50, 0.3, 2);
        break;
      case 'spitHit':
        P.burst(e.x, e.y, '#9468d8', 8, 95, 0.45, 2.8);
        if (shake) cam.shake(2);
        break;
      case 'finishWakes':
        if (shake) cam.shake(3);
        break;
      case 'checkerBreaks':
        P.burst(e.x, e.y, '#8f99a7', 10, 110, 0.5, 3);
        P.burst(e.x, e.y, '#f1f1ee', 6, 90, 0.45, 2.6);
        if (shake) cam.shake(4);
        break;
      case 'passage':
        this.camera.bounds = courseBounds(this.level, true);
        P.burst(e.x, e.y, '#ece8df', 14, 130, 0.6, 3.4);
        if (shake) cam.shake(5);
        break;
      case 'check':
        if (e.attack === 'checkmate' && shake) cam.shake(3);
        break;
      case 'tapeHit':
        P.burst(e.x, e.y, '#f1f1ee', 8, 90, 0.5, 2.6);
        if (shake) cam.shake(2);
        break;
      case 'weaponBreak':
        P.burst(e.x, e.y, '#e7eaee', 5, 60, 0.35, 2);
        this.callout([['THE BLADE BROKE', WHITE]], 1.25, 1);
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

  // Speaker-centred target for the moment camera spring.
  // While bubble(s) are up: exact centroid of living active speakers (or dead
  // speakers if none are alive), zoomed out only as far as needed to fit them
  // and their bubbles. Before the first line: frames the action/first speaker.
  // After the last bubble closes: returns null so the spring glides back.
  shotTarget() {
    if (!this.moment || !this.shot) return null;
    const m = this.moment;
    const s = this.shot;
    if (m.kind === 'scene') return { cx: m.x, cy: m.y, zoom: m.zoom, key: 'scene:' + m.scene };
    const active = (s.bubbles || []).filter((b) => b && b.text && b.age >= 0 && b.age < b.dur);
    if (active.length) {
      const seen = new Set();
      const all = [];
      for (const b of active) {
        if (seen.has(b.id)) continue;
        seen.add(b.id);
        all.push({ id: b.id, ...this.subject(b.id) });
      }
      const living = all.filter((r) => r.alive);
      const speakers = living.length ? living : all;
      let cx = 0, cy = 0;
      for (const r of speakers) { cx += r.x; cy += r.y; }
      cx /= speakers.length; cy /= speakers.length;
      let zoom;
      if (speakers.length === 1) {
        zoom = m.kind === 'parry' ? 4.6 : m.kind === 'near' ? 2.6 : m.kind === 'rescue' ? m.zoom : m.kind === 'group' ? Math.min(3.4, m.zoom || 3.35) : 3.8;
      } else {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const r of speakers) {
          x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x);
          y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y);
        }
        const spanX = (x1 - x0) + 12;
        const spanY = (y1 - y0) + 12;
        const zx = (FRAME.w - 140) / Math.max(24, spanX);
        const zy = (FRAME.h - (speakers.length >= 3 ? 280 : 220)) / Math.max(24, spanY);
        const maxZ = m.kind === 'near' ? 2.6 : Math.min(3.35, m.zoom || 3.35);
        zoom = Math.max(1.35, Math.min(maxZ, zx, zy));
      }
      const key = 'spk:' + speakers.map((r) => r.id).sort().join(',');
      return { cx, cy, zoom, key };
    }
    // Exit ramp: after the last bubble closes, return null to glide back smoothly.
    const lastClose = s.lastClose ?? (m.clock ? m.clock.duration - m.clock.elapsed[m.clock.ramp] : 0);
    if (s.t >= lastClose) return null;
    // Brief gap between victim's last words closing and reply opening: start gliding to replier.
    if (m.kind === 'death' && m.reply && s.t >= (m.clock?.close ?? 0)) {
      const r = this.subject(m.reply.id);
      return { cx: r.x, cy: r.y, zoom: 3.8, key: 'spk:' + m.reply.id };
    }
    // Pre-speech action framing (smooth hand-over to the first speaker).
    if (m.kind === 'parry') {
      const c = this.subject(m.id);
      const dir = this.parryDir || m;
      return { cx: c.x + (dir.dirX || 0) * 6, cy: c.y + (dir.dirY || 0) * 6, zoom: 4.6, key: 'pre:parry' };
    }
    if (m.kind === 'near' || m.kind === 'rescue') {
      const c = this.subject(m.id);
      return { cx: c.x, cy: c.y, zoom: m.kind === 'near' ? 2.6 : m.zoom, key: 'spk:' + m.id };
    }
    if (m.kind === 'group') {
      const v0 = this.subject(m.victims[0].id);
      return { cx: v0.x, cy: v0.y, zoom: Math.min(3.5, m.zoom || 3.35), key: 'spk:' + m.victims[0].id };
    }
    const c = this.subject(m.id);
    return { cx: c.x, cy: c.y, zoom: 3.8, key: 'spk:' + m.id };
  }

  // Camera target for first and second place crossing the line; null when the
  // follow camera should run the shot. A racer still speaking goes first.
  finishTarget() {
    const [win, second] = this.finishes || [];
    if (!win || !this.sim || !this.camera.mode.startsWith('follow') || this.camera.mode === 'follow-wide') return null;
    if (this.sim.escape?.leaveTick) { // wave goodbye
      const { van } = this.level.escape, zoom = 2.1;
      const [cx, cy] = this.camera.clampCentre(van.x + van.w / 2, van.y + van.h / 2, zoom);
      return { cx, cy, zoom, glide: true, key: 'van' };
    }
    const tick = this.sim.tick;
    if (tick < win.tick - FINISH.lead) return null;
    let at = [win];
    if (second) {
      const both = Math.min(FRAME.w * 0.6 / Math.max(1, Math.abs(win.x - second.x)), FRAME.h * 0.5 / Math.max(1, Math.abs(win.y - second.y)));
      const soon = second.tick - win.tick <= FINISH.stay;
      if (soon && both >= FINISH.minZoom) at = [win, second];
      else if (tick >= (soon ? win.tick + FINISH.hold : second.tick - FINISH.lead)) at = [second];
      else if (tick > win.tick + FINISH.hold) return null;
      if (at.length > 1) at.zoom = Math.min(FINISH.zoom, both);
    } else if (tick > win.tick + FINISH.hold) return null;
    if (this.level.escape && this.sim.escape?.breachTick) { // the van belongs in the picture of whoever gets in
      const { van } = this.level.escape;
      const [cx, cy] = this.camera.clampCentre((at[0].x + van.x + van.w / 2) / 2, at[0].y - 30, 2.1);
      return { cx, cy, zoom: 2.1, glide: true, key: 'finish:van' };
    }
    const zoom = at.zoom ?? FINISH.zoom;
    const [cx, cy] = this.camera.clampCentre(at.reduce((s, e) => s + e.x, 0) / at.length, at.reduce((s, e) => s + e.y, 0) / at.length, zoom);
    return { cx, cy, zoom, glide: true, key: 'finish:' + at.map((e) => e.actor).join(',') };
  }

  cardLength() {
    return this.view.party ? PARTY_CARD : this.view.table ? SERIES.card : CARD;
  }

  // Seconds from the end of the race to the end of the video.
  endingLength() {
    return this.cardLength() + (this.view.table ? seriesLength(this.view.table) : 0);
  }

  // Fireworks (parties: behind the result; always: around a champion) and what is heard when.
  planEnding() {
    const { table, party } = this.view, card = this.cardLength(), crowned = card + SERIES.table;
    const result = party ? planFireworks(this.seed, card) : [];
    const champion = table?.champion ? planFireworks(this.seed + '/champion', SERIES.champion) : [];
    this.ending = { result, champion, cues: [
      ...result.map((b) => [b.at, 'party:burst']), ...champion.map((b) => [crowned + b.at, 'party:burst']),
      ...(table ? seriesCues(table).map(([at, cue]) => [card + at, cue]) : []),
    ] };
  }

  shotCamera() {
    return this.camera.shotView();
  }

  presentation(camera = this.shotCamera()) {
    const pres = {
      intro: null, countdown: null, callouts: this.callouts, card: null,
      attackBanner: this.attackBanner ? { who: this.attackBanner.who, name: this.attackBanner.name, tier: this.attackBanner.tier } : null,
    };
    const look = (id) => (id ? { ...contestantById(id), persona: personaById(id), crown: this.view.champion === id, hat: this.view.party } : null);
    const line = this.talkLine;
    if (line) {
      pres.talk = { ...line, speaker: look(line.id), listener: line.solo ? null : look(line.other) };
    }
    if (this.shot) {
      const m = this.moment;
      pres.callouts = [];
      pres.attackBanner = null;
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
      if (m.kind === 'scene') pres.scene = { title: m.stamp, age: this.shot.hit, dur: this.shot.stampDur };
      if (m.kind === 'rescue' && this.shot.miss >= 0 && this.shot.miss < this.shot.stampDur) {
        const c = this.subject(m.id), def = contestantById(m.id), hero = contestantById(m.by);
        const at = { ...camera.worldToScreen(c.x, c.y), size: c.size * camera.zoom };
        pres.closeCall = {
          id: m.id, name: def.name, color: def.color, tier: 'uncommon', stamp: 'SAVED!',
          parts: [[hero.name, hero.color], [' PULLED ', '#ece8df'], [def.name, def.color], [' FREE', '#ece8df']],
          age: this.shot.miss, dur: this.shot.stampDur, ...at, targets: [{ id: m.id, tier: 'uncommon', ...at }], bracketsOnly: false,
        };
      }
      if (m.kind === 'near' && this.shot.miss >= 0 && this.shot.miss < this.shot.stampDur) {
        const c = this.subject(m.id), def = contestantById(m.id);
        const sc = camera.worldToScreen(c.x, c.y);
        const sz = c.size * camera.zoom;
        pres.closeCall = {
          id: m.id, name: def.name, color: def.color, label: DODGED[m.attack] || 'ESCAPED', tier: m.tier,
          age: this.shot.miss, dur: this.shot.stampDur,
          x: sc.x, y: sc.y, size: sz,
          targets: [{ id: m.id, tier: m.tier, x: sc.x, y: sc.y, size: sz }],
          bracketsOnly: false,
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
    if (this.state === GameState.RUNNING && !this.moment && this.view.hook && this.goT < HOOK.total) {
      pres.hook = { alpha: hookAlpha(this.goT), t: this.goT, title: this.view.hookTitle, sub: this.view.hookSub };
    }
    if (this.state === GameState.FINISHED) {
      const r = this.sim;
      const w = r.winner ? r.contestants.find((c) => c.id === r.winner) : null;
      const lines = w ? [`TIME ${w.finishTime.toFixed(1)}s`, `KILLS ${w.kills}`] : [`TIME ${r.time.toFixed(1)}s`];
      const first = this.raceConfig.raceMode === 'first';
      pres.card = { t: this.cardT, winner: r.winner, second: first ? r.finishOrder[1] || null : null,
        third: first && this.raceConfig.decideThird ? r.finishOrder[2] || null : null, stats: this.view.textOverlays ? { lines, seed: `SEED ${this.seed}`, cta: this.view.table ? '' : this.view.cta || '' } : null };
      pres.card.fireworks = this.ending.result;
      const { table } = this.view, t = this.cardT - this.cardLength();
      if (table && t >= 0) {
        const { champion, cta } = table, since = t - SERIES.table;
        pres.card.series = champion && since >= 0
          ? { t: since, cta, fireworks: this.ending.champion, champion: { ...look(champion.id), title: champion.title, line: champion.line } }
          : { t, cta: champion ? '' : cta, title: table.title, rows: tableAt(table, t).map((r) => ({ ...look(r.id), ...r })) };
      }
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
    cam.setWorld(this.level.width, this.level.height, courseBounds(this.level, !!sim.escape?.breachTick), this.level.config.mapLength !== 'standard');
    cam.closeCam = this.view.closeCam;
    cam.update(sim, this.view.camera, 0, true);
    r.draw({
      sim, alpha: 1, camera: cam, view: { ...this.view, safeArea: false, debug: false, trails: false },
      particles: null, pres: overlayText ? { coverText: overlayText } : null, pulse: 0, clock: 0,
    });
    return canvas;
  }
}
