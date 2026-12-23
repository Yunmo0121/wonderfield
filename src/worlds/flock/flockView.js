// Draws a ZoneFlock: dark chevrons on a winter-evening sky, a camera that
// follows the flock, and (optionally) one bird's three zones as rings.
// It only reads the model; all maths stays in zoneModel.js.

import { fitCanvasToDisplay, prefersReducedMotion } from '../../utils/helpers.js';

const reduce = prefersReducedMotion();

const SKY = [[0, '#5a6b80'], [0.55, '#97a3b4'], [1, '#d8bcb6']];
const INK = 'rgba(24, 28, 34, 0.78)';

export class FlockView {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas
   * @param {import('./zoneModel.js').ZoneFlock} o.flock
   * @param {()=>number} o.speed      simulated seconds per real second, read every frame
   * @param {(t:number)=>void} [o.onStep]  called after every model step
   * @param {()=>boolean} [o.showZones]
   * @param {()=>({x:number,y:number}|null)} [o.pointer]  the falcon, in CSS pixels on the canvas
   * @param {(i:number)=>string|null} [o.colour]  a bird's colour, or null for ink
   * @param {number} [o.minSpan]  the camera never zooms in closer than this (body lengths)
   * @param {number} [o.birdScale]
   */
  constructor({ canvas, flock, speed, onStep, showZones = () => true, pointer = null, colour = null, minSpan = 46, spanFactor = 4.2, birdScale = 1, focus = () => ({ x: 0.5, y: 0.5 }) }) {
    this.focus = focus;
    this.pointer = pointer;
    this.colour = colour;
    this.minSpan = minSpan;
    this.spanFactor = spanFactor;
    this.birdScale = birdScale;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.flock = flock;
    this.speed = speed;
    this.onStep = onStep;
    this.showZones = showZones;
    this.acc = 0;
    this.last = null;
    this.cam = null;
    this.running = true;
    this._snap();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  /** Forget the camera, e.g. after the flock was scattered. */
  recentre() { this.cam = null; this._snap(); }

  _snap() {
    this.px = Float64Array.from(this.flock.x);
    this.py = Float64Array.from(this.flock.y);
  }

  _loop(ts) {
    const dt = this.last === null ? 0 : Math.min(0.1, (ts - this.last) / 1000);
    this.last = ts;
    if (this.running) {
      this.acc += dt * this.speed();
      const step = this.flock.p.dt;
      let k = 0;
      while (this.acc >= step && k < 40) {
        if (this.pointer) {
          const pt = this.pointer();
          this.flock.p.predator = pt && this.cam ? this.toWorld(pt.x, pt.y) : null;
        }
        this._snap();
        this.flock.step();
        this.onStep?.(this.flock.time);
        this.acc -= step;
        k++;
      }
      if (k === 40) this.acc = 0;
    }
    this._draw(Math.min(1, this.acc / this.flock.p.dt));
    requestAnimationFrame(this._loop);
  }

  /** CSS pixels on the canvas → world coordinates, through the current camera. */
  toWorld(px, py) {
    const dpr = this.canvas.width / Math.max(1, this.canvas.getBoundingClientRect().width);
    const { width: W, height: H } = this.canvas;
    const fc = this.focus();
    return { x: this.cam.x + (px * dpr - W * fc.x) / this.cam.z, y: this.cam.y - (py * dpr - H * fc.y) / this.cam.z };
  }

  flockTime() { return reduce ? 0 : this.flock.time; }

  _draw(alpha) {
    const dpr = fitCanvasToDisplay(this.canvas);
    const { width: W, height: H } = this.canvas;
    const g = this.ctx;
    const f = this.flock;
    const n = f.x.length;

    // sky
    const grad = g.createLinearGradient(0, 0, 0, H);
    for (const [o, c] of SKY) grad.addColorStop(o, c);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // camera: follow the flock's centre and zoom to its spread, smoothly
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += f.x[i]; cy += f.y[i]; }
    cx /= n; cy /= n;
    let s2 = 0;
    for (let i = 0; i < n; i++) s2 += (f.x[i] - cx) ** 2 + (f.y[i] - cy) ** 2;
    const span = Math.max(this.minSpan, this.spanFactor * Math.sqrt(s2 / n));
    const target = { x: cx, y: cy, z: Math.min(W, H) / span };
    if (!this.cam) this.cam = target;
    const k = 0.06;
    this.cam = { x: this.cam.x + (target.x - this.cam.x) * k, y: this.cam.y + (target.y - this.cam.y) * k, z: this.cam.z + (target.z - this.cam.z) * k * 0.5 };
    const z = this.cam.z;
    const fc = this.focus();
    const X = (x) => W * fc.x + (x - this.cam.x) * z;
    const Y = (y) => H * fc.y - (y - this.cam.y) * z;

    // one bird's zones
    const lx = (i) => this.px[i] + (f.x[i] - this.px[i]) * alpha;
    const ly = (i) => this.py[i] + (f.y[i] - this.py[i]) * alpha;
    if (this.showZones()) {
      const { rr, dOri, dAtt } = f.p;
      const bx = X(lx(0)), by = Y(ly(0));
      g.lineWidth = 1.2 * dpr;
      const rings = [[rr, 'rgba(120, 30, 30, 0.55)'], [rr + dOri, 'rgba(20, 24, 28, 0.45)'], [rr + dOri + dAtt, 'rgba(20, 24, 28, 0.25)']];
      for (const [r, c] of rings) {
        g.strokeStyle = c;
        g.setLineDash([4 * dpr, 4 * dpr]);
        g.beginPath(); g.arc(bx, by, r * z, 0, Math.PI * 2); g.stroke();
      }
      g.setLineDash([]);
    }

    // birds: a thin pair of wings, a "v" opening backwards along the heading,
    // drawn as strokes so a dense flock reads as texture, not as dots
    const size = Math.max(3 * dpr, Math.min(8 * dpr, 0.8 * z)) * this.birdScale;
    g.lineWidth = Math.max(1, 1.25 * dpr * this.birdScale);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      const x = X(lx(i)), y = Y(ly(i));
      const hx = f.vx[i], hy = -f.vy[i];
      const sx = -hy, sy = hx;
      // wings flex a little with each bird's own beat, so the flock shimmers
      const flap = 0.55 + 0.25 * Math.sin(this.flockTime() * 9 + i * 1.7);
      g.strokeStyle = (i === 0 && this.showZones() ? '#7a1e1e' : this.colour?.(i)) ?? INK;
      // two soft arcs meeting at the body, like a gull drawn with one stroke
      const tipX = x - hx * size * 0.2, tipY = y - hy * size * 0.2;
      g.beginPath();
      for (const side of [1, -1]) {
        const ex = x - hx * size * 0.45 + side * sx * size * (0.75 + 0.2 * flap);
        const ey = y - hy * size * 0.45 + side * sy * size * (0.75 + 0.2 * flap);
        const cx = x + hx * size * 0.35 + side * sx * size * 0.45;
        const cy = y + hy * size * 0.35 + side * sy * size * 0.45;
        g.moveTo(tipX, tipY);
        g.quadraticCurveTo(cx, cy, ex, ey);
      }
      g.stroke();
    }

    // the falcon: a larger, sharper shape at the pointer, facing the flock
    const pt = this.pointer?.();
    if (pt) {
      const x = pt.x * dpr, y = pt.y * dpr;
      const a = Math.atan2(H / 2 - y, W / 2 - x);
      const hx = Math.cos(a), hy = Math.sin(a), sx = -hy, sy = hx, L = 15 * dpr;
      g.fillStyle = '#6b2a17';
      g.beginPath();
      g.moveTo(x + hx * L, y + hy * L);
      g.lineTo(x - hx * L * 0.3 + sx * L * 1.1, y - hy * L * 0.3 + sy * L * 1.1);
      g.lineTo(x - hx * L * 0.15, y - hy * L * 0.15);
      g.lineTo(x - hx * L * 0.3 - sx * L * 1.1, y - hy * L * 0.3 - sy * L * 1.1);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(107, 42, 23, 0.35)';
      g.setLineDash([3 * dpr, 4 * dpr]);
      g.beginPath(); g.arc(x, y, this.flock.p.fear * z, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    }
  }
}
