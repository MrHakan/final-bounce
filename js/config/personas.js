// One character per colour. Presentation only: personas never touch the
// simulation, so they are not part of the replay key.
//
//   archetype : who they are, in two words
//   voice     : how they talk (the brief for every line in `lines`)
//   case      : 'upper' | 'lower' | 'as-is', applied to the finished line
//   bubble    : speech-bubble style key, drawn by Renderer.drawLastWords
//   babble    : talking sound while the text types out (Web Audio);
//               wave = oscillator type, shift = semitones on top of the
//               colour's pitch, rate = syllables per second, wobble = 0..1
//   lines     : last words. `danger` = about to be crushed by the purple,
//               `blade` = about to be cut by an armed racer ({killer} = their name).
//               Short: they must read in about one second (max ~28 characters).
export const PERSONAS = {
  red: {
    archetype: 'the hothead',
    voice: 'Loud, furious, never his fault. Blames the game, the flood, everyone.',
    case: 'upper',
    bubble: 'shout',
    babble: { wave: 'square', shift: -5, rate: 15, wobble: 0.1 },
    lines: {
      danger: ['This flood is rigged!', 'I was winning!'],
      blade: ['{killer}, you cheater!'],
    },
  },
  blue: {
    archetype: 'the cool one',
    voice: 'Deadpan, lowercase, as few words as possible. Unbothered even now.',
    case: 'lower',
    bubble: 'flat',
    babble: { wave: 'sine', shift: -2, rate: 7, wobble: 0 },
    lines: {
      danger: ['yeah. that tracks.', 'called it.'],
      blade: ['nice one, {killer}.'],
    },
  },
  yellow: {
    archetype: 'the panicker',
    voice: 'Pure panic. Stammers, repeats words, too many exclamation marks.',
    case: 'upper',
    bubble: 'shaky',
    babble: { wave: 'triangle', shift: 7, rate: 18, wobble: 0.6 },
    lines: {
      danger: ['No no no NO NO!', 'Why is it PURPLE?!'],
      blade: ['{killer} WAIT WAIT—'],
    },
  },
  green: {
    archetype: 'the zen surfer',
    voice: 'Slow, chill, accepts everything. Surfer and hippie slang.',
    case: 'as-is',
    bubble: 'soft',
    babble: { wave: 'sine', shift: 0, rate: 6, wobble: 0.2 },
    lines: {
      danger: ["it's all flow, man...", 'purple is a vibe.'],
      blade: ['no hard feelings, {killer}.'],
    },
  },
  orange: {
    archetype: 'the streamer',
    voice: 'Hype influencer. Talks to chat and the camera, turns death into content.',
    case: 'as-is',
    bubble: 'loud',
    babble: { wave: 'sawtooth', shift: 2, rate: 14, wobble: 0.15 },
    lines: {
      danger: ['CLIP THAT!', 'chat, this is content!'],
      blade: ['{killer} is SO reported.'],
    },
  },
  pink: {
    archetype: 'the drama queen',
    voice: 'Theatrical tragedy. Shakespeare, farewells, swooning.',
    case: 'as-is',
    bubble: 'fancy',
    babble: { wave: 'triangle', shift: 5, rate: 10, wobble: 0.45 },
    lines: {
      danger: ['Tell my story...', 'Remember me in pink!'],
      blade: ['Et tu, {killer}?!'],
    },
  },
  teal: {
    archetype: 'the nerd',
    voice: 'Analytical. Odds, numbers, units, technical words, a calm error report.',
    case: 'as-is',
    bubble: 'terminal',
    babble: { wave: 'square', shift: 9, rate: 16, wobble: 0 },
    lines: {
      danger: ['Survival odds: 0.3%.', 'My math was perfect.'],
      blade: ['Blade logic: flawed.'],
    },
  },
  ivory: {
    archetype: 'the old gentleman',
    voice: 'Posh, polite, old-fashioned understatement. Never raises his voice.',
    case: 'as-is',
    bubble: 'classic',
    babble: { wave: 'sine', shift: -9, rate: 8, wobble: 0.1 },
    lines: {
      danger: ['I say, how damp.', 'Most inconvenient.'],
      blade: ['How rude, {killer}.'],
    },
  },
};

export const personaById = (id) => PERSONAS[id];
