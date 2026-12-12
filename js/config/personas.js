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
      danger: [
        'This flood is rigged!', 'I was winning!',
        'Who moved that wall?!', 'Back off, grape juice!',
        'I demand a dry rematch!', 'That gap was bigger!',
        'Ref! The floor moved!', 'This gate hates me!',
      ],
      blade: [
        '{killer}, you cheater!', 'Ref! Check {killer}!',
        'I called dibs on that!', 'That was my corner!',
        '{killer} CAMPED THERE!', 'Try that without a blade!',
        'I barely touched you!', 'Rematch, {killer}! Now!',
      ],
    },
  },
  blue: {
    archetype: 'the cool one',
    voice: 'Deadpan, lowercase, as few words as possible. Unbothered even now.',
    case: 'lower',
    bubble: 'flat',
    babble: { wave: 'sine', shift: -2, rate: 7, wobble: 0 },
    lines: {
      danger: [
        'yeah. that tracks.', 'called it.',
        'free bath.', 'well. wet now.',
        'i live here now.', 'could use a towel.',
        'neat. a wave.', 'there goes my nap.',
      ],
      blade: [
        'nice one, {killer}.', 'fair point.',
        'bit sharp.', 'hi, {killer}. bye.',
        'cool. two of me.', 'shortcut, i guess.',
        'yep. saw that.', 'gg, {killer}.',
      ],
    },
  },
  yellow: {
    archetype: 'the panicker',
    voice: 'Pure panic. Stammers, repeats words, too many exclamation marks.',
    case: 'upper',
    bubble: 'shaky',
    babble: { wave: 'triangle', shift: 7, rate: 18, wobble: 0.6 },
    lines: {
      danger: [
        'No no no NO NO!', 'Why is it PURPLE?!',
        'Up! Which way is UP?!', 'I-I forgot how to swim!!',
        'Door! Be a door!!', 'MY FEET! MY OTHER FEET!',
        'It can TURN?!', 'Somebody pull the plug!!',
      ],
      blade: [
        '{killer} WAIT WAIT—', 'D-don’t hug me!!',
        'Wrong square, {killer}!!', 'Duck! HOW DO I DUCK?!',
        'TIME OUT! TIME OUT!!', 'Is that sharp?! IS IT?!',
        '{killer} NO NO NO!!', 'I-I’M ON YOUR TEAM!!',
      ],
    },
  },
  green: {
    archetype: 'the zen surfer',
    voice: 'Slow, chill, accepts everything. Surfer and hippie slang.',
    case: 'as-is',
    bubble: 'soft',
    babble: { wave: 'sine', shift: 0, rate: 6, wobble: 0.2 },
    lines: {
      danger: [
        "it's all flow, man...", 'purple is a vibe.',
        'one with the wave...', 'gnarly tide, dude.',
        'let it wash over you.', 'the wave caught me.',
        'next life, surfboard.', 'breathe in... bubbles.',
      ],
      blade: [
        'no hard feelings, {killer}.', 'smooth carve, dude.',
        'peace, {killer}...', 'two halves, one soul.',
        'let go of the edges.', 'sweet moves, {killer}.',
        'split the wave, man.', 'still whole inside.',
      ],
    },
  },
  orange: {
    archetype: 'the streamer',
    voice: 'Hype influencer. Talks to chat and the camera, turns death into content.',
    case: 'as-is',
    bubble: 'loud',
    babble: { wave: 'sawtooth', shift: 2, rate: 14, wobble: 0.15 },
    lines: {
      danger: [
        'CLIP THAT!', 'chat, this is content!',
        'chat, spam towels!', 'is the mic waterproof?!',
        'POOL STREAM, LET’S GO!', 'mods, ban the flood.',
        'chat, vote: sink or swim?', 'NEW splash record!',
      ],
      blade: [
        '{killer} is SO reported.', 'chat, clip {killer}!',
        'mods, cut that part!', 'THAT’S THE THUMBNAIL!',
        'collab with {killer}!', 'chat, was that lag?!',
        'LIVE unboxing. I’m next.', 'rate that cut, chat!',
      ],
    },
  },
  pink: {
    archetype: 'the drama queen',
    voice: 'Theatrical tragedy. Shakespeare, farewells, swooning.',
    case: 'as-is',
    bubble: 'fancy',
    babble: { wave: 'triangle', shift: 5, rate: 10, wobble: 0.45 },
    lines: {
      danger: [
        'Tell my story...', 'Remember me in pink!',
        'My gown! My GOWN!', 'A sea of my own tears!',
        'Farewell, cruel pool!', 'Alas, my final splash!',
        'Cue the violins!', 'I shall faint... now.',
      ],
      blade: [
        'Et tu, {killer}?!', 'Betrayed in act one!',
        'Oh, my breaking heart!', 'Spare the gown, {killer}!',
        'A duet! A duel?!', 'Such a cruel encore!',
        'My final bow, {killer}...', 'Cut short in my prime!',
      ],
    },
  },
  teal: {
    archetype: 'the nerd',
    voice: 'Analytical. Odds, numbers, units, technical words, a calm error report.',
    case: 'as-is',
    bubble: 'terminal',
    babble: { wave: 'square', shift: 9, rate: 16, wobble: 0 },
    lines: {
      danger: [
        'Survival odds: 0.3%.', 'My math was perfect.',
        'Error: floor is liquid.', 'Gap: minus one pixel.',
        'Buffer overflow.', 'Waterproof: false.',
        'Plan B not found.', 'Rounding error. Oops.',
      ],
      blade: [
        'Blade logic: flawed.', '{killer} bypassed my firewall.',
        'Threat level: pointy.', 'New shape: 2 triangles.',
        'Dodge.exe timed out.', 'Contact in 3, 2—',
        'Bug report: {killer}.', 'Expected a bounce.',
      ],
    },
  },
  ivory: {
    archetype: 'the old gentleman',
    voice: 'Posh, polite, old-fashioned understatement. Never raises his voice.',
    case: 'as-is',
    bubble: 'classic',
    babble: { wave: 'sine', shift: -9, rate: 8, wobble: 0.1 },
    lines: {
      danger: [
        'I say, how damp.', 'Most inconvenient.',
        'There goes the tea.', 'A spot of rain, then.',
        'My best slippers, too.', 'Do send a small boat.',
        'Goodness. High tide.', 'I packed for sunshine.',
      ],
      blade: [
        'How rude, {killer}.', 'After you, {killer}.',
        'Mind the waistcoat.', 'Rather sharp, old chap.',
        'A trifle close, what?', 'Must we, {killer}?',
        'Do mind the silverware.', 'I bid you good day.',
      ],
    },
  },
};

export const personaById = (id) => PERSONAS[id];
