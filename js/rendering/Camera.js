// World -> screen mapping (presentation only; never touches the simulation).
//
//  static        : the whole course, top-aligned under the HUD strip.
//  follow-pack   : a close camera (1.7x-2.4x) on the main group of racers,
//                  zooming out a little when the group spreads. A racer that
//                  breaks away from the group gets its own circular inset
//                  camera in the lower-right corner (see `pip`).
//  follow-leader : the close camera on the leading racer.
// Shake is a small, decaying offset in logical pixels.
//
// The follow cameras move like an operator, not a tracker: they stay with one
// group until another is clearly the better story, racers fade in and out of
// the framing instead of snapping, the frame leads the group along its travel,
// and pan and zoom are critically damped springs (no velocity jumps).
import { VIEW_W, VIEW_H } from '../config/presets.js';

// Screen area (logical px) the course is fitted into: below the HUD band,
// above the caption zone, with side gutters.
export const FRAME = { x: 22, y: 118, w: VIEW_W - 22 - 40, h: VIEW_H - 118 - 132, maxZoom: 1.3 };

// Circular inset camera (screen space, logical px).
export const PIP = { x: VIEW_W - 96, y: VIEW_H - 236, r: 68, zoom: 2.2 };

const FOLLOW_ZOOM = 2.4;   // close follow camera
const FOLLOW_MIN = 1.7;    // never back off further than this; stragglers go to the inset
const GROUP_DIST = 130;   // racers closer than this (world px, chained) form a group

// Follow-camera feel. Exported so probes can tune it; the game never changes it.
export const FOLLOW = {
  keepDist: 190,    // a racer leaves the followed group only beyond this (world px)
  switchHold: 1.5,  // s another group must stay the better story before the camera goes there
  leaderHold: 0.8,  // s a new leader must stay ahead before follow-leader switches
  fade: 0.45,       // s for a racer to fade into or out of the framing
  linger: 0.9,      // s a racer that just died or finished fades out of the framing
  pan: 3.2,         // rad/s, critically damped pan (settles in about 1.5 s)
  zoom: 1.6,        // rad/s, critically damped zoom, in log space
  zoomIn: 1.08,     // zoom in only when the group allows 8% more; zoom out at once
  ahead: 0.12,      // share of the frame the camera looks ahead along the course
  travel: 0.8,      // s smoothing of the course direction (eases round corners)
  deadX: 0.08,      // share of the frame the aim may drift sideways before the camera answers
  deadY: 0.06,      // ... and along the frame's height
  edgeDead: 0.5,    // half that while the frame is held back by a course edge
  catchUp: 0.25,    // past this share of the frame behind, the pan stiffens to catch up
  maxPan: 640,      // screen px/s: even a catch-up or a switch never pans faster
  shotHoldX: 0.1,   // close-up shots hold still while the action stays this near the spot
  shotHoldY: 0.06,
  shotRoamX: 0.16,  // a close-up zooms in about the spot where it already is on screen,
  shotRoamY: 0.12,  // within this share of the frame from the usual spot, instead of panning across
  shotPad: 48,      // screen px kept between the racer (or killer) and the frame edge
  // The story: a group's pull is its size plus the danger it is in.
  dangerFar: 110,   // the purple this close behind a racer (world px) starts to pull the camera
  dangerNear: 30,   // ... and pulls fully this close
  dangerPull: 1.8,  // a racer in full danger counts as 1.8 more racers (x1.4 pressed against it)
  attackPull: 3,    // the target of a purple attack counts as 3 more
  dangerFall: 0.9,  // s for the pull to fade once the danger has passed
  finishPull: 1,    // a group about to finish counts as 1 more ...
  winPull: 1.5,     // ... or this many when the first finish wins the race
  finishNear: 160,  // world px before the finish where that pull starts (full at 60 px)
  attackHold: 0.15, // s an attacked group must lead before the camera goes there
  crushHold: 0.4,   // s for a group with a racer pressed against the purple
  bladeFar: 120,    // the blade holder this close to a racer (world px) starts to pull
  bladeNear: 40,
  storyMargin: 0.25, // a group must be this much the better story before the switch timer runs
  // Framing a racer in danger: show the purple behind it, keep it off the edges.
  threatShow: 50,   // world px of purple shown behind the racer
  lookBack: 0.75,   // full danger cuts the look-ahead to a quarter, leaving room behind
  hotMargin: 0.1,   // share of the frame kept between the racer in danger and the edge
  // Inset
  pipHold: 1.2,     // s a racer must lead off screen before the inset changes to it
  cutHold: 0.6,     // s a member of the followed group must be out of shot to get the inset
};

// Critically damped spring step (Game Programming Gems 4), stable for any dt.
// Returns [position, velocity].
function spring(cur, target, vel, omega, dt) {
  const x = omega * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target, temp = (vel + omega * change) * dt;
  return [target + (change + temp) * e, (vel - omega * temp) * e];
}

// Distance past a dead band of half-width `band` (0 inside it).
const beyond = (d, band) => (d > band ? d - band : d < -band ? d + band : 0);

// Asymmetric composition: a course that uses less than ~80% of the frame
// width hugs the left edge and leaves negative space on the right (where
// Instagram's buttons live). Wide courses are centred.
function frameLeft(drawnW) {
  return drawnW < FRAME.w * 0.8 ? FRAME.x : FRAME.x + (FRAME.w - drawnW) / 2;
}

// Single-linkage clustering of racers by distance. `link(a, b)` is the
// distance under which two racers chain (wider inside the followed group).
function groups(list, link = () => GROUP_DIST) {
  const out = [];
  const seen = new Set();
  for (const c of list) {
    if (seen.has(c)) continue;
    const g = [c]; seen.add(c);
    for (let k = 0; k < g.length; k++) {
      for (const o of list) {
        if (seen.has(o)) continue;
        if (Math.hypot(o.x - g[k].x, o.y - g[k].y) < link(g[k], o)) { g.push(o); seen.add(o); }
      }
    }
    out.push(g);
  }
  return out;
}

const front = (g) => Math.max(...g.map((c) => c.progress));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// How much danger a racer is in right now: 0..1 as the purple closes in,
// up to CRUSHING while it is pressed against it, ATTACKED while it is the
// target of a purple attack (Hunter tell/strike, Alive surge). A racer the
// blade holder is closing on counts too.
const CRUSHING = 1.4, ATTACKED = 2;
function threat(sim, c) {
  if (!c.active) return 0;
  let d = 0;
  const dz = sim.danger;
  if (dz && dz.dist > 0) {
    const attacking = dz.phase === 'tell' || dz.phase === 'strike' || dz.phase === 'surge';
    if (attacking && (sim.hunter ? dz.event?.targets?.includes(c.id) : dz.target === c)) return ATTACKED;
    d = clamp01((FOLLOW.dangerFar - c.dangerGap) / (FOLLOW.dangerFar - FOLLOW.dangerNear)) +
      (CRUSHING - 1) * clamp01((FOLLOW.dangerNear - c.dangerGap) / (FOLLOW.dangerNear - c.r));
  }
  const w = sim.weapon;
  if (w && w.state === 'held' && w.holder !== c.id) {
    const h = sim.contestants.find((r) => r.id === w.holder);
    if (h && h.active) d = Math.max(d, clamp01((FOLLOW.bladeFar - Math.hypot(h.x - c.x, h.y - c.y)) / (FOLLOW.bladeFar - FOLLOW.bladeNear)));
  }
  return d;
}

export class Camera {
  constructor() {
    this.x = 0; this.y = 0; this.zoom = 1;
    this.mode = 'static';
    this.shakeAmp = 0; this.shakeX = 0; this.shakeY = 0;
    this.shakePhase = 0;
    this.worldW = VIEW_W; this.worldH = VIEW_H;
    this.pip = null; // { id, x, y, alpha }
    this.closeCam = true;
    this.follow = null;
  }

  // bounds: bounding box of the course.
  // longCourse: long-mode courses always get the close follow camera on auto.
  setWorld(w, h, bounds = null, longCourse = false) {
    this.worldW = w; this.worldH = h;
    this.longCourse = longCourse;
    this.bounds = bounds || { x: 0, y: 0, w, h };
    this.pip = null;
    this.follow = null;
    this._init = false;
  }

  // Auto: close follow camera when `closeCam` is on (any map). With it off,
  // courses that fit are shown whole and long courses get a wide follow.
  resolveMode(pref) {
    if (pref !== 'auto') return pref;
    if (this.closeCam) return 'follow-pack';
    if (this.longCourse || Math.min(FRAME.w / this.bounds.w, FRAME.h / this.bounds.h) < 0.9) return 'follow-wide';
    return 'static';
  }

  fitZoomX() { return Math.min(FRAME.maxZoom, FRAME.w / this.bounds.w); }

  fitStatic() {
    const b = this.bounds;
    const z = Math.min(FRAME.maxZoom, FRAME.w / b.w, FRAME.h / b.h);
    this.zoom = z;
    this.x = b.x - frameLeft(b.w * z) / z;
    this.y = b.y - FRAME.y / z; // top-aligned under the HUD strip
  }

  // Main subject. follow-leader: the leading racer, once it has led for a
  // moment. follow-pack: the biggest group (ties -> the one in front), but the
  // camera keeps its group until another has been the better story for
  // FOLLOW.switchHold, and a member drifts out only past FOLLOW.keepDist.
  subject(sim, mode, dt = 0, snap = false) {
    const f = this.follow;
    let pool = sim.contestants.filter((c) => c.alive && !c.finished);
    if (!pool.length) pool = sim.contestants.filter((c) => c.alive);
    if (!pool.length) return null;
    const hold = (candidate, seconds) => {
      if (f.pending !== candidate) { f.pending = candidate; f.pendingT = 0; }
      f.pendingT += dt;
      return f.pendingT >= seconds;
    };
    if (mode === 'follow-leader') {
      const best = pool.reduce((a, c) => (c.progress > a.progress ? c : a));
      let cur = pool.find((c) => c.id === f.anchor);
      if (!cur || snap) cur = best;
      else if (best !== cur && hold(best.id, FOLLOW.leaderHold)) cur = best;
      else if (best === cur) f.pending = null;
      f.anchor = cur.id;
      return { members: [cur], others: pool.filter((c) => c !== cur) };
    }
    // Danger pulls at once and lets go slowly, so one bounce off the purple
    // doesn't send the camera back and forth.
    const fall = snap ? 1 : 1 - Math.exp(-dt / FOLLOW.dangerFall);
    for (const c of pool) {
      const now = threat(sim, c), was = f.danger.get(c.id) || 0;
      f.danger.set(c.id, now >= was ? now : was + (now - was) * fall);
    }
    const wins = sim.params?.raceMode === 'first' ? FOLLOW.winPull : FOLLOW.finishPull;
    const len = sim.field?.totalLength || 1000;
    const finishing = (g) => clamp01((FOLLOW.finishNear - (1 - front(g)) * len) / (FOLLOW.finishNear - 60));
    const story = (g) => {
      let pull = 0;
      for (const c of g) {
        const d = f.danger.get(c.id) || 0;
        pull = Math.max(pull, d >= ATTACKED ? FOLLOW.attackPull : FOLLOW.dangerPull * d);
      }
      return g.length + pull + wins * finishing(g);
    };
    const peak = (g) => Math.max(...g.map((c) => f.danger.get(c.id) || 0));
    const held = (c) => (f.w.get(c.id) || 0) > 0.5;
    const gs = groups(pool, (a, b) => (held(a) && held(b) ? FOLLOW.keepDist : GROUP_DIST));
    const score = new Map(gs.map((g) => [g, story(g)]));
    const better = (a, b) => score.get(a) - score.get(b) || front(a) - front(b);
    gs.sort((a, b) => better(b, a));
    // The current group: the anchor's, else the one holding most of the framing.
    // When the followed group splits, go with the better part at once.
    const weight = (g) => g.reduce((n, c) => n + (f.w.get(c.id) || 0), 0);
    let cur = gs.find((g) => g.some((c) => c.id === f.anchor));
    const parts = gs.filter((g) => g.some(held));
    if (parts.length > 1) cur = parts[0];
    if (!cur) {
      cur = gs.reduce((a, g) => (weight(g) > weight(a) ? g : a));
      if (!weight(cur)) cur = gs[0];
    }
    // During a close-up the frame behind it follows the racers at the spot, so
    // the camera pulls back out to where it went in rather than across the course.
    const spot = this.shotSpot;
    if (snap) cur = gs[0];
    else if (spot) {
      const dist = (g) => Math.min(...g.map((c) => Math.hypot(c.x - spot.x, c.y - spot.y)));
      cur = gs.reduce((a, g) => (dist(g) < dist(a) ? g : a));
      f.pending = null;
    } else if (gs[0] !== cur && score.get(gs[0]) > score.get(cur) + FOLLOW.storyMargin) {
      const d = peak(gs[0]);
      const quick = d >= ATTACKED ? FOLLOW.attackHold : d >= 1.2 || finishing(gs[0]) > 0.3 ? FOLLOW.crushHold : FOLLOW.switchHold;
      if (hold(gs[0][0].id, quick)) cur = gs[0];
    } else f.pending = null;
    // Anchor on the member nearest the frame centre: it changes only with the group.
    if (!cur.some((c) => c.id === f.anchor)) {
      f.anchor = cur.reduce((a, c) => (Math.hypot(c.x - f.cx, c.y - f.cy) < Math.hypot(a.x - f.cx, a.y - f.cy) ? c : a)).id;
      f.pending = null;
    }
    f.finishing = finishing(cur);
    return { members: cur, others: pool.filter((c) => !cur.includes(c)) };
  }

  update(sim, pref, dt, snap = false) {
    const mode = this.resolveMode(pref);
    this.mode = mode;
    snap = snap || !this._init || !this.follow;
    this._init = true;
    if (mode === 'static' || !sim) {
      this.fitStatic();
      this.pip = null;
      this.follow = null;
    } else {
      this.follow ??= { anchor: null, pending: null, pendingT: 0, w: new Map(), danger: new Map(), cx: 0, cy: 0, vx: 0, vy: 0, lz: 0, vz: 0, goal: 0, tx: 0, ty: 0 };
      const f = this.follow;
      const sub = this.subject(sim, mode, dt, snap);
      if (sub) {
        // Racers fade into and out of the framing.
        for (const c of sim.contestants) {
          const to = sub.members.includes(c) ? 1 : 0;
          const w = f.w.get(c.id) ?? to;
          // A racer that just died or finished stays in shot a little longer.
          const fade = snap ? 1 : 1 - Math.exp(-dt / (c.active ? FOLLOW.fade : FOLLOW.linger));
          f.w.set(c.id, w + (to - w) * fade);
        }
        if (!sub.members.some((c) => f.w.get(c.id) > 1e-3)) for (const c of sub.members) f.w.set(c.id, 1);
        // The course direction (not the racers' bouncing velocity) says where the race is going.
        const flow = sim.field, idx = flow && flow.idxAt;
        let sw = 0, mx = 0, my = 0, tvx = 0, tvy = 0;
        for (const c of sim.contestants) {
          const w = f.w.get(c.id);
          if (w < 1e-3) continue;
          sw += w; mx += c.x * w; my += c.y * w;
          if (idx) { const i = idx(c.x, c.y); tvx += flow.flowX[i] * w; tvy += flow.flowY[i] * w; }
        }
        mx /= sw; my /= sw;
        // A fading racer pulls the box toward the group only as much as its weight.
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const c of sim.contestants) {
          const w = f.w.get(c.id);
          if (w < 1e-3) continue;
          const x = mx + (c.x - mx) * w, y = my + (c.y - my) * w;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        // Tension: the racer in most danger and the purple right behind it stay in shot.
        let hot = null, heat = 0;
        for (const c of sub.members) {
          const d = Math.min(1, f.danger.get(c.id) || 0) * (f.w.get(c.id) || 0);
          if (d > heat) { heat = d; hot = c; }
        }
        if (heat < 0.3) hot = null;
        if (hot && idx) {
          const i = idx(hot.x, hot.y), g = Math.max(0, Math.min(FOLLOW.threatShow, hot.dangerGap)) * heat;
          const x = hot.x - flow.pushX[i] * g, y = hot.y - flow.pushY[i] * g;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        // Close camera; back off only as far as needed to keep the group in view.
        const need = Math.min(FRAME.w * 0.7 / Math.max(1, x1 - x0), FRAME.h * 0.65 / Math.max(1, y1 - y0));
        const zt = mode === 'follow-wide' ? this.fitZoomX() : Math.max(FOLLOW_MIN, Math.min(FOLLOW_ZOOM, need));
        if (snap || zt < f.goal || zt > f.goal * FOLLOW.zoomIn) f.goal = zt;
        // Look ahead along the course, turning smoothly at corners.
        const travel = snap ? 1 : 1 - Math.exp(-dt / FOLLOW.travel);
        const tl = Math.hypot(tvx, tvy) || 1;
        f.tx += (tvx / tl - f.tx) * travel;
        f.ty += (tvy / tl - f.ty) * travel;
        if (snap) {
          f.lz = Math.log(f.goal); f.vz = 0;
        } else {
          [f.lz, f.vz] = spring(f.lz, Math.log(f.goal), f.vz, FOLLOW.zoom, dt);
        }
        const z = this.zoom = Math.exp(f.lz);
        // Near the finish the frame looks ahead again: the line matters more than the purple.
        const look = FOLLOW.ahead * (1 - FOLLOW.lookBack * heat * (1 - (f.finishing || 0)));
        let aimX = (x0 + x1) / 2 + f.tx * look * FRAME.w / z;
        let aimY = (y0 + y1) / 2 + f.ty * look * FRAME.h / z;
        if (hot) {
          const hx = (0.5 - FOLLOW.hotMargin) * FRAME.w / z, hy = (0.5 - FOLLOW.hotMargin) * FRAME.h / z;
          aimX = Math.max(hot.x - hx, Math.min(hot.x + hx, aimX));
          aimY = Math.max(hot.y - hy, Math.min(hot.y + hy, aimY));
        }
        const [ax, ay] = this.clampCentre(aimX, aimY, z);
        if (snap) {
          f.cx = ax; f.cy = ay; f.vx = f.vy = 0;
        } else {
          // Small drifts inside the dead band (a bounce) don't move the camera.
          // Against a course edge a full dead zone would stop the frame short of it.
          const edge = (clamped) => (clamped ? FOLLOW.edgeDead : 1);
          const gx = f.cx + beyond(ax - f.cx, FOLLOW.deadX * FRAME.w / z * edge(ax !== aimX));
          const gy = f.cy + beyond(ay - f.cy, FOLLOW.deadY * FRAME.h / z * edge(ay !== aimY));
          // A fast group (expeditions, a long fall) stiffens the pan instead of leaving the frame.
          const lag = Math.max(Math.abs(gx - f.cx) / FRAME.w, Math.abs(gy - f.cy) / FRAME.h) * z;
          const omega = FOLLOW.pan * Math.max(1, lag / FOLLOW.catchUp);
          const px = f.cx, py = f.cy;
          [f.cx, f.vx] = spring(f.cx, gx, f.vx, omega, dt);
          [f.cy, f.vy] = spring(f.cy, gy, f.vy, omega, dt);
          const step = Math.hypot(f.cx - px, f.cy - py) * z, most = FOLLOW.maxPan * dt;
          if (step > most) {
            const k = most / step;
            f.cx = px + (f.cx - px) * k; f.cy = py + (f.cy - py) * k;
            f.vx = (f.cx - px) / dt; f.vy = (f.cy - py) / dt;
          }
        }
        // Zooming moves the course edges: keep the centre inside them.
        const [cx, cy] = this.clampCentre(f.cx, f.cy, z);
        if (cx !== f.cx) { f.cx = cx; f.vx = 0; }
        if (cy !== f.cy) { f.cy = cy; f.vy = 0; }
        this.x = f.cx - (FRAME.x + FRAME.w / 2) / z;
        this.y = f.cy - (FRAME.y + FRAME.h * 0.5) / z;
        // A member the frame can't hold (the group is wider than the closest
        // zoom allows) gets the inset too, once it is clearly out of shot.
        const out = f.out ??= new Map();
        for (const c of sub.members) out.set(c.id, this.visible(c, -12) ? 0 : (out.get(c.id) || 0) + dt);
        const cut = (c) => out.get(c.id) >= FOLLOW.cutHold || (this.pip?.id === c.id && !this.visible(c, 12));
        this.updatePip([...sub.others, ...sub.members.filter(cut)], dt, snap);
      }
      this.clampToCourse();
    }
    // Shake decay.
    if (this.shakeAmp > 0.05) {
      this.shakePhase += dt * 60;
      this.shakeX = Math.sin(this.shakePhase * 1.7) * this.shakeAmp;
      this.shakeY = Math.cos(this.shakePhase * 2.3) * this.shakeAmp;
      this.shakeAmp *= Math.exp(-9 * dt);
    } else { this.shakeAmp = 0; this.shakeX = 0; this.shakeY = 0; }
  }

  // The frame centre for zoom z, kept where clampToCourse would put it.
  clampCentre(cx, cy, z) {
    const b = this.bounds, ox = (FRAME.x + FRAME.w / 2) / z, oy = (FRAME.y + FRAME.h * 0.5) / z;
    const minX = b.x - FRAME.x / z, maxX = b.x + b.w - (FRAME.x + FRAME.w) / z;
    const minY = b.y - FRAME.y / z, maxY = b.y + b.h - (FRAME.y + FRAME.h) / z;
    const x = maxX < minX ? b.x - frameLeft(b.w * z) / z : Math.max(minX, Math.min(maxX, cx - ox));
    const y = maxY < minY ? minY : Math.max(minY, Math.min(maxY, cy - oy));
    return [x + ox, y + oy];
  }

  // Keep tracking the pack underneath the shot so the return has no jump.
  closeUp(victim, killer, contact, k, speaker = null, pan = 0, extras = null) {
    const cam = Object.create(this);
    const all = extras && extras.length ? extras : [victim, killer].filter(Boolean);
    let targetZoom = contact.zoom ?? 3.8;
    // For multi-subject shots, back off zoom if live subjects are wider than planned.
    if (all.length > 1) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of all) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); }
      const zx = (FRAME.w - 2 * FOLLOW.shotPad) / Math.max(24, x1 - x0 + 28);
      const zy = (FRAME.h * 0.62 - 2 * FOLLOW.shotPad) / Math.max(24, y1 - y0 + 28);
      targetZoom = Math.max(1.4, Math.min(targetZoom, zx, zy));
    }
    cam.zoom = this.zoom + (targetZoom - this.zoom) * k;
    const threat = killer || contact;
    // The spot slides across the screen at an even pace while the zoom grows,
    // instead of hanging back and rushing in at the end.
    const blend = (origin, centre, target) =>
      target - (centre * k + (target - origin) * this.zoom * (1 - k)) / cam.zoom;
    // Where the spot lands on screen, fixed for the whole shot. A fresh camera
    // (the witness check) keeps the usual spot.
    let sx = VIEW_W * 0.48, sy = contact.kind === 'parry' ? VIEW_H * 0.57 : VIEW_H * 0.55;
    if (this.follow) {
      if (this.shotFrom?.moment !== contact) {
        // Not so far off-centre that any framed racer or killer ends up cut by the frame edge.
        const z1 = targetZoom, pad = FOLLOW.shotPad;
        const roam = (axis, at, r, lo, hi) => {
          let a = at - r, b = at + r;
          for (const c of all) {
            if (!c) continue;
            const o = (c[axis] - contact[axis]) * z1;
            a = Math.max(a, lo + pad - o); b = Math.min(b, hi - pad - o);
          }
          const v = (contact[axis] - this[axis]) * this.zoom;
          return a > b ? at : Math.max(a, Math.min(b, v));
        };
        this.shotFrom = {
          moment: contact,
          x: roam('x', sx, FOLLOW.shotRoamX * VIEW_W, FRAME.x, FRAME.x + FRAME.w),
          y: roam('y', sy, FOLLOW.shotRoamY * VIEW_H, FRAME.y, FRAME.y + FRAME.h),
        };
      }
      sx = this.shotFrom.x; sy = this.shotFrom.y;
    }
    // Hold on the contact spot: racers bouncing near it don't move the frame,
    // and one that wanders off is followed softly. Only pan as far as the new
    // speaker needs.
    const aim = (axis, margin) => {
      const band = (axis === 'x' ? VIEW_W * FOLLOW.shotHoldX : VIEW_H * FOLLOW.shotHoldY) / cam.zoom;
      let focusPt;
      if (extras && extras.length > 1) {
        let lo = Infinity, hi = -Infinity;
        for (const c of extras) { lo = Math.min(lo, c[axis]); hi = Math.max(hi, c[axis]); }
        focusPt = (lo + hi) * 0.5;
      } else if (contact.kind === 'parry') {
        const dir = axis === 'x' ? (contact.dirX || 0) : (contact.dirY || 0);
        focusPt = victim[axis] + dir * 7;
      } else {
        focusPt = victim[axis] * 0.6 + threat[axis] * 0.25 + contact[axis] * 0.15;
      }
      const d = focusPt - contact[axis];
      const target = contact[axis] + d - band * Math.tanh(d / band);
      if (!speaker) return target;
      const delta = speaker[axis] - target;
      return target + pan * (delta - Math.max(-margin, Math.min(margin, delta)));
    };
    cam.x = blend(this.x, sx, aim('x', 24));
    cam.y = blend(this.y, sy, aim('y', 32));
    cam.pip = this.pip && { ...this.pip, alpha: this.pip.alpha * (1 - k) };
    return cam;
  }

  clampToCourse() {
    const b = this.bounds, z = this.zoom;
    const minX = b.x - FRAME.x / z, maxX = b.x + b.w - (FRAME.x + FRAME.w) / z;
    if (maxX < minX) this.x = b.x - frameLeft(b.w * z) / z;
    else this.x = Math.max(minX, Math.min(maxX, this.x));
    const minY = b.y - FRAME.y / z, maxY = b.y + b.h - (FRAME.y + FRAME.h) / z;
    if (maxY < minY) this.y = minY;
    else this.y = Math.max(minY, Math.min(maxY, this.y));
  }

  visible(c, margin = 10) {
    const sx = (c.x - this.x) * this.zoom, sy = (c.y - this.y) * this.zoom;
    return sx > FRAME.x + margin && sx < FRAME.x + FRAME.w - margin && sy > FRAME.y + margin && sy < FRAME.y + FRAME.h - margin;
  }

  // Inset camera for a racer that has broken away from the main group and is
  // off screen. Sticky: keeps its subject until it rejoins, so it never flickers.
  updatePip(others, dt, snap) {
    const away = others.filter((c) => !this.visible(c, 0) || this.coveredByPip(c));
    let target = null;
    const front = away.length ? away.reduce((a, c) => (c.progress > a.progress ? c : a)) : null;
    if (this.pip && this.pip.id && away.some((c) => c.id === this.pip.id)) {
      target = away.find((c) => c.id === this.pip.id);
      // Sticky, but when the main camera stays on the danger behind, the inset
      // moves on to whoever leads off screen.
      if (front !== target && front.progress > target.progress + 0.01) {
        this.pipWant = this.pipWant?.id === front.id ? { id: front.id, t: this.pipWant.t + dt } : { id: front.id, t: dt };
        if (snap || this.pipWant.t >= FOLLOW.pipHold) target = front;
      } else this.pipWant = null;
    } else target = front;
    if (target) {
      if (!this.pip || this.pip.id !== target.id) this.pip = { id: target.id, x: target.x, y: target.y, alpha: this.pip ? this.pip.alpha : 0 };
      const k = snap ? 1 : 1 - Math.exp(-8 * dt);
      this.pip.x += (target.x - this.pip.x) * k;
      this.pip.y += (target.y - this.pip.y) * k;
      this.pip.alpha = Math.min(1, this.pip.alpha + dt / 0.2);
    } else if (this.pip) {
      this.pip.alpha -= dt / 0.2;
      if (this.pip.alpha <= 0) this.pip = null;
    }
  }

  coveredByPip(c) {
    const sx = (c.x - this.x) * this.zoom, sy = (c.y - this.y) * this.zoom;
    return Math.hypot(sx - PIP.x, sy - PIP.y) < PIP.r + 8;
  }

  shake(amount) { this.shakeAmp = Math.min(4, Math.max(this.shakeAmp, amount)); }

  worldToScreen(x, y) { return { x: (x - this.x) * this.zoom + this.shakeX, y: (y - this.y) * this.zoom + this.shakeY }; }
}
