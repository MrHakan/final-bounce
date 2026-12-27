// Fireworks over an ending: flat squares on the 4 px grid, planned from the race seed so
// a replay and an export show (and sound) the same bursts.
import { RNG } from '../core/RNG.js';
import { CONTESTANTS } from '../config/presets.js';

const RISE = 0.35, LIFE = 0.95;
const snap = (v) => Math.round(v / 4) * 4;

// Bursts within `length` seconds; the last one has time to fall.
export function planFireworks(seed, length) {
  const rng = new RNG(`${seed}/fireworks`), out = [];
  let left = rng.chance(0.5);
  for (let at = 0.3; at < length - 0.5; at += rng.range(0.24, 0.42)) {
    left = !left; // sides alternate: the middle belongs to the text
    out.push({ at, x: left ? rng.range(70, 200) : rng.range(340, 470), y: rng.range(170, 640), reach: rng.range(84, 132),
      sparks: rng.int(20, 28), turn: rng.range(0, Math.PI), color: rng.pick(CONTESTANTS).color });
  }
  return out;
}

export function drawFireworks(ctx, plan, t) {
  for (const b of plan) {
    const age = t - b.at;
    if (age < -RISE || age > LIFE) continue;
    ctx.fillStyle = b.color;
    if (age < 0) { // the rocket
      const y = b.y + (-age / RISE) ** 2 * 260;
      for (let i = 0; i < 3; i++) ctx.fillRect(snap(b.x) - 4, snap(y + i * 16), 8, 12 - i * 4);
      continue;
    }
    const k = age / LIFE, out = 1 - (1 - k) ** 3, size = k < 0.45 ? 12 : k < 0.75 ? 8 : 4;
    for (let i = 0; i < b.sparks; i++) {
      if (k > 0.7 && i % 2) continue; // thins out instead of fading
      const a = b.turn + (i / b.sparks) * Math.PI * 2, r = b.reach * out * (i % 3 ? 1 : 0.6);
      ctx.fillStyle = i % 3 ? b.color : '#fffdf6';
      ctx.fillRect(snap(b.x + Math.cos(a) * r) - size / 2, snap(b.y + Math.sin(a) * r + 46 * k * k) - size / 2, size, size);
    }
  }
}
