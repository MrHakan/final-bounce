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
  catchUp: 0.25,    // past this share of the frame behind, the pan stiffens to catch up
  shotHoldX: 0.1,   // close-up shots hold still while the action stays this near the spot
  shotHoldY: 0.06,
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
// The better story: the bigger group, then the one in front.
const better = (a, b) => a.length - b.length || front(a) - front(b);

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
    const held = (c) => (f.w.get(c.id) || 0) > 0.5;
    const gs = groups(pool, (a, b) => (held(a) && held(b) ? FOLLOW.keepDist : GROUP_DIST));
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
    if (snap) cur = gs[0];
    else if (gs[0] !== cur && better(gs[0], cur) > 0) {
      if (hold(gs[0][0].id, FOLLOW.switchHold)) cur = gs[0];
    } else f.pending = null;
    // Anchor on the member nearest the frame centre: it changes only with the group.
    if (!cur.some((c) => c.id === f.anchor)) {
      f.anchor = cur.reduce((a, c) => (Math.hypot(c.x - f.cx, c.y - f.cy) < Math.hypot(a.x - f.cx, a.y - f.cy) ? c : a)).id;
      f.pending = null;
    }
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
      this.follow ??= { anchor: null, pending: null, pendingT: 0, w: new Map(), cx: 0, cy: 0, vx: 0, vy: 0, lz: 0, vz: 0, goal: 0, tx: 0, ty: 0 };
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
        const aimX = (x0 + x1) / 2 + f.tx * FOLLOW.ahead * FRAME.w / z;
        const aimY = (y0 + y1) / 2 + f.ty * FOLLOW.ahead * FRAME.h / z;
        const [ax, ay] = this.clampCentre(aimX, aimY, z);
        if (snap) {
          f.cx = ax; f.cy = ay; f.vx = f.vy = 0;
        } else {
          // Small drifts inside the dead band (a bounce) don't move the camera.
          const gx = f.cx + beyond(ax - f.cx, FOLLOW.deadX * FRAME.w / z);
          const gy = f.cy + beyond(ay - f.cy, FOLLOW.deadY * FRAME.h / z);
          // A fast group (expeditions, a long fall) stiffens the pan instead of leaving the frame.
          const lag = Math.max(Math.abs(gx - f.cx) / FRAME.w, Math.abs(gy - f.cy) / FRAME.h) * z;
          const omega = FOLLOW.pan * Math.max(1, lag / FOLLOW.catchUp);
          [f.cx, f.vx] = spring(f.cx, gx, f.vx, omega, dt);
          [f.cy, f.vy] = spring(f.cy, gy, f.vy, omega, dt);
        }
        // Zooming moves the course edges: keep the centre inside them.
        const [cx, cy] = this.clampCentre(f.cx, f.cy, z);
        if (cx !== f.cx) { f.cx = cx; f.vx = 0; }
        if (cy !== f.cy) { f.cy = cy; f.vy = 0; }
        this.x = f.cx - (FRAME.x + FRAME.w / 2) / z;
        this.y = f.cy - (FRAME.y + FRAME.h * 0.5) / z;
        this.updatePip(sub.others, dt, snap);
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
  closeUp(victim, killer, contact, k, speaker = null, pan = 0) {
    const cam = Object.create(this);
    cam.zoom = this.zoom + ((contact.zoom ?? 3.8) - this.zoom) * k;
    const threat = killer || contact;
    const blend = (origin, centre, target) =>
      (origin + centre / this.zoom) * (1 - k) + target * k - centre / cam.zoom;
    // Hold on the contact spot: racers bouncing near it don't move the frame,
    // and one that wanders off is followed softly. Only pan as far as the new
    // speaker needs.
    const aim = (axis, margin) => {
      const band = (axis === 'x' ? VIEW_W * FOLLOW.shotHoldX : VIEW_H * FOLLOW.shotHoldY) / cam.zoom;
      const d = victim[axis] * 0.6 + threat[axis] * 0.25 - contact[axis] * 0.85;
      const target = contact[axis] + d - band * Math.tanh(d / band);
      if (!speaker) return target;
      const delta = speaker[axis] - target;
      return target + pan * (delta - Math.max(-margin, Math.min(margin, delta)));
    };
    cam.x = blend(this.x, VIEW_W * 0.48, aim('x', 24));
    cam.y = blend(this.y, VIEW_H * 0.55, aim('y', 32));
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
    if (this.pip && this.pip.id && away.some((c) => c.id === this.pip.id)) target = away.find((c) => c.id === this.pip.id);
    else if (away.length) target = away.reduce((a, c) => (c.progress > a.progress ? c : a));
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
