// Which gameplay event makes which sound. Shared by the live AudioEngine (plays
// immediately) and the video exporter (records the sound at the frame's time).
import { CONTESTANTS } from '../config/presets.js';
import { personaById } from '../config/personas.js';
const PITCH = Object.fromEntries(CONTESTANTS.map((c) => [c.id, c.pitch]));

// play(name, params, throttleKey); returns a function that removes the listeners.
export function bindSoundEvents(bus, play) {
  const p = (id) => PITCH[id] || 0;
  const off = [
    bus.on('speech:blip', ({ id, syllable, quiet }) => play('babble', { ...personaById(id).babble, pitch: p(id), syllable, quiet }, 'babble')),
    bus.on('contestant:bounce', (e) => play('bounce', { pitch: p(e.actor), barrier: e.on === 'barrier' }, 'bounce:' + e.actor)),
    bus.on('contestant:bumper', (e) => play('bumper', { pitch: p(e.actor) }, 'bumper:' + e.actor)),
    bus.on('contestant:collision', () => play('collision', {}, 'collision')),
    bus.on('barrier:damage', () => play('greyHit', {}, 'greyHit')),
    bus.on('barrier:destroy', (e) => play(e.type === 'finalBreak' ? 'greyBreak' : 'colorBreak', { pitch: p(e.actor) }, e.type === 'finalBreak' ? 'greyBreak' : 'colorBreak')),
    bus.on('weapon:pickup', () => play('pickup', {}, 'pickup')),
    bus.on('weapon:break', () => play('shatter', {}, 'shatter')),
    bus.on('contestant:killed', (e) => play(e.cause === 'kill' ? 'kill' : 'purpleDeath', {}, e.cause === 'kill' ? 'kill' : 'purpleDeath')),
    bus.on('danger:attackTell', (e) => play('attackTell', { attack: e.attack }, 'attackTell')),
    bus.on('danger:attack', (e) => play('attack', { attack: e.attack }, 'attack')),
    bus.on('danger:surgeTell', () => play('inhale', {}, 'inhale')),
    bus.on('danger:surge', () => play('surge', {}, 'surge')),
    bus.on('danger:nearMiss', () => play('nearMiss', {}, 'nearMiss')),
    bus.on('danger:closeCall', (e) => play('closeCall', { pitch: p(e.id) }, 'closeCall')),
    bus.on('danger:parry', () => play('parry', {}, 'parry')),
    bus.on('danger:rescue', () => play('rescue', {}, 'rescue')),
    bus.on('danger:spitBounce', () => play('splat', {}, 'splat')),
    bus.on('danger:spitPop', () => play('splat', { big: true }, 'splatBig')),
    bus.on('escape:wake', () => play('finishWakes', {}, 'finishWakes')),
    bus.on('escape:checkerBreaks', () => play('greyBreak', { pitch: 0 }, 'greyBreak')),
    bus.on('escape:passage', () => play('wallBreak', {}, 'wallBreak')),
    bus.on('escape:tapeHit', () => play('tapeSnap', {}, 'tapeSnap')),
    bus.on('escape:vanLeaves', () => play('vanLeaves', {}, 'vanLeaves')),
    bus.on('contestant:finish', (e) => play(e.place === 1 ? 'finish' : 'place', {}, e.place === 1 ? 'finish' : 'place')),
    bus.on('party:burst', () => play('firework', {}, 'firework')),
    bus.on('table:points', () => play('place', {}, 'place')),
    bus.on('table:order', () => play('surge', {}, 'surge')),
    bus.on('table:crown', () => play('finish', {}, 'finish')),
    bus.on('race:countdown', (e) => play(e.step === 3 ? 'go' : 'count', {}, e.step === 3 ? 'go' : 'count')),
    bus.on('race:intro', () => play('intro', {}, 'intro')),
  ];
  return () => off.forEach((f) => f());
}
