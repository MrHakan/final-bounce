// Shareable race links: ?seed=ABC123&preset=chaos[&d=hard&w=0...]
// Missing keys on seeded links mean the rules in effect before each feature.
import { DIFFICULTIES, PRESETS, RACE_DEFAULTS, TOWER, URL_KEYS, resolveRaceConfig } from '../config/presets.js';
import { normalizeSeed } from './RNG.js';

const REVERSE = Object.fromEntries(Object.entries(URL_KEYS).map(([k, v]) => [v, k]));
const LEGACY = { purple: 'classic', decideSecond: false, decideThird: false, ivoryParry: false, arsenal: false, escape: 'off' };
const OPTIONS = {
  escape: ['off', 'rare', 'on'],
  difficulty: Object.keys(DIFFICULTIES),
  complexity: Object.keys(TOWER.standard.mid),
  barrierDensity: ['low', 'medium', 'high'],
  mapLength: Object.keys(TOWER),
  raceMode: ['first', 'survivors'],
};

function encodeValue(v) { return typeof v === 'boolean' ? (v ? '1' : '0') : String(v); }
function decodeValue(key, raw) {
  const def = RACE_DEFAULTS[key];
  if (typeof def === 'boolean') {
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
    return undefined;
  }
  if (typeof def === 'number') {
    const n = raw.trim() ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : undefined;
  }
  return OPTIONS[key]?.includes(raw) ? raw : undefined;
}

export function buildQuery(seed, presetId, cfg) {
  const q = new URLSearchParams();
  q.set('seed', seed);
  q.set('preset', presetId);
  const base = resolveRaceConfig(presetId);
  for (const [key, short] of Object.entries(URL_KEYS)) {
    if (key === 'purple') {
      const mode = cfg.purple ?? base.purple;
      if (mode === 'hunter') q.set(short, '2');
      if (mode === 'alive') q.set(short, '1');
    } else {
      // A saved config without the newer rules predates them.
      const value = cfg[key] ?? (key === 'arsenal' || key === 'escape' ? LEGACY[key] : base[key]);
      if (value !== (LEGACY[key] ?? base[key])) q.set(short, encodeValue(value));
    }
  }
  return q.toString();
}

export function parseQuery(search) {
  const q = new URLSearchParams(search);
  const seed = normalizeSeed(q.get('seed') || '');
  const presetRaw = q.get('preset');
  const preset = Object.hasOwn(PRESETS, presetRaw) ? presetRaw : null;
  const overrides = seed ? { ...LEGACY } : {};
  for (const [short, key] of Object.entries(REVERSE)) {
    if (!q.has(short)) continue;
    if (key === 'purple') {
      if (q.get(short) === '2') overrides.purple = 'hunter';
      if (q.get(short) === '1') overrides.purple = 'alive';
      continue;
    }
    const value = decodeValue(key, q.get(short));
    if (value !== undefined) overrides[key] = value;
  }
  return { seed: seed || null, preset, overrides };
}

export function shareUrl(seed, presetId, cfg, loc = globalThis.location) {
  const base = loc.origin + loc.pathname; // works under /REPOSITORY/ on GitHub Pages
  return `${base}?${buildQuery(seed, presetId, cfg)}`;
}
