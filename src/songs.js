// Built-in public-domain tunes. Notation: NOTE:beats, "|" is just for reading.

import { STEPS, toMidi } from './solfege.js';

function song(title, { fifths = 0, minor = false, beats = 4, beatType = 4, pickup = 0, tempo = 72 }, src) {
  const notes = [];
  let at = 0;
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
  const bar = (beats * 4) / beatType;
  const barlines = [0];
  for (let b = pickup || bar; b < at + 1e-6; b += bar) barlines.push(b);
  return { title, tempo, best: 0, tracks: [{ name: 'Melody', notes, barlines, beats, beatType }] };
}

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
];
