import { SONGS } from './songs.js';
import { parseMusicXML, readScoreText } from './musicxml.js';
import { solfege, doOf, pcName } from './solfege.js';
import { Run } from './run.js';
import { Audio } from './audio.js';
import { View } from './view.js';

const $ = (id) => document.getElementById(id);
const audio = new Audio();
const view = new View($('canvas'));
const songs = [...SONGS];

let song = songs[0];
let track = song.tracks[0];
let names = [];
let run = null;
let playing = false;

// --- settings ----------------------------------------------------------------

const SAVED = ['labels', 'tol', 'octave', 'minor'];
$('tol').value = '0.5';
try {
  const saved = JSON.parse(localStorage.getItem('solball') ?? '{}');
  for (const id of SAVED) {
    if ([...$(id).options].some((o) => o.value === saved[id])) $(id).value = saved[id];
  }
} catch { /* storage blocked or damaged: defaults are fine */ }

function save() {
  try {
    localStorage.setItem('solball', JSON.stringify(Object.fromEntries(SAVED.map((id) => [id, $(id).value]))));
  } catch { /* not essential */ }
}

const options = () => ({
  bpm: +$('bpm').value,
  tol: +$('tol').value,
  anyOctave: $('octave').value === 'any',
  transpose: +$('transpose').value,
});
const doMinor = () => $('minor').value === 'do';

// --- choosing a song -----------------------------------------------------------

function fillSelect(select, labels, chosen) {
  select.replaceChildren(...labels.map((label, i) => new Option(label, i, false, i === chosen)));
}

function fillSongs() {
  const groups = new Map();
  songs.forEach((s, i) => {
    const name = s.group ?? 'Imported';
    if (!groups.has(name)) {
      const group = document.createElement('optgroup');
      group.label = name;
      groups.set(name, group);
    }
    groups.get(name).append(new Option(s.title, i));
  });
  $('song').replaceChildren(...groups.values());
  $('song').value = songs.indexOf(song);
}

function openSong(next) {
  song = next;
  fillSongs();
  fillSelect($('track'), song.tracks.map((t) => t.name), song.best);
  $('trackField').hidden = song.tracks.length < 2;
  $('bpm').value = Math.min(song.tempo ?? 72, 90);
  showBpm();
  openTrack(song.tracks[song.best]);
}

function openTrack(next) {
  track = next;
  $('minorField').hidden = !track.notes.some((n) => n.minor);
  $('transpose').value = '0';
  view.setSong(track);
  refreshNames();
  reset();
}

function refreshNames() {
  names = track.notes.map((n) => solfege(n, { doMinor: doMinor() }));
  const home = doOf(track.notes[0], { doMinor: doMinor() });
  const chosen = $('transpose').value || '0';
  $('transpose').replaceChildren(
    ...Array.from({ length: 12 }, (_, i) => 6 - i).map((s) => {
      const label = s === 0 ? `${home.name} (as written)` : `${pcName(home.pc + s)} (${s > 0 ? 'up' : 'down'} ${Math.abs(s)})`;
      return new Option(label, s);
    }),
  );
  $('transpose').value = chosen;
}

function reset() {
  playing = false;
  audio.closeMic();
  run = new Run(track.notes, options());
  const home = doOf(track.notes[0], { doMinor: doMinor() });
  $('cardTitle').textContent = song.title;
  $('cardText').textContent = `Do is ${home.name}. Sing each note to steer the ball through its hole. The song waits until you get it.`;
  $('cardStats').hidden = true;
  $('sing').textContent = 'Start singing';
  $('card').hidden = false;
  $('readout').textContent = '';
  updateButtons();
}

function updateButtons() {
  $('hearNote').disabled = !playing;
  $('restart').disabled = !playing;
}

async function importFile(file) {
  say('');
  try {
    const xml = await readScoreText(await file.arrayBuffer());
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.querySelector('parsererror')) throw new Error("This file isn't readable as MusicXML.");
    const score = parseMusicXML(doc);
    if (score.title === 'Imported song') score.title = file.name.replace(/\.[^.]+$/, '');
    songs.push(score);
    openSong(score);
  } catch (err) {
    say(`Couldn't open ${file.name}. ${err.message}`);
  }
}

const say = (text) => ($('message').textContent = text);

// --- playing ---------------------------------------------------------------------

async function start() {
  say('');
  const starting = run;
  try {
    await audio.openMic();
  } catch (err) {
    say(err.name === 'NotAllowedError'
      ? 'Solball needs your microphone. Allow it in the browser, then try again.'
      : `Couldn't open the microphone. ${err.message}`);
    return;
  }
  if (run !== starting) return audio.closeMic(); // song changed while asking
  run = new Run(track.notes, options());
  playing = true;
  view.center = null;
  $('card').hidden = true;
  updateButtons();
  document.activeElement?.blur();
  hearDo();
}

/** The do nearest below the note being sung. */
function hearDo() {
  const note = run.current ?? track.notes[0];
  const { pc } = doOf(note, { doMinor: doMinor() });
  const target = note.midi + run.transpose;
  const below = (((target - pc - run.transpose) % 12) + 12) % 12;
  audio.play(target - below);
}

function hearNote() {
  if (!run.current) return;
  run.stats[run.i].hinted = true;
  audio.play(run.target());
}

function finish() {
  playing = false;
  audio.closeMic();
  const clean = run.cleanCount();
  const total = track.notes.length;
  $('cardTitle').textContent = clean === total ? 'Every note, first try!' : 'You made it through!';
  $('cardText').textContent = `${clean} of ${total} notes went straight through without a hint.`;

  const bySyllable = new Map();
  run.stats.forEach((s, i) => {
    const entry = bySyllable.get(names[i].name) ?? { stall: 0, hints: 0 };
    entry.stall += s.stall;
    entry.hints += s.hinted;
    bySyllable.set(names[i].name, entry);
  });
  const tricky = [...bySyllable]
    .filter(([, e]) => e.stall > 1 || e.hints)
    .sort((a, b) => b[1].stall - a[1].stall)
    .slice(0, 3);
  $('cardStats').replaceChildren(...tricky.map(([name, e]) => {
    const li = document.createElement('li');
    const hints = e.hints ? `, ${e.hints} hint${e.hints > 1 ? 's' : ''}` : '';
    li.textContent = `Practice ${name}: ${e.stall.toFixed(1)} seconds searching${hints}`;
    return li;
  }));
  $('cardStats').hidden = !tricky.length || clean === total;
  $('sing').textContent = 'Sing it again';
  $('card').hidden = false;
  $('readout').textContent = '';
  updateButtons();
}

function readout() {
  if (run.pitch === null) return 'Listening…';
  if (!run.current) return '';
  const off = run.pitch - run.target();
  const letter = pcName(run.pitch);
  if (Math.abs(off) <= run.tol) return `${letter}, in the hole`;
  const amount = Math.abs(off) < 0.95 ? 'a little' : `${Math.round(Math.abs(off))} half step${Math.round(Math.abs(off)) > 1 ? 's' : ''}`;
  return `${letter}, ${amount} too ${off > 0 ? 'high' : 'low'}`;
}

let last = performance.now();
let lastReadout = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (playing) {
    run.update(dt, audio.read());
    if (now - lastReadout > 120) {
      $('readout').textContent = readout();
      lastReadout = now;
    }
    if (run.state === 'done') finish();
  }
  view.draw({ run, names, showAll: $('labels').value === 'show', doMinor: doMinor(), dt });
  requestAnimationFrame(frame);
}

// --- wiring -------------------------------------------------------------------------

$('song').onchange = (e) => openSong(songs[e.target.value]);
$('track').onchange = (e) => openTrack(song.tracks[e.target.value]);
$('importBtn').onclick = () => $('file').click();
$('file').onchange = (e) => {
  if (e.target.files[0]) importFile(e.target.files[0]);
  e.target.value = '';
};
$('sing').onclick = start;
$('hearDo').onclick = hearDo;
$('hearNote').onclick = hearNote;
$('restart').onclick = reset;

function showBpm() {
  $('bpmOut').textContent = `${$('bpm').value} bpm`;
}
$('bpm').oninput = () => {
  showBpm();
  run.bpm = +$('bpm').value;
};
for (const id of ['labels', 'tol', 'octave', 'transpose', 'minor']) {
  $(id).onchange = () => {
    save();
    if (id === 'minor') {
      refreshNames();
      if (!playing) reset();
    }
    Object.assign(run, options());
    if (id === 'octave' || id === 'transpose') run.octave = null;
  };
}

addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dropping');
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dropping');
});
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dropping');
  if (e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0]);
});

openSong(song);
requestAnimationFrame(frame);
