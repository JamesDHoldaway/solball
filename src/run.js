// One attempt at a song. Pure logic: no canvas, no audio.
// The song only moves forward while the singer is inside the current hole.

const CLEAN_STALL = 0.75; // seconds of being stuck still counted as a clean pass
const RELOCK_AFTER = 2.5; // seconds of the right note in another octave before we follow

/** The bit of open air at the end of each note, in beats. */
export const gapOf = (note) => Math.min(0.12, note.dur * 0.25);

export class Run {
  constructor(notes, { bpm = 72, tol = 0.5, anyOctave = true, transpose = 0 } = {}) {
    Object.assign(this, { notes, bpm, tol, anyOctave, transpose });
    this.t = notes[0].start - 3;
    this.i = 0;
    this.state = 'free'; // free | in | blocked | done
    this.pitch = null; // sung pitch after octave matching
    this.octave = null; // locked octave shift in semitones
    this.ball = this.target(0);
    this.relock = 0;
    this.silent = 0;
    this.stats = notes.map(() => ({ stall: 0, done: false, hinted: false }));
  }

  target(i = this.i) {
    return this.notes[Math.min(i, this.notes.length - 1)].midi + this.transpose;
  }

  get current() {
    return this.notes[this.i] ?? null;
  }

  cleanCount() {
    return this.stats.filter((s) => s.done && !s.hinted && s.stall < CLEAN_STALL).length;
  }

  #match(sung, dt) {
    if (!this.anyOctave) return sung;
    const target = this.target();
    const nearest = 12 * Math.round((target - sung) / 12);
    if (this.octave === null) return sung + nearest;
    const rightNote = Math.abs(sung + nearest - target) <= this.tol;
    this.relock = rightNote && nearest !== this.octave ? this.relock + dt : 0;
    if (this.relock > RELOCK_AFTER) {
      this.octave = nearest;
      this.relock = 0;
    }
    return sung + this.octave;
  }

  /** sung: fractional MIDI note, or null for silence. */
  update(dt, sung) {
    if (this.state === 'done') return;
    const target = this.target();

    if (sung == null) {
      this.pitch = null;
      this.silent += dt;
      if (this.silent > 0.2) this.ball = Math.max(target - 6, this.ball - 7 * dt);
    } else {
      this.silent = 0;
      this.pitch = this.#match(sung, dt);
      this.ball += (this.pitch - this.ball) * (1 - Math.exp(-dt * 20));
    }

    const step = (dt * this.bpm) / 60;
    const note = this.current;

    if (!note) {
      this.t += step;
      const last = this.notes.at(-1);
      this.state = this.t > last.start + last.dur + 1 ? 'done' : 'free';
      return;
    }

    if (this.t < note.start) {
      // Hurry through long rests so nobody sits through a piano intro.
      const speed = this.i > 0 && note.start - this.t > 3 ? 4 : 1;
      this.t = Math.min(note.start, this.t + step * speed);
      this.state = 'free';
      return;
    }

    const slack = this.state === 'in' ? 0.12 : 0;
    const inside = this.pitch !== null && Math.abs(this.pitch - target) <= this.tol + slack;
    if (!inside) {
      this.stats[this.i].stall += dt;
      this.state = 'blocked';
      return;
    }
    if (this.anyOctave && this.octave === null) this.octave = Math.round((this.pitch - sung) / 12) * 12;
    this.state = 'in';
    const end = note.start + note.dur - gapOf(note);
    this.t = Math.min(end, this.t + step);
    if (this.t >= end - 1e-9) {
      this.stats[this.i].done = true;
      this.i++;
      this.state = 'free';
      this.relock = 0;
    }
  }
}
