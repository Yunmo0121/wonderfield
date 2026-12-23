// Draws a School3D underwater: light falling from the surface, drifting
// particles, a dark sea floor, and the shoal as slim fish seen from the side.
//
// The look rests on one real effect. A fish's flank is a mirror: when a fish
// swims across your view its side catches the light and flashes silver; when
// it swims towards or away from you, you see its dark back and head, end on.
// So each fish's brightness and length come from how much of its heading lies
// across the screen. When a shoal turns, that wave of silver and shadow runs
// through it. Only reads the model.

import { fitCanvasToDisplay, prefersReducedMotion } from '../../utils/helpers.js';

const reduce = prefersReducedMotion();
const WATER = [[0, '#3f8fa6'], [0.18, '#24708a'], [0.55, '#0f4258'], [1, '#04131c']];
const DARK = [24, 46, 58];      // a fish seen end-on: back and head
const SILVER = [226, 238, 242]; // a fish seen side-on: the flank catching light

export class ShoalView {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas
   * @param {import('./school3d.js').School3D} o.school
   * @param {()=>number} o.speed
   * @param {()=>void} [o.onStep]
   * @param {()=>({x:number,y:number}|null)} [o.pointer]  the predator, CSS px on the canvas
   * @param {(i:number)=>string|null} [o.colour]  overrides a fish's colour (the ripple)
   * @param {()=>{x:number,y:number}} [o.focus]
   */
  constructor({ canvas, school, speed, onStep, pointer = null, colour = null, focus = () => ({ x: 0.5, y: 0.45 }) }) {
    Object.assign(this, { canvas, school, speed, onStep, pointer, colour, focus });
    this.ctx = canvas.getContext('2d');
    this.acc = 0;
    this.last = null;
    this.t = 0;
    // marine snow: fixed seeds, drifting slowly
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.snow = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.1, v: 0.004 + rnd() * 0.01, a: 0.15 + rnd() * 0.35 }));
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _cam() {
    const { width: W, height: H } = this.canvas;
    const fc = this.focus();
    const D = 110;
    return { W, H, D, f: Math.min(W * 0.5, H * 0.9) * D / 30, ox: W * fc.x, oy: H * fc.y };
  }

  // the camera drifts after the shoal's centre, like a diver following it
  _follow() {
    const f = this.school, n = f.x.length;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += f.x[i]; cy += f.y[i]; }
    cx /= n; cy /= n;
    if (!this.look) this.look = { x: cx, y: cy };
    const k = reduce ? 1 : 0.03;
    this.look.x += (cx - this.look.x) * k;
    this.look.y += (cy - this.look.y) * k;
  }

  project(x, y, z, c) {
    const s = c.f / (c.D - z);
    const L = this.look ?? { x: 0, y: 0 };
    return { sx: c.ox + (x - L.x) * s, sy: c.oy - (y - L.y) * s, s: c.D / (c.D - z) };
  }

  /** CSS pixels → the plane through the shoal's centre. */
  toWorld(px, py) {
    const c = this._cam();
    const dpr = this.canvas.width / Math.max(1, this.canvas.getBoundingClientRect().width);
    const f = this.school;
    let mz = 0;
    for (let i = 0; i < f.z.length; i++) mz += f.z[i];
    mz /= f.z.length;
    const s = c.f / (c.D - mz);
    const L = this.look ?? { x: 0, y: 0 };
    return { x: L.x + (px * dpr - c.ox) / s, y: L.y - (py * dpr - c.oy) / s, z: mz };
  }

  _loop(ts) {
    const dt = this.last === null ? 0 : Math.min(0.1, (ts - this.last) / 1000);
    this.last = ts;
    this.t += reduce ? 0 : dt;
    this.acc += dt * this.speed();
    const step = this.school.p.dt;
    let k = 0;
    while (this.acc >= step && k < 6) {
      const pt = this.pointer?.();
      this.school.predator = pt ? this.toWorld(pt.x, pt.y) : null;
      this.school.step();
      this.onStep?.();
      this.acc -= step;
      k++;
    }
    if (k === 6) this.acc = 0;
    this._draw();
    requestAnimationFrame(this._loop);
  }

  _water(g, W, H) {
    if (!this.waterCache || this.waterCache.width !== W || this.waterCache.height !== H) {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const w = cv.getContext('2d');
      const grad = w.createLinearGradient(0, 0, 0, H);
      for (const [o, c] of WATER) grad.addColorStop(o, c);
      w.fillStyle = grad;
      w.fillRect(0, 0, W, H);
      // the sea floor: a soft dark band with a few rocks, far away and blurred by water
      w.fillStyle = 'rgba(2, 10, 16, 0.55)';
      w.beginPath();
      w.moveTo(0, H);
      for (let x = 0; x <= W; x += W / 60) {
        const t = x / W;
        w.lineTo(x, H * (0.9 - 0.035 * Math.sin(t * 7.1) - 0.025 * Math.sin(t * 17.3 + 2) - 0.05 * Math.exp(-((t - 0.18) ** 2) / 0.002)));
      }
      w.lineTo(W, H);
      w.closePath();
      w.fill();
      this.waterCache = cv;
    }
    g.drawImage(this.waterCache, 0, 0);
  }

  _rays(g, W, H) {
    // shafts of light from the surface, swaying slowly
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 6; k++) {
      const sway = Math.sin(this.t * 0.25 + k * 1.7) * 0.03;
      const x0 = W * (0.12 + k * 0.17 + sway);
      const spread = W * (0.05 + 0.02 * Math.sin(k * 2.3));
      const grad = g.createLinearGradient(0, 0, 0, H * 0.85);
      const a = 0.05 + 0.025 * Math.sin(this.t * 0.6 + k);
      grad.addColorStop(0, `rgba(190, 235, 240, ${a})`);
      grad.addColorStop(1, 'rgba(190, 235, 240, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x0 - spread * 0.3, 0);
      g.lineTo(x0 + spread * 0.3, 0);
      g.lineTo(x0 + spread * 1.6 + W * 0.12, H * 0.85);
      g.lineTo(x0 - spread * 0.6 + W * 0.12, H * 0.85);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  _snow(g, W, H, dpr) {
    g.fillStyle = 'rgba(210, 235, 240, 1)';
    for (const p of this.snow) {
      const y = ((p.y + this.t * p.v) % 1) * H;
      const x = (p.x + 0.01 * Math.sin(this.t * 0.4 + p.y * 20)) * W;
      g.globalAlpha = p.a;
      g.beginPath(); g.arc(x, y, p.r * dpr, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }

  _draw() {
    const dpr = fitCanvasToDisplay(this.canvas);
    this._follow();
    const c = this._cam();
    const { W, H } = c;
    const g = this.ctx;
    this._water(g, W, H);
    this._rays(g, W, H);
    this._snow(g, W, H, dpr);

    const f = this.school;
    const n = f.x.length;
    // far fish first, so near ones are drawn over them
    if (!this.order || this.order.length !== n) this.order = Uint32Array.from({ length: n }, (_, i) => i);
    this.order.sort((a, b) => f.z[a] - f.z[b]);
    g.lineCap = 'round';
    for (const i of this.order) {
      const v = Math.hypot(f.vx[i], f.vy[i], f.vz[i]) || 1;
      const ux = f.vx[i] / v, uy = f.vy[i] / v, uz = f.vz[i] / v;
      const p = this.project(f.x[i], f.y[i], f.z[i], c);
      const across = Math.hypot(ux, uy); // how much of the heading lies across the view
      const flank = across ** 3;          // side-on fish flash; end-on fish are dark
      const len = (0.55 + 0.95 * across) * Math.max(3, 4.2 * p.s) * dpr;
      const hx = across > 1e-6 ? ux / across : 1, hy = across > 1e-6 ? -uy / across : 0;
      const depthFade = Math.max(0.35, Math.min(1, 0.5 + f.z[i] / 60)); // far fish fade into the blue
      const col = this.colour?.(i);
      if (col) g.strokeStyle = col;
      else {
        const b = Math.min(1, flank * (0.85 + 0.15 * Math.sin(this.t * 3 + i)));
        const r = DARK[0] + (SILVER[0] - DARK[0]) * b, gg = DARK[1] + (SILVER[1] - DARK[1]) * b, bl = DARK[2] + (SILVER[2] - DARK[2]) * b;
        g.strokeStyle = `rgba(${r | 0}, ${gg | 0}, ${bl | 0}, ${0.55 + 0.4 * depthFade})`;
      }
      // a slim body tapering to the tail: a thick stroke for the body, a thin one for the tail
      const bw = Math.max(1, (1.1 + 0.6 * across) * p.s * dpr);
      g.lineWidth = bw;
      g.beginPath();
      g.moveTo(p.sx + hx * len * 0.5, p.sy + hy * len * 0.5);
      g.lineTo(p.sx - hx * len * 0.25, p.sy - hy * len * 0.25);
      g.stroke();
      g.lineWidth = Math.max(0.7, bw * 0.45);
      g.beginPath();
      g.moveTo(p.sx - hx * len * 0.25, p.sy - hy * len * 0.25);
      g.lineTo(p.sx - hx * len * 0.55, p.sy - hy * len * 0.55);
      g.stroke();
    }

    // the predator: a shark's silhouette at the pointer, facing the shoal
    const pt = this.pointer?.();
    if (pt) {
      const x = pt.x * dpr, y = pt.y * dpr, L = 46 * dpr;
      const a = Math.atan2(H * 0.45 - y, W * 0.6 - x);
      const sway = reduce ? 0 : 0.12 * Math.sin(performance.now() / 180);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = 'rgba(6, 22, 30, 0.92)';
      g.beginPath();
      g.moveTo(L * 0.55, 0);                                        // snout
      g.quadraticCurveTo(L * 0.2, -L * 0.17, -L * 0.3, -L * 0.07);  // back
      g.lineTo(-L * 0.62, -L * (0.28 + sway));                       // upper tail lobe
      g.lineTo(-L * 0.5, 0);
      g.lineTo(-L * 0.6, L * (0.18 - sway));                        // lower tail lobe
      g.lineTo(-L * 0.3, L * 0.06);
      g.quadraticCurveTo(L * 0.2, L * 0.15, L * 0.55, 0);           // belly
      g.fill();
      g.beginPath();                                                // dorsal fin
      g.moveTo(L * 0.08, -L * 0.13); g.lineTo(-L * 0.05, -L * 0.33); g.lineTo(-L * 0.12, -L * 0.1);
      g.fill();
      g.restore();
    }
  }
}
