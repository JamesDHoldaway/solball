// Draws the scrolling staff, the walls and the ball.

import { accidental, keyAlter, doOf, MAJOR_OFFSETS, MAJOR_NAMES } from './solfege.js';
import { gapOf } from './run.js';

const INK = '#1b2440';
const SOFT = '#56607d';
const BALL_R = 11;
const STAFF_H = 168;
const FONT = 'ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif';

// Boomwhacker-style colors by scale degree, with readable label colors.
const COLORS = ['#d8343b', '#f08a24', '#f4cf35', '#8cc63f', '#17795b', '#6448ad', '#cf3f8f'];
const LABELS = ['#fff', INK, INK, INK, '#fff', '#fff', '#fff'];
const HIDDEN = '#a9b2c8';

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.center = null;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    Object.assign(this, { w, h });
  }

  setSong(track) {
    const { notes } = track;
    const shortest = Math.min(...notes.map((n) => n.dur));
    this.ppb = Math.min(190, Math.max(110, 38 / shortest));
    const midis = notes.map((n) => n.midi);
    this.low = Math.min(...midis);
    this.high = Math.max(...midis);
    const avg = midis.reduce((a, b) => a + b, 0) / midis.length;
    this.bass = avg < 57;
    this.accidentals = writtenAccidentals(track);
    this.track = track;
    this.center = null;
  }

  draw({ run, names, showAll, doMinor, dt }) {
    const { g, w, h } = this;
    g.clearRect(0, 0, w, h);
    this.ballX = Math.max(96, w * 0.27);
    const x = (beat) => this.ballX + BALL_R + (beat - run.t) * this.ppb;

    // Vertical camera: fit everything when possible, otherwise follow the tune.
    const laneTop = STAFF_H;
    const laneH = h - laneTop;
    const whole = this.high - this.low + 7;
    const span = Math.min(whole, 16);
    const pps = laneH / span;
    const shift = run.transpose;
    let want = (this.high + this.low) / 2 + shift;
    if (whole > 16) {
      const near = run.notes.slice(run.i, run.i + 3).map((n) => n.midi + shift);
      if (near.length) want = (Math.max(...near) + Math.min(...near)) / 2;
      else want = this.center ?? want;
    }
    this.center = this.center === null ? want : this.center + (want - this.center) * (1 - Math.exp(-dt * 4));
    const y = (midi) => laneTop + laneH / 2 - (midi - this.center) * pps;

    g.save();
    g.beginPath();
    g.rect(0, laneTop, w, laneH);
    g.clip();
    g.fillStyle = '#e3e9f5';
    g.fillRect(0, laneTop, w, laneH);
    this.#ladder(run, showAll, doMinor, y, laneTop, h);

    const half = run.tol * pps + BALL_R;
    run.notes.forEach((n, i) => {
      const left = x(n.start);
      const right = x(n.start + n.dur - gapOf(n));
      if (right < -20 || left > w + 20) return;
      const { name, degree } = names[i];
      const revealed = showAll || run.stats[i].done;
      const cy = y(n.midi + shift);
      g.fillStyle = revealed ? COLORS[degree] : HIDDEN;
      g.beginPath();
      g.roundRect(left, laneTop - 20, right - left, cy - half - laneTop + 20, 7);
      g.roundRect(left, cy + half, right - left, h - cy - half + 20, 7);
      g.fill();
      if (revealed) {
        g.fillStyle = LABELS[degree];
        g.font = `800 ${Math.min(22, (right - left) * 0.5)}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.fillText(name, (left + right) / 2, cy - half - 9);
      }
    });
    this.#ball(run, y, pps, laneTop, h);
    g.restore();

    this.#staff(run, names, showAll, x);
  }

  #ladder(run, showAll, doMinor, y, top, bottom) {
    const { g, w } = this;
    const key = run.current ?? run.notes.at(-1);
    const doPc = doOf(key, { doMinor }).pc + run.transpose;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `700 14px ${FONT}`;
    for (let octave = 0; octave < 10; octave++) {
      MAJOR_OFFSETS.forEach((offset, degree) => {
        const yy = y(12 * octave + doPc + offset);
        if (yy < top || yy > bottom) return;
        g.fillStyle = degree === 0 ? '#9aa6c2' : '#cdd5e6';
        g.fillRect(0, yy - 0.75, w, 1.5);
        if (showAll || degree === 0) {
          g.fillStyle = SOFT;
          g.fillText(MAJOR_NAMES[degree], 10, yy - 9);
        }
      });
    }
  }

  #ball(run, y, pps, top, bottom) {
    const { g } = this;
    const note = run.current;
    let midi = run.ball;
    if (note && run.t > note.start + 1e-6) {
      const target = run.target();
      midi = Math.max(target - run.tol, Math.min(target + run.tol, midi));
    }
    const yy = Math.max(top + BALL_R, Math.min(bottom - BALL_R, y(midi)));
    const stuck = run.state === 'blocked' && run.pitch !== null;
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(this.ballX, yy, stuck ? BALL_R - 2 : BALL_R, stuck ? BALL_R + 2 : BALL_R, 0, 0, 7);
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = '#fff';
    g.stroke();

    if (stuck && note && Math.abs(run.pitch - run.target()) > run.tol) {
      const up = run.pitch < run.target();
      const dir = up ? -1 : 1;
      const ax = this.ballX - 30;
      g.strokeStyle = INK;
      g.lineWidth = 3.5;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(ax, yy - dir * 10);
      g.lineTo(ax, yy + dir * 10);
      g.moveTo(ax - 6, yy + dir * 4);
      g.lineTo(ax, yy + dir * 10);
      g.lineTo(ax + 6, yy + dir * 4);
      g.stroke();
    }
  }

  #staff(run, names, showAll, x) {
    const { g, w } = this;
    const gap = 10;
    const bottomLine = 102;
    const base = this.bass ? 18 : 30; // G2 or E4 in diatonic steps
    const posY = (n) => bottomLine - ((n.octave * 7 + n.step - base) * gap) / 2;

    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, STAFF_H);
    g.strokeStyle = SOFT;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      g.moveTo(0, bottomLine - i * gap + 0.5);
      g.lineTo(w, bottomLine - i * gap + 0.5);
    }
    for (const b of this.track.barlines) {
      const bx = Math.round(x(b) - 9) + 0.5;
      if (bx < 0 || bx > w) continue;
      g.moveTo(bx, bottomLine - 4 * gap);
      g.lineTo(bx, bottomLine);
    }
    g.stroke();

    run.notes.forEach((n, i) => {
      if (x(n.start + n.dur) < -40 || x(n.start) > w + 40) return;
      const ny = posY(n);
      const now = i === run.i;
      const color = now ? INK : run.stats[i].done ? '#8d97b0' : INK;
      n.segs.forEach((seg, s) => {
        const nx = x(seg.start) + 9;
        this.#note(nx, ny, seg, { gap, bottomLine, color });
        if (s === 0 && this.accidentals[i] !== null) {
          g.font = `22px "Apple Symbols", "Segoe UI Symbol", "Noto Music", serif`;
          g.textAlign = 'right';
          g.textBaseline = 'middle';
          g.fillText(this.accidentals[i], nx - 8, ny);
        }
        if (s > 0) {
          const from = x(n.segs[s - 1].start) + 9;
          g.beginPath();
          g.moveTo(from + 4, ny + 8);
          g.quadraticCurveTo((from + nx) / 2, ny + 18, nx - 4, ny + 8);
          g.lineWidth = 1.6;
          g.stroke();
        }
      });
      const nx = x(n.start) + 9;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      if (showAll || run.stats[i].done) {
        g.fillStyle = color;
        g.font = `${now ? 800 : 650} 15px ${FONT}`;
        g.fillText(names[i].name, nx, 144);
      }
      if (n.lyric) {
        g.fillStyle = SOFT;
        g.font = `13px ${FONT}`;
        g.fillText(n.lyric, nx, 161);
      }
    });

    this.#clef(run, gap, bottomLine);
    g.fillStyle = INK;
    g.fillRect(0, STAFF_H - 2, w, 2);
  }

  #note(nx, ny, seg, { gap, bottomLine, color }) {
    const { g } = this;
    const { level, dots } = noteShape(seg);
    g.fillStyle = g.strokeStyle = color;
    g.lineWidth = 1.2;
    g.beginPath();
    for (let ly = bottomLine + gap; ly <= ny + 1; ly += gap) {
      g.moveTo(nx - 10, ly + 0.5);
      g.lineTo(nx + 10, ly + 0.5);
    }
    for (let ly = bottomLine - 5 * gap; ly >= ny - 1; ly -= gap) {
      g.moveTo(nx - 10, ly + 0.5);
      g.lineTo(nx + 10, ly + 0.5);
    }
    g.stroke();

    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(nx, ny, level <= 1 ? 5.4 : 6.4, level <= 1 ? 3.7 : 4.8, -0.35, 0, 7);
    level <= 1 ? g.stroke() : g.fill();
    for (let d = 0; d < dots; d++) {
      const lineNudge = Math.round((bottomLine - ny) / (gap / 2)) % 2 === 0 ? -3 : 0;
      g.beginPath();
      g.arc(nx + 12 + d * 5, ny + lineNudge, 2, 0, 7);
      g.fill();
    }
    if (level === 0) return;

    const up = ny > bottomLine - 2 * gap;
    const sx = nx + (up ? 5.6 : -5.6);
    const dir = up ? -1 : 1;
    const tip = ny + dir * 33;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(sx, ny + dir * 2);
    g.lineTo(sx, tip);
    for (let f = 0; f < level - 2; f++) {
      const fy = tip - dir * f * 8;
      g.moveTo(sx, fy);
      g.quadraticCurveTo(sx + 2, fy - dir * 8, sx + 9, fy - dir * 14);
    }
    g.stroke();
  }

  #clef(run, gap, bottomLine) {
    const { g, bass } = this;
    const { fifths } = run.current ?? run.notes.at(-1);
    const count = Math.min(7, Math.abs(fifths));
    const width = 44 + count * 9 + 8;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, width, STAFF_H);
    g.strokeStyle = SOFT;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      g.moveTo(0, bottomLine - i * gap + 0.5);
      g.lineTo(width, bottomLine - i * gap + 0.5);
    }
    g.stroke();

    // Fonts disagree about clef size, so measure the glyph and fit it to the staff.
    const glyph = bass ? '\u{1D122}' : '\u{1D11E}';
    const face = '"Apple Symbols", "Segoe UI Symbol", "Noto Music", "Bravura Text", serif';
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `100px ${face}`;
    const m = g.measureText(glyph);
    const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const [top, height] = bass ? [bottomLine - 4 * gap, 3.2 * gap] : [bottomLine - 5.4 * gap, 7.2 * gap];
    const size = (100 * height) / tall;
    g.font = `${size}px ${face}`;
    g.fillText(glyph, 10, top + (m.actualBoundingBoxAscent * size) / 100);

    const spots = fifths > 0 ? [8, 5, 9, 6, 3, 7, 4] : [4, 7, 3, 6, 2, 5, 1];
    g.font = `22px ${face}`;
    g.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const spot = spots[i] - (bass ? 2 : 0);
      g.fillText(accidental(Math.sign(fifths)), 43 + i * 9, bottomLine - (spot * gap) / 2);
    }
  }
}

const TYPES = { whole: 0, breve: 0, half: 1, quarter: 2, eighth: 3, '16th': 4, '32nd': 5, '64th': 6 };

/** level: 0 whole, 1 half, 2 quarter, 3 eighth... */
function noteShape({ dur, type, dots }) {
  if (type in TYPES) return { level: TYPES[type], dots };
  for (let level = 0; level < 7; level++) {
    const plain = 4 / 2 ** level;
    if (Math.abs(dur - plain) < 0.01) return { level, dots: 0 };
    if (Math.abs(dur - plain * 1.5) < 0.01) return { level, dots: 1 };
  }
  return { level: Math.max(0, Math.min(6, Math.round(2 - Math.log2(dur)))), dots: 0 };
}

/** The accidental to print before each note, or null when the key or measure covers it. */
function writtenAccidentals({ notes, barlines }) {
  let bar = -1;
  let seen = {};
  return notes.map((n) => {
    const b = barlines.findLastIndex((at) => at <= n.start + 1e-6);
    if (b !== bar) {
      bar = b;
      seen = {};
    }
    const spot = n.octave * 7 + n.step;
    const inForce = seen[spot] ?? keyAlter(n.step, n.fifths);
    seen[spot] = n.alter;
    return n.alter === inForce ? null : accidental(n.alter) || '♮';
  });
}
