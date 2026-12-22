// Pure Canvas 2D drawing routines for the rare "THE FINISH WOKE UP" escape race:
// the awake checker referee, Checkmate, Finish tape, the wall breach, and the camper van.
//
// Visual language matches Renderer.js: 4 px world grid, flat saturated colours,
// charcoal ink outlines, no gradients, no glow, deterministic hashes only.
import { PALETTE } from './Renderer.js';
import { TILE } from '../generation/CourseField.js';
import { SIM_HZ, contestantById } from '../config/presets.js';

const BOARD_CACHE = new WeakMap();

const CHECK_WHITE = '#f1f1ee';
const CHECK_BLACK = '#1a1c22';
const CRIMSON = '#d92038';
const CRIMSON_HOT = '#ff4d5e';
const CRIMSON_DARK = '#8c0f22';
const GOLD = '#ffca54';

// Camper van palette (flat vintage cream + mint, warm interior light, dark road).
const VAN_CREAM = '#f4edd8';
const VAN_CREAM_HI = '#fbf8ee';
const VAN_MINT = '#66c2a3';
const VAN_MINT_DARK = '#479b7f';
const VAN_GLASS = '#2b3340';
const VAN_LIGHT = '#ffe89e';
const VAN_LIGHT_CORE = '#fff6d1';
const VAN_CURTAIN = '#e07a5f';
const VAN_CURTAIN_TRIM = '#f5d7b2';
const VAN_WOOD = '#c99259';
const VAN_ROAD = '#2a2e38';
const VAN_ROAD_EDGE = '#3d4352';
const VAN_ROAD_LINE = '#e8cf78';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t) => 1 - (1 - t) * (1 - t);
const snap2 = (v) => Math.round(v / 2) * 2;

function artHash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

// ============================================================================
// 1. AWAKE CHECKER (furious mechanical referee)
// Covered tiles (sim.coverAt(i) === 2) rendered as an 8 px black/white
// checkerboard advancing in 4 px steps with a torn crimson edge, waking cracks,
// and two square checkered eyes with a white-hot stare.
// ============================================================================

function drawCheckerEyes(ctx, x, y, target, opts) {
  const { openStep, angry, lockFlash, tick } = opts;
  if (openStep <= 0) return;

  // Quantised 8-way mechanical gaze toward target (jerky, never smooth-spring).
  let px = 0, py = 0;
  if (target) {
    const dx = target.x - x, dy = target.y - y;
    const l = Math.hypot(dx, dy);
    if (l > 4) {
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      px = Math.cos(a);
      py = Math.sin(a);
    }
  }

  // Jerky micro-vibration when furious or telegraphing.
  const jx = angry && ((tick >> 2) & 1) === 0 ? 1 : 0;
  const jy = angry && ((tick >> 1) & 1) === 0 ? -0.5 : 0;

  ctx.save();
  ctx.translate(Math.round(x) + jx, Math.round(y) + jy);

  const eyeSize = 14;
  const half = eyeSize * 0.5;
  const openH = openStep === 1 ? 4 : angry ? 10 : 12;

  for (const side of [-1, 1]) {
    const cx = side * 11;

    // 1. Hard square outer referee frame (2 px ink + 2 px checkered trim).
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(cx - half - 2, -half - 2, eyeSize + 4, eyeSize + 4);

    // Alternating 4 px checkered corner accents around the square eye frame.
    ctx.fillStyle = CHECK_WHITE;
    ctx.fillRect(cx - half - 1, -half - 1, 4, 4);
    ctx.fillRect(cx + half - 3, -half - 1, 4, 4);
    ctx.fillRect(cx - half - 1, half - 3, 4, 4);
    ctx.fillRect(cx + half - 3, half - 3, 4, 4);

    // 2. Crimson furious socket inner border.
    ctx.fillStyle = lockFlash ? CRIMSON_HOT : CRIMSON;
    ctx.fillRect(cx - half, -openH * 0.5 - 1, eyeSize, openH + 2);

    // 3. White-hot stare sclera.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - half + 1.5, -openH * 0.5 + 0.5, eyeSize - 3, Math.max(2, openH - 1));

    // 4. Hard square mechanical pupil (snaps cleanly to 8 directions).
    if (openStep >= 2) {
      const pSize = angry ? 4 : 5;
      const gx = Math.round(px * 2.5);
      const gy = Math.round(py * (angry ? 1.5 : 2.2));
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(cx - pSize * 0.5 + gx, -pSize * 0.5 + gy, pSize, pSize);
      // Pinpoint white-hot / crimson glint inside the pupil.
      ctx.fillStyle = angry ? CRIMSON_HOT : '#ffffff';
      ctx.fillRect(cx - 1 + gx, -1 + gy, 2, 2);
    }

    // 5. Slammed geometric V-brow (hard 45-degree mechanical bar).
    const browDrop = angry ? 2.5 : 1.0;
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.moveTo(cx - side * (half + 2), -half - 3.5);
    ctx.lineTo(cx + side * (half + 2), -half + browDrop);
    ctx.lineTo(cx + side * (half + 2), -half + browDrop + 4);
    ctx.lineTo(cx - side * (half + 2), -half + 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = lockFlash ? CRIMSON_HOT : CRIMSON;
    ctx.beginPath();
    ctx.moveTo(cx - side * (half + 1), -half - 2.2);
    ctx.lineTo(cx + side * (half + 1), -half + browDrop + 1);
    ctx.lineTo(cx + side * (half + 1), -half + browDrop + 2.8);
    ctx.lineTo(cx - side * (half + 1), -half - 0.4);
    ctx.closePath();
    ctx.fill();
  }

  // Mechanical target-lock corner ticks when telegraphing an attack.
  if (lockFlash && openStep >= 2) {
    ctx.fillStyle = CRIMSON_HOT;
    ctx.fillRect(-22, -12, 4, 2); ctx.fillRect(-22, -12, 2, 4);
    ctx.fillRect(18, -12, 4, 2);  ctx.fillRect(20, -12, 2, 4);
    ctx.fillRect(-22, 10, 4, 2);  ctx.fillRect(-22, 8, 2, 4);
    ctx.fillRect(18, 10, 4, 2);   ctx.fillRect(20, 8, 2, 4);
  }

  ctx.restore();
}

function drawWakeCracks(ctx, cx, cy, w, h, frac, tick) {
  const jitter = frac > 0.4 && ((tick >> 1) & 1) === 0 ? 1 : 0;
  ctx.save();
  ctx.translate(jitter, 0);

  // Sharp angular crimson-black fracture web radiating across the finish checkerboard.
  const reach = ease(clamp01(frac * 1.25));
  const rays = [
    [-1, -0.5], [1, -0.4], [-0.8, 0.7], [0.9, 0.6], [0.1, -0.9], [-0.2, 0.95],
  ];
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  const traceRays = () => {
    ctx.beginPath();
    for (let k = 0; k < rays.length; k++) {
      const [rx, ry] = rays[k];
      const lenX = rx * w * 0.48 * reach;
      const lenY = ry * h * 0.46 * reach;
      const mx = cx + lenX * 0.52 + (k % 2 ? 4 : -4);
      const my = cy + lenY * 0.52 + (k % 2 ? -3 : 3);
      ctx.moveTo(cx, cy);
      ctx.lineTo(mx, my);
      ctx.lineTo(cx + lenX, cy + lenY);
    }
    ctx.stroke();
  };

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3.2;
  traceRays();
  ctx.strokeStyle = frac > 0.55 ? CRIMSON_HOT : CRIMSON;
  ctx.lineWidth = 1.4;
  traceRays();

  // Jagged black/crimson central split where the eyes are about to snap open.
  if (frac > 0.25) {
    const sw = 34 * clamp01((frac - 0.25) / 0.45);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(cx - sw * 0.5, cy - 3, sw, 6);
    ctx.fillStyle = CRIMSON_HOT;
    ctx.fillRect(cx - sw * 0.5 + 2, cy - 1, Math.max(0, sw - 4), 2);
  }
  ctx.restore();
}

// `prev`: what the last call returned, so the eyes keep their place instead of flickering between two.
export function drawChecker(ctx, sim, field, vis, tick, main = true, prev = null) {
  if (!sim || !field || !sim.escape) return;
  const esc = sim.escape;
  if (esc.phase === 'calm') return;

  const checker = esc.checker || {};
  const cols = field.cols, rows = field.rows;
  const coverAt = sim.coverAt ? (i) => sim.coverAt(i) : () => 0;

  const vTop = Math.max(0, Math.floor((vis ? vis.y0 : 0) / TILE) - 1);
  const vBot = Math.min(rows, Math.ceil((vis ? vis.y1 : rows * TILE) / TILE) + 1);
  const cL = Math.max(0, Math.floor((vis ? vis.x0 : 0) / TILE) - 1);
  const cR = Math.min(cols, Math.ceil((vis ? vis.x1 : cols * TILE) / TILE) + 1);

  const telling = checker.phase === 'tell' || checker.phase === 'strike';
  const pulse = telling && (((tick >> 2) & 1) === 0);

  // Pass 1: collect visible checker tiles & classify interior vs torn crimson edge.
  const whiteTiles = [];
  const blackTiles = [];
  const edgeOuter = [];
  const edgeInner = [];
  const purpleSeam = [];

  let sumX = 0, sumY = 0, count = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  // Track candidate eye anchors near the front or body centre.
  const eyeCands = [];

  for (let ty = vTop; ty < vBot; ty++) {
    const row = ty * cols;
    for (let tx = cL; tx < cR; tx++) {
      const i = row + tx;
      if (!field.floor[i] || coverAt(i) !== 2) continue;

      const wx = tx * TILE, wy = ty * TILE;
      count++;
      sumX += wx + 2;
      sumY += wy + 2;
      if (wx < minX) minX = wx;
      if (wx + TILE > maxX) maxX = wx + TILE;
      if (wy < minY) minY = wy;
      if (wy + TILE > maxY) maxY = wy + TILE;

      // Inspect orthogonal neighbours to locate torn front edge & purple crest seam.
      let adjOpen = false, adjPurple = false, adjOpen2 = false;
      for (let d = 0; d < 4; d++) {
        const nx = d === 0 ? tx - 1 : d === 1 ? tx + 1 : tx;
        const ny = d === 2 ? ty - 1 : d === 3 ? ty + 1 : ty;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const j = ny * cols + nx;
        if (!field.floor[j]) continue;
        const cov = coverAt(j);
        if (cov === 0) adjOpen = true;
        else if (cov === 1) adjPurple = true;
      }
      // Check 2-tile lookahead for jagged torn inner teeth.
      if (!adjOpen) {
        for (let d = 0; d < 4; d++) {
          const nx = d === 0 ? tx - 2 : d === 1 ? tx + 2 : tx;
          const ny = d === 2 ? ty - 2 : d === 3 ? ty + 2 : ty;
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          const j = ny * cols + nx;
          if (field.floor[j] && coverAt(j) === 0) { adjOpen2 = true; break; }
        }
      }

      if (adjOpen) {
        edgeOuter.push(wx, wy);
      } else if (adjOpen2 && (artHash(i) & 3) < 2) {
        edgeInner.push(wx, wy);
      } else if (adjPurple) {
        purpleSeam.push(wx, wy);
      } else {
        // 8 px world-aligned checkerboard advancing cleanly in 4 px tile steps.
        if ((((tx >> 1) + (ty >> 1)) & 1) === 0) whiteTiles.push(wx, wy);
        else blackTiles.push(wx, wy);
      }

      // Eye placement candidate: sample on an 8px grid where a 32x16 box stays inside checker/free.
      if (main && (tx & 1) === 0 && (ty & 1) === 0 && field.free[i] && !adjOpen) {
        // Check a compact 24x12 footprint so eyes fit even when riding the purple's crest.
        const ok =
          tx >= 3 && tx + 3 < cols && ty >= 2 && ty + 2 < rows &&
          coverAt(i - 3) === 2 && coverAt(i + 3) === 2 &&
          coverAt(i - cols * 2) === 2 && coverAt(i + cols * 2) === 2 &&
          field.free[i - 2] && field.free[i + 2];
        if (ok) eyeCands.push({ tx, ty, x: wx + 2, y: wy + 2, nearFront: adjOpen2 });
      }
    }
  }

  // Draw interior 8 px checkerboard (batched in 2 fill calls).
  if (whiteTiles.length) {
    ctx.fillStyle = CHECK_WHITE;
    ctx.beginPath();
    for (let k = 0; k < whiteTiles.length; k += 2) ctx.rect(whiteTiles[k], whiteTiles[k + 1], TILE, TILE);
    ctx.fill();
  }
  if (blackTiles.length) {
    ctx.fillStyle = CHECK_BLACK;
    ctx.beginPath();
    for (let k = 0; k < blackTiles.length; k += 2) ctx.rect(blackTiles[k], blackTiles[k + 1], TILE, TILE);
    ctx.fill();
  }

  // Seam where checker rides the purple's crest in chase phase: jagged dark crimson trim.
  if (purpleSeam.length) {
    ctx.fillStyle = CRIMSON_DARK;
    ctx.beginPath();
    for (let k = 0; k < purpleSeam.length; k += 2) ctx.rect(purpleSeam[k], purpleSeam[k + 1], TILE, TILE);
    ctx.fill();
  }

  // Torn crimson edge (inner jagged teeth + sharp crimson front strip).
  if (edgeInner.length) {
    ctx.fillStyle = CRIMSON_DARK;
    ctx.beginPath();
    for (let k = 0; k < edgeInner.length; k += 2) ctx.rect(edgeInner[k], edgeInner[k + 1], TILE, TILE);
    ctx.fill();
  }
  if (edgeOuter.length) {
    ctx.fillStyle = pulse ? CRIMSON_HOT : CRIMSON;
    ctx.beginPath();
    for (let k = 0; k < edgeOuter.length; k += 2) ctx.rect(edgeOuter[k], edgeOuter[k + 1], TILE, TILE);
    ctx.fill();

    // Sharp jagged crimson-white highlights on alternating outer teeth.
    ctx.fillStyle = pulse ? CHECK_WHITE : CRIMSON_HOT;
    ctx.beginPath();
    for (let k = 0; k < edgeOuter.length; k += 2) {
      const h = artHash((edgeOuter[k] * 7) ^ (edgeOuter[k + 1] * 13));
      if ((h & 3) === 0) ctx.rect(edgeOuter[k] + 1, edgeOuter[k + 1] + 1, 2, 2);
    }
    ctx.fill();
  }

  // Determine waking state (cracks for 0..0.4s, eyes snap open mechanically around 0.22s).
  const sinceWake = esc.wakeTick != null ? Math.max(0, tick - esc.wakeTick) : 999;
  const waking = esc.phase === 'awake' && sinceWake < 56;

  // Anchor centre for waking cracks (either covered tiles or level.finish fallback).
  const fz = sim.level?.finish;
  const bodyCX = count > 0 ? sumX / count : (fz ? fz.x + fz.w * 0.5 : 0);
  const bodyCY = count > 0 ? sumY / count : (fz ? fz.y + fz.h * 0.5 : 0);
  const bodyW = count > 0 ? Math.max(48, maxX - minX) : (fz ? fz.w : 80);
  const bodyH = count > 0 ? Math.max(36, maxY - minY) : (fz ? fz.h : 60);

  if (waking) {
    drawWakeCracks(ctx, bodyCX, bodyCY, bodyW, bodyH, clamp01(sinceWake / 48), tick);
  }

  // Two square checkered eyes with a white-hot stare (mechanical snap open).
  let openStep = 2; // 0 = shut, 1 = slit snap, 2 = full furious stare
  if (waking) {
    if (sinceWake < 22) openStep = 0;
    else if (sinceWake < 26) openStep = 1;
    else openStep = 2;
  }

  // Awake and nowhere to look out from: no eyes over a wall.
  if (openStep > 0 && (eyeCands.length || (waking && fz) || (!main && prev))) {
    let ex = bodyCX, ey = bodyCY;
    if (eyeCands.length) {
      const tgt = checker.target;
      // Quantise target comparison slightly so eyes snap mechanically in steps.
      let best = Infinity, kept = Infinity;
      for (let k = 0; k < eyeCands.length; k++) {
        const c = eyeCands[k];
        const distScore = tgt
          ? Math.hypot(c.x - tgt.x, c.y - tgt.y)
          : Math.hypot(c.x - bodyCX, c.y - bodyCY);
        const frontBonus = c.nearFront ? -18 : 0;
        const cost = distScore + frontBonus;
        if (prev && prev.x === c.x && prev.y === c.y) kept = cost;
        if (cost < best) { best = cost; ex = c.x; ey = c.y; }
      }
      if (kept < best + 28) { ex = prev.x; ey = prev.y; }
    } else if (!main && prev) { ex = prev.x; ey = prev.y; }

    drawCheckerEyes(ctx, ex, ey, checker.target, {
      openStep,
      angry: telling || waking,
      lockFlash: pulse,
      tick,
    });
    return { x: ex, y: ey };
  }
  return null;
}

// ============================================================================
// 2. CHECKMATE (rare checker attack)
// Board flashes in; dark squares get a crimson border that thickens with
// charge; pale squares stay calm and clearly safe; strike = dark squares stamp
// down with chess-piece weight.
// ============================================================================

function boardCache(board, field) {
  const hit = BOARD_CACHE.get(board);
  if (hit) return hit;

  const { cols } = field;
  const sq = board.size || 24;
  const x0 = board.x0 || 0, y0 = board.y0 || 0;

  const paleTiles = [];
  const darkTiles = [];
  const darkEdgeTiles = [];
  const darkCells = new Map(); // cellKey -> { gx, gy, sx, sy, n }

  if (board.pale) {
    for (const i of board.pale) {
      const tx = i % cols, ty = (i / cols) | 0;
      paleTiles.push(tx * TILE, ty * TILE);
    }
  }
  if (board.dark) {
    for (const i of board.dark) {
      const tx = i % cols, ty = (i / cols) | 0;
      const wx = tx * TILE, wy = ty * TILE;
      darkTiles.push(wx, wy);

      // Edge tiles bordering any non-dark tile.
      const edge =
        !board.dark.has(i - 1) || !board.dark.has(i + 1) ||
        !board.dark.has(i - cols) || !board.dark.has(i + cols);
      if (edge) darkEdgeTiles.push(wx, wy);

      // Group into 24 px chess squares for per-square borders and rook stamps.
      const gx = Math.floor((wx + 2 - x0) / sq);
      const gy = Math.floor((wy + 2 - y0) / sq);
      const key = `${gx},${gy}`;
      let cell = darkCells.get(key);
      if (!cell) {
        cell = {
          x: x0 + gx * sq, y: y0 + gy * sq, size: sq,
          minX: wx, maxX: wx + TILE, minY: wy, maxY: wy + TILE, n: 0,
        };
        darkCells.set(key, cell);
      }
      cell.n++;
      if (wx < cell.minX) cell.minX = wx;
      if (wx + TILE > cell.maxX) cell.maxX = wx + TILE;
      if (wy < cell.minY) cell.minY = wy;
      if (wy + TILE > cell.maxY) cell.maxY = wy + TILE;
    }
  }

  const cells = [...darkCells.values()].filter((c) => c.n >= 6);
  const data = { paleTiles, darkTiles, darkEdgeTiles, cells, sq };
  BOARD_CACHE.set(board, data);
  return data;
}

// Crisp flat chess-rook silhouette stamped onto a lethal dark square.
function drawRookStamp(ctx, cx, cy, scale, bodyCol, rimCol) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Flat rook silhouette (14 x 14 footprint): 3 battlements, neck, flared base.
  const traceRook = (pad) => {
    const p = pad;
    ctx.beginPath();
    // Top battlements
    ctx.rect(-6 - p, -7 - p, 3 + 2 * p, 3.5 + 2 * p);
    ctx.rect(-1.5 - p, -7 - p, 3 + 2 * p, 3.5 + 2 * p);
    ctx.rect(3 - p, -7 - p, 3 + 2 * p, 3.5 + 2 * p);
    // Crown bar & column
    ctx.rect(-6 - p, -4.2 - p, 12 + 2 * p, 2.5 + 2 * p);
    ctx.rect(-4 - p, -2.2 - p, 8 + 2 * p, 6 + 2 * p);
    // Heavy base
    ctx.rect(-6.5 - p, 3.5 - p, 13 + 2 * p, 3.5 + 2 * p);
  };

  if (rimCol) {
    ctx.fillStyle = rimCol;
    traceRook(1);
    ctx.fill();
  }
  ctx.fillStyle = bodyCol;
  traceRook(0);
  ctx.fill();
  ctx.restore();
}

export function drawCheckmate(ctx, checker, field, tick) {
  if (!checker || !checker.board || !field) return;
  const { phase, charge = 0, sweep = 0, recede = 1 } = checker;
  if (phase === 'recover' && recede <= 0) return;

  const d = boardCache(checker.board, field);
  const age = Math.max(0, tick - (checker.start || 0));
  const tell = phase === 'tell';
  const strike = phase === 'strike';
  const recover = phase === 'recover';

  ctx.save();

  // Mechanical flash-in on the first 0.12 s of the tell.
  if (tell && charge < 0.08 && ((age >> 1) & 1) === 1) {
    ctx.fillStyle = CHECK_WHITE;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    for (let k = 0; k < d.paleTiles.length; k += 2) ctx.rect(d.paleTiles[k], d.paleTiles[k + 1], TILE, TILE);
    for (let k = 0; k < d.darkTiles.length; k += 2) ctx.rect(d.darkTiles[k], d.darkTiles[k + 1], TILE, TILE);
    ctx.fill();
    ctx.restore();
    return;
  }

  const alphaAll = recover ? clamp01(recede * 1.25) : 1;

  // 1. PALE SQUARES: calm, bright, clearly SAFE.
  if (d.paleTiles.length) {
    ctx.globalAlpha = (tell ? 0.78 : strike ? 0.85 : 0.7) * alphaAll;
    ctx.fillStyle = CHECK_WHITE;
    ctx.beginPath();
    for (let k = 0; k < d.paleTiles.length; k += 2) ctx.rect(d.paleTiles[k], d.paleTiles[k + 1], TILE, TILE);
    ctx.fill();

    // Subtle cool calm outline/grid feel on pale tiles (never alarming).
    ctx.globalAlpha = 0.18 * alphaAll;
    ctx.fillStyle = PALETTE.checkB;
    ctx.beginPath();
    for (let k = 0; k < d.paleTiles.length; k += 2) {
      const x = d.paleTiles[k], y = d.paleTiles[k + 1];
      if (((x - (checker.board.x0 || 0)) % d.sq) === 0) ctx.rect(x, y, 1, TILE);
      if (((y - (checker.board.y0 || 0)) % d.sq) === 0) ctx.rect(x, y, TILE, 1);
    }
    ctx.fill();
  }

  // 2. DARK SQUARES: lethal zones.
  if (tell) {
    const hot = charge >= 0.67;
    const pulse = hot && ((age >> 2) & 1) === 0;

    // Dark interior deepens in discrete steps as charge builds.
    ctx.globalAlpha = 0.50 + Math.floor(charge * 3) * 0.12;
    ctx.fillStyle = CHECK_BLACK;
    ctx.beginPath();
    for (let k = 0; k < d.darkTiles.length; k += 2) ctx.rect(d.darkTiles[k], d.darkTiles[k + 1], TILE, TILE);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Thickening crimson border around every dark square (1.8 px -> 4.8 px with charge).
    const borderW = 1.6 + ease(charge) * 3.4;
    for (let k = 0; k < d.cells.length; k++) {
      const c = d.cells[k];
      const w = c.maxX - c.minX, h = c.maxY - c.minY;
      const b = Math.min(borderW, w * 0.32, h * 0.32);

      // Crimson outer frame inset cleanly inside the dark square footprint.
      ctx.strokeStyle = pulse ? CRIMSON_HOT : CRIMSON;
      ctx.lineWidth = b;
      ctx.strokeRect(c.minX + b * 0.5, c.minY + b * 0.5, Math.max(1, w - b), Math.max(1, h - b));

      // Looming chess-rook target shadow focusing down in the second half of the tell.
      if (charge > 0.35 && w >= 16 && h >= 16) {
        const cx = (c.minX + c.maxX) * 0.5, cy = (c.minY + c.maxY) * 0.5;
        const sc = 0.45 + ease((charge - 0.35) / 0.65) * 0.45;
        ctx.globalAlpha = 0.4 + charge * 0.55;
        drawRookStamp(ctx, cx, cy, sc, pulse ? CRIMSON_HOT : CRIMSON, null);
        ctx.globalAlpha = 1;
      }
    }
  } else if (strike) {
    // STRIKE: dark squares stamp down hard with heavy chess-piece weight!
    const slamU = clamp01(sweep / 0.25);
    const dropY = slamU < 1 ? -(1 - ease(slamU)) * 9 : 0;
    const hitFlash = sweep >= 0.18 && sweep < 0.48;

    // Grounded heavy dark square fill (crushes anything inside).
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    for (let k = 0; k < d.darkTiles.length; k += 2) ctx.rect(d.darkTiles[k], d.darkTiles[k + 1], TILE, TILE);
    ctx.fill();

    // Thick crimson crushed rim on dark edges.
    ctx.fillStyle = hitFlash ? CRIMSON_HOT : CRIMSON;
    ctx.beginPath();
    for (let k = 0; k < d.darkEdgeTiles.length; k += 2) ctx.rect(d.darkEdgeTiles[k], d.darkEdgeTiles[k + 1], TILE, TILE);
    ctx.fill();

    // Stamped chess-piece rook emblems slamming down onto every full dark square.
    for (let k = 0; k < d.cells.length; k++) {
      const c = d.cells[k];
      const w = c.maxX - c.minX, h = c.maxY - c.minY;
      if (w < 14 || h < 14) continue;
      const cx = (c.minX + c.maxX) * 0.5;
      const cy = (c.minY + c.maxY) * 0.5;
      const sc = Math.min(1.05, Math.min(w, h) / 22);

      // Dark base block that slams down onto the tile.
      ctx.fillStyle = CHECK_BLACK;
      ctx.fillRect(c.minX + 2, c.minY + 2 + dropY, w - 4, h - 4);
      ctx.strokeStyle = hitFlash ? CHECK_WHITE : CRIMSON_HOT;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(c.minX + 2.8, c.minY + 2.8 + dropY, w - 5.6, h - 5.6);

      drawRookStamp(ctx, cx, cy + dropY, sc, hitFlash ? CHECK_WHITE : CRIMSON_HOT, PALETTE.ink);

      // Crisp 4-corner impact shock ticks right on landing.
      if (hitFlash) {
        const spread = 2 + ease((sweep - 0.18) / 0.30) * 4;
        ctx.fillStyle = CHECK_WHITE;
        ctx.fillRect(c.minX - spread, c.minY - spread, 3, 3);
        ctx.fillRect(c.maxX + spread - 3, c.minY - spread, 3, 3);
        ctx.fillRect(c.minX - spread, c.maxY + spread - 3, 3, 3);
        ctx.fillRect(c.maxX + spread - 3, c.maxY + spread - 3, 3, 3);
      }
    }
  } else if (recover) {
    // Stepped mechanical fade-out.
    ctx.globalAlpha = 0.85 * alphaAll;
    ctx.fillStyle = CHECK_BLACK;
    ctx.beginPath();
    for (let k = 0; k < d.darkTiles.length; k += 2) ctx.rect(d.darkTiles[k], d.darkTiles[k + 1], TILE, TILE);
    ctx.fill();
    ctx.fillStyle = CRIMSON_DARK;
    ctx.beginPath();
    for (let k = 0; k < d.darkEdgeTiles.length; k += 2) ctx.rect(d.darkEdgeTiles[k], d.darkEdgeTiles[k + 1], TILE, TILE);
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// 3. FINISH TAPE (uncommon checker attack, non-lethal)
// Taut black/white checkered ribbon with FINISH-tape knots at both walls,
// wobbling; snapping into two curling halves and square confetti.
// ============================================================================

function drawTapeKnot(ctx, x, y, dx, dy) {
  const ang = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  // Two short flutter tails tucked behind the knot.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-5.5, -5.5, 6, 4.5);
  ctx.fillRect(-5.5, 1.0, 6, 4.5);
  ctx.fillStyle = CHECK_WHITE;
  ctx.fillRect(-4.5, -4.5, 4, 2.5);
  ctx.fillStyle = CHECK_BLACK;
  ctx.fillRect(-4.5, 2.0, 4, 2.5);

  // Chunky square FINISH-tape anchor knot.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-4.2, -4.8, 8.4, 9.6);
  ctx.fillStyle = CRIMSON;
  ctx.fillRect(-3.0, -3.6, 6.0, 7.2);
  ctx.fillStyle = CHECK_WHITE;
  ctx.fillRect(-1.5, -2.0, 3.0, 4.0);
  ctx.restore();
}

// Draw a segmented checkered ribbon polyline with crisp ink borders.
function drawCheckeredStrip(ctx, pts, halfW, trimColor) {
  if (pts.length < 2) return;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.2) continue;
    const nx = (-dy / len) * halfW, ny = (dx / len) * halfW;
    const ox = (-dy / len) * (halfW + 1.25), oy = (dx / len) * (halfW + 1.25);

    // Charcoal backing outline.
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.moveTo(a.x - ox, a.y - oy); ctx.lineTo(b.x - ox, b.y - oy);
    ctx.lineTo(b.x + ox, b.y + oy); ctx.lineTo(a.x + ox, a.y + oy);
    ctx.closePath(); ctx.fill();

    // Two-row miniature checkerboard across the ribbon width!
    const mx0 = a.x, my0 = a.y, mx1 = b.x, my1 = b.y;
    ctx.fillStyle = (k & 1) === 0 ? CHECK_WHITE : CHECK_BLACK;
    ctx.beginPath();
    ctx.moveTo(a.x - nx, a.y - ny); ctx.lineTo(b.x - nx, b.y - ny);
    ctx.lineTo(mx1, my1); ctx.lineTo(mx0, my0);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = (k & 1) === 0 ? CHECK_BLACK : CHECK_WHITE;
    ctx.beginPath();
    ctx.moveTo(mx0, my0); ctx.lineTo(mx1, my1);
    ctx.lineTo(b.x + nx, b.y + ny); ctx.lineTo(a.x + nx, a.y + ny);
    ctx.closePath(); ctx.fill();

    // Optional crimson tension edge line.
    if (trimColor) {
      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(a.x - nx, a.y - ny); ctx.lineTo(b.x - nx, b.y - ny);
      ctx.moveTo(a.x + nx, a.y + ny); ctx.lineTo(b.x + nx, b.y + ny);
      ctx.stroke();
    }
  }
}

export function drawTape(ctx, checker, tick) {
  if (!checker || !checker.tape) return;
  const { tape, phase, charge = 0, recede = 1 } = checker;
  if (phase === 'recover' && recede <= 0 && tape.snapped == null) return;

  const { x0, y0, x1, y1 } = tape;
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;
  const tx = dx / len, ty = dy / len;
  const nx = -ty, ny = tx;
  const age = Math.max(0, tick - (checker.start || 0));

  ctx.save();

  // 1. SNAPPED: two curling halves whipping back + square confetti burst!
  if (tape.snapped != null) {
    const sAge = Math.max(0, tick - tape.snapped);
    const dur = 0.65 * SIM_HZ; // 78 ticks
    if (sAge > dur) { ctx.restore(); return; }
    const u = clamp01(sAge / dur);
    const fade = u > 0.62 ? 1 - (u - 0.62) / 0.38 : 1;
    ctx.globalAlpha = fade;

    // Two curling ribbon halves still tied to (x0, y0) and (x1, y1).
    const halfLen = len * 0.48;
    const segs = Math.max(6, Math.round(halfLen / 6));
    const curlAmt = ease(clamp01(u * 1.35));

    for (const end of [0, 1]) {
      const ax = end === 0 ? x0 : x1;
      const ay = end === 0 ? y0 : y1;
      const dirX = end === 0 ? tx : -tx;
      const dirY = end === 0 ? ty : -ty;
      const sideSign = end === 0 ? 1 : -1;

      const pts = [];
      let cx = ax, cy = ay;
      let ang = Math.atan2(dirY, dirX);
      const stepL = (halfLen * (1 - 0.25 * curlAmt)) / segs;
      pts.push({ x: cx, y: cy });
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        // Whip outward & curl tightly near the snapped free end.
        const bend = sideSign * curlAmt * (0.28 + 1.45 * f * f);
        ang += bend / segs * 4.5;
        cx += Math.cos(ang) * stepL;
        cy += Math.sin(ang) * stepL;
        pts.push({ x: cx, y: cy });
      }
      drawCheckeredStrip(ctx, pts, 3.2, null);
    }

    drawTapeKnot(ctx, x0, y0, tx, ty);
    drawTapeKnot(ctx, x1, y1, -tx, -ty);

    // Square confetti fluttering outward from the midpoint snap!
    const midX = (x0 + x1) * 0.5, midY = (y0 + y1) * 0.5;
    const confColors = [CHECK_WHITE, CHECK_BLACK, CRIMSON, GOLD];
    const seed = (checker.start | 0) ^ (tape.snapped * 97);
    for (let k = 0; k < 16; k++) {
      const h = artHash(seed ^ (k * 6151 + 13));
      const spread = (((h & 255) / 255) - 0.5) * Math.PI * 2;
      const dist = (10 + ((h >>> 8) & 31) * 1.35) * ease(u);
      const px = midX + Math.cos(spread) * dist;
      const py = midY + Math.sin(spread) * dist + u * u * 10; // slight tumble drift
      const sz = (h & 1) ? 4 : 3;
      const tumble = Math.max(0.3, Math.abs(Math.cos(u * 9 + k * 1.1)));
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(spread + u * 4 * ((k & 1) ? 1 : -1));
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-sz * 0.5 - 0.8, -sz * 0.5 * tumble - 0.8, sz + 1.6, sz * tumble + 1.6);
      ctx.fillStyle = confColors[k % confColors.length];
      ctx.fillRect(-sz * 0.5, -sz * 0.5 * tumble, sz, sz * tumble);
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  // 2. TAUT RIBBON (tell -> strike -> recover).
  const tell = phase === 'tell';
  const strike = phase === 'strike';
  const recover = phase === 'recover';
  const reach = tell ? ease(clamp01(charge / 0.45)) : recover ? clamp01(recede) : 1;
  const hot = tell && charge > 0.67;

  // Standing-wave wobble amplitude.
  const wobbleAmp = strike
    ? 3.0 * Math.sin(age * 0.34)
    : tell && reach >= 0.99
      ? (1.2 + charge * 1.4) * Math.sin(age * 0.42)
      : 0;
  const halfW = strike ? 3.8 : 3.2;
  const trimCol = strike || (hot && ((age >> 2) & 1) === 0) ? CRIMSON_HOT : null;

  if (reach < 0.99) {
    // Deploying from both walls toward the middle (or retracting on recover).
    const segLen = (len * 0.5) * reach;
    const steps = Math.max(2, Math.round(segLen / 6));
    for (const end of [0, 1]) {
      const ax = end === 0 ? x0 : x1, ay = end === 0 ? y0 : y1;
      const sx = end === 0 ? tx : -tx, sy = end === 0 ? ty : -ty;
      const pts = [];
      for (let s = 0; s <= steps; s++) {
        const d = (s / steps) * segLen;
        pts.push({ x: ax + sx * d, y: ay + sy * d });
      }
      drawCheckeredStrip(ctx, pts, halfW, trimCol);
    }
  } else {
    // Full taut wobbling checkered ribbon across the corridor!
    const segs = Math.max(8, Math.round(len / 6));
    const pts = [];
    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const env = Math.sin(f * Math.PI); // pinned at wall knots, max wobble in centre
      const wave = Math.sin(f * Math.PI * 2 + age * 0.25) * 0.35 + 1.0;
      const off = wobbleAmp * env * wave;
      pts.push({
        x: x0 + dx * f + nx * off,
        y: y0 + dy * f + ny * off,
      });
    }
    drawCheckeredStrip(ctx, pts, halfW, trimCol);

    // Subtle tension vibration ticks flanking the ribbon during active strike.
    if (strike && ((age >> 2) & 1) === 0) {
      const midX = (x0 + x1) * 0.5, midY = (y0 + y1) * 0.5;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.4;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(midX - tx * 10 + nx * side * 8, midY - ty * 10 + ny * side * 8);
        ctx.lineTo(midX + tx * 10 + nx * side * 8, midY + ty * 10 + ny * side * 8);
        ctx.stroke();
      }
    }
  }

  // Always draw crisp FINISH-tape knots at both wall anchors.
  drawTapeKnot(ctx, x0, y0, tx, ty);
  drawTapeKnot(ctx, x1, y1, -tx, -ty);
  ctx.restore();
}

// ============================================================================
// 4. WALL BREACH
// Silent before -0.4 s (no port hint!). Cracks from -0.4..0 s, bursts outward
// in 8 square cream chunks with flat dust puffs, leaving a ragged opening with
// warm flat-colour light on the floor behind it.
// ============================================================================

export function drawBreach(ctx, esc, sinceBreach) {
  if (!esc || !esc.breach || sinceBreach == null || sinceBreach < -0.4) return;
  const b = esc.breach; // { x, y, w, h }
  const side = esc.side === -1 ? -1 : 1; // -1 = left outer wall, +1 = right outer wall
  const cx = b.x + b.w * 0.5;
  const cy = b.y + b.h * 0.5;
  const seed = ((b.x | 0) * 31) ^ ((b.y | 0) * 97) ^ (side * 13);

  ctx.save();

  // 1. PRE-BREACH CRACKING (-0.4 s .. 0 s)
  if (sinceBreach < 0) {
    const c = clamp01((sinceBreach + 0.4) / 0.4); // 0 -> 1
    const jitter = c > 0.5 ? (Math.sin(sinceBreach * 120) > 0 ? 0.9 : -0.9) * side : 0;

    // Slight shiver of the cream wall segment about to blow.
    if (c > 0.45) {
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(b.x - 1.25 + jitter, b.y - 1, b.w + 2.5, b.h + 2);
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(b.x + jitter, b.y, b.w, b.h);
    }

    // Multiplying jagged dark cracks across the 64 px wall segment.
    const numCracks = 2 + Math.floor(c * 4);
    ctx.lineCap = 'square';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k < numCracks; k++) {
      const h = artHash(seed ^ (k * 4099 + 7));
      const sy = b.y + 8 + ((k + 0.5) / 6) * (b.h - 16);
      const sx = cx + jitter;
      const spreadY = (((h & 15) / 15) - 0.5) * 14 * c;
      ctx.moveTo(b.x - 0.5 + jitter, sy - spreadY * 0.35);
      ctx.lineTo(sx, sy + (k % 2 ? 2.5 : -2.5));
      ctx.lineTo(b.x + b.w + 0.5 + jitter, sy + spreadY);
    }
    // Vertical spine split down the middle of the wall.
    if (c > 0.35) {
      const span = b.h * 0.45 * clamp01((c - 0.35) / 0.65);
      ctx.moveTo(cx + jitter, cy - span);
      ctx.lineTo(cx + jitter + side * 1.4, cy);
      ctx.lineTo(cx + jitter, cy + span);
    }
    ctx.stroke();

    // Warm flat light slits leaking through the widening fracture in final 0.15 s!
    if (c > 0.62) {
      const slit = clamp01((c - 0.62) / 0.38);
      ctx.fillStyle = VAN_LIGHT_CORE;
      ctx.fillRect(cx - 1 + jitter, cy - b.h * 0.35 * slit, 2, b.h * 0.7 * slit);
      // Tiny chipped cream dust grains shaking loose.
      ctx.fillStyle = PALETTE.wall;
      for (let k = 0; k < 4; k++) {
        const py = b.y + 10 + k * 14;
        const dx = side * (3 + slit * (5 + (k % 2) * 4));
        ctx.fillRect(cx + dx, py + slit * 4, 2.5, 2.5);
      }
    }

    ctx.restore();
    return;
  }

  // 2. OPEN PASSAGE + WARM FLAT LIGHT ON THE FLOOR BEHIND IT (sinceBreach >= 0)
  // Paint the breached wall opening clean with floor colour, then stepped warm light.
  ctx.fillStyle = PALETTE.floor;
  ctx.fillRect(b.x - 1.5, b.y, b.w + 3, b.h);

  // Warm flat sunlit trapezoid behind the opening (toward the wing) + threshold glow.
  const outX = side > 0 ? b.x + b.w : b.x;
  const inX = side > 0 ? b.x : b.x + b.w;

  // Outer warm band spilling into the wing & slightly into the tower hall.
  ctx.fillStyle = '#e6dec2';
  ctx.beginPath();
  ctx.moveTo(inX - side * 14, b.y + 5);
  ctx.lineTo(outX + side * 44, b.y - 10);
  ctx.lineTo(outX + side * 44, b.y + b.h + 10);
  ctx.lineTo(inX - side * 14, b.y + b.h - 5);
  ctx.closePath();
  ctx.fill();

  // Mid warm sunlit band right behind the breach opening.
  ctx.fillStyle = '#f2e5b8';
  ctx.beginPath();
  ctx.moveTo(inX - side * 4, b.y + 3);
  ctx.lineTo(outX + side * 26, b.y - 4);
  ctx.lineTo(outX + side * 26, b.y + b.h + 4);
  ctx.lineTo(inX - side * 4, b.y + b.h - 3);
  ctx.closePath();
  ctx.fill();

  // Bright sunlit threshold core right in the doorway.
  ctx.fillStyle = VAN_LIGHT_CORE;
  ctx.fillRect(b.x - 1, b.y + 4, b.w + 2, b.h - 8);

  // Ragged broken cream wall stubs at top and bottom jambs of the opening.
  const drawStub = (baseY, dirY) => {
    const teeth = [
      { ox: 0, w: b.w, h: 4 },
      { ox: side > 0 ? 0 : 1.5, w: b.w - 1.5, h: 7 },
      { ox: side > 0 ? 1 : 0, w: Math.max(2, b.w * 0.55), h: 10 },
    ];
    ctx.fillStyle = PALETTE.ink;
    for (const t of teeth) {
      const y = dirY > 0 ? baseY : baseY - t.h;
      ctx.fillRect(b.x + t.ox - 1.2, y - 1, t.w + 2.4, t.h + 2);
    }
    ctx.fillStyle = PALETTE.wall;
    for (const t of teeth) {
      const y = dirY > 0 ? baseY : baseY - t.h;
      ctx.fillRect(b.x + t.ox, y, t.w, t.h);
    }
    // Small settled rubble chips beside each ragged jamb.
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(outX + side * 6 - 1, baseY + dirY * 5 - 1, 5, 5);
    ctx.fillStyle = PALETTE.wall;
    ctx.fillRect(outX + side * 6, baseY + dirY * 5, 3, 3);
  };
  drawStub(b.y, 1);
  drawStub(b.y + b.h, -1);

  // 3. BURSTING OUTWARD: 8 square cream wall chunks + flat dust puffs (0..0.75 s).
  if (sinceBreach < 0.75) {
    const u = clamp01(sinceBreach / 0.75);
    const fade = u > 0.68 ? 1 - (u - 0.68) / 0.32 : 1;

    // Flat cartoon dust clouds puffing outward (0..0.55 s).
    if (sinceBreach < 0.55) {
      const du = clamp01(sinceBreach / 0.55);
      const dFade = du > 0.5 ? 1 - (du - 0.5) / 0.5 : 1;
      ctx.save();
      ctx.globalAlpha = dFade * 0.9;
      for (let k = 0; k < 7; k++) {
        const h = artHash(seed ^ (k * 7919 + 31));
        const oy = (((k + 0.5) / 7) - 0.5) * (b.h * 0.85);
        const dist = (8 + ((h & 15) * 1.9)) * ease(du);
        const px = outX + side * dist;
        const py = cy + oy + (((h >>> 4) & 7) - 3.5) * du * 3;
        const rad = (5.5 + ((h >>> 8) & 3) * 1.4) * (1 - 0.45 * du);
        ctx.fillStyle = 'rgba(22,23,27,0.28)';
        ctx.beginPath(); ctx.arc(px, py + 1, rad + 1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = k % 2 === 0 ? '#dfd8c8' : '#bfb8a8';
        ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 8 chunky square cream wall chunks blasting outward in direction `side`.
    ctx.save();
    ctx.globalAlpha = fade;
    for (let k = 0; k < 8; k++) {
      const h = artHash(seed ^ (k * 2971 + 101));
      const startY = b.y + 6 + (k / 7) * (b.h - 12);
      const fanAng = (((h & 255) / 255) - 0.5) * 0.9;
      const dist = (22 + ((h >>> 8) & 31) * 1.25) * ease(u);
      const px = cx + side * Math.cos(fanAng) * dist;
      const py = startY + Math.sin(fanAng) * dist + u * u * 8;
      const sz = (k % 3 === 0 ? 8 : k % 2 === 0 ? 6.5 : 5) * (1 - 0.2 * u);
      const rot = (u * 5.2 + (h & 7)) * ((k & 1) ? 1 : -1);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-sz * 0.5 - 1.2, -sz * 0.5 - 1.2, sz + 2.4, sz + 2.4);
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
      // Cracked inner edge facet so each square chunk reads as solid masonry.
      ctx.fillStyle = '#d3cab8';
      ctx.fillRect(-sz * 0.5, sz * 0.15, sz, sz * 0.35);
      ctx.restore();
    }
    ctx.restore();

    // Crisp flat blast shock ticks right at the breach moment (0..0.14 s).
    if (sinceBreach < 0.14) {
      const su = sinceBreach / 0.14;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.0;
      const strokeBurst = () => {
        ctx.beginPath();
        for (let k = -2; k <= 2; k++) {
          const a = k * 0.38;
          const r0 = 8 + 10 * su, r1 = r0 + 8 * (1 - su * 0.4);
          ctx.moveTo(outX + side * Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(outX + side * Math.cos(a) * r1, cy + Math.sin(a) * r1);
        }
        ctx.stroke();
      };
      strokeBurst();
      ctx.strokeStyle = VAN_LIGHT_CORE;
      ctx.lineWidth = 1.5;
      strokeBurst();
    }
  }

  ctx.restore();
}

// ============================================================================
// 5. THE CAMPER VAN (emotional pay-off)
// Side view (~96 x 52 px) of a lovable vintage cream & mint camper van parked
// on a strip of road: roof rack, round headlight, curtains, open sliding door
// with warm light inside, boarded racers bouncing in the windows with their two
// eyes, 4 s roof countdown bar, exhaust puffs, and leaving (squat -> honk lines
// -> drive off sideways with dust).
// ============================================================================

function drawWindowRacer(ctx, id, x, y, size, bounce) {
  const def = contestantById(id);
  const color = def ? def.color : '#e63946';
  const py = y - bounce;
  const half = size * 0.5;

  // Crisp square body matching Renderer.drawContestants.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(x - half - 1, py - half - 1, size + 2, size + 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - half, py - half, size, size);

  // Two cute readable eyes looking excitedly out/forward.
  const ew = Math.max(2, size * 0.24);
  const eh = Math.max(2.4, size * 0.28);
  const exOff = size * 0.21;
  const ey = py - size * 0.12;
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + s * exOff - ew * 0.5, ey - eh * 0.5, ew, eh);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(x + s * exOff - ew * 0.2 + 0.4, ey - eh * 0.25, Math.max(1.2, ew * 0.58), Math.max(1.4, eh * 0.6));
  }
}

function drawRoadStrip(ctx, cx, bottomY, width) {
  const rx = cx - width * 0.5;
  const ry = bottomY - 12;
  const rh = 34;

  // Curb / tarmac border.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(rx - 1.5, ry - 1.5, width + 3, rh + 3);
  ctx.fillStyle = VAN_ROAD_EDGE;
  ctx.fillRect(rx, ry, width, 4);
  ctx.fillRect(rx, ry + rh - 3, width, 3);
  ctx.fillStyle = VAN_ROAD;
  ctx.fillRect(rx, ry + 4, width, rh - 7);

  // Crisp dashed warm-yellow road centre line.
  ctx.fillStyle = VAN_ROAD_LINE;
  const dashW = 14, gap = 12;
  const ly = ry + rh * 0.58;
  for (let x = rx + 8; x < rx + width - 10; x += dashW + gap) {
    ctx.fillRect(x, ly, Math.min(dashW, rx + width - 8 - x), 2.5);
  }
}

function drawWheel(ctx, x, y, r, angle) {
  // Tyre
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath(); ctx.arc(x, y, r + 1.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#252830';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  // Vintage cream hubcap + mint centre cap.
  ctx.fillStyle = VAN_CREAM;
  ctx.beginPath(); ctx.arc(x, y, r * 0.58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = VAN_MINT;
  ctx.beginPath(); ctx.arc(x, y, r * 0.28, 0, Math.PI * 2); ctx.fill();
  // Spinning lug ticks so wheel motion reads clearly when driving off.
  ctx.fillStyle = PALETTE.ink;
  for (let k = 0; k < 3; k++) {
    const a = angle + (k * Math.PI * 2) / 3;
    ctx.fillRect(x + Math.cos(a) * r * 0.42 - 0.8, y + Math.sin(a) * r * 0.42 - 0.8, 1.6, 1.6);
  }
}

function drawCurtainCorner(ctx, x, y, w, h, side) {
  // Cozy tucked-back camper curtain scallop on a window corner.
  ctx.fillStyle = VAN_CURTAIN;
  ctx.beginPath();
  if (side < 0) {
    ctx.moveTo(x, y); ctx.lineTo(x + w, y);
    ctx.lineTo(x + w * 0.45, y + h * 0.62);
    ctx.lineTo(x + w * 0.72, y + h);
    ctx.lineTo(x, y + h);
  } else {
    ctx.moveTo(x, y); ctx.lineTo(x - w, y);
    ctx.lineTo(x - w * 0.45, y + h * 0.62);
    ctx.lineTo(x - w * 0.72, y + h);
    ctx.lineTo(x, y + h);
  }
  ctx.closePath();
  ctx.fill();

  // Warm tie-back band.
  ctx.fillStyle = VAN_CURTAIN_TRIM;
  ctx.fillRect(side < 0 ? x : x - w * 0.55, y + h * 0.56, w * 0.55, 1.6);
}

export function drawVan(ctx, van, state = {}) {
  if (!van) return;
  const w = van.w || 96;
  const h = van.h || 52;
  const dir = van.dir === -1 ? -1 : 1;
  const cx = van.x + w * 0.5;
  const bottomY = van.y + h;

  const t = state.t || 0;
  const leaving = clamp01(state.leaving || 0);
  const open = !!state.open && leaving === 0;
  const boarded = Array.isArray(state.boarded) ? state.boarded : [];
  const left = state.left != null ? state.left : null;

  // Leaving choreography:
  // 0.00..0.18: squat down on suspension + honk lines!
  // 0.18..1.00: drive off sideways with accelerating pitch & dust!
  const squatU = leaving > 0 && leaving < 0.22 ? clamp01(leaving / 0.22) : 0;
  const squatY = squatU > 0 ? Math.sin(squatU * Math.PI) * 3.4 : 0;
  const honking = leaving > 0.03 && leaving < 0.28;
  const honkU = honking ? clamp01((leaving - 0.03) / 0.25) : 0;
  const driveP = leaving > 0.18 ? clamp01((leaving - 0.18) / 0.82) : 0;
  const driveDist = driveP * driveP * 190;
  const pitch = driveP > 0 ? -0.045 * Math.sin(Math.min(1, driveP * 3) * Math.PI * 0.5) : 0;
  const idleBob = leaving === 0 ? Math.sin(t * 14) * 0.45 : Math.sin(t * 24) * 0.6;
  const wheelR = 8.5;
  const wheelAngle = driveDist / wheelR;

  ctx.save();

  // 1. Stationary strip of road underneath the van bay.
  drawRoadStrip(ctx, cx, bottomY, Math.max(w + 96, 196));

  // Warm flat light mat spilling onto the asphalt from the open side door.
  if (open) {
    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.scale(dir, 1);
    ctx.fillStyle = VAN_LIGHT;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(-12, -3);
    ctx.lineTo(14, -3);
    ctx.lineTo(20, 12);
    ctx.lineTo(-18, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = VAN_LIGHT_CORE;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.lineTo(10, -3);
    ctx.lineTo(13, 8);
    ctx.lineTo(-11, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 2. Transform into van-local space (origin at bottom-centre of van, +x = forward nose).
  ctx.save();
  ctx.translate(cx + dir * driveDist, bottomY);
  ctx.scale(dir, 1);

  // Road dust clouds billowing behind the rear tyre while driving off!
  if (driveP > 0.02) {
    for (let k = 0; k < 6; k++) {
      const cyc = ((driveP * 4.5 + k * 0.27) % 1);
      const dx = -44 - cyc * 44 - k * 4;
      const dy = -4 - cyc * 14 - Math.sin(k * 2.1) * 3;
      const rad = (5.5 + (k % 3) * 2.2) * (1 - cyc * 0.65);
      if (rad < 1.2) continue;
      ctx.globalAlpha = Math.min(1, (1 - cyc) * 1.4);
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath(); ctx.arc(dx, dy, rad + 1.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = k % 2 === 0 ? '#dcd6c8' : '#b7b2a6';
      ctx.beginPath(); ctx.arc(dx, dy, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Gentle exhaust puffs chugging from the rear tailpipe.
  const puffRate = leaving > 0 ? 3.4 : 1.4;
  for (let k = 0; k < 3; k++) {
    const cyc = ((t * puffRate + k / 3) % 1);
    const px = -51 - cyc * (leaving > 0 ? 34 : 20);
    const py = -9 - cyc * 13 + Math.sin(cyc * 5 + k) * 1.5;
    const rad = (2.6 + cyc * 3.6) * (leaving > 0 ? 1.25 : 1);
    const alpha = (1 - cyc) * (leaving > 0 ? 0.85 : 0.65);
    if (alpha > 0.05) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#b9c0ca';
      ctx.beginPath(); ctx.arc(px, py, rad + 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dde1e8';
      ctx.beginPath(); ctx.arc(px, py - 0.5, rad * 0.78, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Flat ground shadow under the chassis.
  ctx.fillStyle = 'rgba(12,13,18,0.45)';
  ctx.fillRect(-45, -2, 90, 5);

  // Apply suspension squat + acceleration pitch to the van body (wheels stay on road).
  ctx.save();
  ctx.translate(0, squatY + idleBob);
  ctx.rotate(pitch);

  // --- Body dimensions (centred around x=0, resting at y=-8 above road, roof at y=-45) ---
  // Rear x = -46, nose x = +46 (total 92 px body + bumpers = 96 px).
  const bodyTop = -45;
  const beltY = -26;
  const skirtY = -9;

  // Tailpipe poking out behind the rear bumper.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-51.5, -13, 7, 4.5);
  ctx.fillStyle = '#6c7382';
  ctx.fillRect(-50.5, -12, 5.5, 2.5);

  // --- Vintage Roof Rack (mounted on top of cream roof) ---
  // Strapped rolled camp mat + small box on the rear half of the rack.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-35, bodyTop - 9, 17, 7);
  ctx.fillStyle = VAN_CURTAIN;
  ctx.fillRect(-34, bodyTop - 8, 15, 5);
  ctx.fillStyle = VAN_CURTAIN_TRIM;
  ctx.fillRect(-30, bodyTop - 8, 2.5, 5);
  ctx.fillRect(-24, bodyTop - 8, 2.5, 5);

  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-16, bodyTop - 8, 13, 6);
  ctx.fillStyle = VAN_WOOD;
  ctx.fillRect(-15, bodyTop - 7, 11, 4);

  // Metal rack rail + vertical legs.
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-39, bodyTop); ctx.lineTo(-39, bodyTop - 5.5);
  ctx.lineTo(14, bodyTop - 5.5); ctx.lineTo(14, bodyTop);
  ctx.moveTo(-22, bodyTop); ctx.lineTo(-22, bodyTop - 5.5);
  ctx.moveTo(-4, bodyTop); ctx.lineTo(-4, bodyTop - 5.5);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.steel;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // --- Main Camper Body Silhouette (rounded retro VW T2 profile) ---
  const traceBody = (pad) => {
    const p = pad;
    ctx.beginPath();
    ctx.moveTo(-42 - p, bodyTop - p);
    ctx.lineTo(31 + p, bodyTop - p);
    // Retro sloped front windshield corner -> cute rounded nose
    ctx.lineTo(41 + p, bodyTop + 6 - p * 0.5);
    ctx.lineTo(46 + p, beltY + 2);
    ctx.lineTo(46 + p, skirtY + p);
    ctx.lineTo(-46 - p, skirtY + p);
    ctx.lineTo(-46 - p, bodyTop + 5 - p * 0.5);
    ctx.closePath();
  };

  // Crisp charcoal outline around whole body.
  ctx.fillStyle = PALETTE.ink;
  traceBody(1.6);
  ctx.fill();

  // Upper half: warm cream paint.
  ctx.save();
  traceBody(0);
  ctx.clip();

  ctx.fillStyle = VAN_CREAM;
  ctx.fillRect(-48, bodyTop - 2, 96, beltY - bodyTop + 3);
  // Crisp roof highlight strip.
  ctx.fillStyle = VAN_CREAM_HI;
  ctx.fillRect(-44, bodyTop, 74, 3.5);

  // Lower half: lovable vintage mint paint + lower rocker trim.
  ctx.fillStyle = VAN_MINT;
  ctx.fillRect(-48, beltY, 96, skirtY - beltY + 2);
  ctx.fillStyle = VAN_MINT_DARK;
  ctx.fillRect(-48, skirtY - 4, 96, 5);
  // Classic cream beltline pin-stripe!
  ctx.fillStyle = VAN_CREAM_HI;
  ctx.fillRect(-48, beltY - 1.5, 96, 2.2);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-48, beltY + 0.7, 96, 1.0);

  // Classic retro V-badge stripe on the front nose.
  ctx.fillStyle = VAN_CREAM_HI;
  ctx.beginPath();
  ctx.moveTo(46, beltY); ctx.lineTo(37, beltY + 7); ctx.lineTo(46, beltY + 7);
  ctx.closePath(); ctx.fill();

  ctx.restore();

  // --- Windows & Open Sliding Door ---
  // 3 classic side bays:
  //   Rear camper window: x = -40..-16, y = -41..-28 (w=24, h=13)
  //   Middle sliding door: x = -12..+14, y = -41..-10 (door) / window y = -41..-28 (w=26, h=13)
  //   Front cab window:   x = +19..+38, y = -41..-28 (sloped right edge)
  const winY = -41, winH = 13.5;

  // Rear window backing (warm interior when open or racers inside).
  const litInterior = open || boarded.length > 0;
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-41, winY - 1, 26, winH + 2);
  ctx.fillStyle = litInterior ? VAN_LIGHT : VAN_GLASS;
  ctx.fillRect(-40, winY, 24, winH);

  // Front cab window (sloped windshield side).
  const traceCab = (pad) => {
    ctx.beginPath();
    ctx.moveTo(19 - pad, winY - pad);
    ctx.lineTo(32 + pad, winY - pad);
    ctx.lineTo(39 + pad, winY + winH + pad);
    ctx.lineTo(19 - pad, winY + winH + pad);
    ctx.closePath();
  };
  ctx.fillStyle = PALETTE.ink; traceCab(1); ctx.fill();
  ctx.fillStyle = litInterior ? VAN_LIGHT : VAN_GLASS; traceCab(0); ctx.fill();

  // Middle sliding door bay:
  if (open) {
    // Open sliding doorway with warm light inside + dark door frame!
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-13, winY - 1, 28, (skirtY - winY) + 1);
    ctx.fillStyle = VAN_LIGHT;
    ctx.fillRect(-12, winY, 26, (skirtY - winY) - 1);
    ctx.fillStyle = VAN_LIGHT_CORE;
    ctx.fillRect(-9, winY + 2, 20, (skirtY - winY) - 5);
    // Warm seat bench silhouette inside the open doorway.
    ctx.fillStyle = '#c9885b';
    ctx.fillRect(-11, -18, 24, 5);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-11, -18.5, 24, 1);
  } else {
    // Closed sliding door window + subtle door seam & chrome handle.
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-13, winY - 1, 28, winH + 2);
    ctx.fillStyle = litInterior ? VAN_LIGHT : VAN_GLASS;
    ctx.fillRect(-12, winY, 26, winH);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.0;
    ctx.strokeRect(-12.5, winY - 0.5, 27, (skirtY - winY) - 0.5);
    // Chrome door handle.
    ctx.fillStyle = PALETTE.ink; ctx.fillRect(7.5, beltY + 3, 5.5, 2.5);
    ctx.fillStyle = PALETTE.steel; ctx.fillRect(8.2, beltY + 3.5, 4, 1.4);
  }

  // --- Boarded Racers bouncing happily in the windows with their two eyes! ---
  // Slots spread across cab, middle bay, and rear window so 1..8 colours all show cleanly!
  const slots = [
    { x: 27, y: -33.5, sz: 9.5 },  // 1st (winner!) drives in the front cab window!
    { x: 1,  y: -33.5, sz: 9.5 },  // middle bay centre
    { x: -28, y: -33.5, sz: 9.5 }, // rear window centre
    { x: -8, y: -33.5, sz: 8.8 },  // middle bay left
    { x: 9,  y: -33.5, sz: 8.8 },  // middle bay right
    { x: -35, y: -33.5, sz: 8.4 }, // rear left
    { x: -21, y: -33.5, sz: 8.4 }, // rear right
    { x: 22, y: -33.0, sz: 8.2 },  // cab passenger
  ];
  for (let i = Math.min(boarded.length, slots.length) - 1; i >= 0; i--) {
    const sl = slots[i];
    const bFreq = leaving > 0 ? 11 : 7.5;
    const bounce = Math.abs(Math.sin(t * bFreq + i * 1.35)) * 2.2;
    drawWindowRacer(ctx, boarded[i], sl.x, sl.y, sl.sz, bounce);
  }

  // --- Cozy Tied-Back Curtains on the rear & middle windows ---
  drawCurtainCorner(ctx, -40, winY, 6, winH, -1);
  drawCurtainCorner(ctx, -16, winY, 6, winH, 1);
  if (!open) {
    drawCurtainCorner(ctx, -12, winY, 5.5, winH, -1);
    drawCurtainCorner(ctx, 14, winY, 5.5, winH, 1);
  } else {
    // Slid-back door panel peeking slightly behind the doorway frame.
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-16.5, winY - 0.5, 4.5, (skirtY - winY));
    ctx.fillStyle = VAN_MINT_DARK;
    ctx.fillRect(-15.5, beltY, 3, skirtY - beltY - 1);
    ctx.fillStyle = VAN_CREAM;
    ctx.fillRect(-15.5, winY, 3, beltY - winY);
  }

  // --- Protruding Round Headlight + Taillight + Chrome Bumpers ---
  // Flat headlight beam when leaving!
  if (leaving > 0.1) {
    ctx.fillStyle = VAN_LIGHT_CORE;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.moveTo(47, -21);
    ctx.lineTo(86, -29);
    ctx.lineTo(86, -9);
    ctx.lineTo(47, -15);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Round headlight housing on front nose.
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath(); ctx.arc(45.5, -18.5, 4.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.steel;
  ctx.beginPath(); ctx.arc(45.5, -18.5, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = VAN_LIGHT_CORE;
  ctx.beginPath(); ctx.arc(46.2, -18.5, 2.5, 0, Math.PI * 2); ctx.fill();

  // Cute red taillight at rear corner.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-47.5, -22, 3.8, 6.5);
  ctx.fillStyle = '#e63946';
  ctx.fillRect(-46.5, -21, 2.2, 4.5);

  // Front & rear chrome bumpers.
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(42, -12, 7.5, 5);
  ctx.fillRect(-49.5, -12, 7.5, 5);
  ctx.fillStyle = PALETTE.steel;
  ctx.fillRect(43, -11, 5.5, 3);
  ctx.fillRect(-48.5, -11, 5.5, 3);

  // Dark wheel arches cutout along the lower skirt.
  ctx.fillStyle = PALETTE.ink;
  for (const wx of [-27, 27]) {
    ctx.beginPath();
    ctx.arc(wx, -9, wheelR + 2.2, Math.PI, 0);
    ctx.fill();
  }

  // --- Honk Lines shooting from the front grille during squat/honk ---
  if (honking) {
    const ext = ease(honkU);
    const fade = honkU > 0.7 ? 1 - (honkU - 0.7) / 0.3 : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.lineCap = 'square';
    const rays = [
      { a: -0.48, l: 13 },
      { a: -0.10, l: 17 },
      { a: 0.28,  l: 13 },
    ];
    for (let k = 0; k < rays.length; k++) {
      const { a, l } = rays[k];
      const r0 = 4 + ext * 6;
      const r1 = r0 + l * (0.55 + 0.45 * ext);
      const xA = 50 + Math.cos(a) * r0, yA = -19 + Math.sin(a) * r0;
      const xB = 50 + Math.cos(a) * r1, yB = -19 + Math.sin(a) * r1;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath(); ctx.moveTo(xA, yA); ctx.lineTo(xB, yB); ctx.stroke();
      ctx.strokeStyle = k === 1 ? VAN_LIGHT_CORE : GOLD;
      ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(xA, yA); ctx.lineTo(xB, yB); ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore(); // end body squat/pitch

  // --- Wheels planted firmly on the road ---
  drawWheel(ctx, -27, -wheelR, wheelR, wheelAngle);
  drawWheel(ctx, 27, -wheelR, wheelR, wheelAngle);

  // --- Roof Countdown Bar (4 s countdown while waiting for more racers to board) ---
  if (left != null && left >= 0 && leaving === 0) {
    const frac = clamp01(left / 4);
    const bw = 64, bh = 7;
    const bx = -bw * 0.5;
    const by = bodyTop - 19;

    // Crisp dark backing frame.
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
    ctx.fillStyle = '#20242d';
    ctx.fillRect(bx, by, bw, bh);

    // Remaining time fill (mint -> warm gold -> urgent red).
    const barCol = left <= 1.0 ? CRIMSON_HOT : left <= 2.0 ? GOLD : VAN_MINT;
    ctx.fillStyle = barCol;
    ctx.fillRect(bx, by, Math.round(bw * frac), bh);

    // 1-second tick marks across the 4 s bar.
    ctx.fillStyle = PALETTE.ink;
    for (let s = 1; s < 4; s++) {
      ctx.fillRect(bx + (bw * s) / 4 - 0.6, by, 1.2, bh);
    }
  }

  ctx.restore(); // end van-local transform
  ctx.restore();
}
