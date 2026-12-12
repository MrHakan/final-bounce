// Canvas 2D renderer. Draws at 1080x1920 (2x the 540x960 logical space).
// Only the simulation, the HUD strip and short gameplay messages are drawn
// here; creator UI lives in the DOM and is never part of the recorded canvas.
//
// Visual language: dark charcoal surround, pale grey floor with a faint grid,
// cream walls with thin charcoal outlines, flat saturated squares, a stepped
// purple field. No glow, no gradients, no decoration without a gameplay job.
import { VIEW_W, VIEW_H, RENDER_SCALE, CONTESTANTS, contestantById } from '../config/presets.js';
import { TILE } from '../generation/CourseField.js';
import { PIP } from './Camera.js';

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
    const f = level.field;
    // Sealed pockets (unreachable floor) read as solid: merge them into row runs.
    const pockets = [];
    for (const c of level.route) {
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
    this.pockets = pockets;
  }

  static overlaps(r, vis) { return r.x < vis.x1 && r.x + r.w > vis.x0 && r.y < vis.y1 && r.y + r.h > vis.y0; }

  // Floor, faint grid, pockets and the finish checkerboard (below the purple).
  drawFloor(vis) {
    const { ctx } = this;
    const level = this.level;
    const rects = level.route.filter((c) => Renderer.overlaps(c, vis));
    ctx.fillStyle = PALETTE.floor;
    for (const c of rects) ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.fillStyle = PALETTE.wall;
    for (const p of this.pockets) if (Renderer.overlaps(p, vis)) ctx.fillRect(p.x, p.y, p.w, p.h);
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
    const { ctx } = this;
    const level = this.level;
    const o = 1.25; // outline width (2.5 px at 1080p)
    const pad = o + 1;
    const walls = level.walls.filter((w) => w.x - pad < vis.x1 && w.x + w.w + pad > vis.x0 && w.y - pad < vis.y1 && w.y + w.h + pad > vis.y0);
    const bumps = level.bumpers.filter((b) => b.x + b.r + pad > vis.x0 && b.x - b.r - pad < vis.x1 && b.y + b.r + pad > vis.y0 && b.y - b.r - pad < vis.y1);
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
    this.drawScene(sim, view, a, { x0: cam.x - m, y0: cam.y - m, x1: cam.x + VIEW_W / cam.zoom + m, y1: cam.y + VIEW_H / cam.zoom + m }, frame.updateTrails !== false, frame.clock || 0, true);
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
  drawScene(sim, view, a, vis, updateTrails, clock, main = false) {
    const { ctx } = this;
    const level = this.level;
    this.drawFloor(vis);
    if (sim) {
      this.drawDanger(sim, vis, main);
      if (view.trails) this.drawTrails(sim, a, updateTrails);
    }
    this.drawWalls(vis);
    if (sim) {
      this.drawBumperHits(sim);
      this.drawBarriers(sim);
      this.drawWeaponPickup(sim, clock);
      this.drawContestants(sim, a, view);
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

  drawAttack(dz) {
    const { ctx } = this;
    const { cols } = dz.field;
    const { arrival, phase, sweep } = dz;
    const tell = phase === 'tell', receding = phase === 'recover';
    // Merge translucent tiles. A single path avoids dark seams at close zoom.
    ctx.beginPath();
    for (const [i, at] of arrival) {
      if (receding && at > dz.recede) continue;
      ctx.rect(i % cols * TILE, Math.floor(i / cols) * TILE, TILE, TILE);
    }
    ctx.fillStyle = PALETTE.purple;
    ctx.globalAlpha = receding ? 0.24 : 0.16 + dz.charge * 0.24;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (receding) return;
    for (const [i, at] of arrival) {
      const edge = !arrival.has(i - 1) || !arrival.has(i + 1) || !arrival.has(i - cols) || !arrival.has(i + cols);
      const hit = !tell && at <= sweep;
      if (!edge && !hit) continue;
      ctx.fillStyle = !hit ? PALETTE.purpleEdge : edge || sweep - at < 0.09 ? PALETTE.purpleCrest : PALETTE.purple;
      ctx.fillRect(i % cols * TILE, Math.floor(i / cols) * TILE, TILE + 0.25, TILE + 0.25);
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
    if (d <= 0) { this.eyesFrame(sim, main, lair); return; }
    const f = this.level.field;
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
            const i = row + tx, v = f.danger[i];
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
    if (dz.spec && (tell || dz.phase === 'strike' || dz.phase === 'recover')) {
      this.drawAttack(dz, sim.tick);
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
      const i = ty * cols + tx, depth = d - f.danger[i];
      if (depth < 20 || depth > 56 || !f.free[i]) continue;
      const x = tx * TILE + 2, y = ty * TILE;
      const cost = (x - target.x) ** 2 + (y - target.y) ** 2 + 8 * (depth - 36) ** 2;
      const isCur = st && st.ax === x && st.ay === y;
      if ((cost >= best && !isCur) || !f.free[i - cols * 2 - 3] || !f.free[i - cols * 2 + 3] ||
          !f.free[i + cols - 3] || !f.free[i + cols + 3]) continue;
      // A bend can put a corner of the face ahead of the solid front.
      if (f.danger[i - cols * 2 - 4] >= d - 4 || f.danger[i - cols * 2 + 4] >= d - 4 ||
          f.danger[i + cols - 4] >= d - 4 || f.danger[i + cols + 4] >= d - 4) continue;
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
      if (!c.alive) continue;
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
    }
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
    if (sim && view.hud) this.drawHudStrip(sim);
    // The leader camera can leave the whole front off screen, even in a tell.
    const dz = sim?.danger;
    if (dz && !sim.ended && (dz.phase === 'tell' || dz.phase === 'surge' || dz.phase === 'strike')) {
      const { ctx } = this;
      const charge = dz.phase === 'tell' ? dz.charge : 1;
      const x = VIEW_W / 2;
      const half = dz.spec ? 70 : 48;
      ctx.fillStyle = PALETTE.purple;
      ctx.fillRect(x - half, 39, half * 2, 24);
      ctx.fillStyle = PALETTE.purpleEdge;
      ctx.fillRect(x - half, 39, half * 2 * charge, 24);
      this.text(dz.spec ? dz.spec.name.toUpperCase() : 'SURGE', x, 51, { size: 16, align: 'center', spacing: 1 });
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = charge >= i / 3 ? PALETTE.wall : PALETTE.purpleEdge;
        for (const side of [-1, 1]) ctx.fillRect(x + side * (half - 8 - i * 6) - 2, 47, 4, 8);
      }
      if (dz.spec && view.textOverlays) {
        const { name, tier } = dz.spec;
        this.richText([[`PURPLE: ${name.toUpperCase()}  `, PALETTE.text], [tier.toUpperCase(), TIER_COLOR[tier]]],
          x, 130, { size: 21 });
      }
    }
    if (pres) this.drawPresentation(frame);
    if (view.safeArea) this.drawSafeArea();
    if (view.debug && frame.debug) this.drawDebugHud(frame.debug);
  }

  drawHudStrip(sim) {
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
      this.text('WHO ESCAPES THE FLOOD?', cx, 150, { size: 30, align: 'center', outline: 5, spacing: 1 });
      this.text('EACH COLOR BREAKS ONLY ITS OWN BRICKS', cx, 176, { size: 13, align: 'center', outline: 3, spacing: 0.9 });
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
    if (pres.card) this.drawResult(pres.card, sim);
    if (pres.coverText) this.text(pres.coverText, cx, 170, { size: 40, align: 'center', outline: 5, spacing: 1.5 });
  }

  // Minimal ending: dim the scene, keep the final state visible, centred text.
  drawResult(card) {
    const { ctx } = this;
    const k = ease(clamp01(card.t / 0.3));
    this.dim(0.55 * k);
    ctx.globalAlpha = k;
    const cx = VIEW_W / 2, y = 420;
    const def = card.winner ? contestantById(card.winner) : null;
    if (def) this.richText([[def.name, def.color], [' WINS', PALETTE.text]], cx, y, { size: 50, outline: 5, spacing: 1.5 });
    else this.text('NO SURVIVORS', cx, y, { size: 46, align: 'center', outline: 5, spacing: 1.5, color: '#b99ae6' });
    if (card.stats) {
      card.stats.lines.forEach((l, i) => this.text(l, cx, y + 50 + i * 20, { size: 14, family: FONT_MONO, weight: 600, align: 'center', color: PALETTE.text, outline: 3 }));
      this.text(card.stats.seed, cx, y + 50 + card.stats.lines.length * 20 + 18, { size: 12, family: FONT_MONO, weight: 600, align: 'center', color: PALETTE.muted, outline: 3 });
      if (card.stats.cta) this.text(card.stats.cta, cx, y + 50 + card.stats.lines.length * 20 + 52, { size: 15, align: 'center', color: PALETTE.text, outline: 4, spacing: 1.4 });
    }
    ctx.globalAlpha = 1;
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
