import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DOMParser } from '@xmldom/xmldom';
import { STEPS, solfege, doOf, toMidi, keyAlter } from '../src/solfege.js';
import { parseMusicXML, readScoreText } from '../src/musicxml.js';
import { SONGS } from '../src/songs.js';
import { Run } from '../src/run.js';
import { detectPitch } from '../src/audio.js';

const note = (letter, alter, fifths, minor = false) => ({ step: STEPS.indexOf(letter), alter, fifths, minor });
const names = (notes, opts) => notes.map((n) => solfege(n, opts).name).join(' ');
const tune = (...midis) => midis.map((midi, i) => ({ midi, start: i, dur: 1 }));

test('every major key spells do re mi fa sol la ti', () => {
  for (let fifths = -7; fifths <= 7; fifths++) {
    const tonic = (((fifths * 4) % 7) + 7) % 7;
    const scale = [0, 1, 2, 3, 4, 5, 6].map((d) => {
      const step = (tonic + d) % 7;
      return { step, alter: keyAlter(step, fifths), fifths, minor: false };
    });
    assert.equal(names(scale), 'do re mi fa sol la ti', `fifths ${fifths}`);
    const pc = (((toMidi(scale[0].step, scale[0].alter, 4) % 12) + 12) % 12);
    assert.equal(doOf({ fifths }).pc, pc);
  }
});

test('chromatic notes follow their spelling', () => {
  assert.equal(names([note('F', 1, 0), note('G', -1, 0), note('B', -1, 0)]), 'fi se te');
  assert.equal(names([note('B', 0, -1)]), 'fi'); // B natural in F
});

test('minor works la-based and do-based', () => {
  const am = [note('A', 0, 0, true), note('C', 0, 0, true), note('G', 1, 0, true)];
  assert.equal(names(am), 'la do si');
  assert.equal(names(am, { doMinor: true }), 'do me ti');
  assert.equal(doOf({ fifths: 0, minor: true }, { doMinor: true }).name, 'A');
});

for (const ext of ['musicxml', 'mxl']) {
  test(`imports a .${ext} score`, async () => {
    const buf = await readFile(new URL(`../samples/sample-tune.${ext}`, import.meta.url));
    const xml = await readScoreText(buf);
    const score = parseMusicXML(new DOMParser().parseFromString(xml, 'text/xml'));
    assert.equal(score.title, 'Sample tune in F');
    assert.equal(score.tempo, 84);
    assert.equal(score.tracks.length, 3);
    const { name, notes, barlines } = score.tracks[score.best];
    assert.equal(name, 'Voice');
    assert.equal(names(notes), 'do mi fa sol fi sol re do');
    assert.equal(notes[3].dur, 3); // tied across the barline
    assert.deepEqual(barlines, [0, 4, 8, 12]);
    assert.equal(notes[6].start, 8); // the rest is kept
    assert.equal(score.tracks[0].notes[0].midi, 69); // top of the chord
  });
}

test('built-in songs fill whole measures', () => {
  for (const s of SONGS) for (const { notes, barlines } of s.tracks) {
    const end = notes.at(-1).start + notes.at(-1).dur;
    for (const b of barlines) assert.ok(notes.some((n) => n.start === b) || b === end, `${s.title} bar at ${b}`);
  }
});

test('belltones match the solfege in the Belltones Overview', () => {
  const expected = {
    'Belltone #1': ['do re mi fa sol fa mi re do do mi sol mi do', 'do ti la', 'la ti do re mi re do ti la la do mi do la'],
    'Belltone #2 (thirds)': ['do mi re fa mi sol fa la sol ti la do re ti do', 'do la ti sol la fa sol mi fa re mi do re ti do'],
    'Belltone #3': ['do re mi fa sol sol mi do', 'do ti la', 'la ti do re mi mi do la'],
  };
  for (const [title, sections] of Object.entries(expected)) {
    const [whole, ...parts] = SONGS.find((s) => s.title === title).tracks;
    assert.deepEqual(parts.map((p) => names(p.notes)), sections);
    assert.equal(names(whole.notes), sections.join(' '));
  }
});

test('the song waits for the right note', () => {
  const run = new Run(tune(60, 64));
  for (let i = 0; i < 600; i++) run.update(0.016, 62);
  assert.equal(run.t, 0);
  assert.equal(run.state, 'blocked');
  for (let i = 0; i < 600; i++) run.update(0.016, 60.2);
  assert.equal(run.i, 1);
  assert.equal(run.t, 1);
  for (let i = 0; i < 600; i++) run.update(0.016, 64);
  assert.equal(run.state, 'done');
});

test('silence never passes', () => {
  const run = new Run(tune(60));
  for (let i = 0; i < 1000; i++) run.update(0.016, null);
  assert.equal(run.i, 0);
});

test('singing an octave down works, but octave leaps still have to be sung', () => {
  const run = new Run(tune(60, 72));
  for (let i = 0; i < 400; i++) run.update(0.016, 48);
  assert.equal(run.i, 1);
  const strict = new Run(tune(60), { anyOctave: false });
  for (let i = 0; i < 400; i++) strict.update(0.016, 48);
  assert.equal(strict.i, 0);

  const leap = new Run(tune(60, 72));
  while (leap.i === 0) leap.update(0.016, 48);
  for (let i = 0; i < 60; i++) leap.update(0.016, 48);
  assert.equal(leap.state, 'blocked');
  for (let i = 0; i < 60; i++) leap.update(0.016, 60);
  assert.ok(leap.i === 2);
});

test('pitch detector is accurate across voice range, with harmonics', () => {
  for (const sr of [44100, 48000]) {
    for (let midi = 40; midi <= 84; midi += 1) {
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const buf = Float32Array.from({ length: 2048 }, (_, i) => {
        const p = (2 * Math.PI * hz * i) / sr;
        return 0.1 * Math.sin(p) + 0.12 * Math.sin(2 * p + 1) + 0.05 * Math.sin(3 * p);
      });
      const got = detectPitch(buf, sr);
      assert.ok(got !== null && Math.abs(got - midi) < 0.15, `midi ${midi} at ${sr}: ${got}`);
    }
  }
  assert.equal(detectPitch(new Float32Array(2048), 48000), null);
});
