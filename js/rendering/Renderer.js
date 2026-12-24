// Canvas 2D renderer. Draws at 1080x1920 (2x the 540x960 logical space).
// Only the simulation, the HUD strip and short gameplay messages are drawn
// here; creator UI lives in the DOM and is never part of the recorded canvas.
//
// Visual language: dark charcoal surround, pale grey floor with a faint grid,
// cream walls with thin charcoal outlines, flat saturated squares, a stepped
// purple field. No glow, no gradients, no decoration without a gameplay job.
import { drawUndertow, drawSpit, drawGrab } from './ArsenalArt.js';
import { drawChecker, drawCheckmate, drawTape, drawBreach, drawVan } from './EscapeArt.js';
import { PANIC, VAN_WAIT } from '../core/EscapeAct.js';
import { DT, VIEW_W, VIEW_H, RENDER_SCALE, CONTESTANTS, contestantById } from '../config/presets.js';
import { TILE } from '../generation/CourseField.js';
import { PIP } from './Camera.js';
import { drawFireworks } from './Fireworks.js';

export const PALETTE = {
  void: '#15171c',
  voidLine: 'rgba(255,255,255,0.022)',
  floor: '#c8cdd3',
  grid: 'rgba(28,36,48,0.075)',
  wall: '#eee6d6',
  ink: '#16171b',
  purple: '#3a1462',
  purpleEdge: '#6a34ab',
  purpleCrest: '#9468d8',
  grey: '#8f99a7',
  greyLight: '#a3acb8',
  greyDark: '#76808e',
  steel: '#e7eaee',
  handle: '#2b2522',
  text: '#ece8df',
  muted: '#8a909a',
  hudBg: '#1d2027',
  hudLine: '#2d313a',
  track: '#262a32',
  checkA: '#f1f1ee',
  checkB: '#474b53',
};

export const FONT_LABEL = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';
export const FONT_MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';

const TIER_COLOR = { common: '#ded7ef', uncommon: '#80e7a2', rare: '#65caff', epic: '#db9aff', legendary: '#ffca54' };
const TIER_RANK = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
const ATTACK_CACHE = new WeakMap();
const ATK_EDGE_ANY = 1, ATK_EDGE_OPEN = 2, ATK_EDGE_FAR = 4, ATK_EDGE_NEAR = 8, ATK_EDGE_FLOOD = 16;
const GRID = 24;
const TRAIL_LEN = 8;
const ease = (t) => 1 - (1 - t) * (1 - t); // quick ease-out, no overshoot
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// Purple eye motion (seconds of race time, px). near: moves shorter than this
// always follow the best spot; jump: moves longer than this blink instead of
// sliding; omega: spring stiffness (~0.45 s to settle).
const EYES = { near: 24, jump: 40, close: 0.08, open: 0.14, omega: 10 };

// Exact critically damped spring step: stable for any dt, never overshoots.
function spring(x, v, target, omega, dt) {
  const d = x - target, e = Math.exp(-omega * dt), k = (v + omega * d) * dt;
  return [target + (d + k) * e, (v - omega * k) * e];
}
const approach = (v, target, rate, dt) => target + (v - target) * Math.exp(-rate * dt);

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = VIEW_W * RENDER_SCALE;
    canvas.height = VIEW_H * RENDER_SCALE;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.level = null;
    this.trails = CONTESTANTS.map(() => ({ xs: new Float32Array(TRAIL_LEN), ys: new Float32Array(TRAIL_LEN), n: 0, head: 0 }));
    this.voidPattern = null;
    this.eyes = null;         // smoothed eye state of the purple (presentation only)
  }

  setLevel(level) {
    this.level = level;
    this.eyes = null;
    this.buildStatic(level);
    this.resetTrails();
  }

  resetTrails() { for (const t of this.trails) { t.n = 0; t.head = 0; } }

  // ---------- static level geometry ----------
  // Drawn as vector shapes, culled to the visible window each frame. That is
  // both cheaper than scaling big pre-rendered bitmaps (a close camera shows
  // only a small window of a tall level) and crisp at any zoom.
  buildStatic(level) {
    this.tower = { route: level.route, walls: level.walls, bumpers: level.bumpers, pockets: this.findPockets(level.field, level.route) };
    // The hidden wing (Escape): nothing of it is drawn before its wall breaks.
    const w = level.escape, route = w && level.route.concat(w.route);
    this.opened = w ? { route, walls: w.openWalls, bumpers: level.bumpers.concat(w.bumpers), pockets: this.findPockets(w.field, route) } : null;
    this.course = this.tower;
    this.checkerEyes = null;
  }

  findPockets(f, route) {
    // Sealed pockets (unreachable floor) read as solid: merge them into row runs.
    const pockets = [];
    for (const c of route) {
      const tx0 = Math.floor(c.x / TILE), tx1 = Math.ceil((c.x + c.w) / TILE);
      const ty0 = Math.floor(c.y / TILE), ty1 = Math.ceil((c.y + c.h) / TILE);
      for (let ty = ty0; ty < ty1; ty++) {
        let run = -1;
        for (let tx = tx0; tx <= tx1; tx++) {
          const on = tx < tx1 && !f.floor[ty * f.cols + tx] && f.free[ty * f.cols + tx];
          if (on && run < 0) run = tx;
          else if (!on && run >= 0) { pockets.push({ x: run * TILE, y: ty * TILE, w: (tx - run) * TILE, h: TILE }); run = -1; }
        }
      }
    }
    return pockets;
  }

  static overlaps(r, vis) { return r.x < vis.x1 && r.x + r.w > vis.x0 && r.y < vis.y1 && r.y + r.h > vis.y0; }

  // Floor, faint grid, pockets and the finish checkerboard (below the purple).
  drawFloor(vis) {
    const { ctx } = this;
    const level = this.level;
    const { route, pockets } = this.course;
    const rects = route.filter((c) => Renderer.overlaps(c, vis));
    ctx.fillStyle = PALETTE.floor;
    for (const c of rects) ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.fillStyle = PALETTE.wall;
    for (const p of pockets) if (Renderer.overlaps(p, vis)) ctx.fillRect(p.x, p.y, p.w, p.h);
    // Faint square grid, aligned to world space so motion reads as distance.
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (const c of rects) {
      const xa = Math.max(c.x, vis.x0), xb = Math.min(c.x + c.w, vis.x1), ya = Math.max(c.y, vis.y0), yb = Math.min(c.y + c.h, vis.y1);
      for (let x = Math.ceil(xa / GRID) * GRID; x < xb; x += GRID) { ctx.moveTo(x, ya); ctx.lineTo(x, yb); }
      for (let y = Math.ceil(ya / GRID) * GRID; y < yb; y += GRID) { ctx.moveTo(xa, y); ctx.lineTo(xb, y); }
    }
    ctx.stroke();
    // Finish: flat checkerboard, no label needed.
    const fz = level.finish;
    if (Renderer.overlaps(fz, vis)) {
      const q = 8;
      const j0 = Math.max(0, Math.floor((vis.y0 - fz.y) / q)), j1 = Math.min(Math.ceil(fz.h / q), Math.ceil((vis.y1 - fz.y) / q));
      const i0 = Math.max(0, Math.floor((vis.x0 - fz.x) / q)), i1 = Math.min(Math.ceil(fz.w / q), Math.ceil((vis.x1 - fz.x) / q));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const x = fz.x + i * q, y = fz.y + j * q;
        ctx.fillStyle = (i + j) % 2 ? PALETTE.checkA : PALETTE.checkB;
        ctx.fillRect(x, y, Math.min(q, fz.x + fz.w - x), Math.min(q, fz.y + fz.h - y));
      }
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 1.25;
      ctx.strokeRect(fz.x + 0.6, fz.y + 0.6, fz.w - 1.2, fz.h - 1.2);
    }
  }

  // Walls and bumpers (above the purple): charcoal outline first, then cream.
  drawWalls(vis) {
    const { ctx, course } = this;
    const o = 1.25; // outline width (2.5 px at 1080p)
    const pad = o + 1;
    const walls = course.walls.filter((w) => w.x - pad < vis.x1 && w.x + w.w + pad > vis.x0 && w.y - pad < vis.y1 && w.y + w.h + pad > vis.y0);
    const bumps = course.bumpers.filter((b) => b.x + b.r + pad > vis.x0 && b.x - b.r - pad < vis.x1 && b.y + b.r + pad > vis.y0 && b.y - b.r - pad < vis.y1);
    ctx.fillStyle = PALETTE.ink;
    for (const w of walls) ctx.fillRect(w.x - o, w.y - o, w.w + 2 * o, w.h + 2 * o);
    for (const b of bumps) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r + o, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = PALETTE.wall;
    for (const w of walls) ctx.fillRect(w.x, w.y, w.w, w.h);
    for (const b of bumps) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = PALETTE.ink;
    for (const b of bumps) ctx.fillRect(b.x - 1, b.y - 1, 2, 2);
  }

  // Charcoal surround with an almost invisible diagonal hatch. Drawn once into a
  // cache: redrawing ~140 full-screen strokes per frame cost more than the whole race.
  drawVoid() {
    const { ctx } = this;
    if (!this.voidCache) {
      const W = this.canvas.width, H = this.canvas.height;
      const c = makeCanvas(W, H);
      const g = c.getContext('2d');
      g.fillStyle = PALETTE.void;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = PALETTE.voidLine;
      g.lineWidth = 2;
      g.beginPath();
      for (let k = -H; k < W; k += 22) { g.moveTo(k, 0); g.lineTo(k + H, H); }
      g.stroke();
      this.voidCache = c;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.voidCache, 0, 0);
  }

  // frame: { sim, alpha, camera, view, particles, pres, debug }
  draw(frame) {
    const { ctx } = this;
    const S = RENDER_SCALE;
    const { sim, camera: cam, view } = frame;
    const level = this.level;
    this.drawVoid();
    if (!level) { ctx.setTransform(S, 0, 0, S, 0, 0); this.drawHud(frame); return; }

    const z = cam.zoom * S;
    ctx.setTransform(z, 0, 0, z, (-cam.x * cam.zoom + cam.shakeX) * S, (-cam.y * cam.zoom + cam.shakeY) * S);
    const a = frame.alpha ?? 1;
    const m = 8 + cam.shakeAmp * 2;   // margin (world px) so shake never exposes an edge
    this.drawScene(sim, view, a, { x0: cam.x - m, y0: cam.y - m, x1: cam.x + VIEW_W / cam.zoom + m, y1: cam.y + VIEW_H / cam.zoom + m }, frame.updateTrails !== false, frame.clock || 0, true, frame.pres?.parry || null);
    if (frame.particles && view.particles) frame.particles.draw(ctx);
    if (view.debug && sim) this.drawDebugWorld(sim, a);

    ctx.setTransform(S, 0, 0, S, 0, 0);
    if (sim && cam.pip) this.drawPip(sim, view, a, cam.pip);
    this.drawHud(frame);
  }

  // World pass shared by the main view and the inset camera. The caller sets the
  // transform; `vis` is the visible window in world px: only shapes and purple
  // tiles inside it are drawn.
  // `main` is false for the inset camera: it shows the eyes but never moves them.
  drawScene(sim, view, a, vis, updateTrails, clock, main = false, parry = null) {
    const { ctx } = this;
    const act = sim?.escape?.wakeTick ? sim.escape : null;
    this.course = act?.breachTick ? this.opened : this.tower;
    this.drawFloor(vis);
    if (sim) {
      this.drawDanger(sim, vis, main);
      if (act) this.drawFinishMonster(sim, vis, main);
      if (main && parry) this.drawParryRecoil(sim, parry);
      if (view.trails) this.drawTrails(sim, a, updateTrails);
    }
    this.drawWalls(vis);
    if (act) this.drawWayOut(sim, vis);
    if (sim) {
      this.drawBumperHits(sim);
      this.drawBarriers(sim);
      this.drawWeaponPickup(sim, clock);
      this.drawContestants(sim, a, view);
      if (main && parry) this.drawParrySlap(parry);
    }
  }

  // The finish line after it woke up, and its two attacks.
  drawFinishMonster(sim, vis, main) {
    const { ctx } = this, { checker } = sim.escape, { tick, field } = sim;
    const at = drawChecker(ctx, sim, field, vis, tick, main, this.checkerEyes);
    if (main && at) this.checkerEyes = at;
    if (checker.board && checker.phase !== 'chase') drawCheckmate(ctx, checker, field, tick);
    if (checker.tape && checker.phase !== 'chase') drawTape(ctx, checker, tick);
    ctx.globalAlpha = 1;
  }

  // The wall that bursts, and the van waiting behind the wing.
  drawWayOut(sim, vis) {
    const act = sim.escape, wing = this.level.escape, { ctx } = this;
    const since = (sim.tick - (act.breachTick ?? act.wakeTick + PANIC)) * DT;
    if (Renderer.overlaps({ x: wing.breach.x - 80, y: wing.breach.y - 40, w: 160, h: 144 }, vis)) drawBreach(ctx, wing, since);
    if (act.breachTick && Renderer.overlaps({ x: wing.van.x - 220, y: wing.van.y - 40, w: wing.van.w + 440, h: wing.van.h + 60 }, vis)) {
      drawVan(ctx, wing.van, {
        t: sim.time, open: !act.leaveTick, boarded: act.boarded,
        leaving: act.leaveTick ? clamp01((sim.tick - act.leaveTick) * DT / 2.2) : 0,
        left: act.boardTick && !act.leaveTick ? Math.max(0, (act.boardTick + VAN_WAIT - sim.tick) * DT) : null,
      });
    }
    ctx.globalAlpha = 1;
  }

  // Stepped 4 px purple recoil dent and flying purple chunks when Ivory slaps the flood.
  drawParryRecoil(sim, parry) {
    const dt = parry.hit;
    if (dt < 0 || dt > 1.25) return;
    const { ctx } = this;
    const f = sim.field, dz = sim.danger;
    const ix = parry.worldX, iy = parry.worldY;
    const dx = parry.dirX, dy = parry.dirY;
    const cx = ix + dx * 6, cy = iy + dy * 6;
    const pushR = dt < 0.16
      ? 26 * ease(dt / 0.16)
      : 26 * (1 - ease(clamp01((dt - 0.3) / 0.9)));
    if (pushR > 1) {
      const lim = Math.ceil((pushR + 8) / TILE);
      const tx0 = Math.max(0, Math.floor(cx / TILE) - lim);
      const tx1 = Math.min(f.cols - 1, Math.floor(cx / TILE) + lim);
      const ty0 = Math.max(0, Math.floor(cy / TILE) - lim);
      const ty1 = Math.min(f.rows - 1, Math.floor(cy / TILE) + lim);
      const cleared = [], rim = [];
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          const i = ty * f.cols + tx;
          if (!f.floor[i]) continue;
          const wx = tx * TILE + TILE * 0.5, wy = ty * TILE + TILE * 0.5;
          if ((wx - ix) * dx + (wy - iy) * dy < -2) continue;
          const inPurple = f.danger[i] <= dz.dist + 6 || (dz.arrival && dz.arrival.has(i));
          if (!inPurple) continue;
          const d = Math.hypot(wx - cx, wy - cy);
          if (d <= pushR) cleared.push(tx * TILE, ty * TILE);
          else if (d <= pushR + TILE + 2) rim.push(tx * TILE, ty * TILE);
        }
      }
      if (cleared.length) {
        ctx.fillStyle = PALETTE.floor;
        ctx.beginPath();
        for (let k = 0; k < cleared.length; k += 2) ctx.rect(cleared[k], cleared[k + 1], TILE, TILE);
        ctx.fill();
      }
      if (rim.length) {
        ctx.fillStyle = dt < 0.22 ? PALETTE.purpleCrest : PALETTE.purpleEdge;
        ctx.beginPath();
        for (let k = 0; k < rim.length; k += 2) ctx.rect(rim[k], rim[k + 1], TILE, TILE);
        ctx.fill();
      }
    }
    // Chunky 4 px purple splat squares knocked backward by the slap.
    if (dt < 0.6) {
      const k = ease(dt / 0.6);
      const baseAng = Math.atan2(dy, dx);
      for (let p = 0; p < 7; p++) {
        const spread = ((p - 3) / 3) * 0.85 + Math.sin(p * 3.1) * 0.12;
        const dist = 10 + (18 + (p % 3) * 7) * k;
        const sx = Math.round((ix + Math.cos(baseAng + spread) * dist) / 2) * 2;
        const sy = Math.round((iy + Math.sin(baseAng + spread) * dist) / 2) * 2;
        const sz = p % 2 ? 4 : 3;
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(sx - 1, sy - 1, sz + 2, sz + 2);
        ctx.fillStyle = p % 3 === 0 ? PALETTE.purpleCrest : PALETTE.purpleEdge;
        ctx.fillRect(sx, sy, sz, sz);
      }
    }
    // Three crisp comic shock ticks snapping off the recoiling purple edge.
    if (dt < 0.34) {
      const k = ease(dt / 0.34);
      const baseAng = Math.atan2(dy, dx);
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 2.6; ctx.lineCap = 'square';
      const drawTicks = () => {
        ctx.beginPath();
        for (const off of [-0.55, 0, 0.55]) {
          const a0 = baseAng + off;
          const r0 = 14 + 12 * k, r1 = r0 + 5 + 3 * (1 - k);
          ctx.moveTo(ix + Math.cos(a0) * r0, iy + Math.sin(a0) * r0);
          ctx.lineTo(ix + Math.cos(a0) * r1, iy + Math.sin(a0) * r1);
        }
        ctx.stroke();
      };
      drawTicks();
      ctx.strokeStyle = PALETTE.purpleCrest; ctx.lineWidth = 1.4;
      drawTicks();
    }
  }

  // Ivory's aristocratic white-gloved slap swipe and flat-colour impact flash.
  drawParrySlap(parry) {
    const dt = parry.hit;
    if (dt < -0.34 || dt > 0.78) return;
    const { ctx } = this;
    const ix = parry.worldX, iy = parry.worldY;
    const dx = parry.dirX, dy = parry.dirY;
    const baseAng = Math.atan2(dy, dx);

    // 1. Flat-colour sweeping motion arc right behind the gloved slap.
    if (dt >= -0.02 && dt <= 0.24) {
      const k = clamp01((dt + 0.02) / 0.2);
      const fade = dt > 0.14 ? 1 - (dt - 0.14) / 0.1 : 1;
      const aStart = baseAng - 2.1 + 1.55 * ease(clamp01((dt - 0.05) / 0.17));
      const aEnd = baseAng - 2.1 + 3.05 * ease(k);
      if (aEnd > aStart + 0.08 && fade > 0.05) {
        const band = (rIn, rOut, fill) => {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.arc(ix, iy, rOut, aStart, aEnd);
          ctx.arc(ix, iy, rIn, aEnd, aStart, true);
          ctx.closePath();
          ctx.fill();
        };
        band(8.5, 19.5, PALETTE.ink);
        band(9.6, 18.4, '#dfdbce');
        band(11.4, 17.6, '#ffca54');
        band(14.2, 17.2, '#fffdf6');
      }
    }

    // 2. White-gloved gentleman hand: wind-up -> whip slap -> follow-through.
    if (dt >= -0.32 && dt <= 0.72) {
      let sweepAng, reach, gScale = 1;
      if (dt < 0) {
        const u = ease(clamp01((dt + 0.32) / 0.32));
        sweepAng = baseAng - 1.55 - 0.6 * u;
        reach = 10.5 + 3.5 * u;
        gScale = 0.78 + 0.28 * u;
      } else if (dt < 0.16) {
        const u = ease(dt / 0.16);
        sweepAng = baseAng - 2.15 + 3.1 * u;
        reach = 11.5 + 5.5 * Math.sin(u * Math.PI);
        gScale = 1.05 + 0.28 * Math.sin(u * Math.PI);
      } else {
        const u = clamp01((dt - 0.16) / 0.56);
        const tuck = ease(clamp01((u - 0.45) / 0.55));
        sweepAng = baseAng + 0.95 - 0.25 * tuck;
        reach = 12 * (1 - 0.55 * tuck);
        gScale = 1.05 * (1 - 0.85 * tuck);
      }
      if (gScale > 0.12) {
        const gx = ix + Math.cos(sweepAng) * reach;
        const gy = iy + Math.sin(sweepAng) * reach;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(sweepAng);
        ctx.scale(gScale, gScale);
        // Short tweed arm connecting back toward Ivory.
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(-5.6, -2.5, 4.4, 5);
        ctx.fillStyle = '#dfdbce';
        ctx.fillRect(-4.8, -1.6, 3.6, 3.2);
        // Cuff with gold cufflink.
        ctx.fillStyle = '#736e65';
        ctx.fillRect(-4.2, -2.2, 2.2, 4.4);
        ctx.fillStyle = '#ffca54';
        ctx.fillRect(-3.6, -0.7, 1.4, 1.4);
        // Crisp white aristocratic glove (flat polygon + ink outline).
        ctx.fillStyle = '#fffdf6';
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1.25;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, -3.2);
        ctx.lineTo(3.8, -3.6);
        ctx.lineTo(5.6, -2.2);
        ctx.lineTo(5.8, 2.2);
        ctx.lineTo(3.6, 3.6);
        ctx.lineTo(-0.5, 3.8);
        ctx.lineTo(-1.2, 5.1); // thumb
        ctx.lineTo(-2.6, 3.5);
        ctx.lineTo(-2, -3.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Three gentleman glove stitch ticks on the back of the hand.
        ctx.fillStyle = '#736e65';
        ctx.fillRect(0.2, -1.8, 2.6, 0.7);
        ctx.fillRect(0.2, -0.3, 2.8, 0.7);
        ctx.fillRect(0.2, 1.2, 2.5, 0.7);
        ctx.restore();
      }
    }

    // 3. Flat-colour comic impact starburst + stepped ring at the slap contact point.
    if (dt >= 0 && dt <= 0.36) {
      const hx = ix + dx * 12, hy = iy + dy * 12;
      if (dt <= 0.16) {
        const k = dt < 0.06 ? 0.45 + 0.8 * ease(dt / 0.06) : 1.25 - 0.55 * ease((dt - 0.06) / 0.1);
        const drawStar = (rOut, rIn, fill) => {
          ctx.fillStyle = fill;
          ctx.beginPath();
          const pts = 10;
          for (let i = 0; i < pts * 2; i++) {
            const a = (i * Math.PI) / pts + 0.18;
            const r = (i % 2 === 0 ? rOut : rIn) * k * (i % 4 === 0 ? 1.15 : 0.92);
            const x = hx + Math.cos(a) * r, y = hy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.fill();
        };
        drawStar(16.5, 7.2, PALETTE.ink);
        drawStar(14.5, 5.8, '#ffca54');
        drawStar(9.5, 3.6, '#fffdf6');
      }
      if (dt >= 0.03 && dt <= 0.34) {
        const u = ease((dt - 0.03) / 0.31);
        const r = 6 + 18 * u;
        const drawOct = (rad, width, color) => {
          ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'miter';
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4 + Math.PI / 8;
            const x = hx + Math.cos(a) * rad, y = hy + Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.stroke();
        };
        const w = Math.max(0.8, 2.6 * (1 - u));
        drawOct(r, w + 1.8, PALETTE.ink);
        drawOct(r, w, dt < 0.16 ? '#fffdf6' : '#ffca54');
      }
    }
  }

  // Circular inset camera following a racer that broke away from the pack.
  drawPip(sim, view, a, pip) {
    const c = sim.contestants.find((x) => x.id === pip.id);
    if (!c || pip.alpha <= 0) return;
    const { ctx } = this;
    const S = RENDER_SCALE;
    const { x: px, y: py, r, zoom } = PIP;
    const k = Math.min(1, pip.alpha);
    ctx.save();
    ctx.globalAlpha = 1;
    // Outline first (so the clip edge stays crisp), then the clipped world.
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath(); ctx.arc(px, py, r + 2.5 * k, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(px, py, r * (0.85 + 0.15 * k), 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = PALETTE.void; ctx.fillRect(px - r, py - r, 2 * r, 2 * r);
    const z = zoom * S;
    ctx.setTransform(z, 0, 0, z, (px - pip.x * zoom) * S, (py - pip.y * zoom) * S);
    const pr = r / zoom + 6;
    this.drawScene(sim, view, a, { x0: pip.x - pr, y0: pip.y - pr, x1: pip.x + pr, y1: pip.y + pr }, false, 0);
    ctx.restore();
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.globalAlpha = k;
    ctx.strokeStyle = c.color; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px, py, r + 0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.ink; ctx.fillRect(px - 26, py + r + 8, 8, 8);
    ctx.fillStyle = c.color; ctx.fillRect(px - 25, py + r + 9, 6, 6);
    this.text(c.name, px - 14, py + r + 12.5, { size: 12, spacing: 0.8, outline: 3 });
    ctx.globalAlpha = 1;
  }

  drawAttack(dz, tick = 0, sim = null) {
    const extra = dz.spec && { undertow: drawUndertow, spit: drawSpit, grab: drawGrab }[dz.spec.id];
    if (extra) { extra(this.ctx, dz, dz.field, tick, sim?.contestants); this.ctx.globalAlpha = 1; return; }
    if (!dz.arrival || !dz.arrival.size || !dz.spec) return;
    if (dz.phase === 'recover' && dz.recede <= 0) return;
    const data = this.attackCache(dz);
    const id = dz.spec.id;
    if (id === 'lash') this.drawLash(dz, data, tick);
    else if (id === 'jaws') this.drawJaws(dz, data, tick);
    else if (id === 'wave') this.drawWave(dz, data, tick);
    else if (id === 'eruption') this.drawEruption(dz, data, tick);
    else this.drawLunge(dz, data, tick);
    this.ctx.globalAlpha = 1;
  }

  attackHash(n) {
    let x = (n | 0) ^ 0x9e3779b9;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return (x ^ (x >>> 16)) >>> 0;
  }

  attackCache(dz) {
    const hit = ATTACK_CACHE.get(dz.arrival);
    if (hit) return hit;
    const { arrival, field, spec, dist } = dz;
    const { cols, floor, danger } = field;
    const rows = (floor.length / cols) | 0;
    const n = arrival.size;
    const id = spec.id;
    const seed = dz.start | 0;

    const idx = new Int32Array(n);
    const xs = new Int16Array(n);
    const ys = new Int16Array(n);
    const at = new Float32Array(n);
    const norm = new Float32Array(n);
    const flags = new Uint8Array(n);
    const hashes = new Uint8Array(n);

    let k = 0, minAt = Infinity, maxAt = 0;
    for (const [i, t] of arrival) {
      idx[k] = i;
      xs[k] = (i % cols) * TILE;
      ys[k] = ((i / cols) | 0) * TILE;
      at[k] = t;
      if (t < minAt) minAt = t;
      if (t > maxAt) maxAt = t;
      hashes[k] = this.attackHash(i ^ Math.imul(seed, 2654435761)) & 255;
      k++;
    }
    const spanAt = maxAt > 1e-4 ? maxAt : 1;
    const byRow = new Map();
    for (let m = 0; m < n; m++) {
      const i = idx[m];
      norm[m] = at[m] / spanAt;
      const tx = i % cols, ty = (i / cols) | 0;
      let rowList = byRow.get(ty);
      if (!rowList) { rowList = []; byRow.set(ty, rowList); }
      rowList.push(tx);

      const d0 = danger[i];
      let f = 0;
      // Inspect 4 orthogonal neighbours to separate open floor, walls and flood.
      for (let dir = 0; dir < 4; dir++) {
        const nx = dir === 0 ? tx - 1 : dir === 1 ? tx + 1 : tx;
        const ny = dir === 2 ? ty - 1 : dir === 3 ? ty + 1 : ty;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) { f |= ATK_EDGE_ANY; continue; }
        const j = ny * cols + nx;
        if (arrival.has(j)) continue;
        f |= ATK_EDGE_ANY;
        if (floor[j]) {
          if (id === 'eruption' || danger[j] >= dist) {
            f |= ATK_EDGE_OPEN;
            if (danger[j] > d0) f |= ATK_EDGE_FAR;
            else f |= ATK_EDGE_NEAR;
          } else {
            f |= ATK_EDGE_FLOOD;
          }
        }
      }
      flags[m] = f;
    }

    // Merge contiguous horizontal tiles into runs for ultra-cheap full-area fills.
    const runsArr = [];
    for (const [ty, txs] of byRow) {
      txs.sort((a, b) => a - b);
      let r0 = txs[0], prev = txs[0];
      for (let m = 1; m <= txs.length; m++) {
        const cur = m < txs.length ? txs[m] : -999;
        if (cur !== prev + 1) {
          runsArr.push(r0 * TILE, ty * TILE, (prev - r0 + 1) * TILE);
          r0 = cur;
        }
        prev = cur;
      }
    }
    const runs = Int16Array.from(runsArr);
    const data = { n, idx, xs, ys, at, norm, flags, hashes, runs, minAt, maxAt: spanAt, seed };

    if (id === 'lash') {
      // Slice the band by longitudinal norm into 24 spine nodes to compute lateral coords.
      const BINS = 24;
      const sx = new Float32Array(BINS), sy = new Float32Array(BINS), sc = new Int32Array(BINS);
      for (let m = 0; m < n; m++) {
        const b = Math.min(BINS - 1, (norm[m] * BINS) | 0);
        sx[b] += xs[m] + 2; sy[b] += ys[m] + 2; sc[b]++;
      }
      for (let b = 0; b < BINS; b++) if (sc[b] > 0) { sx[b] /= sc[b]; sy[b] /= sc[b]; }
      // Fill any sparse empty bin by interpolating neighbours.
      for (let b = 0; b < BINS; b++) {
        if (sc[b] > 0) continue;
        let l = b - 1, r = b + 1;
        while (l >= 0 && sc[l] === 0) l--;
        while (r < BINS && sc[r] === 0) r++;
        if (l >= 0 && r < BINS) { const t = (b - l) / (r - l); sx[b] = sx[l] + (sx[r] - sx[l]) * t; sy[b] = sy[l] + (sy[r] - sy[l]) * t; }
        else if (l >= 0) { sx[b] = sx[l]; sy[b] = sy[l]; }
        else if (r < BINS) { sx[b] = sx[r]; sy[b] = sy[r]; }
      }
      const latDist = new Float32Array(n);
      const sideSign = new Float32Array(n);
      for (let m = 0; m < n; m++) {
        const b = Math.min(BINS - 1, (norm[m] * BINS) | 0);
        const b0 = Math.max(0, b - 1), b1 = Math.min(BINS - 1, b + 1);
        let tx = sx[b1] - sx[b0], ty = sy[b1] - sy[b0];
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const dx = xs[m] + 2 - sx[b], dy = ys[m] + 2 - sy[b];
        latDist[m] = Math.hypot(dx, dy);
        sideSign[m] = dx * (-ty) + dy * tx;
      }
      data.spineX = sx; data.spineY = sy; data.latDist = latDist; data.sideSign = sideSign;
    } else if (id === 'jaws') {
      // Split open boundary into near jaw lip and far jaw lip, chain them, and place teeth.
      const nearLip = [], farLip = [];
      for (let m = 0; m < n; m++) {
        if (!(flags[m] & ATK_EDGE_OPEN)) continue;
        const gap = danger[idx[m]] - dist;
        if (gap < 42) nearLip.push(m);
        else if (gap > 58) farLip.push(m);
      }
      const teeth = [];
      const addLipTeeth = (lip, isFar) => {
        const used = new Uint8Array(lip.length);
        const placed = [];
        let remaining = lip.length;
        while (remaining > 0) {
          // Pick an endpoint (fewest nearby lip neighbours) to walk a clean chain.
          let start = -1, bestDeg = 99;
          for (let a = 0; a < lip.length; a++) {
            if (used[a]) continue;
            const ax = xs[lip[a]], ay = ys[lip[a]];
            let deg = 0;
            for (let b = 0; b < lip.length; b++) {
              if (a === b || used[b]) continue;
              if (Math.abs(xs[lip[b]] - ax) <= TILE * 2 && Math.abs(ys[lip[b]] - ay) <= TILE * 2) deg++;
            }
            if (deg < bestDeg) { bestDeg = deg; start = a; }
          }
          if (start < 0) break;
          const chain = [lip[start]];
          used[start] = 1; remaining--;
          for (;;) {
            const cur = chain[chain.length - 1];
            const cx = xs[cur], cy = ys[cur];
            let best = -1, bd = 144; // <= 12px step
            for (let a = 0; a < lip.length; a++) {
              if (used[a]) continue;
              const dx = xs[lip[a]] - cx, dy = ys[lip[a]] - cy;
              const d2 = dx * dx + dy * dy;
              if (d2 < bd) { bd = d2; best = a; }
            }
            if (best < 0) break;
            used[best] = 1; remaining--;
            chain.push(lip[best]);
          }
          // Sample evenly spaced teeth along the chain (staggered between near & far lips).
          let arc = isFar ? 8 : 2;
          const spacing = 15;
          for (let c = 0; c < chain.length; c++) {
            const m = chain[c];
            if (c > 0) {
              const p = chain[c - 1];
              arc += Math.hypot(xs[m] - xs[p], ys[m] - ys[p]);
            }
            if (arc < spacing && c > 0) continue;
            if (c === 0 && isFar && chain.length > 2) continue;
            const i = idx[m], t0 = at[m];
            const tx0 = i % cols, ty0 = (i / cols) | 0;
            // Smooth inward normal: average direction toward higher-arrival tiles in 5x5 box.
            let nx = 0, ny = 0;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
              const jx = tx0 + dx, jy = ty0 + dy;
              if (jx < 0 || jx >= cols || jy < 0 || jy >= rows) continue;
              const jt = arrival.get(jy * cols + jx);
              if (jt !== undefined && jt > t0) {
                const w = jt - t0;
                nx += dx * w; ny += dy * w;
              }
            }
            const nl = Math.hypot(nx, ny);
            if (nl < 1e-4) continue;
            nx /= nl; ny /= nl;
            // Root tooth 2.5px inward so the ink outline never pokes out behind the gumline.
            const bx = xs[m] + 2 + nx * 2.5, by = ys[m] + 2 + ny * 2.5;
            // Enforce minimum Euclidean spacing on the same lip so tight curves never crowd.
            let tooClose = false;
            for (let q = 0; q < placed.length; q++) {
              const dx = placed[q].x - bx, dy = placed[q].y - by;
              if (dx * dx + dy * dy < 132) { tooClose = true; break; } // >= 11.5px apart
            }
            if (tooClose) continue;
            // Raymarch inward to find local bite-line distance (halfSpan).
            let bestSpan = 0, bestT = t0;
            for (let step = 4; step <= 38; step += 2) {
              const rx = Math.floor((bx + nx * step) / TILE);
              const ry = Math.floor((by + ny * step) / TILE);
              if (rx < 0 || rx >= cols || ry < 0 || ry >= rows) break;
              const rt = arrival.get(ry * cols + rx);
              if (rt === undefined) break;
              if (rt >= bestT - 0.015) { bestT = Math.max(bestT, rt); bestSpan = step; }
              else break;
            }
            if (bestSpan >= 12) {
              arc = 0;
              const tooth = { x: bx, y: by, nx, ny, span: Math.min(31, bestSpan), far: isFar, h: hashes[m] };
              placed.push(tooth);
              teeth.push(tooth);
            }
          }
        }
      };
      addLipTeeth(nearLip, false);
      addLipTeeth(farLip, true);
      data.teeth = teeth;
    } else if (id === 'eruption') {
      // Find vent centre from lowest-arrival tiles.
      let cx = 0, cy = 0, cc = 0;
      for (let m = 0; m < n; m++) {
        if (at[m] <= minAt + 0.028) { cx += xs[m] + 2; cy += ys[m] + 2; cc++; }
      }
      if (cc > 0) { cx /= cc; cy /= cc; }
      else { cx = xs[0] + 2; cy = ys[0] + 2; }
      // Snap vent centre to 2px grid for crisp pixel rings.
      cx = Math.round(cx / 2) * 2;
      cy = Math.round(cy / 2) * 2;
      const range = spec.range || 72;

      // Build 8 continuous jagged radiating cracks + mid-way forks constrained to arrival tiles.
      const cracks = [];
      const seen = new Set();
      const baseAng = (this.attackHash(seed ^ 0x51a7) / 4294967296) * Math.PI * 2;
      const traceCrack = (startX, startY, ang, r0, rMax, main, hSalt) => {
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const ox = -dy, oy = dx;
        let lat = 0, prevTx = -1, prevTy = -1;
        for (let r = r0; r <= rMax; r += 2) {
          const segIdx = (r / 4) | 0;
          const stepH = this.attackHash(seed ^ hSalt ^ (segIdx * 37));
          if ((r & 3) === 0 && (stepH & 3) === 0) lat += ((stepH & 4) ? 2 : -2);
          lat = Math.max(-6, Math.min(6, lat));
          const wx = startX + dx * (r - r0) + ox * lat;
          const wy = startY + dy * (r - r0) + oy * lat;
          const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
          if (tx < 0 || tx >= cols || ty < 0 || ty >= rows) break;
          const ti = ty * cols + tx;
          if (!arrival.has(ti)) break;
          // Bridge any diagonal step with a 4-connected tile so cracks stay unbroken.
          if (prevTx >= 0 && tx !== prevTx && ty !== prevTy) {
            const bi = prevTy * cols + tx;
            if (arrival.has(bi) && !seen.has(bi)) {
              seen.add(bi);
              cracks.push({ x: tx * TILE, y: prevTy * TILE, rn: Math.min(1, r / range), main });
            }
          }
          if (!seen.has(ti)) {
            seen.add(ti);
            cracks.push({ x: tx * TILE, y: ty * TILE, rn: Math.min(1, r / range), main });
          }
          prevTx = tx; prevTy = ty;
          // Mid-way branch on alternating primary cracks.
          if (main && (hSalt & 1) === 0 && r === 32) {
            const branchDir = (stepH & 8) ? 0.56 : -0.56;
            traceCrack(wx, wy, ang + branchDir, r + 2, Math.min(range - 4, r + 26), false, hSalt + 97);
          }
        }
      };
      for (let c = 0; c < 8; c++) {
        const jh = this.attackHash(seed ^ (c * 7919 + 13));
        const jitter = ((jh & 255) / 255 - 0.5) * 0.34;
        traceCrack(cx, cy, baseAng + (c * Math.PI * 2) / 8 + jitter, 6, range - 2, true, c * 131 + 7);
      }

      // Deterministic chunky debris (strike) & droplets (recover).
      const debris = [];
      for (let p = 0; p < 14; p++) {
        const h1 = this.attackHash(seed ^ (p * 4099 + 31));
        const h2 = this.attackHash(seed ^ (p * 8191 + 73));
        const ang = (p / 14) * Math.PI * 2 + ((h1 & 255) / 255 - 0.5) * 0.35;
        const distOut = 26 + ((h2 & 255) / 255) * (range - 20);
        const arcH = 10 + ((h1 >>> 8) & 15);
        const size = (h2 & 3) === 0 ? 6 : 4;
        const delay = ((h1 >>> 16) & 63) / 63 * 0.16;
        const tone = p % 5 === 0 ? 3 : p % 3 === 0 ? 2 : p % 2 === 0 ? 1 : 0; // 0 purple, 1 crest, 2 wall, 3 gold
        debris.push({ ang, distOut, arcH, size, delay, tone });
      }
      const droplets = [];
      for (let p = 0; p < 16; p++) {
        const h1 = this.attackHash(seed ^ (p * 6151 + 199));
        const h2 = this.attackHash(seed ^ (p * 2971 + 401));
        const ang = ((h1 & 1023) / 1024) * Math.PI * 2;
        const rad = 10 + Math.sqrt((h2 & 1023) / 1024) * (range - 16);
        const lx = Math.round((cx + Math.cos(ang) * rad) / 2) * 2;
        const ly = Math.round((cy + Math.sin(ang) * rad) / 2) * 2;
        const ti = Math.floor(ly / TILE) * cols + Math.floor(lx / TILE);
        if (arrival.has(ti)) {
          droplets.push({ x: lx, y: ly, drop: 14 + ((h1 >>> 12) & 15), phase: ((h2 >>> 10) & 31) / 31 * 0.28, tone: p % 7 === 0 ? 2 : p % 2 });
        }
      }
      data.cx = cx; data.cy = cy; data.range = range;
      data.cracks = cracks; data.debris = debris; data.droplets = droplets;
    }

    ATTACK_CACHE.set(dz.arrival, data);
    return data;
  }

  fillRuns(runs) {
    const { ctx } = this;
    ctx.beginPath();
    for (let i = 0; i < runs.length; i += 3) ctx.rect(runs[i], runs[i + 1], runs[i + 2], TILE);
    ctx.fill();
  }

  // ---------- 1. LUNGE (common): baseline shaded floor + crisp stop-line ----------
  drawLunge(dz, d, tick) {
    const { ctx } = this;
    const { n, xs, ys, at, norm, flags, runs } = d;
    const { phase, charge, sweep, recede } = dz;
    const tell = phase === 'tell', receding = phase === 'recover';

    if (receding) {
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.28 * recede;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] <= recede) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, recede * 1.4);
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] <= recede && norm[m] > recede - 0.14) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      return;
    }

    // Stepped shaded floor (matches classic Alive lunge language).
    ctx.fillStyle = PALETTE.purple;
    ctx.globalAlpha = tell ? (charge > 0.67 ? 0.36 : 0.14 + Math.floor(charge * 3) * 0.08) : 0.26;
    this.fillRuns(runs);
    ctx.globalAlpha = 1;

    if (tell) {
      const hot = charge > 0.67;
      const pulse = hot && (((tick - dz.start) >> 2) & 1) === 0;
      // Solid stepped line where the lunge stops against open floor.
      ctx.fillStyle = pulse ? PALETTE.purpleCrest : PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (flags[m] & ATK_EDGE_FAR) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      // Final-third tension coil right at the flood seam.
      if (hot) {
        ctx.fillStyle = PALETTE.purpleCrest;
        ctx.beginPath();
        for (let m = 0; m < n; m++) {
          if (flags[m] & ATK_EDGE_FLOOD) ctx.rect(xs[m], ys[m], TILE, TILE);
        }
        ctx.fill();
      }
      return;
    }

    // Strike: solid body + collar + bright leading crest.
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] > sweep && (flags[m] & ATK_EDGE_FAR)) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    ctx.fillStyle = PALETTE.purple;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep && sweep - at[m] >= 0.22) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep && sweep - at[m] >= 0.10 && sweep - at[m] < 0.22) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    ctx.fillStyle = PALETTE.purpleCrest;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep && (sweep - at[m] < 0.10 || (flags[m] & ATK_EDGE_FAR))) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    // Crisp impact snap on the far stop-line when the lunge lands.
    if (sweep >= 0.85) {
      ctx.fillStyle = TIER_COLOR.common;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if ((flags[m] & ATK_EDGE_FAR) && (m & 1) === 0) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
    }
  }

  // ---------- 2. LASH (uncommon): creeping / whipping tentacle ----------
  drawLash(dz, d, tick) {
    const { ctx } = this;
    const { n, xs, ys, at, norm, flags, hashes, runs, latDist, sideSign, maxAt } = d;
    const { phase, charge, sweep, recede } = dz;
    const age = tick - dz.start;
    const tell = phase === 'tell', receding = phase === 'recover';
    const accent = TIER_COLOR.uncommon;

    if (receding) {
      // Tentacle slithers back into the flood along norm <= recede.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.24 * recede;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] <= recede) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, recede * 1.3);
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] <= recede && (latDist[m] <= 3.2 || norm[m] > recede - 0.12)) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      ctx.fillStyle = PALETTE.purpleCrest;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] <= recede && norm[m] > recede - 0.08 && latDist[m] <= 4) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      return;
    }

    // Honest lethal band wash.
    ctx.fillStyle = PALETTE.purple;
    ctx.globalAlpha = tell ? 0.14 + charge * 0.22 : 0.22;
    this.fillRuns(runs);
    ctx.globalAlpha = 1;

    if (tell) {
      const hot = charge > 0.67;
      // Directional marching guide-rail along the band edges; locks solid in final third.
      const march = (age >> 2) & 3;
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (!(flags[m] & ATK_EDGE_OPEN)) continue;
        const seg = (Math.floor(norm[m] * 20) - march) & 3;
        if (hot || seg < 2 || norm[m] > 0.9) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Creeping tentacle grows to 82%, then coils back in the final third before whipping!
      const reach = !hot ? 0.28 + ease(charge / 0.67) * 0.54 : 0.82 - ((charge - 0.67) / 0.33) * 0.24;
      const freq = hot ? 14 : 9;
      const speed = hot ? 0.26 : 0.13;
      const amp = hot ? 3.8 : 2.6;
      const thick = hot ? 4.2 : 3.4;

      // Solid unbroken dark tentacle body creeping inside the shaded band.
      ctx.fillStyle = PALETTE.purple;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] > reach) continue;
        const w = Math.sin(norm[m] * freq - age * speed) * amp * Math.min(1, norm[m] * 3);
        const halfW = Math.max(2.6, thick * (1.2 - 0.35 * (norm[m] / Math.max(0.1, reach))));
        if (Math.abs(sideSign[m] - w) <= halfW) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Bright dorsal scales along the creeping tentacle.
      ctx.fillStyle = hot ? PALETTE.purpleCrest : PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] > reach) continue;
        const w = Math.sin(norm[m] * freq - age * speed) * amp * Math.min(1, norm[m] * 3);
        const dLine = Math.abs(sideSign[m] - w);
        if (dLine <= 2.2 && (norm[m] > reach - 0.15 || ((Math.floor(norm[m] * 16) & 1) === 0))) {
          ctx.rect(xs[m], ys[m], TILE, TILE);
        }
      }
      ctx.fill();

      // Sharp barbed head right at the creeping tentacle tip.
      ctx.fillStyle = PALETTE.purpleCrest;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] > reach || norm[m] < reach - 0.11) continue;
        const w = Math.sin(norm[m] * freq - age * speed) * amp * Math.min(1, norm[m] * 3);
        if (Math.abs(sideSign[m] - w) <= 3.6) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Restrained green glint on the tentacle tip + far target mark in the final third.
      ctx.fillStyle = hot ? accent : PALETTE.wall;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        const atTip = norm[m] <= reach && norm[m] >= reach - 0.055 && latDist[m] <= 3.2;
        const farTick = hot && (flags[m] & ATK_EDGE_OPEN) && norm[m] > 0.93 && (hashes[m] & 1) === 0;
        if (atTip || farTick) ctx.rect(xs[m] + 1, ys[m] + 1, 2, 2);
      }
      ctx.fill();
      return;
    }

    // Strike: whip snaps out in arrival order!
    const snapped = sweep > maxAt;
    const tipBand = 0.11;

    // Subtle remaining guide edge ahead of the whip tip.
    if (!snapped) {
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep && (flags[m] & ATK_EDGE_OPEN)) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
    }

    // Solid tentacle body (hit tiles).
    ctx.fillStyle = PALETTE.purple;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    // Segmented dorsal ridge along the spine of the tentacle.
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      if (latDist[m] <= 3.0 || (flags[m] & ATK_EDGE_OPEN)) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Sucker / barb notches along one flank for unmistakable tentacle silhouette.
    ctx.fillStyle = PALETTE.ink;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      if (sideSign[m] > 2.2 && sideSign[m] < 6.5 && ((Math.floor(norm[m] * 14) & 1) === 0)) {
        ctx.rect(xs[m] + 1, ys[m] + 1, 2, 2);
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    // Bright spine pulse + blazing whip-tip crest.
    ctx.fillStyle = PALETTE.purpleCrest;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      const isTip = sweep - at[m] < tipBand || (snapped && norm[m] > 0.86);
      const isScale = latDist[m] <= 2.2 && ((Math.floor(norm[m] * 14) & 1) === 0);
      if (isTip || isScale) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // White-hot spear tip while whipping + whip-crack glint right after landing.
    ctx.fillStyle = PALETTE.wall;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      const head = !snapped && sweep - at[m] < 0.045 && latDist[m] <= 4.5;
      const crack = snapped && sweep < maxAt + 0.32 && norm[m] > 0.92 && (flags[m] & ATK_EDGE_OPEN);
      if (head || crack) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Crisp uncommon-green barb accent right behind the whip tip.
    ctx.fillStyle = accent;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      const tipSpark = !snapped && sweep - at[m] >= 0.045 && sweep - at[m] < 0.095 && latDist[m] <= 2.4;
      const endSpark = snapped && norm[m] > 0.88 && latDist[m] <= 2.4 && (hashes[m] & 1) === 0;
      if (tipSpark || endSpark) ctx.rect(xs[m] + 1, ys[m] + 1, 2, 2);
    }
    ctx.fill();
  }

  // ---------- 3. JAWS (rare): pixel teeth snapping shut from both lips ----------
  drawJaws(dz, d, tick) {
    const { ctx } = this;
    const { n, xs, ys, at, norm, flags, runs, teeth, maxAt } = d;
    const { phase, charge, sweep, recede } = dz;
    const age = tick - dz.start;
    const tell = phase === 'tell', receding = phase === 'recover';
    const accent = TIER_COLOR.rare;

    if (receding) {
      // Mouth loosens and recedes; teeth sink straight away.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.32 * recede;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] <= recede) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, recede * 1.4);
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] <= recede && (norm[m] > recede - 0.14 || (flags[m] & ATK_EDGE_OPEN))) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      // Teeth shrink down and fade cleanly as they sink back into the receding gums.
      const closed = Math.min(1, Math.max(0, sweep / maxAt));
      const sinkLen = 9 * recede;
      if (sinkLen >= 2) {
        ctx.globalAlpha = Math.min(1, recede * 1.15);
        this.drawJawTeeth(teeth, closed * (0.25 + 0.75 * recede), sinkLen, PALETTE.wall, null);
        ctx.globalAlpha = 1;
      }
      return;
    }

    if (tell) {
      const hot = charge > 0.67;
      // Mouth interior wash: darker than lunge so the ring reads as an open maw.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.24 + charge * 0.24;
      this.fillRuns(runs);

      // Deep dark throat band along the bite midline (norm > 0.45).
      ctx.fillStyle = PALETTE.ink;
      ctx.globalAlpha = 0.12 + charge * 0.18;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] > 0.42) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Thick dark gumlines along both near & far lips where the teeth root.
      ctx.fillStyle = PALETTE.purple;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] < 0.18) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();

      ctx.fillStyle = hot && ((age >> 2) & 1) === 0 ? PALETTE.purpleCrest : PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (flags[m] & ATK_EDGE_OPEN) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();

      // Pixel teeth emerge along both lips and lengthen with charge (chattering slightly in final third).
      const jitter = hot ? (((age >> 1) & 1) ? 0.04 : 0) : 0;
      const toothLen = 5 + ease(charge) * 7;
      const tipGlint = hot && ((age >> 2) & 1) === 0 ? accent : null;
      this.drawJawTeeth(teeth, jitter, toothLen, PALETTE.wall, tipGlint);
      return;
    }

    // Strike: both jaw halves slam inward along `arrival`, meeting at sweep = 0.5 (maxAt).
    const p = clamp01(sweep / maxAt);
    const clamped = sweep >= maxAt;

    // Remaining un-bitten mouth gap (while jaws are still closing).
    if (!clamped) {
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep && norm[m] > 0.55) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Solid closing jaw flesh for all hit tiles.
    ctx.fillStyle = PALETTE.purple;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    // Crisp outer lips & advancing gum front.
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      if ((flags[m] & ATK_EDGE_OPEN) || sweep - at[m] < 0.09) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Bite-seam impact flash right after clamping shut.
    if (clamped) {
      const flash = sweep < maxAt + 0.18;
      ctx.fillStyle = flash ? accent : PALETTE.purpleCrest;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] > 0.86) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
    } else {
      ctx.fillStyle = PALETTE.purpleCrest;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] <= sweep && sweep - at[m] < 0.05) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
    }

    // Teeth ride the closing jaw front and interlock right across the bite midline!
    const snapAccent = clamped && sweep < maxAt + 0.22 ? accent : null;
    this.drawJawTeeth(teeth, p, clamped ? 10 : 12, PALETTE.wall, snapAccent);
  }

  // Batched crisp pixel fangs along both jaw lips (2-3 fill calls total).
  drawJawTeeth(teeth, progress, lengthPx, bodyColor, accentColor) {
    if (!teeth.length || lengthPx < 2) return;
    const { ctx } = this;
    const steps = lengthPx >= 8.5 ? 3 : lengthPx >= 4.5 ? 2 : 1;

    // Pass 1: crisp 1px dark ink outline behind every stepped fang block.
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    for (let i = 0; i < teeth.length; i++) {
      const t = teeth[i];
      const travel = progress * Math.max(0, t.span - 4);
      const bx = t.x + t.nx * travel, by = t.y + t.ny * travel;
      // Sleek tapered fang: 6x6 -> 4x4 -> 2x2 body (8x8? no, 6x6 -> 5x5 -> 4x4 ink outline!)
      const x0 = Math.round(bx / 2) * 2, y0 = Math.round(by / 2) * 2;
      ctx.rect(x0 - 3, y0 - 3, 6, 6);
      if (steps >= 2) {
        const d1 = lengthPx * 0.45;
        const x1 = Math.round((bx + t.nx * d1) / 2) * 2, y1 = Math.round((by + t.ny * d1) / 2) * 2;
        ctx.rect(x1 - 3, y1 - 3, 6, 6);
      }
      if (steps >= 3) {
        const d2 = lengthPx * 0.85;
        const x2 = Math.round((bx + t.nx * d2) / 2) * 2, y2 = Math.round((by + t.ny * d2) / 2) * 2;
        ctx.rect(x2 - 2, y2 - 2, 4, 4);
      }
    }
    ctx.fill();

    // Pass 2: cream-white pixel fang bodies tapering sharply inward.
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    for (let i = 0; i < teeth.length; i++) {
      const t = teeth[i];
      const travel = progress * Math.max(0, t.span - 4);
      const bx = t.x + t.nx * travel, by = t.y + t.ny * travel;
      const x0 = Math.round(bx / 2) * 2, y0 = Math.round(by / 2) * 2;
      ctx.rect(x0 - 2, y0 - 2, 4, 4);
      if (steps >= 2) {
        const d1 = lengthPx * 0.45;
        const x1 = Math.round((bx + t.nx * d1) / 2) * 2, y1 = Math.round((by + t.ny * d1) / 2) * 2;
        ctx.rect(x1 - 2, y1 - 2, 4, 4);
      }
      if (steps >= 3 && !accentColor) {
        const d2 = lengthPx * 0.85;
        const x2 = Math.round((bx + t.nx * d2) / 2) * 2, y2 = Math.round((by + t.ny * d2) / 2) * 2;
        ctx.rect(x2 - 1, y2 - 1, 2, 2);
      }
    }
    ctx.fill();

    // Optional crisp tier-colored glint on fang tips.
    if (accentColor && steps >= 3) {
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      for (let i = 0; i < teeth.length; i++) {
        const t = teeth[i];
        const travel = progress * Math.max(0, t.span - 4);
        const bx = t.x + t.nx * travel, by = t.y + t.ny * travel;
        const d2 = lengthPx * 0.85;
        const x2 = Math.round((bx + t.nx * d2) / 2) * 2, y2 = Math.round((by + t.ny * d2) / 2) * 2;
        ctx.rect(x2 - 1, y2 - 1, 2, 2);
      }
      ctx.fill();
    }
  }

  // ---------- 4. TIDAL WAVE (epic): rising swell bands + curling crest + foaming roll ----------
  drawWave(dz, d, tick) {
    const { ctx } = this;
    const { n, xs, ys, at, norm, flags, hashes, runs, maxAt } = d;
    const { phase, charge, sweep, recede } = dz;
    const age = tick - dz.start;
    const tell = phase === 'tell', receding = phase === 'recover';
    const accent = TIER_COLOR.epic;

    if (receding) {
      // Ebbing tide with receding sea-foam edge.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.28 * recede;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] <= recede) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, recede * 1.3);
      ctx.fillStyle = PALETTE.purpleCrest;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] <= recede && norm[m] > recede - 0.07) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.fillStyle = PALETTE.wall;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (norm[m] <= recede && norm[m] > recede - 0.05 && (hashes[m] & 3) === 0) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      return;
    }

    if (tell) {
      const hot = charge > 0.67;
      // Layer 1: full lethal zone wash (honest danger across the full 108px reach).
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.14 + charge * 0.12;
      this.fillRuns(runs);

      // Layer 2 & 3: rising darkening swell bands pushing outward from the flood.
      const band1 = 0.20 + charge * 0.52;
      const band2 = charge * 0.42;
      ctx.globalAlpha = 0.14 + charge * 0.10;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (norm[m] < band1) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();

      if (band2 > 0.04) {
        ctx.globalAlpha = 0.18 + charge * 0.10;
        ctx.beginPath();
        for (let m = 0; m < n; m++) if (norm[m] < band2) ctx.rect(xs[m], ys[m], TILE, TILE);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Rolling contour wave-ripples marching steadily toward the far edge.
      const scroll = age * (hot ? 0.024 : 0.014);
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        const w = ((norm[m] * 3.5 - scroll) % 1 + 1) % 1;
        if (w < 0.095) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Far-edge crest line with curling wave-lip!
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if ((flags[m] & ATK_EDGE_FAR) || norm[m] > 0.90) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Outer crest highlight + inward curling wave-hooks along the far lip.
      ctx.fillStyle = hot ? accent : PALETTE.purpleCrest;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        const isFarLip = (flags[m] & ATK_EDGE_FAR) || norm[m] > 0.94;
        const isCurl = norm[m] > 0.84 && norm[m] <= 0.94 && ((hashes[m] + (age >> 3)) & 7) < (hot ? 3 : 2);
        if (isFarLip || isCurl) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Crisp whitecap curl pixels building cleanly along the far crest lip.
      ctx.fillStyle = PALETTE.wall;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        const farCurl = norm[m] > 0.88 && ((flags[m] & ATK_EDGE_FAR) || norm[m] > 0.93) && ((hashes[m] & 3) < (hot ? 2 : 1));
        if (farCurl) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
      return;
    }

    // Strike: massive foaming wall of purple rolling forward across the hall!
    const crashed = sweep > maxAt;
    // Unhit floor ahead of the wave still shows shaded danger + far stop crest.
    if (!crashed) {
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep && (flags[m] & ATK_EDGE_FAR)) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
    }

    // Solid deluge body behind the breaking wave wall.
    ctx.fillStyle = PALETTE.purple;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep - 0.16) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    // Deep turbulent trough streaks inside the solid body.
    ctx.fillStyle = PALETTE.ink;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep - 0.18) continue;
      const trough = (((norm[m] * 5 - age * 0.04) % 1) + 1) % 1;
      if (trough < 0.14 && (hashes[m] & 1) === 0) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    // Thick rising wave wall (purpleEdge).
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      const lag = sweep - at[m];
      if (lag >= 0.065 && lag < 0.175) ctx.rect(xs[m], ys[m], TILE, TILE);
      else if (crashed && norm[m] > 0.80 && norm[m] <= 0.90) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Thick breaking crest (purpleCrest).
    ctx.fillStyle = PALETTE.purpleCrest;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      const lag = sweep - at[m];
      if ((lag >= 0 && lag < 0.065) || (crashed && norm[m] > 0.90)) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Epic-violet spray & inner crest highlights.
    const churn = (age >> 1) & 15;
    ctx.fillStyle = accent;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      const lag = sweep - at[m];
      const h = (hashes[m] + churn * 17) & 15;
      if (lag >= 0.025 && lag < 0.11 && h < 5) ctx.rect(xs[m], ys[m], TILE, TILE);
      else if (crashed && norm[m] > 0.86 && h < 5) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Crisp cream-white FOAM pixels on the breaking crest + trailing flecks + forward spray!
    ctx.fillStyle = PALETTE.wall;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      const lag = sweep - at[m];
      const h = (hashes[m] + churn * 31) & 15;
      if (lag >= 0 && lag < 0.042 && h < 10) {
        ctx.rect(xs[m], ys[m], TILE, TILE);
      } else if (lag >= 0.042 && lag < 0.16 && h < 2) {
        ctx.rect(xs[m], ys[m], TILE, TILE);
      } else if (!crashed && lag < 0 && lag > -0.055 && h < 2) {
        // Forward spray strictly on lethal tiles ahead of the crest.
        ctx.rect(xs[m] + 1, ys[m] + 1, 2, 2);
      } else if (crashed && norm[m] > 0.91 && h < 8) {
        ctx.rect(xs[m], ys[m], TILE, TILE);
      }
    }
    ctx.fill();
  }

  // ---------- 5. ERUPTION (legendary): radiating cracks + pulsing vent + burst ring + debris ----------
  drawEruption(dz, d, tick) {
    const { ctx } = this;
    const { n, xs, ys, at, norm, flags, hashes, runs, cx, cy, range, cracks, debris, droplets, maxAt } = d;
    const { phase, charge, sweep, recede } = dz;
    const age = tick - dz.start;
    const tell = phase === 'tell', receding = phase === 'recover';
    const gold = TIER_COLOR.legendary;

    if (receding) {
      // Cooling blast pool breaks up jaggedly toward the vent as recede drops 1 -> 0.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.30 * recede;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        const jitter = (hashes[m] / 255) * 0.22;
        if (norm[m] <= recede + 0.05 - jitter) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Fading dark fissure cracks.
      ctx.fillStyle = PALETTE.ink;
      ctx.globalAlpha = 0.50 * recede;
      ctx.beginPath();
      for (let c = 0; c < cracks.length; c++) {
        if (cracks[c].rn <= recede + 0.2) ctx.rect(cracks[c].x, cracks[c].y, TILE, TILE);
      }
      ctx.fill();
      ctx.globalAlpha = 1;

      // Falling droplets raining back onto the disc (clean pixel drops, no racer-like boxes).
      const fallT = 1 - recede; // 0 -> 1
      for (let pass = 0; pass < 3; pass++) {
        ctx.fillStyle = pass === 0 ? PALETTE.purple : pass === 1 ? PALETTE.purpleCrest : gold;
        ctx.beginPath();
        for (let i = 0; i < droplets.length; i++) {
          const p = droplets[i];
          if (p.tone !== pass) continue;
          const u = clamp01((fallT - p.phase) / (1 - p.phase));
          const curY = Math.round((p.y - p.drop * (1 - u * u)) / 2) * 2;
          if (u > 0.84) {
            // Tiny landing splash pixel pair.
            ctx.rect(p.x - 2, p.y, 4, 2);
          } else {
            // Tapered pixel droplet: 4x4 drop + 2x2 trailing tail above.
            ctx.rect(p.x - 2, curY - 2, 4, 4);
            ctx.rect(p.x - 1, curY - 4, 2, 2);
          }
        }
        ctx.fill();
      }
      return;
    }

    if (tell) {
      const hot = charge > 0.65;
      // Honest danger disc wash.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.14 + charge * 0.20;
      this.fillRuns(runs);
      ctx.globalAlpha = 1;

      // Stepped outer perimeter: dotted early, locking solid in the final third.
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        if (!(flags[m] & ATK_EDGE_OPEN)) continue;
        if (hot || ((hashes[m] + (age >> 3)) & 1) === 0) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();

      // Final-third gold perimeter ticks at crisp cardinal/diagonal beats.
      if (hot) {
        ctx.fillStyle = ((age >> 2) & 1) === 0 ? gold : PALETTE.purpleCrest;
        ctx.beginPath();
        for (let m = 0; m < n; m++) {
          if ((flags[m] & ATK_EDGE_OPEN) && (hashes[m] & 7) === 0) ctx.rect(xs[m], ys[m], TILE, TILE);
        }
        ctx.fill();
      }

      // Pixel cracks radiate from the vent centre and grow outward with `charge`.
      const crackReach = 0.16 + ease(charge) * 0.86;
      const magmaReach = Math.max(0, (charge - 0.22) * 1.15);

      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      for (let c = 0; c < cracks.length; c++) {
        const cr = cracks[c];
        if (cr.rn <= crackReach) ctx.rect(cr.x, cr.y, TILE, TILE);
      }
      ctx.fill();

      // Inner pressurized violet & molten gold veins seeping steadily outward along cracks.
      if (magmaReach > 0.05) {
        ctx.fillStyle = PALETTE.purpleCrest;
        ctx.beginPath();
        for (let c = 0; c < cracks.length; c++) {
          const cr = cracks[c];
          if (cr.rn <= crackReach * magmaReach) ctx.rect(cr.x + 1, cr.y + 1, 2, 2);
        }
        ctx.fill();
      }
      if (charge > 0.48) {
        const goldReach = (charge - 0.42) * 1.15 + (hot ? 0.12 * Math.sin(age * 0.34) : 0);
        ctx.fillStyle = gold;
        ctx.beginPath();
        for (let c = 0; c < cracks.length; c++) {
          const cr = cracks[c];
          if (cr.main && cr.rn <= goldReach) ctx.rect(cr.x + 1, cr.y + 1, 2, 2);
        }
        ctx.fill();
      }

      // Pulsing octagonal pixel caldera/vent at (cx, cy).
      const pulseSpeed = hot ? 0.34 : 0.15;
      const pulse = 0.5 + 0.5 * Math.sin(age * pulseSpeed);
      const outerR = Math.round((10 + charge * 6 + pulse * 3) / 2) * 2;
      const midR = Math.max(4, outerR - 4);
      const innerR = Math.round((4 + charge * 4 + pulse * 2) / 2) * 2;
      const drawOct = (r) => {
        const cut = r >= 10 ? 4 : 2;
        ctx.fillRect(cx - r, cy - r + cut, r * 2, (r - cut) * 2);
        ctx.fillRect(cx - r + cut, cy - r, (r - cut) * 2, r * 2);
      };

      ctx.fillStyle = PALETTE.ink;
      drawOct(outerR);
      ctx.fillStyle = PALETTE.purple;
      drawOct(outerR - 2);
      ctx.fillStyle = PALETTE.purpleEdge;
      drawOct(midR);
      ctx.fillStyle = hot ? gold : PALETTE.purpleCrest;
      drawOct(innerR);
      if (pulse > 0.35 || hot) {
        const coreR = Math.max(2, innerR - 2);
        ctx.fillStyle = hot ? PALETTE.wall : gold;
        ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);
      }
      return;
    }

    // Strike: explosive burst ring expands outward with `sweep` + chunky flying debris!
    const expanded = sweep > maxAt;
    if (!expanded) {
      // Unhit outer disc still reads as lethal (with its cracks) until the burst ring swallows it.
      ctx.fillStyle = PALETTE.purple;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let c = 0; c < cracks.length; c++) {
        const cr = cracks[c];
        if (cr.rn * maxAt > sweep) ctx.rect(cr.x, cr.y, TILE, TILE);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.beginPath();
      for (let m = 0; m < n; m++) if (at[m] > sweep && (flags[m] & ATK_EDGE_OPEN)) ctx.rect(xs[m], ys[m], TILE, TILE);
      ctx.fill();
    }

    // Solid dark purple blast interior.
    ctx.fillStyle = PALETTE.purple;
    ctx.beginPath();
    for (let m = 0; m < n; m++) if (at[m] <= sweep) ctx.rect(xs[m], ys[m], TILE, TILE);
    ctx.fill();

    // Churning concentric shockwaves + outer perimeter after the burst reaches the edge.
    const shockPhase = expanded ? ((sweep - maxAt) / (1 - maxAt)) : 0;
    const ripple = (shockPhase * 2.2) % 1;
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      const lag = sweep - at[m];
      const isCollar = lag >= 0.06 && lag < 0.14;
      const isAfterRipple = expanded && Math.abs(norm[m] - ripple) < 0.10;
      if (isCollar || isAfterRipple || (flags[m] & ATK_EDGE_OPEN)) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    // Glowing cracks burning through the erupted pool.
    ctx.fillStyle = PALETTE.purpleCrest;
    ctx.beginPath();
    for (let c = 0; c < cracks.length; c++) {
      const cr = cracks[c];
      if (cr.rn * maxAt <= sweep) ctx.rect(cr.x + 1, cr.y + 1, 2, 2);
    }
    ctx.fill();

    // Blazing expanding burst ring (purpleCrest + gold sparks + crisp cream leading rim).
    const ringActive = sweep <= maxAt + 0.16;
    ctx.fillStyle = PALETTE.purpleCrest;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      const lag = sweep - at[m];
      if ((ringActive && lag < 0.075) || (expanded && norm[m] > 0.88 && sweep < maxAt + 0.30)) {
        ctx.rect(xs[m], ys[m], TILE, TILE);
      }
    }
    ctx.fill();

    // Legendary gold sparks embedded along the burst ring & rim.
    ctx.fillStyle = gold;
    ctx.beginPath();
    for (let m = 0; m < n; m++) {
      if (at[m] > sweep) continue;
      const lag = sweep - at[m];
      const onRing = ringActive && lag < 0.055 && (hashes[m] & 3) === 0;
      const onRim = expanded && (flags[m] & ATK_EDGE_OPEN) && ((hashes[m] + (age >> 2)) & 3) === 0;
      if (onRing || onRim) ctx.rect(xs[m], ys[m], TILE, TILE);
    }
    ctx.fill();

    if (ringActive) {
      ctx.fillStyle = PALETTE.wall;
      ctx.beginPath();
      for (let m = 0; m < n; m++) {
        const lag = sweep - at[m];
        if (lag >= 0 && lag < 0.028 && (hashes[m] & 1) === 0) ctx.rect(xs[m], ys[m], TILE, TILE);
      }
      ctx.fill();
    }

    // Blazing caldera core at the vent.
    const ventR = expanded ? Math.round((12 - shockPhase * 4) / 2) * 2 : 14;
    ctx.fillStyle = PALETTE.purpleCrest;
    ctx.fillRect(cx - ventR, cy - ventR, ventR * 2, ventR * 2);
    const goldR = Math.max(4, ventR - 4);
    ctx.fillStyle = gold;
    ctx.fillRect(cx - goldR, cy - goldR, goldR * 2, goldR * 2);
    const hotR = Math.max(2, goldR - 2);
    ctx.fillStyle = PALETTE.wall;
    ctx.fillRect(cx - hotR, cy - hotR, hotR * 2, hotR * 2);

    // Chunky flying pixel debris erupting from the vent (flat house-style clods, never racer-like).
    ctx.fillStyle = PALETTE.ink;
    ctx.globalAlpha = 0.30;
    ctx.beginPath();
    for (let i = 0; i < debris.length; i++) {
      const p = debris[i];
      const u = (sweep - p.delay) / (1 - p.delay);
      if (u <= 0 || u >= 0.96) continue;
      const r = 10 + ease(u) * p.distOut;
      const gx = Math.round((cx + Math.cos(p.ang) * r) / 2) * 2;
      const gy = Math.round((cy + Math.sin(p.ang) * r) / 2) * 2;
      ctx.rect(gx - (p.size >> 1), gy, p.size, 2);
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    // Debris chunky bodies by tone (purple clods, crest chunks, cream chips, tiny gold embers).
    const tones = [PALETTE.purple, PALETTE.purpleCrest, PALETTE.wall, gold];
    for (let t = 0; t < 4; t++) {
      ctx.fillStyle = tones[t];
      ctx.beginPath();
      for (let i = 0; i < debris.length; i++) {
        const p = debris[i];
        if (p.tone !== t) continue;
        const u = (sweep - p.delay) / (1 - p.delay);
        if (u <= 0 || u >= 0.96) continue;
        const r = 10 + ease(u) * p.distOut;
        const z = 4 * u * (1 - u) * p.arcH;
        const px = Math.round((cx + Math.cos(p.ang) * r) / 2) * 2;
        const py = Math.round((cy + Math.sin(p.ang) * r - z) / 2) * 2;
        const sz = t === 3 ? 4 : p.size;
        ctx.rect(px - (sz >> 1), py - (sz >> 1), sz, sz);
      }
      ctx.fill();
    }
  }

  // Stepped purple. In a tell the shaded floor and the solid line show exactly
  // how far the lunge will go (the committed endpoint, not a hitbox).
  drawDanger(sim, vis, main) {
    const dz = sim.danger, d = dz.dist;
    const { ctx } = this;
    const stalls = sim.stallRect;
    let lair = null;
    if (dz.alive && stalls) {
      // Let the viewer meet the pursuer before the start delay expires.
      const x = Math.round((stalls.x + stalls.w / 2) / TILE) * TILE;
      const y = Math.ceil((stalls.y + stalls.h + 8) / TILE) * TILE;
      if (vis.y1 > stalls.y + stalls.h) {
        ctx.fillStyle = PALETTE.purple;
        ctx.fillRect(x - stalls.w / 2, y, stalls.w, 24);
        ctx.fillRect(x - stalls.w / 2 + 8, y + 24, stalls.w - 16, 4);
        ctx.fillRect(x - 24, y + 28, 48, 4);
      }
      if (d < 32) lair = { x, y: y + 12 };
    }
    // Once the finish is awake the flood has two arms: ask the act, not the field.
    const act = sim.escape?.wakeTick ? sim.escape : null;
    if (d <= 0 && !act) { this.eyesFrame(sim, main, lair); return; }
    const f = sim.field;
    const at = act ? (i) => d - act.purpleDepth(i, dz) : (i) => f.danger[i];
    const cols = f.cols;
    const viewTop = Math.max(0, Math.floor(vis.y0 / TILE) - 1);
    const viewBot = Math.min(f.rows, Math.ceil(vis.y1 / TILE) + 1);
    const colL = Math.max(0, Math.floor(vis.x0 / TILE) - 1);
    const colR = Math.min(cols, Math.ceil(vis.x1 / TILE) + 1);
    const tell = dz.phase === 'tell', surge = dz.phase === 'surge';
    const band = tell ? 8 + Math.floor(dz.charge * 4) * TILE : surge ? 12 : 6;
    // merged: one path for the whole layer, so a translucent fill has no seams.
    const drawRuns = (lo, hi, merged = false) => {
      if (merged) ctx.beginPath();
      for (let ty = viewTop; ty < viewBot; ty++) {
        let run = -1;
        const row = ty * cols;
        for (let tx = colL; tx <= colR; tx++) {
          let on = false;
          if (tx < colR) {
            const i = row + tx, v = at(i);
            on = f.floor[i] === 1 && v < hi && v >= lo;
          }
          if (on && run < 0) run = tx;
          else if (!on && run >= 0) {
            if (merged) ctx.rect(run * TILE, ty * TILE, (tx - run) * TILE, TILE);
            else ctx.fillRect(run * TILE, ty * TILE, (tx - run) * TILE, TILE + 0.3);
            run = -1;
          }
        }
      }
      if (merged) ctx.fill();
    };
    ctx.fillStyle = PALETTE.purple;
    drawRuns(-Infinity, d - band);
    ctx.fillStyle = PALETTE.purpleEdge;
    drawRuns(d - band, d);
    if (dz.spec && (tell || dz.phase === 'strike' || dz.phase === 'hold' || dz.phase === 'recover')) {
      this.drawAttack(dz, sim.tick, sim);
    } else if (tell || surge) {
      // Shade the floor it is about to take (darker as the tell charges), then
      // a solid stepped line where it stops. 6 px keeps diagonal lines unbroken.
      ctx.globalAlpha = surge ? 0.32 : 0.1 + Math.floor(dz.charge * 3) * 0.08;
      drawRuns(d, dz.reach - 6, true);
      ctx.globalAlpha = 1;
      drawRuns(Math.max(d, dz.reach - 6), dz.reach);
    }
    if (surge) {
      ctx.fillStyle = PALETTE.purpleCrest;
      drawRuns(d - 6, d);
    }
    if (!main) { this.eyesFrame(sim, false, null); return; }
    if (!dz.target || d < 32) { this.eyesFrame(sim, true, lair); return; }

    // Find room for both eyes in the visible front, clear of walls and bricks.
    // The current spot is kept unless it goes invalid or a clearly better spot
    // turns up far away, so the eyes never flicker between two similar places.
    const { target } = dz;
    const st = this.eyes;
    let best = Infinity, ex, ey, cur = Infinity;
    for (let ty = viewTop; ty < viewBot; ty++) for (let tx = colL; tx < colR; tx++) {
      const i = ty * cols + tx, depth = d - at(i);
      if (depth < 20 || depth > 56 || !f.free[i]) continue;
      const x = tx * TILE + 2, y = ty * TILE;
      const cost = (x - target.x) ** 2 + (y - target.y) ** 2 + 8 * (depth - 36) ** 2;
      const isCur = st && st.ax === x && st.ay === y;
      if ((cost >= best && !isCur) || !f.free[i - cols * 2 - 3] || !f.free[i - cols * 2 + 3] ||
          !f.free[i + cols - 3] || !f.free[i + cols + 3]) continue;
      // A bend can put a corner of the face ahead of the solid front.
      if (at(i - cols * 2 - 4) >= d - 4 || at(i - cols * 2 + 4) >= d - 4 ||
          at(i + cols - 4) >= d - 4 || at(i + cols + 4) >= d - 4) continue;
      if (sim.barriers.some((b) => b.alive && x + 20 > b.x && x - 20 < b.x + b.w && y + 12 > b.y && y - 12 < b.y + b.h)) continue;
      if (isCur) cur = cost;
      if (cost < best) { best = cost; ex = x; ey = y; }
    }
    let spot = best < Infinity ? { x: ex, y: ey } : null;
    if (spot && cur < Infinity && Math.hypot(ex - st.ax, ey - st.ay) > EYES.near && best > cur * 0.6) {
      spot = { x: st.ax, y: st.ay };
    }
    this.eyesFrame(sim, true, spot);
  }

  // Eye motion, in race time so pause, slow motion and export all agree:
  // - short moves glide on a critically damped spring (no snap, no overshoot);
  // - a long jump (another branch of the front, through a wall) is a blink:
  //   the lids close, the eyes move while shut, then open at the new spot;
  // - lids, squint and pupils each ease on their own, the pupils a bit faster,
  //   so the look settles a beat after the head arrives.
  eyesFrame(sim, main, spot) {
    const dz = sim.danger;
    let st = this.eyes;
    if (main) {
      if (!st || st.sim !== sim || sim.time < st.t) {
        if (!spot) { this.eyes = null; return; }
        st = this.eyes = { sim, t: sim.time, x: spot.x, y: spot.y, vx: 0, vy: 0, ax: spot.x, ay: spot.y,
          open: 1, squint: 0, brow: 1, px: 0, py: 0, jump: false };
      }
      const dt = Math.min(0.25, sim.time - st.t);
      st.t = sim.time;
      if (spot) {
        st.ax = spot.x; st.ay = spot.y;
        // Already shut (no spot was in view): reopen where the front is now.
        if (st.open <= 0) { st.x = spot.x; st.y = spot.y; st.vx = 0; st.vy = 0; st.jump = false; }
        else if (Math.hypot(spot.x - st.x, spot.y - st.y) > EYES.jump) st.jump = true;
      }
      // Lids: shut for a jump or when there is no spot in view, open otherwise.
      const shut = !spot || st.jump;
      st.open = shut ? Math.max(0, st.open - dt / EYES.close) : Math.min(1, st.open + dt / EYES.open);
      if (st.jump && st.open <= 0) { st.x = st.ax; st.y = st.ay; st.vx = 0; st.vy = 0; st.jump = false; }
      else if (!st.jump && spot) {
        [st.x, st.vx] = spring(st.x, st.vx, spot.x, EYES.omega, dt);
        [st.y, st.vy] = spring(st.y, st.vy, spot.y, EYES.omega, dt);
      }
      const narrow = dz.phase === 'tell' || dz.phase === 'recover';
      st.squint = approach(st.squint, narrow ? 1 : 0, 18, dt);
      st.brow = approach(st.brow, dz.phase === 'recover' ? 0 : 1, 14, dt);
      const tgt = dz.target;
      let nx = 0, ny = 0;
      if (tgt) { const dx = tgt.x - st.x, dy = tgt.y - st.y, l = Math.hypot(dx, dy) || 1; nx = dx / l; ny = dy / l; }
      st.px = approach(st.px, nx, 12, dt);
      st.py = approach(st.py, ny, 12, dt);
    }
    if (st && st.sim === sim && st.open > 0) this.drawEyes(st);
  }

  drawEyes(st) {
    const { ctx } = this;
    const open = 1 - (1 - st.open) * (1 - st.open);    // ease-out: lids snap shut, open softly
    const h = (12 - 4 * st.squint) * open;
    if (h < 0.5) return;
    const yc = st.y + 2;
    for (const side of [-1, 1]) {
      const cx = st.x + side * 10;
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(cx - 8, yc - h / 2, 16, h);
      if (st.brow > 0.05) ctx.fillRect(cx - 4 + side * 4, yc - 10, 8, 4 * st.brow);
      ctx.fillStyle = PALETTE.ink;
      // Pupils look at the target; with nothing to the side they converge a little.
      const ph = Math.min(h, (8 - 4 * st.squint) * open);
      const px = cx - 2 + 3 * st.px - side * (1 - Math.abs(st.px));
      const py = Math.max(yc - h / 2, Math.min(yc + h / 2 - ph, yc - ph / 2 + 2 * st.py));
      ctx.fillRect(px, py, 4, ph);
    }
  }

  // Tiny functional response when a bumper is hit (a few frames).
  drawBumperHits(sim) {
    const { ctx } = this;
    ctx.fillStyle = PALETTE.ink;
    for (const b of sim.bumpers) {
      const age = sim.tick - b.hit;
      if (b.hit < 0 || age > 8) continue;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawBarriers(sim) {
    const { ctx } = this;
    for (const b of sim.barriers) {
      if (!b.alive) continue;
      if (b.color) {
        const def = contestantById(b.color);
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
        ctx.fillStyle = def.color;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        this.drawBricks(b);
      } else {
        const dmg = 1 - b.hp / b.maxHp;
        const hit = sim.tick - b.lastHitTick < 5;
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
        ctx.fillStyle = hit ? PALETTE.greyLight : dmg > 0.6 ? PALETTE.greyDark : dmg > 0.2 ? '#838d9b' : PALETTE.grey;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        this.drawBricks(b);
        if (dmg > 0) this.drawDamage(b, dmg);
      }
    }
  }

  // Brick joints: horizontal courses every ~9px with staggered vertical
  // joints, so breakable blocks read as brickwork (and never as racers).
  drawBricks(b) {
    const { ctx } = this;
    const course = b.h > 12 ? b.h / Math.max(1, Math.round(b.h / 9)) : b.h;
    const rows = Math.max(1, Math.round(b.h / course));
    ctx.strokeStyle = 'rgba(22,23,27,0.6)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i < rows; i++) {
      const y0 = b.y + i * course, y1 = y0 + course;
      if (i > 0) { ctx.moveTo(b.x + 1.5, y0); ctx.lineTo(b.x + b.w - 1.5, y0); }
      const joints = b.w >= 18 ? (i % 2 ? [0.25, 0.75] : [0.5]) : (i % 2 ? [] : [0.5]);
      for (const j of joints) { ctx.moveTo(b.x + b.w * j, y0 + 1.5); ctx.lineTo(b.x + b.w * j, y1 - 1.5); }
    }
    ctx.stroke();
  }

  // Cracks + missing corners, deterministic per block id. No health bars.
  drawDamage(b, dmg) {
    const { ctx } = this;
    let s = (b.id * 9301 + 49297) % 233280;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    ctx.save();
    ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
    ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 0.9;
    const lines = Math.ceil(dmg * 3);
    ctx.beginPath();
    for (let k = 0; k < lines; k++) {
      let x = b.x + rnd() * b.w, y = b.y + rnd() * b.h;
      ctx.moveTo(x, y);
      for (let j = 0; j < 3; j++) { x += (rnd() - 0.5) * 8; y += (rnd() - 0.5) * 8; ctx.lineTo(x, y); }
    }
    ctx.stroke();
    ctx.restore();
    // Chipped corners show through to the floor.
    const chips = dmg > 0.6 ? 2 : dmg > 0.3 ? 1 : 0;
    ctx.fillStyle = PALETTE.floor;
    for (let k = 0; k < chips; k++) {
      const cx = rnd() < 0.5 ? b.x - 1 : b.x + b.w - 2, cy = rnd() < 0.5 ? b.y - 1 : b.y + b.h - 2;
      ctx.fillRect(cx, cy, 3, 3);
    }
  }

  // Flat blade icon, pointing along +x. Black outline, light blade, dark handle.
  drawKnife(x, y, angle, scale = 1) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale);
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 0.9;
    ctx.fillStyle = PALETTE.handle;
    ctx.fillRect(-5.5, -1.4, 5, 2.8); ctx.strokeRect(-5.5, -1.4, 5, 2.8);
    ctx.fillStyle = PALETTE.steel;
    ctx.beginPath();
    ctx.moveTo(-0.5, -1.8); ctx.lineTo(8, -1.8); ctx.lineTo(10.5, 0); ctx.lineTo(8, 1.8); ctx.lineTo(-0.5, 1.8); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawWeaponPickup(sim) {
    const w = sim.weapon;
    if (!w || w.state !== 'ground') return;
    // Lies still on the floor: a small dark marker under it keeps it findable.
    const { ctx } = this;
    ctx.fillStyle = 'rgba(22,23,27,0.1)';
    ctx.fillRect(w.x - 7, w.y - 7, 14, 14);
    this.drawKnife(w.x - 2.5, w.y + 2.5, -Math.PI / 4, 1.05);
  }

  // Short tapering strip behind each racer, translucent, drawn under walls.
  drawTrails(sim, a, update) {
    const { ctx } = this;
    sim.contestants.forEach((c, i) => {
      const t = this.trails[i];
      if (!c.alive || c.finished) { t.n = 0; return; }
      const x = c.px + (c.x - c.px) * a, y = c.py + (c.y - c.py) * a;
      if (update) {
        t.xs[t.head] = x; t.ys[t.head] = y;
        t.head = (t.head + 1) % TRAIL_LEN; t.n = Math.min(t.n + 1, TRAIL_LEN);
      }
      if (t.n < 3) return;
      // Points from newest to oldest.
      const px = [], py = [];
      for (let k = 0; k < t.n; k++) {
        const idx = (t.head - 1 - k + TRAIL_LEN) % TRAIL_LEN;
        px.push(t.xs[idx]); py.push(t.ys[idx]);
      }
      const left = [], right = [];
      const w0 = c.size * 0.42;
      for (let k = 0; k < px.length; k++) {
        const k0 = Math.max(0, k - 1), k1 = Math.min(px.length - 1, k + 1);
        let dx = px[k0] - px[k1], dy = py[k0] - py[k1];
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const w = w0 * (1 - k / (px.length - 1));
        left.push(px[k] - dy * w, py[k] + dx * w);
        right.push(px[k] + dy * w, py[k] - dx * w);
      }
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.moveTo(left[0], left[1]);
      for (let k = 2; k < left.length; k += 2) ctx.lineTo(left[k], left[k + 1]);
      for (let k = right.length - 2; k >= 0; k -= 2) ctx.lineTo(right[k], right[k + 1]);
      ctx.closePath();
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  drawContestants(sim, a, view) {
    const { ctx } = this;
    const aboard = sim.escape?.boarded; // drawn in the windows of the van
    // Eliminated: short fade, then gone (optional small marker).
    for (const c of sim.contestants) {
      if (c.alive) continue;
      const age = sim.time - c.deathTime;
      const s = c.size;
      if (age < 0.22) {
        const k = 1 - age / 0.22;
        ctx.globalAlpha = k;
        const ss = s * (0.7 + 0.3 * k);
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(c.x - ss / 2 - 1, c.y - ss / 2 - 1, ss + 2, ss + 2);
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x - ss / 2, c.y - ss / 2, ss, ss);
        ctx.globalAlpha = 1;
      } else if (view.deathMarkers) {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = c.color; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(c.x - 3, c.y - 3); ctx.lineTo(c.x + 3, c.y + 3); ctx.moveTo(c.x + 3, c.y - 3); ctx.lineTo(c.x - 3, c.y + 3);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    for (const c of sim.contestants) {
      if (!c.alive || aboard?.includes(c.id)) continue;
      const x = c.px + (c.x - c.px) * a, y = c.py + (c.y - c.py) * a;
      const s = c.size;
      // Hard 1px drop shadow, just enough to lift the square off the floor.
      ctx.fillStyle = 'rgba(16,17,20,0.22)';
      ctx.fillRect(x - s / 2 + 0.5, y - s / 2 + 1.5, s + 1, s + 1);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(x - s / 2 - 1, y - s / 2 - 1, s + 2, s + 2);
      ctx.fillStyle = c.color;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      if (c.hasWeapon) {
        const ang = Math.atan2(c.vy, c.vx);
        this.drawKnife(x + Math.cos(ang) * (s / 2 + 3.5), y + Math.sin(ang) * (s / 2 + 3.5), ang, 0.95);
      }
      if (view?.champion === c.id) this.drawCrown(x, y - s / 2 - 0.5, s);
      else if (view?.party) this.drawHat(x, y - s / 2 - 0.5, s, c.id);
    }
  }

  // The reigning champion's crown, standing on (x, y), for a square of size s.
  drawCrown(x, y, s) {
    const { ctx } = this;
    const w = s * 0.86, h = s * 0.5, l = x - w / 2, r = x + w / 2;
    ctx.beginPath();
    ctx.moveTo(l, y); ctx.lineTo(l, y - h); ctx.lineTo(x - w * 0.24, y - h * 0.5); ctx.lineTo(x, y - h * 1.15);
    ctx.lineTo(x + w * 0.24, y - h * 0.5); ctx.lineTo(r, y - h); ctx.lineTo(r, y); ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = Math.max(1.4, s * 0.13); ctx.stroke();
    ctx.fillStyle = '#ffd23f'; ctx.fill();
    ctx.fillStyle = '#c98a12'; ctx.fillRect(l, y - h * 0.22, w, h * 0.22);
  }

  // A paper party hat, standing on (x, y), for a square of size s.
  drawHat(x, y, s, id) {
    const { ctx } = this;
    const w = s * 0.62, h = s * 0.72, n = CONTESTANTS.length;
    const color = CONTESTANTS[(CONTESTANTS.findIndex((c) => c.id === id) + 6) % n].color; // never close to the wearer's own
    const cone = () => { ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y - h); ctx.lineTo(x + w / 2, y); ctx.closePath(); };
    ctx.lineJoin = 'round';
    cone(); ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = Math.max(1.4, s * 0.13); ctx.stroke();
    ctx.fillStyle = color; ctx.fill();
    ctx.fillStyle = '#fffdf6'; // one stripe and the bobble
    ctx.beginPath(); ctx.moveTo(x - w * 0.36, y - h * 0.28); ctx.lineTo(x + w * 0.36, y - h * 0.28); ctx.lineTo(x + w * 0.24, y - h * 0.52); ctx.lineTo(x - w * 0.24, y - h * 0.52); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - h, s * 0.13, 0, Math.PI * 2); ctx.lineWidth = Math.max(0.8, s * 0.06); ctx.stroke(); ctx.fill();
  }

  drawDebugWorld(sim, a) {
    const { ctx } = this;
    const level = this.level;
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(0,200,255,0.7)';
    for (const w of level.walls) ctx.strokeRect(w.x, w.y, w.w, w.h);
    ctx.strokeStyle = 'rgba(255,0,200,0.9)';
    for (const b of sim.barriers) if (b.alive) ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,220,0,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    level.route.forEach((c, i) => { const x = c.x + c.w / 2, y = c.y + c.h / 2; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.font = '8px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    for (const c of level.route) {
      const label = `${c.index} ${c.kind}${c.gate ? ' +' + c.gate : ''}`;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(c.x + 3, c.y + 3, label.length * 4.9 + 4, 10);
      ctx.fillStyle = '#ffe600';
      ctx.fillText(label, c.x + 5, c.y + 4);
    }
    for (const d of level.doors) {
      const mid = (d.a + d.b) / 2;
      const [x, y] = d.orient === 'h' ? [mid, d.pos] : [d.pos, mid];
      ctx.fillStyle = '#ffe600'; ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    const f = level.field;
    ctx.strokeStyle = 'rgba(0,90,255,0.55)'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let ty = 1; ty < f.rows; ty += 4) for (let tx = 1; tx < f.cols; tx += 4) {
      const i = ty * f.cols + tx;
      if (!f.free[i]) continue;
      const x = tx * TILE + 2, y = ty * TILE + 2;
      ctx.moveTo(x, y); ctx.lineTo(x + f.flowX[i] * 6, y + f.flowY[i] * 6);
    }
    ctx.stroke();
    for (const c of sim.contestants) {
      if (!c.alive) continue;
      const x = c.px + (c.x - c.px) * a, y = c.py + (c.y - c.py) * a;
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, c.r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + c.vx * 0.15, y + c.vy * 0.15); ctx.stroke();
      ctx.fillStyle = '#000'; ctx.font = '8px monospace';
      ctx.fillText(`${(c.progress * 100).toFixed(0)}% v${c.speed.toFixed(0)}`, x + 8, y + 6);
    }
  }

  // ---------- text ----------
  setFont(size, family = FONT_LABEL, weight = 700) {
    this.ctx.font = `${weight} ${size}px ${family}`;
  }

  // Text with a thin dark outline for readability over the map (no shadow blur).
  text(str, x, y, { size = 14, color = PALETTE.text, align = 'left', family = FONT_LABEL, weight = 700, outline = 0, spacing = 0 } = {}) {
    const { ctx } = this;
    this.setFont(size, family, weight);
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = spacing ? `${spacing}px` : '0px';
    if (outline) { ctx.lineJoin = 'round'; ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = outline; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  // Multi-colour line, e.g. [["YELLOW", yellow], [" GOT THE BLADE", offwhite]], centred.
  richText(parts, cx, y, { size = 24, outline = 4, family = FONT_LABEL, spacing = 0.5 } = {}) {
    const { ctx } = this;
    this.setFont(size, family, 700);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    const widths = parts.map(([t]) => ctx.measureText(t).width);
    let x = cx - widths.reduce((s, w) => s + w, 0) / 2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    parts.forEach(([t, color], i) => {
      if (outline) { ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = outline; ctx.strokeText(t, x, y); }
      ctx.fillStyle = color; ctx.fillText(t, x, y);
      x += widths[i];
    });
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  // ---------- HUD strip ----------
  drawHud(frame) {
    const { sim, view, pres } = frame;
    if (sim && view.hud) this.drawHudStrip(sim, view.champion);
    // The leader camera can leave the whole front off screen, even in a tell.
    // The finish shows its own attacks here once it is awake, in its own colours.
    const checker = sim?.escape?.checker, finish = !!checker?.spec && (checker.phase === 'tell' || checker.phase === 'strike');
    const dz = finish ? checker : sim?.danger;
    if (dz && !sim.ended && (dz.phase === 'tell' || dz.phase === 'surge' || dz.phase === 'strike')) {
      const { ctx } = this;
      const isStrike = dz.phase === 'strike' || dz.phase === 'surge';
      const charge = dz.phase === 'tell' ? dz.charge : 1;
      const tier = dz.spec?.tier || 'common';
      const tierColor = TIER_COLOR[tier];
      const rank = TIER_RANK[tier] || 0;
      const hot = charge >= 0.67 || isStrike;
      const [back, fill, crest] = finish ? [PALETTE.void, PALETTE.checkB, PALETTE.checkA] : [PALETTE.purple, PALETTE.purpleEdge, PALETTE.purpleCrest];
      const x = VIEW_W / 2;
      const half = dz.spec ? 80 : 48;
      const top = 39, h = 24;

      // Crisp dark backing frame so the pill lifts cleanly off the void HUD strip.
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(x - half - 1, top - 1, half * 2 + 2, h + 2);
      ctx.fillStyle = back;
      ctx.fillRect(x - half, top, half * 2, h);

      // Charge fill (advances during tell; locks solid and bright during strike).
      const fillW = Math.round(half * 2 * charge);
      ctx.fillStyle = fill;
      ctx.fillRect(x - half, top, fillW, h);
      if (!isStrike && fillW > 2 && fillW < half * 2) {
        ctx.fillStyle = hot ? tierColor : crest;
        ctx.fillRect(x - half + fillW - 2, top, 2, h);
      }

      // Rarity framing: subtle bottom bar on common/uncommon, full crisp border on rare+.
      ctx.fillStyle = hot ? tierColor : crest;
      ctx.fillRect(x - half, top + h - 2, half * 2, 2);
      if (rank >= 2 || isStrike) {
        const frameCol = isStrike && dz.sweep < 0.22 ? PALETTE.wall : tierColor;
        ctx.fillStyle = frameCol;
        ctx.fillRect(x - half, top, half * 2, 2);
        ctx.fillRect(x - half, top, 2, h);
        ctx.fillRect(x + half - 2, top, 2, h);
      }

      // Three charge ticks on each side (clear of even "TIDAL WAVE").
      for (let i = 0; i < 3; i++) {
        const lit = isStrike || charge >= i / 3;
        if (!lit) ctx.globalAlpha = 0.32;
        ctx.fillStyle = !lit ? crest : hot ? tierColor : PALETTE.wall;
        for (const side of [-1, 1]) ctx.fillRect(x + side * (half - 9 - i * 6) - 2, top + 8, 4, 8);
        if (!lit) ctx.globalAlpha = 1;
      }

      this.text(dz.spec ? dz.spec.name.toUpperCase() : 'SURGE', x, top + 12, {
        size: 16, align: 'center', spacing: 1, outline: 2.5,
        color: isStrike ? PALETTE.wall : PALETTE.text,
      });

      const hasPres = pres && Object.prototype.hasOwnProperty.call(pres, 'attackBanner');
      const banner = hasPres ? pres.attackBanner : (dz.spec && view.textOverlays && !pres?.parry && !pres?.lastWords && !pres?.lastWordsList?.length && !(pres?.closeCall && !pres.closeCall.bracketsOnly) && !pres?.hook && !pres?.talk && !pres?.callouts?.length ? { name: dz.spec.name, tier } : null);
      if (banner && view.textOverlays) {
        const bColor = TIER_COLOR[banner.tier] || tierColor;
        this.richText([[`${banner.who || 'PURPLE'}: ${banner.name.toUpperCase()}  `, PALETTE.text], [banner.tier.toUpperCase(), bColor]],
          x, 130, { size: 21 });
      }
    }
    if (pres) this.drawPresentation(frame);
    if (view.safeArea) this.drawSafeArea();
    if (view.debug && frame.debug) this.drawDebugHud(frame.debug);
  }

  drawHudStrip(sim, champion = '') {
    const { ctx } = this;
    const L = 26, R = VIEW_W - 34;
    // Solid band: in follow mode the course scrolls underneath the strip.
    ctx.fillStyle = PALETTE.void;
    ctx.fillRect(0, 0, VIEW_W, 110);
    // Row 1: SEED (left) / TIME (right), label over value.
    this.text('SEED', L, 44, { size: 10, color: PALETTE.muted, spacing: 1.2 });
    this.text(sim.level.seed, L, 58, { size: 13, family: FONT_MONO, weight: 600 });
    this.text('TIME', R, 44, { size: 10, color: PALETTE.muted, align: 'right', spacing: 1.2 });
    this.text(`${sim.time.toFixed(1)}s`, R, 58, { size: 13, family: FONT_MONO, weight: 600, align: 'right' });

    // Roster in fixed colour order, using two rows for larger fields.
    const ordered = CONTESTANTS.map((d) => sim.contestants.find((c) => c.id === d.id)).filter(Boolean);
    const compact = ordered.length > 4;
    const cols = compact ? Math.ceil(ordered.length / 2) : ordered.length;
    const gap = 4, h = compact ? 15 : 18;
    const w = (R - L - gap * (cols - 1)) / cols;
    ordered.forEach((c, i) => {
      const x = L + (i % cols) * (w + gap);
      const top = compact ? 69 + Math.floor(i / cols) * 17 : 72;
      ctx.globalAlpha = c.alive ? 1 : 0.35;
      this.box(x, top, w, h);
      ctx.fillStyle = PALETTE.ink; ctx.fillRect(x + 6, top + 5, 8, 8);
      ctx.fillStyle = c.color; ctx.fillRect(x + 7, top + 6, 6, 6);
      if (champion === c.id) this.drawCrown(x + 10, top + 5.5, 8);
      this.text(c.name, x + 19, top + h / 2 + 0.5, { size: 12, spacing: 0.8 });
      const rx = x + w - 7;
      if (!c.alive) this.text('×', rx, top + h / 2, { size: 13, align: 'right', color: PALETTE.text });
      else if (c.finished) this.text(`#${c.place}`, rx, top + h / 2 + 0.5, { size: 10, family: FONT_MONO, weight: 600, align: 'right' });
      else if (c.hasWeapon) { ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0); this.drawKnife(rx - 10, top + h / 2, 0, 1); }
      ctx.globalAlpha = 1;
    });

    // Row 3: race timeline. Purple = pursuit, markers = racers, checker = finish.
    const bx = L, bw = R - L - 8, by = compact ? 106 : 97, bh = 4;
    ctx.fillStyle = PALETTE.track;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.fillRect(bx, by, bw * Math.min(1, sim.danger.progress), bh);
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (k + j) % 2 ? PALETTE.checkB : PALETTE.checkA;
      ctx.fillRect(bx + bw + 2 + k * 3, by - 1 + j * 3, 3, 3);
    }
    for (const c of ordered) {
      if (!c.alive) continue;
      const px = Math.round(bx + bw * c.progress);
      ctx.fillStyle = PALETTE.ink; ctx.fillRect(px - 2.5, by - 3, 5, bh + 6);
      ctx.fillStyle = c.color; ctx.fillRect(px - 1.5, by - 2, 3, bh + 4);
    }
  }

  // Thin rectangular section: dark fill, 1px border, ~2px corner radius.
  box(x, y, w, h) {
    const { ctx } = this;
    const r = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, r); else ctx.rect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.fillStyle = PALETTE.hudBg; ctx.fill();
    ctx.strokeStyle = PALETTE.hudLine; ctx.lineWidth = 1; ctx.stroke();
  }

  // ---------- intro, countdown, messages, result ----------
  dim(alpha) {
    if (alpha <= 0) return;
    this.ctx.fillStyle = `rgba(12,13,16,${alpha})`;
    this.ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  drawPresentation(frame) {
    const { ctx } = this;
    const { pres, sim } = frame;
    const cx = VIEW_W / 2;
    if (pres.intro !== null && pres.intro !== undefined) {
      const t = pres.intro; // 0..1 over ~1 s
      this.dim(0.45 * clamp01((1 - t) / 0.2));
      const a0 = ease(clamp01(t / 0.12));
      ctx.globalAlpha = a0;
      this.text('WHO WILL SURVIVE?', cx, 392, { size: 34, align: 'center', outline: 4, spacing: 1 });
      CONTESTANTS.slice(0, sim.contestants.length).forEach((def, i) => {
        const k = ease(clamp01((t - 0.12 - i * 0.1) / 0.1));
        if (k <= 0) return;
        ctx.globalAlpha = k;
        const y = 438 + i * 24;
        ctx.fillStyle = PALETTE.ink; ctx.fillRect(cx - 44, y - 7, 14, 14);
        ctx.fillStyle = def.color; ctx.fillRect(cx - 43, y - 6, 12, 12);
        this.text(def.name, cx - 22, y + 0.5, { size: 18, color: PALETTE.text, outline: 3, spacing: 1 });
      });
      ctx.globalAlpha = 1;
    }
    if (pres.hook) {
      // Non-blocking title over the first seconds: says what is going on.
      ctx.globalAlpha = pres.hook.alpha;
      this.text(pres.hook.title || 'WHO ESCAPES THE FLOOD?', cx, 150, { size: 30, align: 'center', outline: 5, spacing: 1 });
      this.text(pres.hook.sub || 'EACH COLOR BREAKS ONLY ITS OWN BRICKS', cx, 176, { size: 13, align: 'center', outline: 3, spacing: 0.9 });
      ctx.globalAlpha = 1;
    }
    if (pres.countdown) {
      const { label, k } = pres.countdown;
      const go = label === 'GO!';
      const inA = ease(clamp01(k / 0.25));
      ctx.globalAlpha = go ? Math.max(0, 1 - k) : inA;
      this.text(go ? 'GO' : label, cx, 440, { size: go ? 64 : 76, family: go ? FONT_LABEL : FONT_MONO, weight: go ? 700 : 600, align: 'center', outline: 5, spacing: go ? 3 : 0 });
      ctx.globalAlpha = 1;
    }
    if (pres.callouts) {
      pres.callouts.forEach((c, i) => {
        const age = c.age;
        const inT = clamp01(age / 0.12);
        const outT = clamp01((c.dur - age) / 0.2);
        ctx.globalAlpha = Math.min(ease(inT), outT);
        const parts = c.parts || [[c.text, c.color]];
        const scale = 0.94 + 0.06 * ease(inT);
        this.richText(parts, cx, 148 + i * 26, { size: 22 * scale, outline: 4 });
        ctx.globalAlpha = 1;
      });
    }
    if (pres.talk) this.drawTalk(pres.talk);
    if (pres.parry) this.drawParryScreen(pres.parry);
    if (pres.closeCall) this.drawCloseCall(pres.closeCall);
    if (pres.scene) this.drawSceneStamp(pres.scene);
    const avoidRects = [];
    if (pres.parry && pres.parry.hit >= -0.02 && pres.parry.hit < pres.parry.stampDur) {
      avoidRects.push({ x0: 44, y0: 126, x1: VIEW_W - 44, y1: 258 });
    }
    if (pres.closeCall && !pres.closeCall.bracketsOnly && pres.closeCall.age >= 0 && pres.closeCall.age < pres.closeCall.dur) {
      avoidRects.push({ x0: 64, y0: 138, x1: VIEW_W - 64, y1: 224 });
    }
    if (pres.lastWordsList?.length) this.drawLastWordsList(pres.lastWordsList, pres.shotSubjects, avoidRects, !!pres.parry);
    else if (pres.lastWords) this.drawLastWords(pres.lastWords, avoidRects);
    if (pres.card) this.drawResult(pres.card, sim);
    if (pres.coverText) this.text(pres.coverText, cx, 170, { size: 40, align: 'center', outline: 5, spacing: 1.5 });
  }

  // Talk box under the HUD strip: the speaker's face on their side, the other one
  // dimmed across from them. The two of a pair keep their sides for the whole talk.
  static TALK = { x: 14, y: 122, w: VIEW_W - 28, h: 76, face: 46, size: 23, line: 25 };

  drawTalk(k) {
    const { ctx } = this;
    const T = Renderer.TALK, { speaker: me, listener } = k;
    const a = Math.min(k.fresh ? ease(clamp01(k.age / 0.16)) : 1, k.last ? clamp01((k.dur - k.age) / 0.16) : 1);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = PALETTE.ink; ctx.fillRect(T.x - 2, T.y - 2, T.w + 4, T.h + 4);
    ctx.fillStyle = '#1b1c22'; ctx.fillRect(T.x, T.y, T.w, T.h);
    ctx.fillStyle = me.color;
    ctx.fillRect(k.side ? T.x + T.w - 4 : T.x, T.y, 4, T.h);
    const at = (side) => (side ? T.x + T.w - 36 : T.x + 36);
    const talking = k.shown < k.text.length;
    this.drawPortrait(me, at(k.side), T.y + T.h / 2 + 3 - (talking ? Math.abs(Math.sin(k.age * 13)) * 2.5 : 0), T.face, k.age);
    if (listener) {
      ctx.globalAlpha = a * 0.4;
      this.drawPortrait(listener, at(1 - k.side), T.y + T.h / 2 + 5, T.face * 0.74, 0);
      ctx.globalAlpha = a;
    }
    const x0 = T.x + (k.side && !listener ? 16 : 70), x1 = T.x + T.w - (k.side || listener ? 70 : 16);
    this.text(me.name, k.side ? x1 : x0, T.y + 13, { size: 12, color: me.color, spacing: 1.4, align: k.side ? 'right' : 'left' });
    const { rows, size } = this.talkRows(k.text, me.persona, x1 - x0);
    const { family, weight } = this.talkFont(me.persona);
    let y = T.y + (rows.length > 1 ? 33 : 45);
    for (const row of rows) {
      const n = Math.max(0, Math.min(row.text.length, k.shown - row.start));
      if (n) this.text(row.text.slice(0, n), k.side ? x1 - row.width : x0, y, { size, family, weight });
      y += T.line;
    }
    ctx.restore();
  }

  drawPortrait(def, x, y, size, age) {
    const { ctx } = this;
    ctx.fillStyle = PALETTE.ink; ctx.fillRect(x - size / 2 - 2, y - size / 2 - 2, size + 4, size + 4);
    ctx.fillStyle = def.color; ctx.fillRect(x - size / 2, y - size / 2, size, size);
    this.lwDrawFace({ x, y, size, age }, def.persona.bubble);
    if (def.crown) this.drawCrown(x, y - size / 2 + 3, size * 0.62);
    else if (def.hat) this.drawHat(x, y - size / 2 + 2, size * 0.62, def.id);
  }

  talkFont(persona) {
    return persona.bubble === 'terminal' ? { family: FONT_MONO, weight: 600 } : { family: FONT_LABEL, weight: persona.case === 'upper' ? 700 : 600 };
  }

  // At most two rows, broken where they are most even; shrinks only if it must.
  talkRows(text, persona, width) {
    const { ctx } = this;
    const { family, weight } = this.talkFont(persona);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    for (let size = persona.bubble === 'terminal' ? 18 : Renderer.TALK.size; ; size--) {
      this.setFont(size, family, weight);
      const w = (s) => ctx.measureText(s).width;
      if (w(text) <= width) return { size, rows: [{ text, start: 0, width: w(text) }] };
      let best = null;
      for (let i = text.indexOf(' '); i > 0; i = text.indexOf(' ', i + 1)) {
        const p = w(text.slice(0, i)), q = w(text.slice(i + 1)), wide = Math.max(p, q);
        if (!best || wide < best.wide) best = { i, p, q, wide };
      }
      if ((best && best.wide <= width) || size <= 12) {
        const i = best?.i ?? text.length;
        return { size, rows: [{ text: text.slice(0, i), start: 0, width: best?.p ?? w(text) }, { text: text.slice(i + 1), start: i + 1, width: best?.q ?? 0 }] };
      }
    }
  }

  // Ivory's parry screen-space choreography: flat hit-frame punch, comic speed-lines,
  // smug monocle-glint face on Ivory, and giant tilted SLAP! starburst stamp.
  drawParryScreen(p) {
    const { ctx } = this;
    const dt = p.hit;
    const cx = VIEW_W / 2;

    // 1. Flat hit-frame border flash right on impact (no glow or blur).
    if (dt >= 0 && dt <= 0.13) {
      const thick = dt < 0.05 ? 9 : Math.round(9 * (1 - (dt - 0.05) / 0.08));
      if (thick >= 2) {
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(0, 0, VIEW_W, thick + 3);
        ctx.fillRect(0, VIEW_H - thick - 3, VIEW_W, thick + 3);
        ctx.fillRect(0, 0, thick + 3, VIEW_H);
        ctx.fillRect(VIEW_W - thick - 3, 0, thick + 3, VIEW_H);
        ctx.fillStyle = dt < 0.045 ? '#fffdf6' : '#ffca54';
        ctx.fillRect(0, 0, VIEW_W, thick);
        ctx.fillRect(0, VIEW_H - thick, VIEW_W, thick);
        ctx.fillRect(0, 0, thick, VIEW_H);
        ctx.fillRect(VIEW_W - thick, 0, thick, VIEW_H);
      }
    }

    // 2. Crisp flat border speed-lines radiating inward from viewport edges on impact.
    if (dt >= 0 && dt <= 0.56) {
      const k = dt < 0.07 ? ease(dt / 0.07) : 1 - ease((dt - 0.07) / 0.49);
      const lenScale = 0.45 + 0.55 * k;
      const spikes = [
        [0, 180, 1, 0.12], [0, 310, 1, 0.04], [0, 520, 1, -0.06], [0, 690, 1, -0.14],
        [VIEW_W, 190, -1, 0.12], [VIEW_W, 340, -1, 0.04], [VIEW_W, 540, -1, -0.06], [VIEW_W, 710, -1, -0.14],
        [110, VIEW_H, 0.18, -1], [430, VIEW_H, -0.18, -1],
      ];
      for (let i = 0; i < spikes.length; i++) {
        const [ox, oy, dx, dy] = spikes[i];
        const l = (42 + (i % 3) * 14) * lenScale;
        const w = (4.5 + (i % 2) * 2) * k;
        if (w < 0.6) continue;
        const nx = -dy, ny = dx;
        ctx.fillStyle = PALETTE.ink;
        ctx.beginPath();
        ctx.moveTo(ox + nx * (w + 1.5), oy + ny * (w + 1.5));
        ctx.lineTo(ox + dx * (l + 4), oy + dy * (l + 4));
        ctx.lineTo(ox - nx * (w + 1.5), oy - ny * (w + 1.5));
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = i % 2 === 0 ? '#ffca54' : '#fffdf6';
        ctx.beginPath();
        ctx.moveTo(ox + nx * w, oy + ny * w);
        ctx.lineTo(ox + dx * l, oy + dy * l);
        ctx.lineTo(ox - nx * w, oy - ny * w);
        ctx.closePath(); ctx.fill();
      }
    }

    // 3. Smug monocle-glinting face on Ivory's zoomed square throughout the shot.
    if (p.focus > 0.35 && p.size >= 14) {
      ctx.save();
      ctx.globalAlpha = clamp01((p.focus - 0.35) / 0.25);
      this.lwDrawParryFace(p);
      ctx.restore();
    }

    // 4. Giant tilted SLAP! comic starburst stamp + subtitle.
    if (dt >= 0.01 && dt < p.stampDur) {
      const age = dt - 0.01;
      const inT = clamp01(age / 0.11);
      const outT = clamp01((p.stampDur - dt) / 0.22);
      const k = inT < 1 ? 2.05 - 1.13 * ease(inT) : 0.92 + 0.08 * ease(clamp01((age - 0.11) / 0.09));
      const sy = 186;
      ctx.save();
      ctx.globalAlpha = ease(outT) * ease(inT);
      ctx.translate(cx, sy);
      ctx.rotate(-0.065);
      ctx.scale(k, k);

      // Jagged 16-point flat comic starburst badge behind SLAP!
      const traceBurst = (rx, ry, rIn, ox, oy) => {
        ctx.beginPath();
        const pts = 16;
        for (let i = 0; i < pts * 2; i++) {
          const a = (i * Math.PI) / pts;
          const sp = i % 2 === 0 ? 1 + (i % 4 === 0 ? 0.1 : -0.04) : rIn;
          const x = ox + Math.cos(a) * rx * sp;
          const y = oy + Math.sin(a) * ry * sp;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };
      ctx.fillStyle = PALETTE.ink;
      traceBurst(138, 52, 0.74, 4, 5); ctx.fill();
      traceBurst(138, 52, 0.74, 0, 0); ctx.fill();
      ctx.fillStyle = '#ffca54';
      traceBurst(130, 46, 0.74, 0, 0); ctx.fill();
      ctx.fillStyle = PALETTE.purple;
      traceBurst(118, 39, 0.76, 0, 0); ctx.fill();
      ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 2;
      traceBurst(114, 36, 0.77, 0, 0); ctx.stroke();

      // Bold SLAP! lettering (flat shadow + crisp gold/cream fill).
      this.text(p.stamp, 2.5, 3.5, { size: 54, align: 'center', spacing: 3, outline: 6, color: PALETTE.ink });
      this.text(p.stamp, 0, 0, { size: 54, align: 'center', spacing: 3, outline: 6, color: '#ffca54' });
      this.text(p.stamp, -1, -1.5, { size: 54, align: 'center', spacing: 3, color: '#fffdf6' });
      ctx.restore();

      // Subtitle underneath the starburst.
      ctx.globalAlpha = ease(outT) * clamp01((age - 0.08) / 0.1);
      const rest = p.label.startsWith('PARRIED ') ? p.label.slice(8) : p.label;
      this.richText([[p.name, '#fffdf6'], [' PARRIED ', '#ffca54'], [rest, '#ded7ef']], cx, 240, { size: 21, outline: 4 });
      ctx.globalAlpha = 1;
    }
  }

  // Ivory's triumphant parry expression: half-lidded smirk, proud handlebar moustache,
  // and a sparkling flat 4-point diamond glint on his monocle.
  lwDrawParryFace(p) {
    const { ctx } = this;
    const u = p.size / 36;
    const ink = PALETTE.ink;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(u, u);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Confident angled brow & half-lidded left eye.
    ctx.strokeStyle = ink; ctx.lineWidth = 2.1;
    ctx.beginPath(); ctx.moveTo(-10.5, -8.5); ctx.lineTo(-3, -6.5); ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(-6.5, -3.5, 2.2, 0, Math.PI * 2); ctx.fill();

    // Monocle on right eye with bright white rim glint.
    ctx.fillStyle = '#fffdf6';
    ctx.beginPath(); ctx.arc(6.5, -4, 4.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(6.5, -3.8, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.9;
    ctx.beginPath(); ctx.arc(6.5, -4, 5.1, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffca54'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(11.4, -2.5); ctx.quadraticCurveTo(13.8, 4.5, 12.2, 11.5); ctx.stroke();

    // Proud upturned handlebar moustache + cocky smirk.
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.quadraticCurveTo(-5, 0.8, -12, 3.8);
    ctx.quadraticCurveTo(-6.5, 8.2, 0, 5.5);
    ctx.quadraticCurveTo(6.5, 8.2, 12, 3.8);
    ctx.quadraticCurveTo(5, 0.8, 0, 3);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(-2, 8.2); ctx.quadraticCurveTo(3.5, 9.6, 7, 6.8); ctx.stroke();

    // Flat 4-point monocle glint diamond (pulses on wind-up and impact).
    const dt = p.hit;
    const glint = (dt >= -0.26 && dt <= -0.02)
      ? Math.sin(clamp01((dt + 0.26) / 0.24) * Math.PI)
      : (dt >= 0 && dt <= 0.45) ? Math.sin(clamp01(dt / 0.45) * Math.PI) : 0;
    if (glint > 0.1) {
      const r = 6.5 * glint, w = 2.1 * glint;
      const gx = 9.5, gy = -7.5;
      const star = (s, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(gx, gy - r * s); ctx.lineTo(gx + w * s, gy - w * s);
        ctx.lineTo(gx + r * s, gy); ctx.lineTo(gx + w * s, gy + w * s);
        ctx.lineTo(gx, gy + r * s); ctx.lineTo(gx - w * s, gy + w * s);
        ctx.lineTo(gx - r * s, gy); ctx.lineTo(gx - w * s, gy - w * s);
        ctx.closePath(); ctx.fill();
      };
      star(1.2, ink);
      star(1.0, '#ffca54');
      star(0.62, '#fffdf6');
    }
    ctx.restore();
  }

  // Close call: a stamp under the top safe line and lock-on brackets on the escaper(s).
  //   cc.label, cc.name, cc.color : 'DODGED THE LASH', the racer's name and colour
  //   cc.tier : tier of the escaped attack (TIER_COLOR); cc.age, cc.dur : seconds since the miss / on screen
  //   cc.x, cc.y, cc.size : the racer on screen (logical px); cc.targets : optional list for multi-escapers
  // "THE FINISH WOKE UP" / "SECRET WAY OUT": big words between two checkered strips.
  drawSceneStamp(s) {
    if (s.age < 0 || s.age >= s.dur) return;
    const { ctx } = this, cx = VIEW_W / 2, y = 176;
    const alpha = clamp01((s.dur - s.age) / 0.2), inT = clamp01(s.age / 0.12), w = Math.round(VIEW_W * ease(inT) / 12) * 12;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(cx - w / 2, y - 42, w, 84);
    for (let i = 0; i < w / 12; i++) {
      ctx.fillStyle = i % 2 ? PALETTE.checkA : PALETTE.checkB;
      ctx.fillRect(cx - w / 2 + i * 12, y - 42, 12, 8);
      ctx.fillStyle = i % 2 ? PALETTE.checkB : PALETTE.checkA;
      ctx.fillRect(cx - w / 2 + i * 12, y + 34, 12, 8);
    }
    ctx.globalAlpha = alpha * inT;
    this.text(s.title, cx, y, { size: 40 + 10 * (1 - ease(inT)), align: 'center', outline: 4, spacing: 1.5, color: PALETTE.text });
    ctx.globalAlpha = 1;
  }

  drawCloseCall(cc) {
    if (cc.age < 0 || cc.age >= cc.dur) return;
    const { ctx } = this;
    const cx = VIEW_W / 2, tint = TIER_COLOR[cc.tier] || TIER_COLOR.common;
    const inT = clamp01(cc.age / 0.1), alpha = clamp01((cc.dur - cc.age) / 0.2);
    if (!cc.bracketsOnly) {
      // Slams in from 1.5x, settles with a small bounce.
      const k = inT < 1 ? 1.5 - 0.56 * ease(inT) : 0.94 + 0.06 * ease(clamp01((cc.age - 0.1) / 0.08));
      ctx.save();
      ctx.globalAlpha = alpha * ease(inT);
      ctx.translate(cx, 172); ctx.scale(k, k); ctx.translate(-cx, -172);
      this.text(cc.stamp || 'CLOSE CALL!', cx, 172, { size: 42, align: 'center', outline: 5, spacing: 2, color: tint });
      ctx.restore();
      ctx.globalAlpha = alpha * clamp01((cc.age - 0.08) / 0.1);
      this.richText(cc.parts || [[cc.name, cc.color], [' ' + cc.label, PALETTE.text]], cx, 206, { size: 20, outline: 4 });
    }
    // Brackets close onto each escaper, flat 4 px arms with an ink edge.
    const targets = cc.targets?.length ? cc.targets : [cc];
    ctx.globalAlpha = alpha * ease(inT);
    for (const tg of targets) {
      const tTint = TIER_COLOR[tg.tier] || tint;
      const half = Math.round(tg.size / 2 + 5 + 14 * (1 - ease(clamp01(cc.age / 0.18))));
      const arm = Math.max(8, Math.round(tg.size * 0.45));
      const x0 = Math.round(tg.x), y0 = Math.round(tg.y);
      for (const [fill, grow] of [[PALETTE.ink, 2], [tTint, 0]]) {
        ctx.fillStyle = fill;
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          const ex = x0 + sx * half, ey = y0 + sy * half;
          const left = sx < 0 ? ex - grow : ex - arm - grow, top = sy < 0 ? ey - grow : ey - 4 - grow;
          ctx.fillRect(left, top, arm + 2 * grow, 4 + 2 * grow);
          ctx.fillRect(sx < 0 ? ex - grow : ex - 4 - grow, sy < 0 ? ey - grow : ey - arm - grow, 4 + 2 * grow, arm + 2 * grow);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  static LW_SAFE = { l: 12, t: 124, b: 760, rTop: 528, rBot: 480, splitY: 480 };
  static LW_STYLES = {
    shout:    { size: 24, family: FONT_LABEL, weight: 700, spacing: 0.5, padX: 20, padY: 11, headH: 0,  minW: 100, maxW: 280, mT: 15, mB: 16, mS: 16 },
    flat:     { size: 18, family: FONT_LABEL, weight: 600, spacing: 0.3, padX: 16, padY: 9,  headH: 0,  minW: 84,  maxW: 280, mT: 4,  mB: 6,  mS: 5  },
    shaky:    { size: 21, family: FONT_LABEL, weight: 700, spacing: 0.4, padX: 16, padY: 10, headH: 0,  minW: 96,  maxW: 280, mT: 8,  mB: 9,  mS: 16 },
    soft:     { size: 20, family: FONT_LABEL, weight: 600, spacing: 0.3, padX: 22, padY: 12, headH: 0,  minW: 108, maxW: 276, mT: 15, mB: 15, mS: 16 },
    loud:     { size: 22, family: FONT_LABEL, weight: 700, spacing: 0.5, padX: 16, padY: 10, headH: 0,  minW: 108, maxW: 276, mT: 16, mB: 12, mS: 10 },
    fancy:    { size: 21, family: FONT_LABEL, weight: 600, spacing: 0.3, padX: 22, padY: 12, headH: 0,  minW: 104, maxW: 276, mT: 12, mB: 13, mS: 13 },
    terminal: { size: 18, family: FONT_MONO,  weight: 600, spacing: 0,   padX: 12, padY: 9,  headH: 15, minW: 126, maxW: 296, mT: 4,  mB: 6,  mS: 5  },
    classic:  { size: 20, family: FONT_LABEL, weight: 600, spacing: 0.3, padX: 22, padY: 10, headH: 0,  minW: 100, maxW: 280, mT: 4,  mB: 6,  mS: 5  },
  };

  // Joint non-overlapping layout for one or more simultaneous speech bubbles.
  drawLastWordsList(list, subjects = null, avoidRects = [], hasParryFace = false) {
    if (!list || !list.length) return;
    if (list.length === 1 && (!avoidRects || !avoidRects.length)) {
      this.drawLastWords(list[0], [], hasParryFace);
      return;
    }
    const { ctx } = this;
    const compact = list.length >= 4;
    const items = [];
    for (const lw of list) {
      if (!lw || lw.dur <= 0 || lw.age < 0 || lw.age >= lw.dur) continue;
      const key = lw.persona?.bubble && Renderer.LW_STYLES[lw.persona.bubble] ? lw.persona.bubble : 'classic';
      const baseSpec = Renderer.LW_STYLES[key];
      const spec = compact
        ? { ...baseSpec, size: Math.round(baseSpec.size * 0.9), maxW: Math.round(baseSpec.maxW * 0.86), padX: Math.max(11, baseSpec.padX - 3), padY: Math.max(7, baseSpec.padY - 2) }
        : baseSpec;
      const alive = lw.alive !== false;
      const inT = clamp01(lw.age / 0.12);
      const inScale = inT < 0.72 ? Math.pow(inT / 0.72, 0.75) * 1.08 : 1.08 - 0.08 * ease((inT - 0.72) / 0.28);
      const outT = clamp01((lw.dur - lw.age) / 0.15);
      const scale = inScale * ease(outT);
      if (scale <= 0.02) continue;

      if (alive && lw.size >= 10 && !(hasParryFace && lw.kind === 'parry')) {
        ctx.save();
        ctx.globalAlpha = Math.min(clamp01(lw.age / 0.07), ease(outT));
        this.lwDrawFace(lw, key);
        ctx.restore();
      }
      const fullText = key === 'flat' ? (lw.text || '').toLowerCase() : (lw.text || '');
      const wrap = this.lwWrapText(fullText, spec, key);
      const lineH = Math.round(spec.size * 1.18);
      const padL = spec.padX + (key === 'flat' ? 6 : 0);
      const padR = spec.padX;
      const bw = Math.max(spec.minW, Math.ceil(wrap.maxW + padL + padR));
      const bh = spec.headH + spec.padY * 2 + wrap.lines.length * lineH;
      const margin = { l: spec.mS, r: spec.mS, t: spec.mT, b: spec.mB };
      items.push({ lw, key, spec, alive, scale, wrap, lineH, padL, padR, bw, bh, margin });
    }
    if (!items.length) return;

    // Sort top-to-bottom (ties left-to-right) so tails stay short and never cross.
    const sorted = [...items].sort((a, b) => a.lw.y - b.lw.y || a.lw.x - b.lw.x);
    const groupMeanX = sorted.reduce((s, it) => s + it.lw.x, 0) / sorted.length;
    const occupied = [...(avoidRects || [])];
    const placedTails = [];
    const racers = (subjects && subjects.length ? subjects : items.map((it) => it.lw)).map((r) => {
      const h = (r.size || 24) / 2 + 5;
      return { id: r.id, x0: r.x - h, y0: r.y - h, x1: r.x + h, y1: r.y + h };
    });
    for (const it of sorted) {
      it.place = this.lwPlaceMulti(it.lw, it.bw, it.bh, it.margin, occupied, racers, items.length > 1, placedTails, groupMeanX);
      occupied.push({
        x0: it.place.bx - it.margin.l, y0: it.place.by - it.margin.t,
        x1: it.place.bx + it.bw + it.margin.r, y1: it.place.by + it.bh + it.margin.b,
      });
      placedTails.push({ x0: it.place.ax, y0: it.place.ay, x1: it.place.tipX, y1: it.place.tipY });
    }
    // Render bubbles with longer tails first so closer bubbles always sit cleanly on top.
    const ordered = [...sorted].sort((a, b) => {
      const da = Math.hypot(a.place.tipX - a.place.ax, a.place.tipY - a.place.ay);
      const db = Math.hypot(b.place.tipX - b.place.ax, b.place.tipY - b.place.ay);
      return db - da;
    });
    for (const it of ordered) this.lwRenderBubble(it);
  }

  // Last words: single speaker (or caller using pres.lastWords directly).
  drawLastWords(lw, avoidRects = [], hasParryFace = false) {
    if (!lw || lw.dur <= 0 || lw.age < 0 || lw.age >= lw.dur) return;
    if (avoidRects && avoidRects.length) {
      this.drawLastWordsList([lw], [lw], avoidRects, hasParryFace);
      return;
    }
    const { ctx } = this;
    const key = lw.persona?.bubble && Renderer.LW_STYLES[lw.persona.bubble] ? lw.persona.bubble : 'classic';
    const spec = Renderer.LW_STYLES[key];
    const alive = lw.alive !== false;

    const inT = clamp01(lw.age / 0.12);
    const inScale = inT < 0.72
      ? Math.pow(inT / 0.72, 0.75) * 1.08
      : 1.08 - 0.08 * ease((inT - 0.72) / 0.28);
    const outT = clamp01((lw.dur - lw.age) / 0.15);
    const scale = inScale * ease(outT);
    if (scale <= 0.02) return;

    if (alive && lw.size >= 10 && !(hasParryFace && lw.kind === 'parry')) {
      ctx.save();
      ctx.globalAlpha = Math.min(clamp01(lw.age / 0.07), ease(outT));
      this.lwDrawFace(lw, key);
      ctx.restore();
    }

    const fullText = key === 'flat' ? (lw.text || '').toLowerCase() : (lw.text || '');
    const wrap = this.lwWrapText(fullText, spec, key);
    const lineH = Math.round(spec.size * 1.18);
    const padL = spec.padX + (key === 'flat' ? 6 : 0);
    const padR = spec.padX;
    const bw = Math.max(spec.minW, Math.ceil(wrap.maxW + padL + padR));
    const bh = spec.headH + spec.padY * 2 + wrap.lines.length * lineH;
    const margin = { l: spec.mS, r: spec.mS, t: spec.mT, b: spec.mB };
    const place = this.lwPlace(lw, bw, bh, margin);
    this.lwRenderBubble({ lw, key, spec, alive, scale, wrap, lineH, padL, padR, bw, bh, margin, place });
  }

  lwRenderBubble(it) {
    const { ctx } = this;
    const { lw, key, spec, alive, scale, wrap, lineH, padL, padR, bw, bh, margin, place } = it;
    let { bx, by, side, ax, ay, tipX, tipY } = place;

    // Deterministic per-style idle motion and post-death sag.
    let tilt = key === 'loud' ? -0.042 : key === 'shout' ? -0.016 : 0;
    let ox = 0, oy = 0;
    const shakeStep = alive ? Math.floor(lw.age * 16) : 0;
    if (alive) {
      if (key === 'shaky') {
        ox = (this.lwHash(1, shakeStep) - 0.5) * 2.8;
        oy = (this.lwHash(2, shakeStep) - 0.5) * 2.8;
      } else if (key === 'soft') {
        oy = Math.sin(lw.age * 3.2) * 2.2;
      }
    } else {
      oy = Math.min(4, Renderer.LW_SAFE.b - (by + bh + margin.b));
      tilt = key === 'loud' ? 0.028 : 0.02;
    }
    bx += ox; by += oy; ax += ox; ay += oy;

    // Scale around the tail tip (or anchor) at full alpha so flat shapes stay seamless.
    const pivX = alive ? tipX : ax;
    const pivY = alive ? tipY : ay;
    ctx.save();
    ctx.translate(pivX, pivY);
    ctx.scale(scale, scale);
    ctx.translate(-pivX, -pivY);

    // Apply style tilt around the bubble centre; map tail tip into tilted space.
    const cx = bx + bw / 2, cy = by + bh / 2;
    let lTipX = tipX, lTipY = tipY;
    if (tilt) {
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.translate(-cx, -cy);
      const dx = tipX - cx, dy = tipY - cy;
      const c = Math.cos(-tilt), s = Math.sin(-tilt);
      lTipX = cx + dx * c - dy * s;
      lTipY = cy + dx * s + dy * c;
    }

    const geom = { bx, by, bw, bh, cx, cy, side, ax, ay, tipX: lTipX, tipY: lTipY, step: shakeStep, alive, spec, padL, padR, lineH };
    this.lwDrawBody(lw, key, geom);
    this.lwDrawText(lw, key, wrap, geom);
    if (!alive) this.lwDrawCracks(lw, key, geom);

    ctx.restore();
  }

  // Place one bubble inside LW_SAFE without overlapping occupied rects (other bubbles/stamps)
  // and strongly preferring not to cover any racer square or cross another bubble/tail.
  lwPlaceMulti(lw, bw, bh, m, occupied, racers, multi, placedTails = [], groupMeanX = lw.x) {
    const S = Renderer.LW_SAFE;
    const ow = bw + m.l + m.r, oh = bh + m.t + m.b;
    const rx = lw.x, ry = lw.y;
    const half = lw.size / 2 + 3;
    const rightFor = (y1) => (y1 > S.splitY ? S.rBot : S.rTop);
    const clamp = (v, lo, hi) => (hi < lo ? lo : v < lo ? lo : v > hi ? hi : v);
    const overlapArea = (a, b, pad = 0) => {
      const ix = Math.min(a.x1 + pad, b.x1) - Math.max(a.x0 - pad, b.x0);
      const iy = Math.min(a.y1 + pad, b.y1) - Math.max(a.y0 - pad, b.y0);
      return ix > 0 && iy > 0 ? ix * iy : 0;
    };
    const segRectLen = (x0, y0, x1, y1, r) => {
      let t0 = 0, t1 = 1;
      const dx = x1 - x0, dy = y1 - y0;
      const clip = (p, q) => {
        if (Math.abs(p) < 1e-6) return q >= 0;
        const t = q / p;
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
        return true;
      };
      if (!(clip(-dx, x0 - r.x0) && clip(dx, r.x1 - x0) && clip(-dy, y0 - r.y0) && clip(dy, r.y1 - y0) && t0 <= t1)) return 0;
      return (t1 - t0) * Math.hypot(dx, dy);
    };
    const segsCross = (a, b) => {
      const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
      const d1 = cross(a.x1 - a.x0, a.y1 - a.y0, b.x0 - a.x0, b.y0 - a.y0);
      const d2 = cross(a.x1 - a.x0, a.y1 - a.y0, b.x1 - a.x0, b.y1 - a.y0);
      const d3 = cross(b.x1 - b.x0, b.y1 - b.y0, a.x0 - b.x0, a.y0 - b.y0);
      const d4 = cross(b.x1 - b.x0, b.y1 - b.y0, a.x1 - b.x0, a.y1 - b.y0);
      return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    };
    // Tail tip always reaches the speaker's edge facing the bubble anchor (no mid-air truncation).
    const computeTail = (ox0, oy0) => {
      const bx = ox0 + m.l, by = oy0 + m.t;
      const bcx = bx + bw / 2, bcy = by + bh / 2;
      const dxC = rx - bcx, dyC = ry - bcy;
      let side;
      if (by + bh <= ry - half + 6) side = 'top';
      else if (by >= ry + half - 6) side = 'bottom';
      else if (Math.abs(dxC) > Math.abs(dyC)) side = dxC > 0 ? 'left' : 'right';
      else side = dyC > 0 ? 'top' : 'bottom';
      const insetH = Math.min(20, bw * 0.28), insetV = Math.min(14, bh * 0.32);
      let ax, ay;
      if (side === 'top') {
        ax = clamp(rx, bx + insetH, bx + bw - insetH); ay = by + bh;
      } else if (side === 'bottom') {
        ax = clamp(rx, bx + insetH, bx + bw - insetH); ay = by;
      } else if (side === 'left') {
        ax = bx + bw; ay = clamp(ry, by + insetV, by + bh - insetV);
      } else {
        ax = bx; ay = clamp(ry, by + insetV, by + bh - insetV);
      }
      const dtx = ax - rx, dty = ay - ry;
      const edgeR = Math.max(4, half - 2);
      const edgeScale = edgeR / Math.max(Math.abs(dtx), Math.abs(dty), 1);
      const tipX = clamp(rx + dtx * edgeScale, 6, VIEW_W - 6);
      const tipY = clamp(ry + dty * edgeScale, 6, VIEW_H - 6);
      return { bx, by, side, ax, ay, tipX, tipY };
    };

    const cands = [];
    const addCand = (ox0, oy0) => {
      if (oy0 < S.t || oy0 + oh > S.b) return;
      const maxR = rightFor(oy0 + oh);
      const x = clamp(ox0, S.l, maxR - ow);
      if (x < S.l || x + ow > maxR) return;
      cands.push({ ox0: x, oy0 });
    };

    // 1. Direct & fanned neighbours around the speaker (above, below, sides, diagonals).
    for (const gap of [16, 9, 28]) {
      for (const sx of [0, -0.45 * ow, 0.45 * ow]) {
        addCand(rx - ow / 2 + sx, ry - half - gap - oh);
        addCand(rx - ow / 2 + sx, ry + half + gap);
      }
      addCand(rx - half - gap - ow, clamp(ry - oh / 2, S.t, S.b - oh));
      addCand(rx + half + gap, clamp(ry - oh / 2, S.t, S.b - oh));
      addCand(rx - half - gap - ow, clamp(ry - oh - 6, S.t, S.b - oh));
      addCand(rx + half + gap, clamp(ry - oh - 6, S.t, S.b - oh));
      addCand(rx - half - gap - ow, clamp(ry + 6, S.t, S.b - oh));
      addCand(rx + half + gap, clamp(ry + 6, S.t, S.b - oh));
    }
    // 2. Stacked above/below/beside any already-placed bubble or stamp.
    for (const r of occupied) {
      for (const tx of [rx - ow / 2, S.l + 4, (S.l + rightFor(r.y1 + oh + 8) - ow) / 2, rightFor(r.y1 + oh + 8) - ow - 4]) {
        addCand(tx, r.y0 - oh - 8);
        addCand(tx, r.y1 + 8);
      }
      for (const ty of [clamp(ry - oh / 2, S.t, S.b - oh), clamp(r.y0, S.t, S.b - oh), clamp(r.y1 - oh, S.t, S.b - oh)]) {
        addCand(r.x0 - ow - 6, ty);
        addCand(r.x1 + 6, ty);
      }
    }
    // 3. Clean vertical sweep inside LW_SAFE as guaranteed non-overlapping fallback.
    for (let y = S.t; y <= S.b - oh; y += 20) {
      const maxR = rightFor(y + oh);
      const span = Math.max(0, maxR - ow - S.l - 4);
      addCand(rx - ow / 2, y);
      addCand(S.l + 2, y);
      addCand(S.l + 2 + span * 0.33, y);
      addCand(S.l + 2 + span * 0.67, y);
      addCand(maxR - ow - 2, y);
    }

    const scoreCand = (c, pad) => {
      const rect = { x0: c.ox0, y0: c.oy0, x1: c.ox0 + ow, y1: c.oy0 + oh };
      let occOverlap = 0;
      for (const o of occupied) occOverlap += overlapArea(rect, o, pad);
      if (occOverlap > 0) return { ok: false, overlap: occOverlap, score: 1e9 + occOverlap };
      let racerHits = 0;
      for (const r of racers) if (overlapArea(rect, r, 0) > 0) racerHits++;
      const tail = computeTail(c.ox0, c.oy0);
      let tailCross = 0;
      for (const o of occupied) tailCross += segRectLen(tail.ax, tail.ay, tail.tipX, tail.tipY, o);
      let tailCover = 0;
      for (const pt of placedTails) tailCover += segRectLen(pt.x0, pt.y0, pt.x1, pt.y1, rect);
      let tailTailCross = 0;
      const seg = { x0: tail.ax, y0: tail.ay, x1: tail.tipX, y1: tail.tipY };
      for (const pt of placedTails) if (segsCross(seg, pt)) tailTailCross++;
      let tailRacerCross = 0;
      for (const r of racers) if (r.id !== lw.id) tailRacerCross += segRectLen(tail.ax, tail.ay, tail.tipX, tail.tipY, r);
      const cx = c.ox0 + ow / 2, cy = c.oy0 + oh / 2;
      const dist = Math.hypot(cx - rx, cy - ry);
      const tailLen = Math.hypot(tail.tipX - tail.ax, tail.tipY - tail.ay);
      const naturalSide = (ry < (S.t + S.b) * 0.48 && cy < ry) || (ry >= (S.t + S.b) * 0.48 && cy > ry) ? -20 : 0;
      // Gently fan bubbles outward from the cluster's horizontal centre so side-by-side racers leave room for neighbours.
      const fanDir = multi && Math.abs(rx - groupMeanX) > 15 ? Math.sign(rx - groupMeanX) : 0;
      const fanBias = fanDir ? -Math.max(-36, Math.min(36, (cx - rx) * fanDir * 0.35)) : 0;
      // Small bonus for >= 6 px breathing room, never overriding clean non-crossing tails.
      let tight = 0;
      if (pad < 6) {
        for (const o of occupied) if (overlapArea(rect, o, 6) > 0) { tight = 24; break; }
      }
      return {
        ok: true, overlap: 0,
        score: dist + tailLen * 0.65 + racerHits * 900 + tailCross * 36 + tailCover * 36 +
          tailTailCross * 650 + tailRacerCross * 32 + naturalSide + fanBias + tight,
        tail,
      };
    };

    let best = null, bestScore = Infinity;
    for (const c of cands) {
      const res = scoreCand(c, 2);
      if (res.ok && res.score < bestScore) { best = res.tail; bestScore = res.score; }
    }
    if (!best) {
      let minOv = Infinity, fallback = null;
      for (const c of cands) {
        const res = scoreCand(c, 0);
        if (res.overlap < minOv) { minOv = res.overlap; fallback = c; }
      }
      fallback ??= { ox0: clamp(rx - ow / 2, S.l, rightFor(S.t + oh) - ow), oy0: S.t };
      best = computeTail(fallback.ox0, fallback.oy0);
    }
    return best;
  }

  lwHash(i, step) {
    const v = Math.sin(i * 12.9898 + step * 78.233) * 43758.5453;
    return v - Math.floor(v);
  }

  lwWrapText(text, spec, key) {
    const { ctx } = this;
    this.setFont(spec.size, spec.family, spec.weight);
    if ('letterSpacing' in ctx) ctx.letterSpacing = spec.spacing ? `${spec.spacing}px` : '0px';
    const prefix = key === 'terminal' ? '> ' : '';
    const prefixW = prefix ? ctx.measureText(prefix).width : 0;
    const cursorW = key === 'terminal' ? 12 : 0;
    const avail = spec.maxW - prefixW - cursorW;
    const fullW = ctx.measureText(text).width;
    let lines;
    if (fullW <= avail || text.length < 4) {
      lines = [{ text, start: 0, width: fullW }];
    } else {
      let best = -1, bestScore = Infinity, bestWa = 0, bestWb = 0;
      for (let i = 1; i < text.length - 1; i++) {
        if (text[i] !== ' ') continue;
        const wa = ctx.measureText(text.slice(0, i)).width + prefixW;
        const wb = ctx.measureText(text.slice(i + 1)).width + cursorW;
        const score = Math.max(wa, wb) * 1.15 + Math.abs(wa - wb) * 0.15;
        if (score < bestScore) { bestScore = score; best = i; bestWa = wa - prefixW; bestWb = wb - cursorW; }
      }
      if (best > 0) {
        lines = [
          { text: text.slice(0, best), start: 0, width: bestWa },
          { text: text.slice(best + 1), start: best + 1, width: bestWb },
        ];
      } else {
        const mid = Math.ceil(text.length / 2);
        lines = [
          { text: text.slice(0, mid), start: 0, width: ctx.measureText(text.slice(0, mid)).width },
          { text: text.slice(mid), start: mid, width: ctx.measureText(text.slice(mid)).width },
        ];
      }
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const maxW = lines.reduce((m, l, i) => Math.max(m, l.width + (i === 0 ? prefixW : 0) + (i === lines.length - 1 ? cursorW : 0)), 0);
    return { lines, maxW, prefix, prefixW };
  }

  lwPlace(lw, bw, bh, m) {
    const S = Renderer.LW_SAFE;
    const ow = bw + m.l + m.r, oh = bh + m.t + m.b;
    const rx = lw.x, ry = lw.y;
    const half = lw.size / 2 + 3;
    const rightFor = (y1) => (y1 > S.splitY ? S.rBot : S.rTop);
    const clamp = (v, lo, hi) => (hi < lo ? lo : v < lo ? lo : v > hi ? hi : v);
    const hits = (ox0, oy0) => ox0 < rx + half && ox0 + ow > rx - half && oy0 < ry + half && oy0 + oh > ry - half;

    const trySide = (side, gap) => {
      let ox0, oy0;
      if (side === 'top') {
        oy0 = ry - half - gap - oh;
        if (oy0 < S.t || oy0 + oh > S.b) return null;
        ox0 = clamp(rx - ow / 2, S.l, rightFor(oy0 + oh) - ow);
      } else if (side === 'bottom') {
        oy0 = ry + half + gap;
        if (oy0 < S.t || oy0 + oh > S.b) return null;
        ox0 = clamp(rx - ow / 2, S.l, rightFor(oy0 + oh) - ow);
      } else if (side === 'left') {
        oy0 = clamp(ry - oh / 2, S.t, S.b - oh);
        ox0 = rx - half - gap - ow;
      } else {
        oy0 = clamp(ry - oh / 2, S.t, S.b - oh);
        ox0 = rx + half + gap;
      }
      const maxR = rightFor(oy0 + oh);
      if (ox0 < S.l || ox0 + ow > maxR || oy0 < S.t || oy0 + oh > S.b) return null;
      if (hits(ox0, oy0)) return null;
      return { side, ox0, oy0 };
    };

    const sides = rx > VIEW_W / 2 ? ['top', 'bottom', 'left', 'right'] : ['top', 'bottom', 'right', 'left'];
    let picked = null;
    for (const gap of [16, 9]) {
      for (const s of sides) { picked = trySide(s, gap); if (picked) break; }
      if (picked) break;
    }
    if (!picked) {
      const above = ry - S.t >= S.b - ry;
      const oy0 = above ? S.t : S.b - oh;
      const ox0 = clamp(rx - ow / 2, S.l, rightFor(oy0 + oh) - ow);
      picked = { side: above ? 'top' : 'bottom', ox0, oy0 };
    }

    const bx = picked.ox0 + m.l, by = picked.oy0 + m.t;
    const insetH = Math.min(20, bw * 0.28), insetV = Math.min(14, bh * 0.32);
    let ax, ay;
    if (picked.side === 'top') {
      ax = clamp(rx, bx + insetH, bx + bw - insetH); ay = by + bh;
    } else if (picked.side === 'bottom') {
      ax = clamp(rx, bx + insetH, bx + bw - insetH); ay = by;
    } else if (picked.side === 'left') {
      ax = bx + bw; ay = clamp(ry, by + insetV, by + bh - insetV);
    } else {
      ax = bx; ay = clamp(ry, by + insetV, by + bh - insetV);
    }
    const dtx = ax - rx, dty = ay - ry;
    const edgeR = Math.max(4, half - 2);
    const edgeScale = edgeR / Math.max(Math.abs(dtx), Math.abs(dty), 1);
    const tipX = clamp(rx + dtx * edgeScale, 6, VIEW_W - 6);
    const tipY = clamp(ry + dty * edgeScale, 6, VIEW_H - 6);
    return { bx, by, side: picked.side, ax, ay, tipX, tipY };
  }

  // Build tail geometry vectors: base tangent (tx, ty) and inward offset (nx, ny).
  lwTailBasis(g, baseHalf) {
    let tx = 0, ty = 0, nx = 0, ny = 0;
    if (g.side === 'top')    { tx = 1; ny = -1; }
    else if (g.side === 'bottom') { tx = 1; ny = 1; }
    else if (g.side === 'left')   { ty = 1; nx = -1; }
    else                          { ty = 1; nx = 1; }
    const bx = g.ax + nx * 3, by = g.ay + ny * 3;
    const p0x = bx - tx * baseHalf, p0y = by - ty * baseHalf;
    const p1x = bx + tx * baseHalf, p1y = by + ty * baseHalf;
    // When dead, shorten the tail into a broken stub so it visibly detaches.
    const reach = g.alive ? 1 : 0.42;
    const tipX = g.ax + (g.tipX - g.ax) * reach;
    const tipY = g.ay + (g.tipY - g.ay) * reach;
    return { p0x, p0y, p1x, p1y, tipX, tipY, tx, ty, nx, ny };
  }

  lwRoundRectPath(x, y, w, h, r) {
    const { ctx } = this;
    ctx.beginPath();
    if (r <= 0) ctx.rect(x, y, w, h);
    else if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }
  }

  lwDrawBody(lw, key, g) {
    const { ctx } = this;
    const { bx, by, bw, bh, alive } = g;
    const ink = PALETTE.ink;
    const accent = alive ? lw.color : '#7b828e';
    const dark = alive ? lw.dark : '#525864';
    const deadFill = '#c8ccd3';

    if (key === 'shout') {
      const fill = alive ? '#fffcf4' : deadFill;
      const pts = this.lwShoutPoints(g);
      const t = this.lwTailBasis(g, 9);
      const trace = (ox, oy) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy)));
        ctx.closePath();
      };
      const traceTail = (ox, oy) => {
        const mx = (g.ax + t.tipX) * 0.5 + t.tx * 5, my = (g.ay + t.tipY) * 0.5 + t.ty * 5;
        ctx.beginPath();
        ctx.moveTo(t.p0x + ox, t.p0y + oy);
        ctx.lineTo(mx - t.tx * 2 + ox, my - t.ty * 2 + oy);
        ctx.lineTo(t.tipX + ox, t.tipY + oy);
        ctx.lineTo(mx + t.tx * 3.5 + ox, my + t.ty * 3.5 + oy);
        ctx.lineTo(t.p1x + ox, t.p1y + oy);
        ctx.closePath();
      };
      // Hard offset shadow + outer ink + thick colour rim + crisp fill.
      ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
      ctx.fillStyle = ink;
      trace(3, 3.5); ctx.fill(); traceTail(3, 3.5); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 10;
      trace(0, 0); ctx.stroke(); traceTail(0, 0); ctx.stroke();
      ctx.strokeStyle = accent; ctx.lineWidth = 5.2;
      trace(0, 0); ctx.stroke(); traceTail(0, 0); ctx.stroke();
      ctx.fillStyle = fill;
      trace(0, 0); ctx.fill(); traceTail(0, 0); ctx.fill();
      return;
    }

    if (key === 'flat') {
      const fill = alive ? '#f2f5f7' : deadFill;
      const t = this.lwTailBasis(g, 5.5);
      const traceTail = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(t.p0x + ox, t.p0y + oy);
        ctx.lineTo(t.tipX + ox, t.tipY + oy);
        ctx.lineTo(t.p1x + ox, t.p1y + oy);
        ctx.closePath();
      };
      ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
      ctx.fillStyle = ink;
      ctx.fillRect(bx + 2.5, by + 2.5, bw, bh);
      traceTail(2.5, 2.5); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 3.6;
      ctx.strokeRect(bx, by, bw, bh);
      traceTail(0, 0); ctx.stroke();
      ctx.fillStyle = fill;
      ctx.fillRect(bx, by, bw, bh);
      traceTail(0, 0); ctx.fill();
      // Left colour accent bar flush against the ink border.
      ctx.fillStyle = accent;
      ctx.fillRect(bx, by, 5, bh);
      return;
    }

    if (key === 'shaky') {
      const fill = alive ? '#fff7d4' : deadFill;
      const pts = this.lwShakyPoints(g);
      const t = this.lwTailBasis(g, 7);
      const traceBody = (ox, oy) => {
        ctx.beginPath();
        const n = pts.length;
        for (let i = 0; i < n; i++) {
          const p0 = pts[i], p1 = pts[(i + 1) % n];
          const mx = (p0[0] + p1[0]) * 0.5 + ox, my = (p0[1] + p1[1]) * 0.5 + oy;
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.quadraticCurveTo(p0[0] + ox, p0[1] + oy, mx, my);
        }
        const p0 = pts[0], p1 = pts[1];
        ctx.quadraticCurveTo(p0[0] + ox, p0[1] + oy, (p0[0] + p1[0]) * 0.5 + ox, (p0[1] + p1[1]) * 0.5 + oy);
        ctx.closePath();
      };
      const j = (k) => (this.lwHash(k + 90, g.step) - 0.5) * 4;
      const traceTail = (ox, oy) => {
        const m1x = g.ax + (t.tipX - g.ax) * 0.48 + t.tx * (2.5 + j(1));
        const m1y = g.ay + (t.tipY - g.ay) * 0.48 + t.ty * (2.5 + j(2));
        ctx.beginPath();
        ctx.moveTo(t.p0x + ox, t.p0y + oy);
        ctx.lineTo(m1x - t.tx * 3 + ox, m1y - t.ty * 3 + oy);
        ctx.lineTo(t.tipX + ox, t.tipY + oy);
        ctx.lineTo(m1x + t.tx * 3 + ox, m1y + t.ty * 3 + oy);
        ctx.lineTo(t.p1x + ox, t.p1y + oy);
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      ctx.fillStyle = ink;
      traceBody(2.5, 3); ctx.fill(); traceTail(2.5, 3); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 9.5;
      traceBody(0, 0); ctx.stroke(); traceTail(0, 0); ctx.stroke();
      ctx.strokeStyle = accent; ctx.lineWidth = 5;
      traceBody(0, 0); ctx.stroke(); traceTail(0, 0); ctx.stroke();
      ctx.fillStyle = fill;
      traceBody(0, 0); ctx.fill(); traceTail(0, 0); ctx.fill();
      // Deterministic panic vibration arcs clear of the outer stroke.
      if (alive) {
        ctx.strokeStyle = ink; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
        const d0 = (this.lwHash(5, g.step) - 0.5) * 1.8;
        ctx.beginPath();
        ctx.moveTo(bx - 10, by + 5 + d0); ctx.quadraticCurveTo(bx - 13.5, by + bh * 0.5 + d0, bx - 10, by + bh - 6 + d0);
        ctx.moveTo(bx - 14.5, by + 9 + d0); ctx.quadraticCurveTo(bx - 17, by + bh * 0.5 + d0, bx - 14.5, by + bh - 10 + d0);
        ctx.moveTo(bx + bw + 10, by + 5 - d0); ctx.quadraticCurveTo(bx + bw + 13.5, by + bh * 0.5 - d0, bx + bw + 10, by + bh - 6 - d0);
        ctx.moveTo(bx + bw + 14.5, by + 9 - d0); ctx.quadraticCurveTo(bx + bw + 17, by + bh * 0.5 - d0, bx + bw + 14.5, by + bh - 10 - d0);
        ctx.stroke();
      }
      return;
    }

    if (key === 'soft') {
      const fill = alive ? '#f3faf1' : deadFill;
      const puffs = this.lwCloudPuffs(g);
      const drawCloud = (pad, ox, oy) => {
        ctx.beginPath();
        for (const [x, y, r] of puffs) {
          const rr = Math.max(1, r + pad);
          ctx.moveTo(x + ox + rr, y + oy);
          ctx.arc(x + ox, y + oy, rr, 0, Math.PI * 2);
        }
        ctx.fill();
        this.lwRoundRectPath(bx - pad + ox, by - pad + oy, bw + pad * 2, bh + pad * 2, 16);
        ctx.fill();
      };
      // Seamless layered cloud: shadow -> ink -> green rim -> soft mint fill.
      ctx.fillStyle = ink; drawCloud(2.2, 2, 3);
      ctx.fillStyle = ink; drawCloud(2.2, 0, 0);
      ctx.fillStyle = accent; drawCloud(0, 0, 0);
      ctx.fillStyle = fill; drawCloud(-3.2, 0, 0);
      // Trailing thought-cloud dots pointing all the way to the racer (faded hollow rings on death).
      const dist = Math.hypot(g.tipX - g.ax, g.tipY - g.ay);
      const dots = alive
        ? (dist > 60 ? [[0.28, 6.4], [0.58, 5.0], [0.85, 3.5]] : [[0.42, 6], [0.82, 3.6]])
        : [[0.3, 4.8], [0.58, 3]];
      for (const [u, r] of dots) {
        const dx = g.ax + (g.tipX - g.ax) * u;
        const dy = g.ay + (g.tipY - g.ay) * u;
        if (alive) {
          ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(dx + 1.5, dy + 2, r + 1.8, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(dx, dy, r + 1.8, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(dx, dy, Math.max(1, r - 2), 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.strokeStyle = ink; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2); ctx.stroke();
        }
      }
      return;
    }

    if (key === 'loud') {
      const trim = alive ? '#fffdf7' : '#dce0e6';
      const body = alive ? lw.color : '#9ca2ac';
      const t = this.lwTailBasis(g, 8.5);
      const r = 10;
      const traceTail = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(t.p0x + ox, t.p0y + oy);
        ctx.lineTo(t.tipX + ox, t.tipY + oy);
        ctx.lineTo(t.p1x + ox, t.p1y + oy);
        ctx.closePath();
      };
      // Die-cut sticker: hard drop shadow -> ink -> thick white vinyl -> inner ink -> orange body.
      ctx.lineJoin = 'round';
      ctx.fillStyle = ink;
      this.lwRoundRectPath(bx - 5 + 3.5, by - 5 + 4, bw + 10, bh + 10, r + 4); ctx.fill();
      traceTail(3.5, 4); ctx.strokeStyle = ink; ctx.lineWidth = 10; ctx.stroke(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 13.5;
      this.lwRoundRectPath(bx, by, bw, bh, r); ctx.stroke();
      traceTail(0, 0); ctx.stroke();
      ctx.strokeStyle = trim; ctx.lineWidth = 8.5;
      this.lwRoundRectPath(bx, by, bw, bh, r); ctx.stroke();
      traceTail(0, 0); ctx.stroke();
      ctx.strokeStyle = ink; ctx.lineWidth = 3.2;
      this.lwRoundRectPath(bx, by, bw, bh, r); ctx.stroke();
      traceTail(0, 0); ctx.stroke();
      ctx.fillStyle = body;
      this.lwRoundRectPath(bx, by, bw, bh, r); ctx.fill();
      traceTail(0, 0); ctx.fill();
      // Compact streamer LIVE / OFF badge perched on top-left corner.
      const pillX = bx + 10, pillY = by - 11, pillW = 42, pillH = 15;
      ctx.fillStyle = ink;
      this.lwRoundRectPath(pillX, pillY, pillW, pillH, 3); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 1.5; ctx.stroke();
      const blink = alive && (lw.age % 0.5) < 0.34;
      ctx.beginPath(); ctx.arc(pillX + 8.5, pillY + pillH / 2, 3, 0, Math.PI * 2);
      if (alive) { ctx.fillStyle = blink ? '#ff3b47' : '#8a232b'; ctx.fill(); }
      else { ctx.strokeStyle = '#9aa0aa'; ctx.lineWidth = 1.2; ctx.stroke(); }
      this.text(alive ? 'LIVE' : 'OFF', pillX + 15, pillY + pillH / 2 + 0.5, {
        size: 9, family: FONT_MONO, weight: 600, color: alive ? '#fffdf7' : '#9aa0aa',
      });
      return;
    }

    if (key === 'fancy') {
      const fill = alive ? '#fff4fa' : deadFill;
      const scallops = this.lwScallops(g);
      const t = this.lwTailBasis(g, 7.5);
      const drawScallopBody = (pad, ox, oy) => {
        ctx.beginPath();
        for (const [x, y, r] of scallops) {
          const rr = Math.max(1, r + pad);
          ctx.moveTo(x + ox + rr, y + oy);
          ctx.arc(x + ox, y + oy, rr, 0, Math.PI * 2);
        }
        ctx.fill();
        this.lwRoundRectPath(bx - pad + ox, by - pad + oy, bw + pad * 2, bh + pad * 2, 8);
        ctx.fill();
      };
      // Graceful curved theatrical S-tail.
      const cx0 = g.ax + (t.tipX - g.ax) * 0.45 + t.tx * 7;
      const cy0 = g.ay + (t.tipY - g.ay) * 0.45 + t.ty * 7;
      const traceTail = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(t.p0x + ox, t.p0y + oy);
        ctx.quadraticCurveTo(cx0 - t.tx * 3 + ox, cy0 - t.ty * 3 + oy, t.tipX + ox, t.tipY + oy);
        ctx.quadraticCurveTo(cx0 + t.tx * 5 + ox, cy0 + t.ty * 5 + oy, t.p1x + ox, t.p1y + oy);
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      ctx.fillStyle = ink; drawScallopBody(2, 2.5, 3);
      traceTail(2.5, 3); ctx.fill();
      ctx.fillStyle = ink; drawScallopBody(2, 0, 0);
      ctx.strokeStyle = ink; ctx.lineWidth = 8.4; traceTail(0, 0); ctx.stroke();
      ctx.fillStyle = accent; drawScallopBody(0, 0, 0);
      ctx.strokeStyle = accent; ctx.lineWidth = 4.4; traceTail(0, 0); ctx.stroke();
      ctx.fillStyle = fill; drawScallopBody(-2.8, 0, 0);
      traceTail(0, 0); ctx.fill();
      // Delicate inner theatrical pinstripe and tiny corner diamonds.
      ctx.strokeStyle = accent; ctx.lineWidth = 1.1;
      this.lwRoundRectPath(bx + 3, by + 3, bw - 6, bh - 6, 5); ctx.stroke();
      ctx.fillStyle = dark;
      for (const [dx, dy] of [[bx + 4, by + 4], [bx + bw - 4, by + 4], [bx + 4, by + bh - 4], [bx + bw - 4, by + bh - 4]]) {
        ctx.beginPath();
        ctx.moveTo(dx, dy - 2.8); ctx.lineTo(dx + 2.8, dy); ctx.lineTo(dx, dy + 2.8); ctx.lineTo(dx - 2.8, dy);
        ctx.closePath(); ctx.fill();
      }
      return;
    }

    if (key === 'terminal') {
      const bg = alive ? '#131b1c' : '#1e2228';
      const bar = alive ? dark : '#2d333c';
      const t = this.lwTailBasis(g, 6);
      const traceTail = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(t.p0x + ox, t.p0y + oy);
        ctx.lineTo(t.tipX + ox, t.tipY + oy);
        ctx.lineTo(t.p1x + ox, t.p1y + oy);
        ctx.closePath();
      };
      ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
      ctx.fillStyle = ink;
      ctx.fillRect(bx + 3, by + 3, bw, bh);
      if (alive) { traceTail(3, 3); ctx.fill(); }
      ctx.strokeStyle = ink; ctx.lineWidth = 6.5;
      ctx.strokeRect(bx, by, bw, bh);
      if (alive) { traceTail(0, 0); ctx.stroke(); }
      ctx.strokeStyle = accent; ctx.lineWidth = 2.6;
      ctx.strokeRect(bx, by, bw, bh);
      if (alive) { traceTail(0, 0); ctx.stroke(); }
      ctx.fillStyle = bg;
      ctx.fillRect(bx, by, bw, bh);
      if (alive) { traceTail(0, 0); ctx.fill(); }
      else {
        // Broken dashed signal line with x when disconnected.
        ctx.strokeStyle = accent; ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(g.ax, g.ay); ctx.lineTo(t.tipX, t.tipY); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(t.tipX - 3, t.tipY - 3); ctx.lineTo(t.tipX + 3, t.tipY + 3);
        ctx.moveTo(t.tipX + 3, t.tipY - 3); ctx.lineTo(t.tipX - 3, t.tipY + 3);
        ctx.stroke();
      }
      // Title bar with 3 tiny pixel dots and status tag.
      const hh = g.spec.headH;
      ctx.fillStyle = bar;
      ctx.fillRect(bx + 1.3, by + 1.3, bw - 2.6, hh - 1.3);
      ctx.fillStyle = accent;
      ctx.fillRect(bx + 1, by + hh, bw - 2, 1.2);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === 0 ? accent : (alive ? lw.light : '#7b828e');
        ctx.fillRect(bx + 6 + i * 6, by + 5.5, 3.5, 3.5);
      }
      this.text(alive ? 'SYS.LOG' : 'ERR.EOF', bx + bw - 6, by + hh / 2 + 0.5, {
        size: 8.5, family: FONT_MONO, weight: 600, align: 'right', color: alive ? lw.light : '#8e98a4',
      });
      return;
    }

    // classic (ivory): neat rounded-oval, thin border, refined curved beak tail.
    const fill = alive ? '#fffdf6' : deadFill;
    const rim = alive ? lw.color : '#8a909a';
    const r = Math.min(bh * 0.48, 22);
    const t = this.lwTailBasis(g, 6);
    const cx0 = g.ax + (t.tipX - g.ax) * 0.5 + t.tx * 5;
    const cy0 = g.ay + (t.tipY - g.ay) * 0.5 + t.ty * 5;
    const traceTail = (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(t.p0x + ox, t.p0y + oy);
      ctx.quadraticCurveTo(cx0 - t.tx * 1.5 + ox, cy0 - t.ty * 1.5 + oy, t.tipX + ox, t.tipY + oy);
      ctx.quadraticCurveTo(cx0 + t.tx * 4.5 + ox, cy0 + t.ty * 4.5 + oy, t.p1x + ox, t.p1y + oy);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(22,23,27,0.35)';
    this.lwRoundRectPath(bx + 2, by + 2.5, bw, bh, r); ctx.fill();
    traceTail(2, 2.5); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 3.2;
    this.lwRoundRectPath(bx, by, bw, bh, r); ctx.stroke();
    traceTail(0, 0); ctx.stroke();
    ctx.fillStyle = rim;
    this.lwRoundRectPath(bx, by, bw, bh, r); ctx.fill();
    traceTail(0, 0); ctx.fill();
    ctx.fillStyle = fill;
    this.lwRoundRectPath(bx + 2.2, by + 2.2, bw - 4.4, bh - 4.4, Math.max(2, r - 2)); ctx.fill();
    traceTail(0, 0); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 0.9;
    this.lwRoundRectPath(bx + 4, by + 4, bw - 8, bh - 8, Math.max(2, r - 4)); ctx.stroke();
  }

  // Perimeter-walked starburst so every edge and corner has crisp jagged spikes.
  lwShoutPoints(g) {
    const { bx, by, bw, bh } = g;
    const pts = [];
    const addSide = (x0, y0, x1, y1, nx, ny, count, seed) => {
      for (let i = 0; i < count; i++) {
        const u0 = i / count, u1 = (i + 0.5) / count;
        const corner = i === 0 ? 3.5 : 0;
        const vIn = -1.5;
        pts.push([x0 + (x1 - x0) * u0 + nx * (vIn + corner), y0 + (y1 - y0) * u0 + ny * (vIn + corner)]);
        const spike = 7.5 + 3.5 * (0.5 + 0.5 * Math.sin((seed + i) * 2.7 + 0.5));
        pts.push([x0 + (x1 - x0) * u1 + nx * spike, y0 + (y1 - y0) * u1 + ny * spike]);
      }
    };
    const nx = Math.max(4, Math.round(bw / 36));
    const ny = Math.max(2, Math.round(bh / 22));
    // Corner starburst spikes + jagged sides.
    const xL = bx - 2, xR = bx + bw + 2, yT = by - 1, yB = by + bh + 1;
    pts.push([xL - 9, yT - 8]);
    addSide(xL, yT, xR, yT, 0, -1, nx, 1);
    pts.push([xR + 9, yT - 8]);
    addSide(xR, yT, xR, yB, 1, 0, ny, 20);
    pts.push([xR + 9, yB + 8]);
    addSide(xR, yB, xL, yB, 0, 1, nx, 40);
    pts.push([xL - 9, yB + 8]);
    addSide(xL, yB, xL, yT, -1, 0, ny, 60);
    return pts;
  }

  lwShakyPoints(g) {
    const { bx, by, bw, bh, step } = g;
    const pts = [];
    const addEdge = (x0, y0, x1, y1, nx, ny, idx0) => {
      const steps = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 11));
      for (let i = 0; i < steps; i++) {
        const u = i / steps;
        const jn = (this.lwHash(idx0 + i * 2, step) - 0.5) * 5.6;
        const jt = (this.lwHash(idx0 + i * 2 + 1, step) - 0.5) * 2;
        pts.push([x0 + (x1 - x0) * u + nx * jn - ny * jt, y0 + (y1 - y0) * u + ny * jn + nx * jt]);
      }
    };
    addEdge(bx, by, bx + bw, by, 0, -1, 10);
    addEdge(bx + bw, by, bx + bw, by + bh, 1, 0, 60);
    addEdge(bx + bw, by + bh, bx, by + bh, 0, 1, 110);
    addEdge(bx, by + bh, bx, by, -1, 0, 160);
    return pts;
  }

  lwCloudPuffs(g) {
    const { bx, by, bw, bh } = g;
    const puffs = [];
    const nx = Math.max(3, Math.round(bw / 44));
    for (let i = 0; i < nx; i++) {
      const u = (i + 0.5) / nx;
      const dome = 1 - Math.abs(u - 0.5) * 0.45;
      puffs.push([bx + u * bw, by + 3, 13.5 + dome * 4.5]);
      puffs.push([bx + u * bw, by + bh - 3, 12.5 + dome * 3.5]);
    }
    const ny = Math.max(1, Math.round(bh / 26));
    for (let i = 0; i < ny; i++) {
      const u = (i + 0.5) / ny;
      puffs.push([bx + 3, by + u * bh, 13.5 + (i % 2) * 2]);
      puffs.push([bx + bw - 3, by + u * bh, 13.5 + ((i + 1) % 2) * 2]);
    }
    return puffs;
  }

  lwScallops(g) {
    const { bx, by, bw, bh } = g;
    const sc = [];
    const nx = Math.max(5, Math.round(bw / 16));
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const r = i === 0 || i === nx ? 8.2 : 7.6;
      sc.push([bx + u * bw, by + 1, r]);
      sc.push([bx + u * bw, by + bh - 1, r]);
    }
    const ny = Math.max(2, Math.round(bh / 14));
    for (let i = 1; i < ny; i++) {
      const u = i / ny;
      sc.push([bx + 1, by + u * bh, 7.6]);
      sc.push([bx + bw - 1, by + u * bh, 7.6]);
    }
    return sc;
  }

  lwDrawText(lw, key, wrap, g) {
    const { ctx } = this;
    const { bx, by, bw, spec, padL, lineH, alive } = g;
    const leftAligned = key === 'terminal' || key === 'flat';
    const textColor = key === 'terminal'
      ? (alive ? lw.light : '#8e98a4')
      : !alive
        ? '#494f59'
        : key === 'soft'
          ? '#1a321e'
          : key === 'fancy'
            ? '#2c1122'
            : PALETTE.ink;

    const topY = by + spec.headH + spec.padY + lineH / 2 + 0.5;
    let curX = bx + padL, curY = topY;

    wrap.lines.forEach((line, i) => {
      const y = topY + i * lineH;
      const visN = Math.max(0, Math.min(line.text.length, lw.shown - line.start));
      const vis = line.text.slice(0, visN);
      const x = leftAligned ? bx + padL + (i === 0 ? wrap.prefixW : 0) : bx + bw / 2 - line.width / 2;

      if (key === 'terminal' && i === 0) {
        this.text(wrap.prefix, bx + padL, y, {
          size: spec.size, family: spec.family, weight: spec.weight, color: alive ? lw.color : '#697380',
        });
      }
      if (vis) {
        this.text(vis, x, y, {
          size: spec.size, family: spec.family, weight: spec.weight, color: textColor, spacing: spec.spacing,
        });
      }
      // Track cursor position at the active typing head for terminal style.
      if (key === 'terminal' && (i === 0 || lw.shown > line.start)) {
        this.setFont(spec.size, spec.family, spec.weight);
        curX = x + ctx.measureText(vis).width + 2;
        curY = y;
      }
    });

    if (key === 'terminal' && alive && lw.shown < (lw.text || '').length && (lw.age % 0.36) < 0.27) {
      ctx.fillStyle = lw.color;
      ctx.fillRect(curX, curY - spec.size * 0.44, 9, spec.size * 0.88);
    }
  }

  // Deterministic edge-hugging cracks + tiny debris specks when the racer dies.
  lwDrawCracks(lw, key, g) {
    const { ctx } = this;
    const { bx, by, bw, bh } = g;
    const seed = (lw.id || 'x').split('').reduce((s, c) => s + c.charCodeAt(0), 0);
    const pad = key === 'soft' ? 7 : key === 'fancy' ? 5 : key === 'shout' ? 4 : 0;
    ctx.strokeStyle = key === 'terminal' ? '#7b8796' : PALETTE.ink;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    // Upper-right edge crack staying clear of central text (and terminal's ERR.EOF tag).
    const x0 = key === 'terminal' ? bx + bw * 0.56 : bx + bw - 14 - (seed % 5) * 3;
    const y0 = by - pad;
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 - 3, y0 + 5 + pad * 0.5);
    ctx.lineTo(x0 + 2, y0 + 9 + pad * 0.5);
    ctx.lineTo(x0 - 2, y0 + 13 + pad * 0.5);
    ctx.moveTo(x0 - 3, y0 + 5 + pad * 0.5);
    ctx.lineTo(x0 - 9, y0 + 7 + pad * 0.5);
    // Lower-left edge crack staying clear of central text.
    const x1 = bx + 14 + (seed % 4) * 3;
    const y1 = by + bh + pad;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + 3.5, y1 - 4.5 - pad * 0.5);
    ctx.lineTo(x1, y1 - 9 - pad * 0.5);
    ctx.lineTo(x1 + 5, y1 - 12 - pad * 0.5);
    ctx.stroke();
    // Small falling square debris specks near the severed tail (not on terminal/cloud).
    if (key !== 'terminal' && key !== 'soft') {
      ctx.fillStyle = PALETTE.ink;
      const dir = g.side === 'bottom' ? -1 : 1;
      ctx.fillRect(g.ax + 6, g.ay + dir * 7, 3, 3);
      ctx.fillRect(g.ax - 8, g.ay + dir * 10, 2.5, 2.5);
    }
  }

  // Tiny persona face drawn on the living victim square, scaled by lw.size.
  lwDrawFace(lw, key) {
    const { ctx } = this;
    const u = lw.size / 36;
    const ink = PALETTE.ink;
    const white = '#fffdf6';
    ctx.save();
    ctx.translate(lw.x, lw.y);
    ctx.scale(u, u);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (key === 'shout') {
      // Angry red: white eyes under sharp V-brows, gritting shouting mouth.
      ctx.fillStyle = white;
      ctx.fillRect(-10.5, -5.5, 7, 5); ctx.fillRect(3.5, -5.5, 7, 5);
      ctx.fillStyle = ink;
      ctx.fillRect(-7.5, -4, 2.8, 3); ctx.fillRect(4.7, -4, 2.8, 3);
      ctx.strokeStyle = ink; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-11.5, -8); ctx.lineTo(-2.5, -3.5);
      ctx.moveTo(11.5, -8); ctx.lineTo(2.5, -3.5);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillRect(-8.5, 3, 17, 8.5);
      ctx.fillStyle = white;
      ctx.fillRect(-6.5, 4.3, 13, 2.4);
    } else if (key === 'flat') {
      // Bored blue: half-lidded flat eyes and deadpan straight mouth.
      ctx.fillStyle = white;
      ctx.fillRect(-10, -5, 6.5, 4.5); ctx.fillRect(3.5, -5, 6.5, 4.5);
      ctx.fillStyle = ink;
      ctx.fillRect(-6.5, -3.5, 2.5, 2.5); ctx.fillRect(7, -3.5, 2.5, 2.5);
      ctx.strokeStyle = ink; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-11, -5.2); ctx.lineTo(-2.5, -5.2);
      ctx.moveTo(2.5, -5.2); ctx.lineTo(11, -5.2);
      ctx.moveTo(-6.5, 6.5); ctx.lineTo(6.5, 6.5);
      ctx.stroke();
    } else if (key === 'shaky') {
      // Terrified yellow: huge wide eyes with tiny jittering pupils, wavy panic mouth.
      const st = Math.floor(lw.age * 16);
      const jx = (this.lwHash(3, st) - 0.5) * 1.4, jy = (this.lwHash(4, st) - 0.5) * 1.4;
      for (const sx of [-6.8, 6.8]) {
        ctx.fillStyle = white; ctx.strokeStyle = ink; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(sx, -4.5, 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = ink;
        ctx.beginPath(); ctx.arc(sx + jx, -4.5 + jy, 1.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.ellipse(0, 7.2, 5.2, 4.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = white; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(-3.2, 6.8); ctx.lineTo(0, 5.5); ctx.lineTo(3.2, 6.8); ctx.stroke();
    } else if (key === 'soft') {
      // Zen green: happy closed curved eyes and relaxed smile.
      ctx.strokeStyle = ink; ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(-6.5, -2.5, 4, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6.5, -2.5, 4, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 2.5, 7, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
    } else if (key === 'loud') {
      // Shouting orange: hype wide eyes, raised brows, big open D-mouth.
      ctx.strokeStyle = ink; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10.5, -10.5); ctx.lineTo(-4, -12);
      ctx.moveTo(10.5, -10.5); ctx.lineTo(4, -12);
      ctx.stroke();
      for (const sx of [-6.5, 6.5]) {
        ctx.fillStyle = white; ctx.strokeStyle = ink; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.ellipse(sx, -4.5, 3.8, 4.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = ink;
        ctx.beginPath(); ctx.arc(sx, -4, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-8, 2.5); ctx.lineTo(8, 2.5);
      ctx.arc(0, 2.5, 8, 0, Math.PI);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = white;
      ctx.fillRect(-5.5, 3.6, 11, 2.2);
    } else if (key === 'fancy') {
      // Swooning pink: dramatic upturned brows, glistening eyes with winged lashes, gasped o-mouth.
      ctx.strokeStyle = ink; ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-10.5, -9); ctx.lineTo(-4, -11.2);
      ctx.moveTo(10.5, -9); ctx.lineTo(4, -11.2);
      ctx.stroke();
      for (const side of [-1, 1]) {
        const sx = side * 6.5;
        ctx.fillStyle = ink;
        ctx.beginPath(); ctx.arc(sx, -4.2, 3.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = white;
        ctx.beginPath(); ctx.arc(sx - side * 1, -5.2, 1.3, 0, Math.PI * 2); ctx.fill();
        // Dainty winged lashes on outer corner.
        ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx + side * 2.8, -5.2); ctx.lineTo(sx + side * 5.8, -7.2);
        ctx.moveTo(sx + side * 3, -3.5); ctx.lineTo(sx + side * 5.6, -4.2);
        ctx.stroke();
      }
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.ellipse(0, 6.8, 3.2, 4, 0, 0, Math.PI * 2); ctx.fill();
    } else if (key === 'terminal') {
      // Nerd teal: thick square glasses, white lens glints, analytical flat mouth.
      ctx.fillStyle = '#d8fff4'; ctx.strokeStyle = ink; ctx.lineWidth = 2.2;
      ctx.fillRect(-12.5, -8.5, 10, 8.5); ctx.strokeRect(-12.5, -8.5, 10, 8.5);
      ctx.fillRect(2.5, -8.5, 10, 8.5); ctx.strokeRect(2.5, -8.5, 10, 8.5);
      ctx.beginPath(); ctx.moveTo(-2.5, -5); ctx.lineTo(2.5, -5); ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillRect(-8.8, -5.5, 2.8, 3); ctx.fillRect(6.2, -5.5, 2.8, 3);
      ctx.strokeStyle = white; ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-10.5, -6.5); ctx.lineTo(-8.5, -6.5);
      ctx.moveTo(4.5, -6.5); ctx.lineTo(6.5, -6.5);
      ctx.stroke();
      ctx.strokeStyle = ink; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-4.5, 7.2); ctx.lineTo(4.5, 5.8); ctx.stroke();
    } else {
      // Classic ivory: calm left eye, monocle + chain on right eye, handlebar moustache.
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(-6.5, -4.5, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(6.5, -4.5, 2.1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.moveTo(-9.5, -9); ctx.lineTo(-3.5, -10.2); ctx.stroke();
      ctx.beginPath(); ctx.arc(6.5, -4.5, 5, 0, Math.PI * 2); ctx.stroke();
      // Delicate monocle chain down-right.
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(11.3, -3); ctx.quadraticCurveTo(13.5, 4, 12, 11); ctx.stroke();
      // Handlebar moustache.
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(0, 3.5);
      ctx.quadraticCurveTo(-5, 1.5, -11, 5.5);
      ctx.quadraticCurveTo(-6, 9, 0, 6.2);
      ctx.quadraticCurveTo(6, 9, 11, 5.5);
      ctx.quadraticCurveTo(5, 1.5, 0, 3.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Minimal ending: dim the scene, keep the final state visible, centred text.
  drawResult(card) {
    if (card.series) { this.drawSeries(card.series); return; }
    const { ctx } = this;
    const k = ease(clamp01(card.t / 0.3));
    this.dim(0.55 * k);
    drawFireworks(ctx, card.fireworks, card.t);
    ctx.globalAlpha = k;
    const cx = VIEW_W / 2;
    let y = 420;
    const def = card.winner ? contestantById(card.winner) : null;
    if (def) this.richText([[def.name, def.color], [' WINS', PALETTE.text]], cx, y, { size: 50, outline: 5, spacing: 1.5 });
    else this.text('NO SURVIVORS', cx, y, { size: 46, align: 'center', outline: 5, spacing: 1.5, color: '#b99ae6' });
    if (card.second) {
      const s = contestantById(card.second);
      this.richText([['2ND ', PALETTE.text], [s.name, s.color]], cx, y + 40, { size: 26, outline: 4, spacing: 1.2 });
      y += 40;
    }
    if (card.third) {
      const s = contestantById(card.third);
      this.richText([['3RD ', PALETTE.text], [s.name, s.color]], cx, y + 34, { size: 22, outline: 4, spacing: 1.2 });
      y += 34;
    }
    if (card.stats) {
      card.stats.lines.forEach((l, i) => this.text(l, cx, y + 50 + i * 20, { size: 14, family: FONT_MONO, weight: 600, align: 'center', color: PALETTE.text, outline: 3 }));
      this.text(card.stats.seed, cx, y + 50 + card.stats.lines.length * 20 + 18, { size: 12, family: FONT_MONO, weight: 600, align: 'center', color: PALETTE.muted, outline: 3 });
      if (card.stats.cta) this.text(card.stats.cta, cx, y + 50 + card.stats.lines.length * 20 + 52, { size: 15, align: 'center', color: PALETTE.text, outline: 4, spacing: 1.4 });
    }
    ctx.globalAlpha = 1;
  }

  // After a race of a series: the standings, then on the last day the champion.
  // Everything stays left of the app's buttons and above its caption (see drawSafeArea).
  static SERIES = { x: 60, y: 196, w: 420, h: 46, step: 52, cta: 646 };

  drawSeries(s) {
    const { ctx } = this, S = Renderer.SERIES, cx = VIEW_W / 2;
    const k = ease(clamp01(s.t / 0.25));
    this.dim(s.champion ? 0.92 : 0.55 + 0.37 * k);
    if (s.fireworks) drawFireworks(ctx, s.fireworks, s.t);
    ctx.globalAlpha = k;
    if (s.champion) this.drawChampion(s.champion, s.t);
    else {
      this.text(s.title, cx, 162, { size: 34, align: 'center', outline: 5, spacing: 1.2 });
      // Climbing rows pass over the ones they overtake.
      for (const r of [...s.rows].sort((a, b) => a.up - b.up)) this.drawSeriesRow(r, S.x, S.y + r.place * S.step, S.w, S.h);
    }
    if (s.cta) {
      ctx.fillStyle = PALETTE.ink; ctx.fillRect(S.x - 2, S.cta - 2, S.w + 4, 52);
      ctx.fillStyle = PALETTE.wall; ctx.fillRect(S.x, S.cta, S.w, 48);
      this.text(s.cta, cx, S.cta + 25, { size: 28, align: 'center', color: PALETTE.ink, spacing: 0.8 });
    }
    ctx.globalAlpha = 1;
  }

  drawSeriesRow(r, x, y, w, h) {
    const { ctx } = this, mid = y + h / 2;
    ctx.fillStyle = PALETTE.ink; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = PALETTE.hudBg; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = r.color; ctx.fillRect(x, y, 5, h);
    this.text(String(Math.round(r.place) + 1), x + 26, mid + 1, { size: 20, family: FONT_MONO, weight: 600, align: 'center', color: PALETTE.muted });
    this.drawPortrait(r, x + 64, mid + (r.crown || r.hat ? 5 : 0), 30, 0);
    this.text(r.name, x + 94, mid + 1, { size: 27, spacing: 1 });
    if (r.settled && r.up) {
      const ax = x + 214, d = r.up > 0 ? 1 : -1;
      ctx.fillStyle = d > 0 ? '#80e7a2' : '#f4a3a9';
      ctx.beginPath(); ctx.moveTo(ax - 7, mid + 5 * d); ctx.lineTo(ax + 7, mid + 5 * d); ctx.lineTo(ax, mid - 6 * d); ctx.closePath(); ctx.fill();
      this.text(String(Math.abs(r.up)), ax + 13, mid + 1, { size: 20, color: ctx.fillStyle });
    }
    if (r.gain) this.text(`+${r.gain}`, x + w - 74, mid + 1, { size: 24, align: 'right', color: '#ffca54' });
    this.text(String(r.points), x + w - 18, mid + 1, { size: 26, family: FONT_MONO, weight: 600, align: 'right' });
  }

  drawChampion(def, t) {
    const cx = VIEW_W / 2, size = 150, y = 340;
    this.drawPortrait({ ...def, crown: false, hat: false }, cx, y, size, t);
    const land = clamp01(t / 0.35);
    this.drawCrown(cx, y - size / 2 + 4 - 90 * (1 - land * land), size * 0.7);
    this.text(def.name, cx, 478, { size: 74, align: 'center', color: def.color, outline: 6, spacing: 2 });
    this.text(def.title, cx, 536, { size: 34, align: 'center', outline: 5, spacing: 1.4 });
    if (def.line) this.text(def.line, cx, 576, { size: 20, family: FONT_MONO, weight: 600, align: 'center', color: PALETTE.muted });
  }

  drawSafeArea() {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(255,40,80,0.14)';
    ctx.fillRect(0, 0, VIEW_W, 40);                   // top app chrome (~80px @1080p)
    ctx.fillRect(0, VIEW_H - 192, VIEW_W, 192);       // caption + buttons (~380px)
    ctx.fillRect(VIEW_W - 60, VIEW_H * 0.5, 60, VIEW_H * 0.5 - 192); // action buttons column
    ctx.strokeStyle = 'rgba(255,40,80,0.8)'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 40.5, VIEW_W - 1, VIEW_H - 40 - 192);
    ctx.setLineDash([]);
    this.text('SAFE AREA', 8, VIEW_H - 200, { size: 10, color: 'rgba(255,110,130,0.95)' });
  }

  drawDebugHud(d) {
    const { ctx } = this;
    const lines = Object.entries(d).map(([k, v]) => `${k}: ${v}`);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(8, 120, 190, lines.length * 11 + 8);
    ctx.font = '9px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#9dff9d';
    lines.forEach((l, i) => ctx.fillText(l, 12, 124 + i * 11));
  }
}
