// Built-in public-domain tunes and belltone warm-ups. Notation: NOTE:beats, "|" is just for reading.

import { STEPS, toMidi } from './solfege.js';

function melody(src, { fifths = 0, minor = false } = {}, at = 0) {
  const notes = [];
  for (const tok of src.split(/[\s|]+/).filter(Boolean)) {
    const [, letter, acc, octave, d] = tok.match(/^([A-G])([#b]?)(\d):([\d.]+)$/);
    const step = STEPS.indexOf(letter);
    const alter = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
    const dur = +d;
    notes.push({
      step, alter, octave: +octave, midi: toMidi(step, alter, +octave),
      start: at, dur, fifths, minor, lyric: '', segs: [{ start: at, dur }],
    });
    at += dur;
  }
  return notes;
}

const endOf = (notes) => notes.at(-1).start + notes.at(-1).dur;

function makeTrack(name, notes, { beats = 4, beatType = 4, pickup = 0 } = {}) {
  const bar = (beats * 4) / beatType;
  const barlines = [0];
  for (let b = pickup || bar; b < endOf(notes) + 1e-6; b += bar) barlines.push(b);
  return { name, notes, barlines, beats, beatType };
}

function song(title, opts, src) {
  return {
    title, group: 'Songs', tempo: opts.tempo, best: 0,
    tracks: [makeTrack('Melody', melody(src, opts), opts)],
  };
}

/** Several short sections: sing them back to back, or pick one to drill. */
function belltone(title, ...sections) {
  const whole = [];
  for (const [, src, key] of sections) whole.push(...melody(src, key, whole.length ? endOf(whole) : 0));
  return {
    title, group: 'Belltones', tempo: 90, best: 0,
    tracks: [
      makeTrack('Whole belltone', whole),
      ...sections.map(([name, src, key]) => makeTrack(name, melody(src, key))),
    ],
  };
}

const MINOR = { minor: true };
const BRIDGE = ['Bridge', 'C4:1 B3:1 A3:2', MINOR];

const ODE_A = 'F#4:1 F#4:1 G4:1 A4:1 | A4:1 G4:1 F#4:1 E4:1 | D4:1 D4:1 E4:1 F#4:1';

export const SONGS = [
  song('Do to do warm-up', { tempo: 60 },
    'C4:2 D4:2 | E4:2 F4:2 | G4:2 A4:2 | B4:2 C5:2 | C5:2 B4:2 | A4:2 G4:2 | F4:2 E4:2 | D4:2 C4:2'),
  song('Twinkle, Twinkle', { tempo: 72 },
    `C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 G4:2 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2
     G4:1 G4:1 F4:1 F4:1 | E4:1 E4:1 D4:2 | G4:1 G4:1 F4:1 F4:1 | E4:1 E4:1 D4:2
     C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 G4:2 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2`),
  song('Ode to Joy', { fifths: 2, tempo: 72 },
    `${ODE_A} | F#4:1.5 E4:0.5 E4:2 | ${ODE_A} | E4:1.5 D4:0.5 D4:2
     E4:1 E4:1 F#4:1 D4:1 | E4:1 F#4:0.5 G4:0.5 F#4:1 D4:1 | E4:1 F#4:0.5 G4:0.5 F#4:1 E4:1 | D4:1 E4:1 A3:2
     ${ODE_A} | E4:1.5 D4:0.5 D4:2`),
  song('Amazing Grace', { fifths: 1, beats: 3, pickup: 1, tempo: 66 },
    `D4:1 | G4:2 B4:0.5 G4:0.5 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:0.5 G4:0.5 | B4:2 A4:1 | D5:3
     D5:2 B4:1 | D5:2 B4:0.5 G4:0.5 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:0.5 G4:0.5 | B4:2 A4:1 | G4:3`),
  song('Greensleeves (minor, with fi and si)', { minor: true, beats: 6, beatType: 8, pickup: 0.5, tempo: 54 },
    `A4:0.5 | C5:1 D5:0.5 E5:0.75 F5:0.25 E5:0.5 | D5:1 B4:0.5 G4:0.75 A4:0.25 B4:0.5
     C5:1 A4:0.5 A4:0.75 G#4:0.25 A4:0.5 | B4:1 G#4:0.5 E4:1 A4:0.5
     C5:1 D5:0.5 E5:0.75 F5:0.25 E5:0.5 | D5:1 B4:0.5 G4:0.75 A4:0.25 B4:0.5
     C5:0.75 B4:0.25 A4:0.5 G#4:0.75 F#4:0.25 G#4:0.5 | A4:3`),

  belltone('Belltone #1',
    ['Major pentascale + triad', 'C4:1 D4:1 E4:1 F4:1 | G4:1 F4:1 E4:1 D4:1 | C4:2 C4:1 E4:1 | G4:1 E4:1 C4:2'],
    BRIDGE,
    ['Minor pentascale + triad', 'A3:1 B3:1 C4:1 D4:1 | E4:1 D4:1 C4:1 B3:1 | A3:2 A3:1 C4:1 | E4:1 C4:1 A3:2', MINOR]),
  belltone('Belltone #2 (thirds)',
    ['Ascending thirds',
      'C4:0.5 E4:0.5 D4:0.5 F4:0.5 E4:0.5 G4:0.5 F4:0.5 A4:0.5 | G4:0.5 B4:0.5 A4:0.5 C5:0.5 D5:0.5 B4:0.5 C5:1'],
    ['Descending thirds',
      'C5:0.5 A4:0.5 B4:0.5 G4:0.5 A4:0.5 F4:0.5 G4:0.5 E4:0.5 | F4:0.5 D4:0.5 E4:0.5 C4:0.5 D4:0.5 B3:0.5 C4:1']),
  belltone('Belltone #3',
    ['Major pentascale up, triad down', 'C4:1 D4:1 E4:1 F4:1 | G4:1 G4:1 E4:1 C4:1'],
    BRIDGE,
    ['Minor pentascale up, triad down', 'A3:1 B3:1 C4:1 D4:1 | E4:1 E4:1 C4:1 A3:1', MINOR]),
];
