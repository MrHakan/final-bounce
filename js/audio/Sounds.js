// Procedural sound effects. Each entry: { throttle (s), play(engine, when, params) -> duration }.
// `engine` provides { ctx, fx, noise, rand() }: the live AudioEngine or the OfflineMixer, so the
// same code makes the sound on screen and in exported videos (rand() is seeded offline).
export function makeNoiseBuffer(ctx) {
  const len = Math.floor(ctx.sampleRate * 1.0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff) - 1; }
  return buf;
}

const semis = (n) => Math.pow(2, n / 12);

function env(g, when, attack, peak, decay) {
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(peak, when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
}

function tone(e, when, { type = 'sine', freq = 440, to = null, attack = 0.003, decay = 0.1, gain = 0.2, glide = null }) {
  const ctx = e.ctx;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, when);
  if (to) o.frequency.exponentialRampToValueAtTime(to, when + (glide || attack + decay));
  env(g, when, attack, gain, decay);
  o.connect(g); g.connect(e.fx);
  o.start(when); o.stop(when + attack + decay + 0.05);
  return attack + decay;
}

function noise(e, when, { type = 'bandpass', freq = 1200, q = 1, to = null, attack = 0.002, decay = 0.12, gain = 0.2 }) {
  const ctx = e.ctx;
  const src = ctx.createBufferSource();
  src.buffer = e.noise;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, when); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, when + attack + decay);
  const g = ctx.createGain();
  env(g, when, attack, gain, decay);
  src.connect(f); f.connect(g); g.connect(e.fx);
  src.start(when, e.rand() * 0.5); src.stop(when + attack + decay + 0.05);
  return attack + decay;
}

export const SOUNDS = {
  babble: {
    throttle: 0.025, priority: true,
    play(e, t, { pitch, wave, shift, rate, wobble, syllable, quiet }) {
      const bend = Math.sin((syllable + 1) * 2.4) * wobble * 7;
      const freq = 255 * semis(pitch + shift + bend);
      const gain = (wave === 'square' || wave === 'sawtooth' ? 0.031 : 0.065) * (quiet ? 0.6 : 1); // quiet: talk box
      return tone(e, t, { type: wave, freq, to: freq * (syllable % 2 ? 0.84 : 1.13),
        attack: 0.008, decay: Math.min(0.095, 0.78 / rate), gain });
    },
  },
  bounce: {
    throttle: 0.05,
    play(e, t, p) {
      const f = 560 * semis(p.pitch || 0) * (p.barrier ? 0.75 : 1);
      return tone(e, t, { type: 'triangle', freq: f, to: f * 0.8, decay: 0.05, gain: 0.07 });
    },
  },
  bumper: {
    throttle: 0.05,
    play(e, t, p) {
      const f = 880 * semis(p.pitch || 0);
      tone(e, t, { type: 'sine', freq: f, to: f * 1.5, decay: 0.08, gain: 0.08 });
      return 0.1;
    },
  },
  collision: {
    throttle: 0.08,
    play(e, t) {
      tone(e, t, { type: 'square', freq: 260, to: 180, decay: 0.06, gain: 0.06 });
      noise(e, t, { type: 'highpass', freq: 2500, decay: 0.03, gain: 0.08 });
      return 0.08;
    },
  },
  colorBreak: {
    throttle: 0.04, priority: true,
    play(e, t, p) {
      noise(e, t, { type: 'bandpass', freq: 2200, q: 0.8, to: 700, decay: 0.16, gain: 0.3 });
      const base = 660 * semis(p.pitch || 0);
      tone(e, t, { type: 'triangle', freq: base, decay: 0.07, gain: 0.12 });
      tone(e, t + 0.05, { type: 'triangle', freq: base * 1.5, decay: 0.1, gain: 0.1 });
      return 0.2;
    },
  },
  greyHit: {
    throttle: 0.06, priority: true,
    play(e, t) {
      noise(e, t, { type: 'lowpass', freq: 1400, decay: 0.08, gain: 0.25 });
      tone(e, t, { type: 'sine', freq: 170, to: 110, decay: 0.1, gain: 0.25 });
      return 0.12;
    },
  },
  greyBreak: {
    throttle: 0.05, priority: true,
    play(e, t) {
      noise(e, t, { type: 'lowpass', freq: 2400, to: 180, decay: 0.42, gain: 0.45 });
      tone(e, t, { type: 'sine', freq: 110, to: 45, decay: 0.38, gain: 0.45 });
      tone(e, t, { type: 'square', freq: 80, to: 50, decay: 0.12, gain: 0.08 });
      return 0.45;
    },
  },
  pickup: {
    throttle: 0.2, priority: true,
    play(e, t) {
      [660, 880, 1320].forEach((f, i) => tone(e, t + i * 0.06, { type: 'square', freq: f, decay: 0.08, gain: 0.07 }));
      tone(e, t + 0.18, { type: 'sine', freq: 2640, decay: 0.25, gain: 0.05 });
      return 0.45;
    },
  },
  shatter: {
    throttle: 0.2, priority: true,
    play(e, t) {
      tone(e, t, { type: 'sine', freq: 2100, to: 1400, decay: 0.3, gain: 0.08 });
      noise(e, t, { type: 'highpass', freq: 4000, decay: 0.2, gain: 0.12 });
      return 0.32;
    },
  },
  kill: {
    throttle: 0.1, priority: true,
    play(e, t) {
      tone(e, t, { type: 'sawtooth', freq: 240, to: 55, decay: 0.26, gain: 0.18 });
      noise(e, t, { type: 'bandpass', freq: 900, decay: 0.1, gain: 0.3 });
      return 0.3;
    },
  },
  inhale: {
    throttle: 1, priority: true,
    play(e, t) {
      return tone(e, t, { type: 'triangle', freq: 90, to: 220, attack: 0.42, decay: 0.22, gain: 0.08 });
    },
  },
  surge: {
    throttle: 1,
    play(e, t) {
      noise(e, t, { freq: 1100, to: 240, attack: 0.03, decay: 0.24, gain: 0.16 });
      return tone(e, t, { freq: 160, to: 55, decay: 0.28, gain: 0.14 });
    },
  },
  attackTell: {
    throttle: 1, priority: true,
    play(e, t, { attack }) {
      if (attack === 'lunge') return SOUNDS.inhale.play(e, t);
      // A whistle, two bites, a low swell, then a rising triple pulse.
      const cue = {
        lash: [330, 980, 1, 0.48], jaws: [180, 96, 2, 0.18],
        wave: [65, 240, 1, 0.92], eruption: [84, 280, 3, 0.22],
        undertow: [240, 70, 1, 0.55], spit: [110, 420, 1, 0.62], grab: [140, 210, 2, 0.24],
        checkmate: [220, 220, 3, 0.12], tape: [520, 760, 2, 0.16],
      }[attack];
      if (!Array.isArray(cue)) return 0;
      const [freq, to, pulses, rise] = cue;
      for (let i = 0; i < pulses; i++) {
        tone(e, t + i * 0.4, { type: 'triangle', freq, to: to + i * 80, attack: rise, decay: 0.25, gain: 0.085 });
      }
      return (pulses - 1) * 0.4 + rise + 0.25;
    },
  },
  attack: {
    throttle: 1, priority: true,
    play(e, t, { attack }) {
      if (attack === 'lunge') return SOUNDS.surge.play(e, t);
      const cue = {
        lash: [2800, 0.16, 0.1], jaws: [1700, 0.24, 0.13],
        wave: [750, 0.45, 0.16], eruption: [440, 0.6, 0.18],
        undertow: [420, 0.9, 0.12], spit: [1300, 0.2, 0.14], grab: [900, 0.18, 0.15],
        checkmate: [520, 0.3, 0.2], tape: [2400, 0.1, 0.07],
      }[attack];
      if (!Array.isArray(cue)) return 0;
      const [freq, decay, gain] = cue;
      noise(e, t, { freq, to: 200, gain, decay });
      return tone(e, t, { freq: freq / 4, to: 48, decay, gain });
    },
  },
  purpleDeath: {
    throttle: 0.1, priority: true,
    play(e, t) {
      tone(e, t, { type: 'sine', freq: 520, to: 70, decay: 0.45, gain: 0.25, glide: 0.45 });
      tone(e, t, { type: 'triangle', freq: 260, to: 40, decay: 0.4, gain: 0.12, glide: 0.4 });
      noise(e, t, { type: 'lowpass', freq: 600, decay: 0.3, gain: 0.18 });
      return 0.5;
    },
  },
  nearMiss: {
    throttle: 0.6,
    play(e, t) {
      noise(e, t, { type: 'bandpass', freq: 400, q: 2, to: 1800, attack: 0.05, decay: 0.2, gain: 0.12 });
      return 0.26;
    },
  },
  closeCall: {
    // A fast whoosh past the ear, then a small relieved two-note chirp.
    throttle: 0.5, priority: true,
    play(e, t, { pitch = 0 }) {
      noise(e, t, { type: 'bandpass', freq: 500, q: 3, to: 3200, attack: 0.02, decay: 0.16, gain: 0.14 });
      const f = 660 * Math.pow(2, pitch / 24);
      tone(e, t + 0.14, { type: 'triangle', freq: f, decay: 0.09, gain: 0.07 });
      tone(e, t + 0.23, { type: 'triangle', freq: f * 1.5, decay: 0.16, gain: 0.07 });
      return 0.4;
    },
  },
  parry: {
    // Sharp leather-glove slap crack, heavy purple recoil thud, then a brassy triumph chime.
    throttle: 0.5, priority: true,
    play(e, t) {
      noise(e, t, { type: 'highpass', freq: 1800, to: 600, attack: 0.001, decay: 0.08, gain: 0.42 });
      tone(e, t, { type: 'square', freq: 420, to: 110, attack: 0.002, decay: 0.12, gain: 0.22 });
      tone(e, t + 0.02, { type: 'sine', freq: 140, to: 42, attack: 0.005, decay: 0.28, gain: 0.32 });
      [587.33, 880, 1174.66].forEach((f, i) => tone(e, t + 0.09 + i * 0.045, { type: 'triangle', freq: f, decay: 0.22, gain: 0.12 }));
      return 0.45;
    },
  },
  rescue: {
    // A wet pop, then two happy notes up.
    throttle: 0.3, priority: true,
    play(e, t) {
      noise(e, t, { type: 'bandpass', freq: 900, q: 2, to: 2600, attack: 0.002, decay: 0.09, gain: 0.2 });
      tone(e, t, { type: 'sine', freq: 180, to: 520, decay: 0.12, gain: 0.16 });
      [659.25, 987.77].forEach((f, i) => tone(e, t + 0.1 + i * 0.08, { type: 'triangle', freq: f, decay: 0.18, gain: 0.1 }));
      return 0.38;
    },
  },
  splat: {
    throttle: 0.08,
    play(e, t, { big }) {
      noise(e, t, { type: 'lowpass', freq: big ? 1400 : 800, to: 260, decay: big ? 0.18 : 0.08, gain: big ? 0.2 : 0.09 });
      return tone(e, t, { type: 'sine', freq: big ? 260 : 190, to: 70, decay: big ? 0.16 : 0.08, gain: big ? 0.16 : 0.07 });
    },
  },
  finishWakes: {
    // Two hard stamps and a sour chord: the opposite of the finish fanfare.
    throttle: 1, priority: true,
    play(e, t) {
      [0, 0.22].forEach((d) => { tone(e, t + d, { type: 'square', freq: 98, to: 46, decay: 0.2, gain: 0.16 }); noise(e, t + d, { type: 'lowpass', freq: 500, decay: 0.12, gain: 0.2 }); });
      [261.63, 277.18, 369.99].forEach((f) => tone(e, t + 0.44, { type: 'sawtooth', freq: f, to: f * 0.94, attack: 0.02, decay: 0.75, gain: 0.05 }));
      return 1.25;
    },
  },
  wallBreak: {
    throttle: 1, priority: true,
    play(e, t) {
      noise(e, t, { type: 'lowpass', freq: 1800, to: 180, attack: 0.002, decay: 0.55, gain: 0.34 });
      tone(e, t, { type: 'sine', freq: 120, to: 36, decay: 0.4, gain: 0.3 });
      [392, 523.25, 783.99].forEach((f, i) => tone(e, t + 0.4 + i * 0.09, { type: 'triangle', freq: f, decay: 0.24, gain: 0.1 }));
      return 0.9;
    },
  },
  tapeSnap: {
    throttle: 0.2, priority: true,
    play(e, t) {
      noise(e, t, { type: 'highpass', freq: 2200, decay: 0.07, gain: 0.2 });
      return tone(e, t, { type: 'triangle', freq: 880, to: 220, decay: 0.28, gain: 0.14 });
    },
  },
  vanLeaves: {
    // Beep-beep, then the old engine.
    throttle: 1, priority: true,
    play(e, t) {
      [0, 0.2].forEach((d) => [349.23, 440].forEach((f) => tone(e, t + d, { type: 'square', freq: f, attack: 0.008, decay: 0.13, gain: 0.06 })));
      tone(e, t + 0.42, { type: 'sawtooth', freq: 58, to: 132, attack: 0.1, decay: 1.5, gain: 0.1 });
      noise(e, t + 0.42, { type: 'lowpass', freq: 300, to: 700, attack: 0.1, decay: 1.4, gain: 0.1 });
      return 2;
    },
  },
  finish: {
    throttle: 0.5, priority: true,
    play(e, t) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(e, t + i * 0.085, { type: 'triangle', freq: f, decay: 0.16, gain: 0.16 }));
      [523.25, 659.25, 783.99].forEach((f) => tone(e, t + 0.36, { type: 'sine', freq: f * 2, attack: 0.01, decay: 0.6, gain: 0.07 }));
      return 1.0;
    },
  },
  firework: {
    throttle: 0.12,
    play(e, t) {
      tone(e, t, { type: 'sine', freq: 150, to: 52, decay: 0.16, gain: 0.12 });
      return noise(e, t, { type: 'bandpass', freq: 2400, to: 700, q: 0.7, attack: 0.004, decay: 0.3, gain: 0.1 });
    },
  },
  place: {
    throttle: 0.2,
    play(e, t) { tone(e, t, { type: 'triangle', freq: 784, decay: 0.15, gain: 0.1 }); return 0.16; },
  },
  count: {
    throttle: 0.1, priority: true,
    play(e, t) { tone(e, t, { type: 'square', freq: 660, decay: 0.1, gain: 0.08 }); return 0.12; },
  },
  go: {
    throttle: 0.1, priority: true,
    play(e, t) { tone(e, t, { type: 'square', freq: 990, decay: 0.28, gain: 0.1 }); tone(e, t, { type: 'sine', freq: 1980, decay: 0.2, gain: 0.05 }); return 0.3; },
  },
  intro: {
    throttle: 0.5,
    play(e, t) { noise(e, t, { type: 'bandpass', freq: 300, q: 1.5, to: 2400, attack: 0.2, decay: 0.3, gain: 0.1 }); return 0.5; },
  },
};
