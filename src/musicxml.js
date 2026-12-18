// MusicXML (.musicxml / .xml / .mxl) -> songs the game can play.
// Uses only basic DOM calls so it runs on the browser's parser and on xmldom in tests.

import { STEPS, toMidi } from './solfege.js';

const kids = (el, name) =>
  Array.from(el?.childNodes ?? []).filter((n) => n.nodeType === 1 && (!name || n.nodeName === name));
const kid = (el, name) => kids(el, name)[0];
const text = (el, ...path) => {
  for (const p of path) el = kid(el, p);
  return el?.textContent.trim() ?? '';
};
const num = (s, fallback = 0) => (s !== '' && Number.isFinite(+s) ? +s : fallback);

export function parseMusicXML(doc) {
  const root = doc.documentElement;
  if (root?.nodeName === 'score-timewise') {
    throw new Error('This file uses the rare "timewise" layout. Re-export it from your notation app.');
  }
  if (root?.nodeName !== 'score-partwise') throw new Error("This doesn't look like a MusicXML score.");

  const partNames = {};
  for (const p of kids(kid(root, 'part-list'), 'score-part')) {
    partNames[p.getAttribute('id')] = text(p, 'part-name') || 'Part';
  }

  let tempo = null;
  const tracks = [];

  for (const part of kids(root, 'part')) {
    const voices = new Map();
    const barlines = [0];
    let measureStart = 0;
    let divisions = 1;
    let fifths = 0;
    let minor = false;
    let beats = 4;
    let beatType = 4;

    for (const measure of kids(part, 'measure')) {
      let pos = measureStart;
      let furthest = measureStart;
      let lastStart = measureStart;

      for (const el of kids(measure)) {
        if (el.nodeName === 'attributes') {
          divisions = num(text(el, 'divisions'), divisions) || 1;
          const key = kid(el, 'key');
          if (key) {
            fifths = num(text(key, 'fifths'), 0);
            minor = text(key, 'mode') === 'minor';
          }
          const time = kid(el, 'time');
          if (time) {
            beats = num(text(time, 'beats'), beats);
            beatType = num(text(time, 'beat-type'), beatType);
          }
        } else if (el.nodeName === 'backup') {
          pos -= num(text(el, 'duration')) / divisions;
        } else if (el.nodeName === 'forward') {
          pos += num(text(el, 'duration')) / divisions;
        } else if (el.nodeName === 'sound' || el.nodeName === 'direction') {
          const sound = el.nodeName === 'sound' ? el : kid(el, 'sound');
          tempo ??= num(sound?.getAttribute('tempo') ?? '', 0) || null;
        } else if (el.nodeName === 'note') {
          if (kid(el, 'grace') || kid(el, 'cue')) continue;
          const dur = num(text(el, 'duration')) / divisions;
          const isChord = !!kid(el, 'chord');
          const start = isChord ? lastStart : pos;
          if (!isChord) {
            lastStart = pos;
            pos += dur;
          }
          const pitch = kid(el, 'pitch');
          if (pitch && dur > 0) {
            const step = STEPS.indexOf(text(pitch, 'step'));
            const alter = Math.round(num(text(pitch, 'alter')));
            const octave = num(text(pitch, 'octave'), 4);
            const key = `${text(el, 'staff') || 1}/${text(el, 'voice') || 1}`;
            if (!voices.has(key)) voices.set(key, []);
            voices.get(key).push({
              step, alter, octave, start, dur, fifths, minor,
              midi: toMidi(step, alter, octave),
              lyric: text(kid(el, 'lyric'), 'text'),
              tieStop: kids(el, 'tie').some((t) => t.getAttribute('type') === 'stop'),
              segs: [{ start, dur, type: text(el, 'type'), dots: kids(el, 'dot').length }],
            });
          }
        }
        furthest = Math.max(furthest, pos);
      }
      measureStart = furthest;
      barlines.push(measureStart);
    }

    const name = partNames[part.getAttribute('id')] ?? 'Part';
    for (const [key, raw] of voices) {
      const notes = melodyLine(raw);
      const suffix = voices.size > 1 ? `, staff ${key.split('/')[0]} voice ${key.split('/')[1]}` : '';
      tracks.push({ name: name + suffix, notes, barlines, beats, beatType });
    }
  }

  if (!tracks.length) throw new Error('No pitched notes found in this score.');

  const title =
    text(root, 'work', 'work-title') || text(root, 'movement-title') || 'Imported song';
  return { title, tempo, tracks, best: bestTrack(tracks) };
}

/** Keep the top note of each chord, make the line monophonic, and join ties. */
export function melodyLine(raw) {
  const tops = new Map();
  for (const n of raw) {
    const at = Math.round(n.start * 960);
    if (!tops.has(at) || tops.get(at).midi < n.midi) tops.set(at, n);
  }
  const out = [];
  for (const n of [...tops.values()].sort((a, b) => a.start - b.start)) {
    const prev = out.at(-1);
    if (prev && prev.start + prev.dur > n.start + 1e-6) prev.dur = n.start - prev.start;
    const touches = prev && Math.abs(prev.start + prev.dur - n.start) < 1e-3;
    if (n.tieStop && touches && prev.midi === n.midi) {
      prev.dur += n.dur;
      prev.segs.push(...n.segs);
    } else {
      out.push(n);
    }
  }
  return out;
}

function bestTrack(tracks) {
  const score = (t) =>
    (t.notes.some((n) => n.lyric) ? 100 : 0) +
    (/voc|voice|sing|melod|sopran|lead/i.test(t.name) ? 50 : 0);
  let best = 0;
  tracks.forEach((t, i) => {
    if (score(t) > score(tracks[best])) best = i;
  });
  return best;
}

// --- files -----------------------------------------------------------------

/** Returns the MusicXML text from a plain or compressed (.mxl) file. */
export async function readScoreText(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = await unzip(bytes);
    const container = files['META-INF/container.xml'];
    const path = container && decode(await container()).match(/full-path\s*=\s*["']([^"']+)["']/)?.[1];
    const fallback = Object.keys(files).find((f) => /\.(musicxml|xml)$/i.test(f) && !f.startsWith('META-INF'));
    const entry = files[path] ?? files[fallback];
    if (!entry) throw new Error('No score found inside this file. If it is a MuseScore file, export it as MusicXML.');
    return decode(await entry());
  }
  if (bytes[0] === 0x25 && bytes[1] === 0x50) {
    throw new Error("PDFs can't be read directly yet. Convert it to MusicXML first (see “Getting sheet music in”).");
  }
  return decode(bytes);
}

function decode(bytes) {
  const enc =
    bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(bytes);
}

/** Minimal zip reader: file name -> function returning its bytes. */
async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This compressed score is damaged.');
  const files = {};
  let p = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const skip = view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decode(bytes.subarray(p + 46, p + 46 + nameLen));
    files[name] = async () => {
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(from, from + size);
      if (method === 0) return data;
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    };
    p += 46 + nameLen + skip;
  }
  return files;
}
