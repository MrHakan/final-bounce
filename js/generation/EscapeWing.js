// The roll is per seed, not per layout. The wing has its own stream and is
// attached only after every tower piece, colour and spawn has been chosen.
import { LAYOUT } from '../config/presets.js';
import { RNG } from '../core/RNG.js';
import { makeWall } from '../entities/Wall.js';
import { BandCtx, PIECES, placeGate } from './Pieces.js';
import { buildCourseField, TILE } from './CourseField.js';

export function rollsEscape(seed, cfg) {
  return cfg.mapLength === 'standard' && cfg.purple === 'hunter' && cfg.raceMode === 'first' &&
    (cfg.escape === 'on' || (cfg.escape === 'rare' && new RNG(seed + '/escape').chance(0.05)));
}

function shiftTower(level, dx) {
  for (const o of [...level.route, ...level.walls, ...level.bumpers, ...level.barriers, ...level.spawns,
    ...level.stallGeo.lanes, ...level.stallGeo.bricks, ...level.dangerSources, level.stallRect,
    level.startPoint, level.weapon, level.finish]) if (o) o.x += dx;
  for (const d of level.doors) { d.a += dx; d.b += dx; }
}

const edge = (hall, side) => hall.x + (side > 0 ? hall.w : 0);
const T = LAYOUT.wallT, S = LAYOUT.slabT;

export function attachWing(level, band) {
  if (band.y1 - band.y0 < 80) return false; // A sprint has no room for the breach.
  const rng = new RNG(`${level.seed}#${level.attempt}/wing`);
  const hall = 2, middle = level.route[hall];
  // Only the first hall touches the tower. Put the return bends beyond
  // even the widest overhang, preferring the shorter bridge.
  const offset = (side) => Math.max(...level.route.map((h) => side * (edge(h, side) - edge(middle, side))));
  const left = offset(-1), right = offset(1);
  const side = Math.abs(left - right) < 20 ? rng.sign() : left < right ? -1 : 1;
  const near = offset(side) + 36, far = near + rng.int(72, 76) * TILE;
  const extra = TILE * Math.ceil((far + 20) / TILE);
  level.width += extra;
  if (side < 0) shiftTower(level, extra);
  const origin = edge(middle, side), X = (u) => origin + side * u;
  const cy = Math.round((band.y0 + band.y1) / 2);
  const breach = { x: origin - T / 2, y: cy - 32, w: T, h: 64 };
  // Keep the original side wall intact in level.walls and the closed field.
  const wall = level.walls.find((w) => w.x === breach.x && w.w === T && w.y <= breach.y && w.y + w.h >= breach.y + 64);
  if (!wall) return false;
  const openWalls = level.walls.filter((w) => w !== wall);
  openWalls.push(makeWall(wall.x, wall.y, T, breach.y - wall.y),
    makeWall(wall.x, breach.y + 64, T, wall.y + wall.h - breach.y - 64));

  const walls = [], bumpers = [], barriers = [], route = [];
  const ground = level.height - LAYOUT.bottomMargin;
  const ys = [cy - 32 - S / 2, cy + 32 + S / 2, cy + 142, ground - 80, ground];
  if (ys[3] - ys[2] < 88) return false;
  const bay = far - 192;
  const slab = (a, b, y) => walls.push(makeWall(Math.min(X(a), X(b)), y - S / 2, b - a, S));
  const kinds = ['SCRAMBLE', 'LANES', 'SLALOM', 'VAN'];
  const doors = [];
  slab(T / 2, far + T / 2, ys[0]);
  for (let k = 0; k < 4; k++) {
    const u = [0, near, near, bay][k], dir = k % 2 ? -side : side;
    const x = Math.min(X(u), X(far)), y = ys[k], w = far - u, h = ys[k + 1] - y;
    route.push({ index: k, kind: kinds[k], stage: kinds[k], x, y, w, h, dir, gate: null });
    if (k) walls.push(makeWall(X(u) - T / 2, y, T, h));
    walls.push(makeWall(X(far) - T / 2, y, T, h));
    if (k === 3) { slab(bay - T / 2, far + T / 2, ground); break; }
    // Flush turns, no little ledge to catch a racer at the drop.
    const width = rng.int(14, 15) * TILE;
    const a = k === 1 ? near + T / 2 : far - T / 2 - width, b = a + width;
    slab(k ? near - T / 2 : T / 2, a, ys[k + 1]);
    slab(b, far + T / 2, ys[k + 1]);
    doors.push({ a: Math.min(X(a), X(b)), b: Math.max(X(a), X(b)) });
    // Pieces expect a floor entrance and ceiling exit; here they are reversed.
    // Slalom's last baffle would land on the edge of the exit. Shorten
    // its working area at that end to leave a clear run into the turn.
    const pad = k === 2 ? 36 : 0;
    const ctx = new BandCtx({ x0: x + T / 2 + (dir < 0 ? pad : 0), x1: x + w - T / 2 - (dir > 0 ? pad : 0),
      y0: y + S / 2, y1: y + h - S / 2, dir, entry: doors[k], exit: doors[k - 1] }, rng);
    if (k === 0) PIECES.SCATTER(ctx, { style: 'random', count: rng.int(3, 4) });
    if (k === 1 && !PIECES.LANES(ctx)) return false;
    if (k === 2 && !PIECES.SLALOM(ctx, { count: 3, accents: false })) return false;
    walls.push(...ctx.out.walls);
    bumpers.push(...ctx.out.bumpers);
  }
  const door = X(bay + T / 2), road = ground - S / 2;
  const boarding = { x: side > 0 ? door : door - 48, y: road - 68, w: 48, h: 68 };
  const van = { x: side > 0 ? door - 84 : door, y: road - 52, w: 84, h: 52, dir: -side };
  openWalls.push(...walls);
  const field = buildCourseField({ ...level, route: level.route.concat(route), walls: openWalls,
    bumpers: level.bumpers.concat(bumpers), finish: boarding }, LAYOUT.contestantSize / 2, true);
  if (!field.ok) return false;
  const length = field.distF[field.idxAt(origin, cy)];
  level.escape = { side, hall, breach, route, walls, bumpers, barriers, van, boarding, field, openWalls, length };
  return true;
}
