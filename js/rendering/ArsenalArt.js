// Pure Canvas 2D drawing routines for the three new Hunter arsenal attacks:
// Undertow, Spitball, and Grab.
//
// Visual language matches Renderer.js: 4 px world grid, flat saturated colours,
// charcoal ink outlines, no gradients, no glow, deterministic hashes only.
import { PALETTE } from './Renderer.js';
import { TILE } from '../generation/CourseField.js';
import { SIM_HZ, contestantById } from '../config/presets.js';

const CACHE = new WeakMap();

const UNCOMMON = '#80e7a2';
const RARE = '#65caff';
const GOLD = '#ffca54';
const CRIMSON = '#e63946';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t) => 1 - (1 - t) * (1 - t);
const snap2 = (v) => Math.round(v / 2) * 2;

function attackHash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function pullDirAt(field, i) {
  let dx = -(field.pushX ? field.pushX[i] : 0);
  let dy = -(field.pushY ? field.pushY[i] : 0);
  let l = Math.hypot(dx, dy);
  if (l < 0.15) {
    dx = -(field.flowX ? field.flowX[i] : 0);
    dy = -(field.flowY ? field.flowY[i] : 0);
    l = Math.hypot(dx, dy);
  }
  return l > 1e-4 ? [dx / l, dy / l] : [0, 1];
}

// ============================================================================
// 1. UNDERTOW (uncommon, non-lethal)
// Big chunky floor chevrons pulling back toward the purple, fading in steps
// with distance; tell reveals row by row while the purple edge sucks inward.
// Never uses a solid purple fill so it never reads as lethal.
// ============================================================================

function undertowCache(dz, field) {
  const hit = CACHE.get(dz.arrival);
  if (hit && hit.kind === 'undertow') return hit;

  const { arrival, dist } = dz;
  const { cols, floor, danger } = field;
  const rows = (floor.length / cols) | 0;
  const seed = dz.start | 0;

  // Determine how many chevron rows fit cleanly across the pull band.
  let minD = Infinity, maxD = -Infinity;
  for (const [i] of arrival) {
    const v = danger[i];
    if (isFinite(v)) {
      if (v < minD) minD = v;
      if (v > maxD) maxD = v;
    }
  }
  const span = Math.max(24, isFinite(maxD - minD) ? maxD - minD : 120);
  const numRows = Math.max(3, Math.min(7, Math.round(span / 22)));

  // Group tiles into distance bands and find the purple suction seam.
  const bands = Array.from({ length: numRows }, () => []);
  const seam = [];
  const streakPool = [];

  for (const [i, t] of arrival) {
    const tx = i % cols, ty = (i / cols) | 0;
    const wx = tx * TILE + 2, wy = ty * TILE + 2;
    const b = Math.min(numRows - 1, Math.max(0, Math.floor(t * numRows)));
    bands[b].push(i);

    const h = attackHash(i ^ Math.imul(seed, 2654435761));
    if ((h & 31) === 0 && field.free && field.free[i]) {
      const [px, py] = pullDirAt(field, i);
      streakPool.push({ x: wx, y: wy, dx: px, dy: py, t, h: h >>> 8 });
    }

    // Detect tiles adjacent to the solid purple flood (the suction lip).
    let nearFlood = false;
    for (let dir = 0; dir < 4; dir++) {
      const nx = dir === 0 ? tx - 1 : dir === 1 ? tx + 1 : tx;
      const ny = dir === 2 ? ty - 1 : dir === 3 ? ty + 1 : ty;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const j = ny * cols + nx;
      if (floor[j] && !arrival.has(j) && danger[j] < dist) { nearFlood = true; break; }
    }
    if (nearFlood) {
      const [px, py] = pullDirAt(field, i);
      seam.push({ x: tx * TILE, y: ty * TILE, dx: px, dy: py, i, h });
    }
  }

  // Place well-spaced chevron anchors inside each distance band.
  const chevrons = [];
  for (let b = 0; b < numRows; b++) {
    const list = bands[b];
    if (!list.length) continue;
    const bandMid = (b + 0.5) / numRows;
    // Pick tiles closest to the middle of the band, then greedily space by ~22 px.
    const cands = [];
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      if (field.free && !field.free[i]) continue;
      const t = arrival.get(i);
      const err = Math.abs(t - bandMid);
      if (err > 0.65 / numRows) continue;
      const tx = i % cols, ty = (i / cols) | 0;
      cands.push({ i, x: tx * TILE + 2, y: ty * TILE + 2, t, err });
    }
    if (!cands.length) {
      // Narrow passage fallback: allow non-free floor tiles.
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        const t = arrival.get(i);
        const tx = i % cols, ty = (i / cols) | 0;
        cands.push({ i, x: tx * TILE + 2, y: ty * TILE + 2, t, err: Math.abs(t - bandMid) });
      }
    }
    cands.sort((a, c) => a.err - c.err || a.i - c.i);
    const placed = [];
    for (let k = 0; k < cands.length; k++) {
      const c = cands[k];
      let close = false;
      for (let p = 0; p < placed.length; p++) {
        const dx = placed[p].x - c.x, dy = placed[p].y - c.y;
        if (dx * dx + dy * dy < 22 * 22) { close = true; break; }
      }
      if (close) continue;
      const [dx, dy] = pullDirAt(field, c.i);
      const item = { x: c.x, y: c.y, dx, dy, row: b, t: c.t };
      placed.push(item);
      chevrons.push(item);
    }
  }

  // Group seam tiles into suction notches spaced ~16 px apart along the purple edge.
  const notches = [];
  seam.sort((a, b) => a.i - b.i);
  for (let k = 0; k < seam.length; k++) {
    const s = seam[k];
    let close = false;
    for (let p = 0; p < notches.length; p++) {
      const dx = notches[p].x - s.x, dy = notches[p].y - s.y;
      if (dx * dx + dy * dy < 15 * 15) { close = true; break; }
    }
    if (!close) notches.push(s);
  }

  const data = { kind: 'undertow', numRows, chevrons, seam, notches, streaks: streakPool };
  CACHE.set(dz.arrival, data);
  return data;
}

// Draw one chunky flat chevron centred at (x, y), pointing along (dx, dy).
function drawChevron(ctx, x, y, dx, dy, spanW, thick, bodyColor, hiColor, outlineAlpha) {
  const ang = Math.atan2(dy, dx);
  const half = spanW * 0.5;
  const depth = spanW * 0.44;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  const trace = (pad) => {
    const h = half + pad;
    const th = thick + pad * 1.4;
    const tip = depth * 0.55 + pad * 1.3;
    const back = -depth * 0.45 - pad * 0.7;
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(back + th, -h);
    ctx.lineTo(back, -h);
    ctx.lineTo(tip - th, 0);
    ctx.lineTo(back, h);
    ctx.lineTo(back + th, h);
    ctx.closePath();
  };

  if (outlineAlpha > 0.05) {
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * outlineAlpha;
    ctx.fillStyle = PALETTE.ink;
    trace(1.1);
    ctx.fill();
    ctx.globalAlpha = prev;
  }

  ctx.fillStyle = bodyColor;
  trace(0);
  ctx.fill();

  // Crisp inner highlight nose on strong chevrons.
  if (hiColor) {
    ctx.fillStyle = hiColor;
    ctx.beginPath();
    ctx.moveTo(depth * 0.55 - 0.5, 0);
    ctx.lineTo(depth * 0.55 - thick * 0.6, -half * 0.58);
    ctx.lineTo(depth * 0.55 - thick * 0.95, -half * 0.58);
    ctx.lineTo(depth * 0.55 - thick * 0.48, 0);
    ctx.lineTo(depth * 0.55 - thick * 0.95, half * 0.58);
    ctx.lineTo(depth * 0.55 - thick * 0.6, half * 0.58);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawUndertow(ctx, dz, field, tick) {
  if (!dz || !dz.arrival || !dz.arrival.size || !field) return;
  const { phase, charge = 0, recede = 1 } = dz;
  if (phase === 'recover' && recede <= 0) return;

  const d = undertowCache(dz, field);
  const age = Math.max(0, tick - (dz.start || 0));
  const tell = phase === 'tell';
  const strike = phase === 'strike';
  const recover = phase === 'recover';

  ctx.save();

  // 1. Purple edge suction: stepped concave floor indents pulling inward into the flood.
  const suckAmt = tell ? ease(charge) : strike ? 1 : recede;
  if (suckAmt > 0.05 && d.seam.length) {
    const pullSteps = Math.max(1, Math.round(suckAmt * 2)); // 4 or 8 px inward pull
    const pulse = strike ? ((age >> 2) & 1) : 0;

    // Concave stepped bites carved slightly into the purple lip (looks like vacuum intake).
    ctx.fillStyle = PALETTE.floor;
    ctx.beginPath();
    for (let k = 0; k < d.notches.length; k++) {
      const s = d.notches[k];
      const depth = (pullSteps + (k % 2 ? 0 : pulse)) * TILE;
      for (let st = 1; st <= pullSteps; st++) {
        const bx = Math.floor((s.x + 2 + s.dx * (st * TILE + 2)) / TILE) * TILE;
        const by = Math.floor((s.y + 2 + s.dy * (st * TILE + 2)) / TILE) * TILE;
        ctx.rect(bx, by, TILE, TILE);
      }
      if (depth >= 8) {
        const bx = Math.floor((s.x + 2 + s.dx * 8) / TILE) * TILE;
        const by = Math.floor((s.y + 2 + s.dy * 8) / TILE) * TILE;
        ctx.rect(bx, by, TILE, TILE);
      }
    }
    ctx.fill();

    // Bright stepped intake lip along the sucking edge.
    ctx.fillStyle = strike && pulse ? UNCOMMON : PALETTE.purpleCrest;
    ctx.beginPath();
    for (let k = 0; k < d.seam.length; k++) {
      const s = d.seam[k];
      if ((k & 1) === 0 || strike) {
        const sx = Math.floor((s.x + 2 + s.dx * (pullSteps * TILE)) / TILE) * TILE;
        const sy = Math.floor((s.y + 2 + s.dy * (pullSteps * TILE)) / TILE) * TILE;
        ctx.rect(sx, sy, TILE, TILE);
      }
    }
    ctx.fill();
  }

  // 2. Stepped flow streaks (tiny fast pull ticks during strike, zero solid fill).
  if (strike || (tell && charge > 0.5)) {
    const speed = strike ? 0.85 : 0.35;
    const baseA = strike ? 0.65 : (charge - 0.5) * 0.7;
    for (let k = 0; k < d.streaks.length; k++) {
      const s = d.streaks[k];
      const stepFade = s.t < 0.35 ? 1 : s.t < 0.7 ? 0.65 : 0.35;
      const cyc = ((age * speed + (s.h & 31)) % 18);
      const sx = s.x + s.dx * (cyc - 9);
      const sy = s.y + s.dy * (cyc - 9);
      const ti = field.idxAt(sx, sy);
      if (!dz.arrival.has(ti)) continue;
      ctx.globalAlpha = baseA * stepFade;
      ctx.fillStyle = s.t < 0.4 ? PALETTE.purpleEdge : PALETTE.purpleCrest;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.atan2(s.dy, s.dx));
      ctx.fillRect(-4, -1, 8, 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 3. Big chunky chevrons running back toward the purple, fading in discrete steps.
  // Tell reveals row 0 -> numRows - 1 sequentially.
  const revealedRows = tell ? Math.ceil(charge * d.numRows) : d.numRows;
  const marchCycle = strike ? (age * 0.55) % 16 : tell ? (age * 0.18) % 6 : 0;

  for (let k = 0; k < d.chevrons.length; k++) {
    const ch = d.chevrons[k];
    if (tell && ch.row >= revealedRows) continue;

    // 3 discrete distance steps: near (strong), mid, far (faded).
    const tier = ch.t < 0.34 ? 0 : ch.t < 0.68 ? 1 : 2;
    const stepAlpha = tier === 0 ? 1.0 : tier === 1 ? 0.68 : 0.36;
    const spanW = tier === 0 ? 22 : tier === 1 ? 18 : 14;
    const thick = tier === 0 ? 5.2 : tier === 1 ? 4.2 : 3.2;

    let rowAlpha = 1;
    let popScale = 1;
    if (tell) {
      const rowStart = ch.row / d.numRows;
      const rowU = clamp01((charge - rowStart) * d.numRows * 1.4);
      rowAlpha = ease(rowU);
      popScale = 0.75 + 0.25 * ease(rowU);
    } else if (recover) {
      rowAlpha = clamp01(recede * 1.3 - ch.t * 0.35);
      popScale = 0.7 + 0.3 * recede;
    }
    if (rowAlpha <= 0.04) continue;

    // March chevrons back along the pull direction during strike (re-wrapping per row).
    const shift = strike ? (marchCycle - 8) : tell ? (marchCycle - 3) * 0.5 : (1 - recede) * 10;
    const cx = ch.x + ch.dx * shift;
    const cy = ch.y + ch.dy * shift;

    // Rhythmic bright crest wave sweeping back toward the purple during strike.
    const waveSlot = (d.numRows - 1 - ((age >> 3) % d.numRows));
    const lit = strike && ch.row === waveSlot;
    const hotTell = tell && charge > 0.67 && ((age >> 2) & 1) === 0 && tier === 0;

    const bodyCol = tier === 0
      ? (lit ? PALETTE.purpleCrest : PALETTE.purpleEdge)
      : tier === 1
        ? (lit ? PALETTE.purpleEdge : PALETTE.purpleCrest)
        : '#8b78b3';
    const hiCol = (lit || hotTell)
      ? (tier === 0 ? UNCOMMON : PALETTE.wall)
      : (tier === 0 ? PALETTE.purpleCrest : null);
    const outA = tier === 0 ? 0.92 : tier === 1 ? 0.55 : 0.28;

    ctx.globalAlpha = stepAlpha * rowAlpha;
    drawChevron(ctx, cx, cy, ch.dx, ch.dy, spanW * popScale, thick * popScale, bodyCol, hiCol, outA);
  }

  ctx.restore();
}

// ============================================================================
// 2. SPITBALL (uncommon, non-lethal)
// Tell: puffed cheeks at the mouth + dotted ricochet line along aim.path.
// Strike: big outlined purple ball, squash on bounce, small drips, splat at pop.
// ============================================================================

function drawSpitCheeks(ctx, aim, charge, age, deflating) {
  const ang = Math.atan2(aim.dy, aim.dx);
  const puff = deflating ? Math.max(0, 1 - deflating) * 0.85 : ease(charge);
  const hot = !deflating && charge > 0.67;
  const jitter = hot ? (((age >> 1) & 1) ? 1.2 : -1.2) : 0;

  ctx.save();
  ctx.translate(aim.x, aim.y);
  ctx.rotate(ang);

  const cheekR = 5.5 + puff * 6.5;
  const spreadY = 7.5 + puff * 2.5 + jitter * 0.35;
  const backX = -5 - puff * 2.5;

  // Outline pass for both puffed cheeks + central snout.
  ctx.fillStyle = PALETTE.ink;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(backX, side * spreadY, cheekR + 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(backX + 3, 0, 6.5 + puff * 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Deep purple cheek bodies.
  ctx.fillStyle = PALETTE.purple;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(backX, side * spreadY, cheekR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(backX + 3, 0, 5 + puff * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Stretched brighter cheek highlights (shows pressure building).
  ctx.fillStyle = hot && ((age >> 2) & 1) === 0 ? PALETTE.purpleCrest : PALETTE.purpleEdge;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(backX + 1.2, side * (spreadY + 1), Math.max(2, cheekR * 0.62), 0, Math.PI * 2);
    ctx.fill();
  }
  // Crisp highlight notch on each cheek.
  ctx.fillStyle = PALETTE.purpleCrest;
  for (const side of [-1, 1]) {
    ctx.fillRect(backX + 1, side * spreadY - 1.5 + side * 1.5, 3, 3);
  }

  // Pursed O-mouth + emerging spitball bead.
  const mouthR = deflating ? 5.5 * (1 - deflating * 0.5) : 3.2 + puff * 2.4;
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(2, 0, mouthR + 1.2, 0, Math.PI * 2);
  ctx.fill();

  if (!deflating) {
    ctx.fillStyle = hot ? UNCOMMON : PALETTE.purpleCrest;
    ctx.beginPath();
    ctx.arc(2.5 + puff * 1.8, 0, Math.max(1.5, mouthR * 0.85), 0, Math.PI * 2);
    ctx.fill();
    if (puff > 0.45) {
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(3.2 + puff * 1.8, -1.5, 2, 2);
    }
  }
  ctx.restore();
}

function drawAimPath(ctx, path, charge, age) {
  if (!path || path.length < 2) return;
  const hot = charge > 0.67;
  const dotStep = 10;
  const offset = (age * (hot ? 0.5 : 0.28)) % dotStep;

  ctx.save();
  for (let s = 0; s < path.length - 1; s++) {
    const a = path[s], b = path[s + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const ux = dx / len, uy = dy / len;
    const ang = Math.atan2(uy, ux);

    // Draw crisp marching rectangular dots along the segment.
    for (let d = offset; d < len - 3; d += dotStep) {
      const px = a.x + ux * d;
      const py = a.y + uy * d;
      // Fade gently after the 2nd bounce so the immediate trajectory dominates.
      const segA = s === 0 ? 0.92 : s === 1 ? 0.72 : 0.48;
      ctx.globalAlpha = segA * (0.45 + 0.55 * ease(charge));
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-3.5, -2, 7, 4);
      ctx.fillStyle = hot && ((age >> 2) & 1) === 0 ? UNCOMMON : PALETTE.purpleCrest;
      ctx.fillRect(-2.5, -1, 5, 2);
      ctx.restore();
    }

    // Crisp diamond bounce markers at intermediate ricochet points.
    if (s > 0) {
      ctx.globalAlpha = 0.85 * (0.4 + 0.6 * ease(charge));
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = hot ? UNCOMMON : PALETTE.wall;
      ctx.fillRect(-2.5, -2.5, 5, 5);
      ctx.restore();
    }
  }
  ctx.restore();
}

// Compute deterministic bounce squash purely from ball state + wall proximity in field.
function spitBounceSquash(ball, field, tick) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 1e-3) return { sx: 1, sy: 1, ang: 0 };
  const ux = ball.vx / speed, uy = ball.vy / speed;
  const r = ball.r || 12;
  let ang = Math.atan2(uy, ux);
  let sx = 1.07, sy = 0.94; // mild flying elongation along velocity

  // Launch stretch right out of the mouth.
  const life = Math.max(0, tick - (ball.born || 0));
  if (life < 14) {
    const k = 1 - ease(life / 14);
    sx = 1.07 + 0.24 * k;
    sy = 0.94 - 0.16 * k;
    return { sx, sy, ang };
  }

  // Optional explicit bounceTick if ever provided by sim or mocks.
  if (ball.bounceTick != null && tick >= ball.bounceTick && tick - ball.bounceTick < 16) {
    const u = (tick - ball.bounceTick) / 16;
    const sq = Math.sin((1 - u) * Math.PI * 0.5);
    return { sx: 1 - 0.30 * sq, sy: 1 + 0.28 * sq, ang };
  }

  // Pure field-based bounce squash: probe behind & ahead of the ball along its path.
  if (field && field.floor) {
    const probeWall = (dirX, dirY, maxD) => {
      for (let d = r - 2; d <= r + maxD; d += 2) {
        const px = ball.x + dirX * d, py = ball.y + dirY * d;
        const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
        if (tx < 0 || ty < 0 || tx >= field.cols || ty >= field.rows) return d - r;
        if (!field.floor[ty * field.cols + tx]) return d - r;
      }
      return Infinity;
    };
    const backWall = ball.bounces > 0 ? probeWall(-ux, -uy, 16) : Infinity;
    const frontWall = probeWall(ux, uy, 6);
    const minWall = Math.min(backWall, frontWall);
    if (minWall < 16) {
      const k = Math.pow(1 - clamp01(minWall / 16), 1.4);
      // Compress along motion axis, bulge perpendicular to it.
      sx = 1 - 0.30 * k;
      sy = 1 + 0.28 * k;
      return { sx, sy, ang };
    }
  }

  // Subtle living glob wobble while cruising.
  const wob = Math.sin(life * 0.32) * 0.04;
  return { sx: sx + wob, sy: sy - wob, ang };
}

function drawSpitSplat(ctx, ball, seed, tick) {
  const age = Math.max(0, tick - ball.pop);
  const dur = 0.4 * SIM_HZ; // 48 ticks
  if (age > dur) return;
  const u = clamp01(age / dur);
  const fade = u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1;
  const bx = ball.x, by = ball.y;
  const r = ball.r || 12;

  ctx.save();
  ctx.globalAlpha = fade;

  // 1. Flat expanding impact puddle core + 7 chunky radiating splat lobes.
  const spread = ease(clamp01(u * 1.45));
  const blobs = [];
  for (let k = 0; k < 7; k++) {
    const h = attackHash(seed ^ (ball.pop * 31) ^ (k * 7919));
    const ang = (k / 7) * Math.PI * 2 + (((h & 255) / 255) - 0.5) * 0.35;
    const dist = (r * 0.6 + ((h >>> 8) & 15) * 1.1) * spread;
    const sz = (3.5 + ((h >>> 12) & 3)) * (1 - 0.3 * u);
    blobs.push({ x: bx + Math.cos(ang) * dist, y: by + Math.sin(ang) * dist, sz, h });
  }

  // Ink outline pass.
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(bx, by, r * (0.72 + 0.32 * spread) + 1.4, 0, Math.PI * 2);
  for (const b of blobs) {
    ctx.moveTo(b.x + b.sz + 1.2, b.y);
    ctx.arc(b.x, b.y, b.sz + 1.2, 0, Math.PI * 2);
  }
  ctx.fill();

  // Purple fill pass.
  ctx.fillStyle = PALETTE.purple;
  ctx.beginPath();
  ctx.arc(bx, by, r * (0.72 + 0.32 * spread), 0, Math.PI * 2);
  for (const b of blobs) {
    ctx.moveTo(b.x + b.sz, b.y);
    ctx.arc(b.x, b.y, b.sz, 0, Math.PI * 2);
  }
  ctx.fill();

  // Inner crest splat star + crisp splash ticks on initial burst.
  ctx.fillStyle = PALETTE.purpleEdge;
  ctx.beginPath();
  ctx.arc(bx, by, r * (0.48 + 0.2 * spread), 0, Math.PI * 2);
  for (let k = 0; k < blobs.length; k += 2) {
    const b = blobs[k];
    ctx.moveTo(b.x + b.sz * 0.6, b.y);
    ctx.arc(b.x, b.y, b.sz * 0.6, 0, Math.PI * 2);
  }
  ctx.fill();

  if (u < 0.35) {
    const ringR = r * (0.9 + ease(u / 0.35) * 1.15);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25;
      ctx.moveTo(bx + Math.cos(a) * ringR, by + Math.sin(a) * ringR);
      ctx.lineTo(bx + Math.cos(a) * (ringR + 5), by + Math.sin(a) * (ringR + 5));
    }
    ctx.stroke();
    ctx.strokeStyle = u < 0.16 ? PALETTE.wall : UNCOMMON;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.restore();
}

export function drawSpit(ctx, dz, field, tick) {
  if (!dz) return;
  const age = Math.max(0, tick - (dz.start || 0));
  const seed = dz.start | 0;

  // 1. Tell phase: dotted ricochet trajectory + puffed cheeks at the mouth.
  if (dz.phase === 'tell' && dz.aim) {
    drawAimPath(ctx, dz.aim.path, dz.charge || 0, age);
    drawSpitCheeks(ctx, dz.aim, dz.charge || 0, age, 0);
    return;
  }

  // Brief cheek deflation right after launch.
  if (dz.aim && dz.ball && dz.ball.pop == null) {
    const sinceLaunch = Math.max(0, tick - (dz.ball.born || 0));
    if (sinceLaunch < 18) {
      drawSpitCheeks(ctx, dz.aim, 1, age, sinceLaunch / 18);
    }
  }

  const ball = dz.ball;
  if (!ball) return;

  // 2. Popped splat.
  if (ball.pop != null) {
    drawSpitSplat(ctx, ball, seed, tick);
    return;
  }

  // 3. Flying big purple spitball with outline, squash on bounce, and small drips.
  const r = ball.r || 12;
  const { sx, sy, ang } = spitBounceSquash(ball, field, tick);
  const speed = Math.hypot(ball.vx, ball.vy);
  const ux = speed > 1e-3 ? ball.vx / speed : Math.cos(ang);
  const uy = speed > 1e-3 ? ball.vy / speed : Math.sin(ang);
  const nx = -uy, ny = ux;

  ctx.save();

  // Small trailing purple drips behind the ball.
  for (let k = 0; k < 4; k++) {
    const h = attackHash(seed ^ (k * 4099 + 17));
    const cycle = ((tick * 0.45 + (h & 31)) % 22) / 22;
    const backDist = r * 0.9 + cycle * 20 + k * 2.5;
    const lat = (((h >>> 8) & 15) / 15 - 0.5) * (r * 0.95);
    const dr = (3.0 - cycle * 1.7) * (k === 0 ? 1.15 : 0.85);
    if (dr < 0.8) continue;
    const dx = ball.x - ux * backDist + nx * lat;
    const dy = ball.y - uy * backDist + ny * lat;
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath(); ctx.arc(dx, dy, dr + 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k % 2 === 0 ? PALETTE.purpleEdge : PALETTE.purpleCrest;
    ctx.beginPath(); ctx.arc(dx, dy, dr, 0, Math.PI * 2); ctx.fill();
  }

  // Hard flat floor shadow under the ball.
  ctx.fillStyle = 'rgba(16,17,20,0.22)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 1, ball.y + 3, r * 0.95, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main glob body transformed by velocity angle + bounce squash/stretch.
  ctx.translate(ball.x, ball.y);
  ctx.rotate(ang);
  ctx.scale(sx, sy);

  // Subtle trailing teardrop bump so silhouette reads as liquid glob, not bumper.
  const traceGlob = (rad) => {
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.arc(-rad * 0.52, -rad * 0.22, rad * 0.48, 0, Math.PI * 2);
    ctx.arc(-rad * 0.52, rad * 0.22, rad * 0.48, 0, Math.PI * 2);
  };

  // Crisp charcoal outline.
  ctx.fillStyle = PALETTE.ink;
  traceGlob(r + 1.8);
  ctx.fill();

  // Solid dark purple body.
  ctx.fillStyle = PALETTE.purple;
  traceGlob(r);
  ctx.fill();

  // Flat inner rim crescent (leading half).
  ctx.fillStyle = PALETTE.purpleEdge;
  ctx.beginPath();
  ctx.arc(r * 0.14, -r * 0.06, r * 0.72, 0, Math.PI * 2);
  ctx.fill();

  // Bright crest patch + crisp flat specular dot.
  ctx.fillStyle = PALETTE.purpleCrest;
  ctx.beginPath();
  ctx.arc(r * 0.26, -r * 0.24, r * 0.36, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.wall;
  ctx.fillRect(r * 0.22, -r * 0.44, 3.2, 3.2);

  // Small uncommon-green core fleck when freshly bounced (adds bounce pop).
  if (sx < 0.95) {
    ctx.fillStyle = UNCOMMON;
    ctx.fillRect(-r * 0.15, -1.5, 3, 3);
  }

  ctx.restore();
}

// ============================================================================
// 3. GRAB (rare, lethal after hold timeout)
// Tell: pad cracks + purple fingertips poke out.
// Capture: chunky 4-finger hand snaps shut.
// Hold: fist around the racer (racer's colour stays clearly visible!) +
//       shrinking ring of time + tether back to the flood.
// Rescue: fingers burst open. Drag: hand pulls victim down into the flood.
// ============================================================================

// Trace a taut polyline from (sx, sy) back along -push toward the purple flood.
function traceTether(sx, sy, dz, field) {
  const pts = [{ x: sx, y: sy }];
  if (!field || !field.floor) return pts;
  let x = sx, y = sy;
  const dist = dz.dist ?? 0;
  for (let step = 0; step < 26; step++) {
    const i = field.idxAt(x, y);
    if (field.danger && field.danger[i] <= dist - 2) break;
    const [dx, dy] = pullDirAt(field, i);
    const nx = x + dx * 6, ny = y + dy * 6;
    const ni = field.idxAt(nx, ny);
    if (!field.floor[ni]) break;
    x = nx; y = ny;
    pts.push({ x, y });
  }
  return pts;
}

function drawTether(ctx, pts, tick, tension, splitU = 0) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.lineCap = 'square';
  ctx.lineJoin = 'round';

  const drawSeg = (list, alpha) => {
    if (list.length < 2) return;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(list[0].x, list[0].y);
    for (let k = 1; k < list.length; k++) ctx.lineTo(list[k].x, list[k].y);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 5.4;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.purple;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Taut pulsing knuckles / veins along the tether.
    ctx.fillStyle = tension > 0.7 ? RARE : PALETTE.purpleEdge;
    const phase = (tick >> 2) % 3;
    for (let k = 1; k < list.length - 1; k++) {
      if ((k + phase) % 2 === 0) {
        ctx.fillRect(list[k].x - 1.5, list[k].y - 1.5, 3, 3);
      }
    }
  };

  if (splitU > 0) {
    // Snapped tether recoils back toward the flood on rescue.
    const keepFrom = Math.min(pts.length - 1, Math.floor(splitU * pts.length * 0.85));
    drawSeg(pts.slice(keepFrom), Math.max(0, 1 - splitU));
  } else {
    drawSeg(pts, 1);
  }
  ctx.restore();
}

function drawPadCracks(ctx, pad, charge, age, seed, openHole = 0) {
  const { x, y, size = 28 } = pad;
  const half = size * 0.5;
  const hot = charge > 0.67;

  ctx.save();
  // Subtle stepped pad warning frame on the floor (honest 28px boundary).
  ctx.fillStyle = PALETTE.purple;
  ctx.globalAlpha = 0.14 + charge * 0.16;
  ctx.fillRect(x - half, y - half, size, size);
  ctx.globalAlpha = 1;

  // Crisp corner brackets framing the 28px grab pad.
  const br = 6;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  const strokeCorners = () => {
    ctx.beginPath();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const cx = x + sx * half, cy = y + sy * half;
      ctx.moveTo(cx, cy - sy * br);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - sx * br, cy);
    }
    ctx.stroke();
  };
  strokeCorners();
  ctx.strokeStyle = hot && ((age >> 2) & 1) === 0 ? RARE : PALETTE.purpleEdge;
  ctx.lineWidth = 1.6;
  strokeCorners();

  // Jagged floor cracks radiating from the pad centre.
  const crackReach = 0.25 + ease(charge) * 0.75;
  const crackCount = 6;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let k = 0; k < crackCount; k++) {
    const h = attackHash(seed ^ (k * 3571 + 19));
    const a = (k / crackCount) * Math.PI * 2 + (((h & 63) / 63) - 0.5) * 0.45;
    const len = (half - 1) * crackReach;
    const mx = x + Math.cos(a) * len * 0.52 + Math.cos(a + 1.5) * (((h >>> 6) & 3) - 1.5);
    const my = y + Math.sin(a) * len * 0.52 + Math.sin(a + 1.5) * (((h >>> 8) & 3) - 1.5);
    ctx.moveTo(x, y);
    ctx.lineTo(mx, my);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
  }
  ctx.stroke();

  // Dark purple fissure cavity widening at the centre.
  const pitW = Math.max(4, (6 + charge * 10 + openHole * 6));
  const pitH = Math.max(3, (4 + charge * 6 + openHole * 5));
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(x - pitW * 0.5 - 1, y - pitH * 0.5 - 1, pitW + 2, pitH + 2);
  ctx.fillStyle = PALETTE.purple;
  ctx.fillRect(x - pitW * 0.5, y - pitH * 0.5, pitW, pitH);
  ctx.restore();
}

// Draw a chunky 4-finger cartoon-pixel purple hand centred on (cx, cy).
// openness: 1 = splayed wide, 0 = tight fist around a 12x12 racer.
// windowClear: true during hold so the centre 10x10 stays completely open for the racer's colour.
function drawChunkyHand(ctx, cx, cy, openness, scale, rot, opts = {}) {
  const { windowClear = false, flashTip = false, burst = 0 } = opts;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  // 4 top fingers + 1 bottom thumb.
  // When openness = 0 (closed fist), fingers arch tightly around the 12x12 racer box
  // at radius ~7..13, leaving the racer's bright colour centre clearly unobstructed.
  const fingerAngles = [-0.54, -0.18, 0.18, 0.54];
  const fingerSpread = 1 + openness * 0.55 + burst * 0.85;
  const fingerReach = 8.2 + openness * 4.8 + burst * 6.5;
  const fW = 4.6, fH = 7.4 + openness * 2.2;

  // 1. Palm / wrist cuff (behind the racer; in hold mode it frames the base/sides).
  if (!windowClear) {
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-10.5, -6.5, 21, 15.5);
    ctx.fillStyle = PALETTE.purple;
    ctx.fillRect(-9.2, -5.2, 18.4, 13);
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.fillRect(-7.5, -3.5, 15, 7);
  } else {
    // Hollow framing ring/grip around the 12x12 racer (keeps racer centre 100% visible).
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 5.4;
    ctx.strokeRect(-8.2, -8.2, 16.4, 16.4);
    ctx.strokeStyle = PALETTE.purple;
    ctx.lineWidth = 3.2;
    ctx.strokeRect(-8.2, -8.2, 16.4, 16.4);
  }

  // 2. Four chunky fingers along the upper arch.
  for (let i = 0; i < 4; i++) {
    const a = fingerAngles[i] * fingerSpread;
    const fx = Math.sin(a) * (fingerReach + (i === 1 || i === 2 ? 1.0 : 0));
    const fy = -Math.cos(a) * (fingerReach * (windowClear ? 0.92 : 0.88));
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(a * (0.65 + openness * 0.35));
    // Finger outline
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-fW * 0.5 - 1.1, -fH * 0.5 - 1.1, fW + 2.2, fH + 2.2);
    // Finger body
    ctx.fillStyle = PALETTE.purple;
    ctx.fillRect(-fW * 0.5, -fH * 0.5, fW, fH);
    // Knuckle band
    ctx.fillStyle = PALETTE.purpleEdge;
    ctx.fillRect(-fW * 0.5, -fH * 0.5, fW, fH * 0.58);
    // Crisp fingertip nail
    ctx.fillStyle = flashTip ? RARE : PALETTE.purpleCrest;
    ctx.fillRect(-fW * 0.5 + 0.5, -fH * 0.5 + 0.5, fW - 1, 2.5);
    ctx.restore();
  }

  // 3. Chunky opposing thumb along the lower-left / bottom rim.
  const thumbX = -7.5 - openness * 3.8 - burst * 5;
  const thumbY = 6.2 + openness * 2.2 + burst * 4;
  ctx.save();
  ctx.translate(thumbX, thumbY);
  ctx.rotate(-0.45 - openness * 0.35 - burst * 0.4);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-3.6, -3.4, 10.2, 6.8);
  ctx.fillStyle = PALETTE.purple;
  ctx.fillRect(-2.5, -2.3, 8, 4.6);
  ctx.fillStyle = PALETTE.purpleEdge;
  ctx.fillRect(-2.5, -2.3, 5.2, 4.6);
  ctx.fillStyle = flashTip ? RARE : PALETTE.purpleCrest;
  ctx.fillRect(2.6, -1.6, 2.4, 3.2);
  ctx.restore();

  // 4. Lower cuff / wrist heel on the bottom-right to complete the fist silhouette.
  const heelY = 8.4 + openness * 1.5 + burst * 3.5;
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-4.5, heelY - 2.6, 12.5, 5.8);
  ctx.fillStyle = PALETTE.purple;
  ctx.fillRect(-3.4, heelY - 1.5, 10.3, 3.6);
  ctx.fillStyle = PALETTE.purpleEdge;
  ctx.fillRect(-2.4, heelY - 1.5, 8.2, 1.8);

  ctx.restore();
}

function drawCountdownRing(ctx, cx, cy, frac, tick) {
  const r = 17.5;
  const start = -Math.PI / 2;
  const end = start + Math.PI * 2 * clamp01(frac);
  const urgent = frac < 0.28;
  const warn = frac < 0.52;
  const col = urgent ? (((tick >> 2) & 1) === 0 ? CRIMSON : PALETTE.wall) : warn ? GOLD : RARE;

  ctx.save();
  ctx.lineCap = 'butt';
  // Subtle dark full track ring so the viewer sees how much time is left.
  ctx.strokeStyle = 'rgba(22,23,27,0.48)';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  if (frac > 0.01) {
    // Ink backing around the active arc.
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.stroke();

    // Crisp flat remaining-time arc.
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMiniRacer(ctx, x, y, color, size) {
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(x - size * 0.5 - 1, y - size * 0.5 - 1, size + 2, size + 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size);
}

export function drawGrab(ctx, dz, field, tick, racers = []) {
  if (!dz) return;
  const pad = dz.pad;
  const phase = dz.phase;
  const age = Math.max(0, tick - (dz.start || 0));
  const seed = dz.start | 0;

  // 1. Rescue burst (fingers burst open + rescue sparks) persists briefly after release.
  if (dz.freed && tick >= dz.freed.tick && tick - dz.freed.tick < 44) {
    const fAge = tick - dz.freed.tick;
    const u = clamp01(fAge / 44);
    const fx = dz.freed.x ?? (pad ? pad.x : 0);
    const fy = dz.freed.y ?? (pad ? pad.y : 0);
    const tether = traceTether(fx, fy, dz, field);
    drawTether(ctx, tether, tick, 0, ease(u));

    if (pad) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - u * 1.15);
      drawPadCracks(ctx, pad, 1 - u, age, seed, (1 - u) * 0.5);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - u * 1.1);
    drawChunkyHand(ctx, fx, fy, 1, 1.05 - 0.15 * u, 0, { windowClear: true, burst: ease(u) });
    ctx.restore();

    // Crisp flat rescue starburst ticks (mint green + cream).
    if (u < 0.65) {
      const k = ease(u / 0.65);
      ctx.save();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'square';
      const strokeSparks = () => {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.2;
          const r0 = 10 + 14 * k, r1 = r0 + 6 * (1 - k * 0.6);
          ctx.moveTo(fx + Math.cos(a) * r0, fy + Math.sin(a) * r0);
          ctx.lineTo(fx + Math.cos(a) * r1, fy + Math.sin(a) * r1);
        }
        ctx.stroke();
      };
      strokeSparks();
      ctx.strokeStyle = u < 0.28 ? PALETTE.wall : UNCOMMON;
      ctx.lineWidth = 1.6;
      strokeSparks();
      ctx.restore();
    }
    return;
  }

  if (!pad) return;
  if (phase === 'recover' && (dz.recede ?? 0) <= 0) return;

  // Helper to resolve held racer definition & live position.
  const heldId = dz.held ? dz.held.id : null;
  const heldObj = heldId ? racers.find((r) => r.id === heldId) : null;
  const heldDef = heldId ? contestantById(heldId) : null;
  const heldColor = heldObj?.color || heldDef?.color || null;

  // Orient the hand naturally away from the flood tether.
  const iPad = field && field.idxAt ? field.idxAt(pad.x, pad.y) : 0;
  const [pdx, pdy] = field && field.floor ? pullDirAt(field, iPad) : [0, 1];
  const handRot = Math.atan2(pdy, pdx) - Math.PI / 2;

  // 2. TELL: pad cracks open and four purple fingertips poke out!
  if (phase === 'tell') {
    const ch = dz.charge || 0;
    const hot = ch > 0.67;
    drawPadCracks(ctx, pad, ch, age, seed, ch * 0.4);

    if (ch > 0.22) {
      const poke = ease(clamp01((ch - 0.22) / 0.78));
      const wiggle = hot ? Math.sin(age * 0.55) * 1.4 : Math.sin(age * 0.2) * 0.6;
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(handRot);
      const xs = [-7.5, -2.5, 2.5, 7.5];
      for (let i = 0; i < 4; i++) {
        const h = 3.2 + poke * 5.2 + (i === 1 || i === 2 ? 1.2 : 0) + ((i & 1) ? wiggle : -wiggle) * 0.5;
        const fy = 2 - h;
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(xs[i] - 2.6, fy - 1.1, 5.2, h + 2.2);
        ctx.fillStyle = PALETTE.purpleEdge;
        ctx.fillRect(xs[i] - 1.6, fy, 3.2, h);
        ctx.fillStyle = hot && ((age >> 2) & 1) === 0 ? RARE : PALETTE.purpleCrest;
        ctx.fillRect(xs[i] - 1.2, fy + 0.5, 2.4, 2.2);
      }
      ctx.restore();
    }
    return;
  }

  // 3. CAPTURE ('strike'): chunky four-finger hand erupts and snaps shut!
  if (phase === 'strike') {
    const sw = clamp01(dz.sweep || 0);
    const tether = traceTether(pad.x, pad.y, dz, field);
    drawTether(ctx, tether, tick, 0.5);
    drawPadCracks(ctx, pad, 1, age, seed, 0.9);

    // 0..0.38: hand bursts open wide; 0.38..1.0: snaps violently shut!
    const rise = ease(clamp01(sw / 0.32));
    const openness = sw < 0.36 ? 0.95 : Math.max(0.06, 0.95 * (1 - ease((sw - 0.36) / 0.42)));
    const scale = 0.72 + 0.34 * rise;
    const snapFlash = sw >= 0.68 && sw <= 0.92;
    drawChunkyHand(ctx, pad.x, pad.y, openness, scale, handRot, { windowClear: false, flashTip: snapFlash });

    if (snapFlash) {
      ctx.save();
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 2.8;
      const drawSnap = () => {
        ctx.beginPath();
        for (const a of [-0.7, 0.7, Math.PI - 0.7, Math.PI + 0.7]) {
          ctx.moveTo(pad.x + Math.cos(a) * 14, pad.y + Math.sin(a) * 14);
          ctx.lineTo(pad.x + Math.cos(a) * 19, pad.y + Math.sin(a) * 19);
        }
        ctx.stroke();
      };
      drawSnap();
      ctx.strokeStyle = RARE; ctx.lineWidth = 1.4;
      drawSnap();
      ctx.restore();
    }
    return;
  }

  // 4. HOLD: fist clamped tightly around the racer (racer's colour clearly visible!)
  //    + shrinking ring of time + taut tether to the flood.
  if (phase === 'hold' && dz.held) {
    const hx = heldObj ? heldObj.x : pad.x;
    const hy = heldObj ? heldObj.y : pad.y;
    const total = Math.max(1, (dz.held.until ?? (dz.held.since + 180)) - (dz.held.since ?? 0));
    const frac = clamp01(((dz.held.until ?? tick) - tick) / total);
    const struggleX = Math.sin(tick * 0.75) * (0.7 + (1 - frac) * 0.9);
    const struggleY = Math.cos(tick * 0.63) * (0.6 + (1 - frac) * 0.7);

    const tether = traceTether(hx, hy, dz, field);
    drawTether(ctx, tether, tick, 1 - frac);
    drawPadCracks(ctx, pad, 1, age, seed, 0.7);

    // Draw the fist framing the racer; also ensure the racer's bright square sits clearly inside.
    if (heldColor) {
      drawMiniRacer(ctx, hx + struggleX * 0.5, hy + struggleY * 0.5, heldColor, heldObj?.size || 12);
    }
    drawChunkyHand(ctx, hx + struggleX, hy + struggleY, 0.04, 1.0, handRot, {
      windowClear: true,
      flashTip: frac < 0.25 && ((tick >> 2) & 1) === 0,
    });
    drawCountdownRing(ctx, hx, hy, frac, tick);
    return;
  }

  // 5. RECOVER: either DRAG (victim pulled down into the flood) or missed-grab sink.
  if (phase === 'recover') {
    const rec = clamp01(dz.recede ?? 0);
    const u = 1 - rec; // 0 -> 1 as hand drags/sinks away
    const tether = traceTether(pad.x, pad.y, dz, field);

    if (dz.held && heldColor) {
      // DRAG KILL: pull the clenched fist + shrinking victim along the tether into the flood!
      const pullDist = ease(u) * 20;
      const dx = pad.x + pdx * pullDist;
      const dy = pad.y + pdy * pullDist;
      const sinkScale = Math.max(0.25, 1 - u * 0.65);

      ctx.save();
      ctx.globalAlpha = Math.min(1, rec * 1.45);
      drawTether(ctx, tether, tick, 1);
      drawPadCracks(ctx, pad, rec, age, seed, 1.2 * rec);

      // Victim's colour still peeks out as the fist drags it down into the crack!
      drawMiniRacer(ctx, dx, dy, heldColor, Math.max(4, 12 * sinkScale));
      drawChunkyHand(ctx, dx, dy, 0, sinkScale, handRot, { windowClear: true, flashTip: u < 0.35 });

      // Purple sinkhole splash squares around the drag point.
      if (u < 0.65) {
        ctx.fillStyle = PALETTE.purpleCrest;
        for (let k = 0; k < 5; k++) {
          const h = attackHash(seed ^ (k * 997));
          const a = (k / 5) * Math.PI * 2 + (h & 7) * 0.1;
          const r = 8 + u * 16;
          ctx.fillRect(snap2(pad.x + Math.cos(a) * r) - 2, snap2(pad.y + Math.sin(a) * r) - 2, 4, 4);
        }
      }
      ctx.restore();
    } else {
      // Missed grab: empty fist sinks back into the closing floor crack.
      ctx.save();
      ctx.globalAlpha = Math.min(1, rec * 1.35);
      drawPadCracks(ctx, pad, rec, age, seed, 0.5 * rec);
      drawChunkyHand(ctx, pad.x, pad.y, 0.15, 0.45 + 0.55 * rec, handRot, { windowClear: false });
      ctx.restore();
    }
  }
}
