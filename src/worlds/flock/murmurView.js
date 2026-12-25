// Draws a Murmuration: a winter dusk over a reed bed, and the flock as tiny
// specks seen in perspective, so that where a sheet of birds turns edge-on the
// cloud darkens, the way real murmurations ripple. Only reads the model.

import { fitCanvasToDisplay, prefersReducedMotion } from '../../utils/helpers.js';

const reduce = prefersReducedMotion();
const SKY = [[0, '#1b2238'], [0.32, '#3d4a6b'], [0.58, '#8a8aa0'], [0.74, '#d6a99a'], [0.83, '#eeb88e'], [1, '#f4c99d']];

export class MurmurView {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas
   * @param {import('./murmuration.js').Murmuration} o.flock
   * @param {()=>number} o.speed
   * @param {()=>void} [o.onStep]
   * @param {()=>({x:number,y:number}|null)} [o.pointer]  CSS px on the canvas
   * @param {(i:number)=>string|null} [o.colour]
   * @param {()=>{x:number,y:number}} [o.focus]  where on the canvas the roost sits (fractions)
   */
  constructor({ canvas, flock, speed, onStep, pointer = null, colour = null, focus = () => ({ x: 0.5, y: 0.42 }) }) {
    Object.assign(this, { canvas, flock, speed, onStep, pointer, colour, focus });
    this.ctx = canvas.getContext('2d');
    this.acc = 0;
    this.last = null;
    this.reeds = null;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // perspective camera: eye at (0, eyeY, D) looking at the roost
  _cam() {
    const { width: W, height: H } = this.canvas;
    const fc = this.focus();
    const D = 105;
    const pitch = 0.42;
    return { W, H, D, f: (Math.min(W * 0.5, H * 0.9)) * D / 44, ox: W * fc.x, oy: H * fc.y, cp: Math.cos(pitch), sp: Math.sin(pitch) };
  }

  // seen from the reed bed, looking up at the flock: tilt the world by `pitch`
  project(x, y, z, c) {
    const y2 = y * c.cp + z * c.sp, z2 = -y * c.sp + z * c.cp;
    const depth = c.D - z2;
    const s = c.f / depth;
    return { sx: c.ox + x * s, sy: c.oy - y2 * s, s: c.D / depth };
  }

  /** CSS pixels → a point in the world, on the plane through the flock's centre. */
  toWorld(px, py) {
    const c = this._cam();
    const dpr = this.canvas.width / Math.max(1, this.canvas.getBoundingClientRect().width);
    const f = this.flock;
    let my = 0, mz = 0;
    for (let i = 0; i < f.z.length; i++) { my += f.y[i]; mz += f.z[i]; }
    my /= f.z.length; mz /= f.z.length;
    const z2 = -my * c.sp + mz * c.cp; // the flock's depth after the tilt
    const s = c.f / (c.D - z2);
    const x = (px * dpr - c.ox) / s, y2 = -(py * dpr - c.oy) / s;
    // undo the tilt at that depth
    return { x, y: y2 * c.cp - z2 * c.sp, z: y2 * c.sp + z2 * c.cp };
  }

  _loop(ts) {
    const dt = this.last === null ? 0 : Math.min(0.1, (ts - this.last) / 1000);
    this.last = ts;
    this.acc += dt * this.speed();
    const step = this.flock.p.dt;
    let k = 0;
    while (this.acc >= step && k < 6) {
      const pt = this.pointer?.();
      this.flock.predator = pt ? this.toWorld(pt.x, pt.y) : null;
      this.flock.step();
      this.onStep?.();
      this.acc -= step;
      k++;
    }
    if (k === 6) this.acc = 0;
    this._draw();
    requestAnimationFrame(this._loop);
  }

  _sky(g, W, H, dpr) {
    if (!this.skyCache || this.skyCache.width !== W || this.skyCache.height !== H) {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const s = cv.getContext('2d');
      const grad = s.createLinearGradient(0, 0, 0, H);
      for (const [o, c] of SKY) grad.addColorStop(o, c);
      s.fillStyle = grad;
      s.fillRect(0, 0, W, H);
      // a low, soft glow where the sun went down
      const glow = s.createRadialGradient(W * 0.28, H * 0.86, 0, W * 0.28, H * 0.86, W * 0.45);
      glow.addColorStop(0, 'rgba(255, 214, 160, 0.55)');
      glow.addColorStop(1, 'rgba(255, 214, 160, 0)');
      s.fillStyle = glow;
      s.fillRect(0, 0, W, H);
      // the reed bed the birds will sleep in: a dark, ragged band along the bottom
      s.fillStyle = '#141820';
      s.beginPath();
      s.moveTo(0, H);
      const base = H * 0.9;
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let x = 0; x <= W; x += 3 * dpr) {
        const t = x / W;
        const swell = Math.sin(t * 5.3) * 6 + Math.sin(t * 13.1 + 1) * 3;
        const y = base - swell * dpr - (rnd() < 0.18 ? rnd() * 22 * dpr : rnd() * 6 * dpr);
        s.lineTo(x, y);
      }
      s.lineTo(W, H);
      s.closePath();
      s.fill();
      this.skyCache = cv;
    }
    g.drawImage(this.skyCache, 0, 0);
  }

  _draw() {
    const dpr = fitCanvasToDisplay(this.canvas);
    const c = this._cam();
    const { W, H } = c;
    const g = this.ctx;
    this._sky(g, W, H, dpr);

    // the birds go on a trail layer that fades a little every frame, like a
    // long exposure: the flock's flow shows as smoke, each bird as a speck
    if (!this.trail || this.trail.width !== W || this.trail.height !== H) {
      this.trail = document.createElement('canvas');
      this.trail.width = W; this.trail.height = H;
    }
    const t = this.trail.getContext('2d');
    t.globalCompositeOperation = 'destination-out';
    t.fillStyle = `rgba(0, 0, 0, ${reduce ? 1 : 0.22})`;
    t.fillRect(0, 0, W, H);
    t.globalCompositeOperation = 'source-over';
    t.lineCap = 'round';
    const f = this.flock;
    const n = f.x.length;
    for (let i = 0; i < n; i++) {
      const p = this.project(f.x[i], f.y[i], f.z[i], c);
      const q = this.project(f.x[i] + f.vx[i] * 0.02, f.y[i] + f.vy[i] * 0.02, f.z[i] + f.vz[i] * 0.02, c);
      t.lineWidth = Math.max(0.9, 1.4 * p.s) * dpr;
      t.strokeStyle = this.colour?.(i) ?? 'rgba(12, 14, 22, 0.4)';
      t.beginPath();
      t.moveTo(p.sx, p.sy);
      t.lineTo(q.sx + (q.sx === p.sx ? 0.5 : 0), q.sy);
      t.stroke();
    }
    g.drawImage(this.trail, 0, 0);

    const pt = this.pointer?.();
    if (pt) {
      const x = pt.x * dpr, y = pt.y * dpr, L = 14 * dpr;
      const flap = reduce ? 0.6 : 0.5 + 0.3 * Math.sin(performance.now() / 120);
      g.strokeStyle = '#5a2414';
      g.lineWidth = 2.6 * dpr;
      g.beginPath();
      g.moveTo(x - L, y - L * flap * 0.6);
      g.quadraticCurveTo(x - L * 0.4, y - L * 0.1, x, y + L * 0.15);
      g.quadraticCurveTo(x + L * 0.4, y - L * 0.1, x + L, y - L * flap * 0.6);
      g.stroke();
    }
  }
}
