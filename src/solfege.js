// Movable-do solfege, worked out from the key signature and note spelling
// (so F# in C is "fi" while Gb in C is "se").

export const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const STEP_SEMIS = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B

const NAMES = [
  { '-1': 'de', 0: 'do', 1: 'di' },
  { '-1': 'ra', 0: 're', 1: 'ri' },
  { '-1': 'me', 0: 'mi', 1: 'mis' },
  { '-1': 'fe', 0: 'fa', 1: 'fi' },
  { '-1': 'se', 0: 'sol', 1: 'si' },
  { '-1': 'le', 0: 'la', 1: 'li' },
  { '-1': 'te', 0: 'ti', 1: 'tis' },
];

const mod = (n, m) => ((n % m) + m) % m;

/** How a key signature alters a step: -1, 0 or 1 (further out for theoretical keys). */
export function keyAlter(step, fifths) {
  const pos = SHARP_ORDER.indexOf(step);
  return Math.floor((fifths + 6 - pos) / 7);
}

export const toMidi = (step, alter, octave) => 12 * (octave + 1) + STEP_SEMIS[step] + alter;

/** Do-based minor measures everything against the parallel major, 3 fifths up. */
const doFifths = (fifths, minor, doMinor) => (minor && doMinor ? fifths + 3 : fifths);

/** Step index (0 = C) of do. */
const tonicStep = (f) => mod(f * 4, 7);

export function solfege(note, { doMinor = false } = {}) {
  const f = doFifths(note.fifths, note.minor, doMinor);
  const degree = mod(note.step - tonicStep(f), 7);
  const alter = note.alter - keyAlter(note.step, f);
  const name = NAMES[degree][alter] ?? NAMES[degree][0] + (alter > 0 ? '♯♯' : '♭♭');
  return { name, degree, alter };
}

/** Pitch class and letter name of do. */
export function doOf({ fifths, minor }, { doMinor = false } = {}) {
  const f = doFifths(fifths, minor, doMinor);
  const step = tonicStep(f);
  const alter = keyAlter(step, f);
  return { pc: mod(f * 7, 12), name: STEPS[step] + accidental(alter) };
}

export const accidental = (a) => (a > 0 ? '♯'.repeat(a) : '♭'.repeat(-a));

export const MAJOR_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
export const MAJOR_NAMES = NAMES.map((n) => n[0]);

const PC_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const pcName = (midi) => PC_NAMES[mod(Math.round(midi), 12)];
