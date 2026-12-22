// Automatic map validation: structural checks on the generated geometry plus a
// verdict on the headless test race.
import { PHYSICS, activeColors } from '../config/presets.js';

export function validateStructure(level) {
  const f = level.field;
  const problems = [];
  const r = level.grid.contestantSize / 2;

  // Spawns must be in free space, reachable, and not overlapping each other.
  for (const s of level.spawns) {
    if (!f.isFreeAt(s.x, s.y)) problems.push(`spawn ${s.id} inside geometry`);
    if (!isFinite(f.distAt(s.x, s.y))) problems.push(`spawn ${s.id} unreachable`);
  }
  for (let i = 0; i < level.spawns.length; i++) for (let j = i + 1; j < level.spawns.length; j++) {
    const a = level.spawns[i], b = level.spawns[j];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 2 * r + 1) problems.push('spawns overlap');
  }
  // Finish reachable from start through a contestant-sized corridor.
  if (!isFinite(f.totalLength)) problems.push('finish unreachable');
  // Weapon reachable.
  if (level.weapon && !isFinite(f.distAt(level.weapon.x, level.weapon.y))) problems.push('weapon unreachable');
  // Every door must be passable (door centre reachable in configuration space).
  for (const d of level.doors) {
    if (d.merged) continue;
    const mid = (d.a + d.b) / 2;
    const [x, y] = d.orient === 'h' ? [mid, d.pos] : [d.pos, mid];
    if (!isFinite(f.distAt(x, y))) problems.push(`door ${d.index} blocked`);
  }
  // Final barriers must exist and be reachable.
  const finals = level.barriers.filter((b) => b.role === 'final');
  if (finals.length < 3) problems.push('final plug missing');
  for (const b of finals) if (!isFinite(f.distAt(b.x + b.w / 2, b.y + b.h / 2))) { problems.push('final gate unreachable'); break; }
  // Puzzle rule: every colour owns at least one gate. (A dead colour's gates
  // turn neutral in the simulation, so this can never softlock.)
  const gateColors = new Set(level.barriers.filter((b) => b.role === 'gate' || b.role === 'stall').map((b) => b.color));
  const colors = activeColors(level.config.racers);
  if (level.spawns.length !== colors.length || new Set(level.spawns.map((s) => s.id)).size !== colors.length ||
      level.spawns.some((s) => !colors.includes(s.id))) problems.push('incorrect starting roster');
  for (const id of colors) if (!gateColors.has(id)) problems.push(`no ${id} gate`);
  // Geometry sanity: nothing outside the world, no degenerate pieces.
  for (const w of level.walls) {
    if (w.w <= 0 || w.h <= 0) { problems.push('degenerate wall'); break; }
    if (w.x < -1 || w.y < -1 || w.x + w.w > level.width + 1 || w.y + w.h > level.height + 1) { problems.push('wall outside world'); break; }
  }
  // Danger must not start on top of the contestants.
  if (level.params.danger.delay < 0.8) problems.push('danger delay too short');
  if (f.unreachable > f.freeCount * 0.15) problems.push('large unreachable pockets');
  if (level.escape) {
    const { field, length, boarding } = level.escape;
    if (!(length >= 900 && length <= 1100)) problems.push('wing length');
    if (field.unreachable > field.freeCount * 0.15 || !isFinite(field.distAt(boarding.x + 24, boarding.y + 24))) {
      problems.push('wing blocked');
    }
  }
  return { ok: problems.length === 0, problems };
}

// Viability of the headless test race.
export function judgeRace(result, cfg) {
  const early = result.contestants.filter((c) => c.deathTime !== null && c.deathTime < 4).length;
  const best = Math.max(...result.contestants.map((c) => c.maxProgress));
  // The extra chase must not reroll a course whose winner was on time.
  const duration = !result.escape && cfg.raceMode === 'first' && cfg.decideSecond && result.winner
    ? result.winTime + PHYSICS.postWinSeconds : result.duration;
  const quality = best * 50 + (result.winner ? 40 : 0) - early * 10 -
    (duration > cfg.maxDuration ? (duration - cfg.maxDuration) : 0) -
    (duration < cfg.minDuration ? (cfg.minDuration - duration) * 2 : 0);
  if (early === result.contestants.length) return { ok: false, reason: 'everyone died immediately', quality };
  if (best < 0.3) return { ok: false, reason: 'nobody progressed', quality };
  if (result.endReason === 'timeout') return { ok: false, reason: 'timeout (stuck race)', quality };
  if (!result.winner) return { ok: false, reason: 'no winner', quality };
  const e = result.escape;
  if (e && (result.endReason !== 'van' || !e.boarded.length || !e.wakeTick || !(e.wakeTick < e.breachTick &&
      e.breachTick < e.chaseTick && e.chaseTick < e.boardTick && e.boardTick <= e.leaveTick))) {
    return { ok: false, reason: 'incomplete escape', quality: quality - 50 };
  }
  if (duration > (e ? 52 : cfg.maxDuration + PHYSICS.postWinSeconds)) return { ok: false, reason: `too long (${duration.toFixed(1)}s)`, quality };
  if (duration < cfg.minDuration) return { ok: false, reason: `too short (${duration.toFixed(1)}s)`, quality };
  return { ok: true, reason: 'ok', quality };
}
