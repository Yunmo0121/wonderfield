// A shoal for Issue 2's cover: a 3D school in which each fish follows its 7
// nearest neighbours (a topological rule, first measured in starlings by
// Ballerini et al. 2008), holding station around a home point the way a
// sardine shoal holds around a reef (the roost rule of Hemelrijk &
// Hildenbrandt's StarDisplay, much simplified). Fish that see the predator
// dart away faster than they normally swim (flash expansion).
// No drawing code.
//
// Units: body lengths (BL) and seconds. Axes: x across, y up, z towards the viewer.
//
// Each step, bird i steers by the sum of
//   separation   away from neighbours closer than rSep, by 1/d
//   alignment    towards the mean velocity of its k nearest neighbours
//   cohesion     towards the centre of its k nearest neighbours
//   roost        towards the roost, only beyond a comfortable radius
//   noise        a small random push
//   falcon       away from the falcon, overriding the rest, if closer than fear
// then flies on at a speed kept between vMin and vMax.

import { RNG } from '../../utils/random.js';

export const SCHOOL_DEFAULTS = Object.freeze({
  count: 1200,
  refresh: 3,      // look for new neighbours every this many steps (they change slowly)
  k: 7,            // topological neighbours
  rSep: 0.8,
  wSep: 14,
  wAli: 1.2,
  wCoh: 0.5,
  wRoost: 9,       // pull towards the roost (BL/s²): circles of radius ≈ v² / wRoost
  wRoostY: 1.2,    // pull towards the altitude the flock likes
  wBank: 8,        // how strongly turning more (or less) than the flock makes a bird climb (or dip)
  roostY: 0,
  roostWander: 4,  // the roost point drifts this far, slowly
  noise: 6,
  vMin: 9,
  vMax: 14,
  vEscape: 24,     // a fish fleeing the predator may swim this fast
  dt: 1 / 30,
  fear: 5,
  wFear: 120,
});

const CELL = 3;
const key = (ix, iy, iz) => ((ix + 2048) * 4096 + (iy + 2048)) * 4096 + (iz + 2048);

export class School3D {
  constructor(params = {}, seed = 1) {
    this.p = { ...SCHOOL_DEFAULTS, ...params };
    this.seed = seed >>> 0;
    this.rng = new RNG(this.seed);
    this.time = 0;
    const n = this.p.count;
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) this[k] = new Float64Array(n);
    this.alarm = new Float32Array(n);
    const R = 0.75 * Math.cbrt(n);
    for (let i = 0; i < n; i++) {
      // a loose ball, all flying roughly the same way round the roost
      const u = this.rng.next(), v = this.rng.next(), w = Math.cbrt(this.rng.next());
      const th = 2 * Math.PI * u, ph = Math.acos(2 * v - 1);
      this.x[i] = 18 + R * w * Math.sin(ph) * Math.cos(th);
      this.y[i] = R * w * Math.cos(ph) * 0.6;
      this.z[i] = R * w * Math.sin(ph) * Math.sin(th);
      this.vx[i] = 0.3 * this.rng.gaussian();
      this.vy[i] = 0.2 * this.rng.gaussian();
      this.vz[i] = -11 + 0.3 * this.rng.gaussian();
    }
    this.predator = null;
    this._wander();
  }

  set(patch) { Object.assign(this.p, patch); }
  reseed(seed) { this.rng = new RNG(seed >>> 0); }

  clone() {
    const c = Object.create(School3D.prototype);
    c.p = { ...this.p };
    c.seed = this.seed;
    c.rng = new RNG(this.seed);
    c.time = this.time;
    c.rx = this.rx; c.rz = this.rz; c.meanYaw = this.meanYaw;
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) c[k] = Float64Array.from(this[k]);
    c.alarm = new Float32Array(this.x.length);
    c.predator = null;
    c.steps = this.steps;
    if (this.nb) { c.nb = Int32Array.from(this.nb); c.nbN = Uint8Array.from(this.nbN); }
    return c;
  }

  _grid() {
    const m = new Map();
    const n = this.x.length;
    this.cellOf = this.cellOf?.length === n ? this.cellOf : new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = key(Math.floor(this.x[i] / CELL), Math.floor(this.y[i] / CELL), Math.floor(this.z[i] / CELL));
      this.cellOf[i] = k;
      let a = m.get(k);
      if (!a) m.set(k, (a = []));
      a.push(i);
    }
    return m;
  }

  step() {
    const P = this.p;
    const n = this.x.length;
    const { k, rSep, dt } = P;
    this.steps = (this.steps ?? 0) + 1;
    if (!this.nb || this.nb.length !== n * k) { this.nb = new Int32Array(n * k); this.nbN = new Uint8Array(n); this.steps = 0; }
    const fresh = this.steps % P.refresh === 0;
    const grid = fresh ? this._grid() : null;
    const ax = new Float64Array(n), ay = new Float64Array(n), az = new Float64Array(n);
    const nbD = new Float64Array(k), nbI = new Int32Array(k);
    let yawSum = 0;
    if (this.meanYaw === undefined) this.meanYaw = 0;
    const pred = this.predator;
    const fear2 = P.fear * P.fear;

    for (let i = 0; i < n; i++) {
      const xi = this.x[i], yi = this.y[i], zi = this.z[i];
      const cx = Math.floor(xi / CELL), cy = Math.floor(yi / CELL), cz = Math.floor(zi / CELL);
      let found = 0;
      let sx = 0, sy = 0, sz = 0;
      if (fresh) {
        // search the 27 cells around; widen once if the bird is a straggler
        for (let reach = 1; reach <= 2 && found < k; reach++) {
          found = 0;
          for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let c = -reach; c <= reach; c++) {
            const cell = grid.get(key(cx + a, cy + b, cz + c));
            if (!cell) continue;
            for (const j of cell) {
              if (j === i) continue;
              const dx = this.x[j] - xi, dy = this.y[j] - yi, dz = this.z[j] - zi;
              const d2 = dx * dx + dy * dy + dz * dz;
              // keep the k nearest, by insertion
              if (found < k) {
                let q = found++;
                while (q > 0 && nbD[q - 1] > d2) { nbD[q] = nbD[q - 1]; nbI[q] = nbI[q - 1]; q--; }
                nbD[q] = d2; nbI[q] = j;
              } else if (d2 < nbD[k - 1]) {
                let q = k - 1;
                while (q > 0 && nbD[q - 1] > d2) { nbD[q] = nbD[q - 1]; nbI[q] = nbI[q - 1]; q--; }
                nbD[q] = d2; nbI[q] = j;
              }
            }
          }
        }
        this.nbN[i] = found;
        for (let q = 0; q < found; q++) this.nb[i * k + q] = nbI[q];
      } else {
        found = this.nbN[i];
        for (let q = 0; q < found; q++) nbI[q] = this.nb[i * k + q];
      }
      // separation from the nearest neighbours that are too close
      for (let q = 0; q < found; q++) {
        const j = nbI[q];
        const dx = this.x[j] - xi, dy = this.y[j] - yi, dz = this.z[j] - zi;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < rSep * rSep && d2 > 1e-9) { sx -= dx / d2; sy -= dy / d2; sz -= dz / d2; }
      }
      let fx = P.wSep * sx, fy = P.wSep * sy, fz = P.wSep * sz;
      if (found) {
        let mx = 0, my = 0, mz = 0, px = 0, py = 0, pz = 0;
        for (let q = 0; q < found; q++) {
          const j = nbI[q];
          mx += this.vx[j]; my += this.vy[j]; mz += this.vz[j];
          px += this.x[j]; py += this.y[j]; pz += this.z[j];
        }
        fx += P.wAli * (mx / found - this.vx[i]) + P.wCoh * (px / found - xi);
        fy += P.wAli * (my / found - this.vy[i]) + P.wCoh * (py / found - yi);
        fz += P.wAli * (mz / found - this.vz[i]) + P.wCoh * (pz / found - zi);
      }
      // the roost: a soft spring towards a slowly wandering point over the
      // reed bed, so the flock circles home without hitting invisible walls
      // (the same strength for every bird, only the direction differs, so it
      // turns the flock without squeezing it)
      const ox = xi - this.rx, oz = zi - this.rz, oh = Math.hypot(ox, oz) || 1e-6;
      const pull = P.wRoost * Math.tanh(oh / 10);
      fx -= pull * ox / oh; fz -= pull * oz / oh;
      fy -= P.wRoostY * Math.tanh((yi - P.roostY) / 5);
      // noise
      fx += P.noise * this.rng.gaussian(); fy += 0.6 * P.noise * this.rng.gaussian(); fz += P.noise * this.rng.gaussian();
      // the falcon
      if (pred) {
        const dx = xi - pred.x, dy = yi - pred.y, dz = zi - pred.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < fear2) {
          const d = Math.sqrt(d2) || 1e-6;
          fx += P.wFear * dx / d; fy += P.wFear * dy / d; fz += P.wFear * dz / d;
          this.alarm[i] = 1;
        } else this.alarm[i] = Math.max(0, this.alarm[i] - dt / 1.5);
      } else this.alarm[i] = Math.max(0, this.alarm[i] - dt / 1.5);
      // banking: a bird turning harder than the flock as a whole climbs, one
      // turning less dips, so a turning flock tilts and folds instead of
      // staying a flat sheet. (Relative to the flock's mean turn, so circling
      // the roost does not send everyone up or down together.)
      const vh2 = this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i] || 1;
      const yaw = (this.vx[i] * fz - this.vz[i] * fx) / vh2;
      yawSum += yaw;
      const wantVy = Math.max(-3, Math.min(3, P.wBank * (yaw - this.meanYaw)));
      fy += 2 * (wantVy - this.vy[i]);
      ax[i] = fx; ay[i] = fy; az[i] = fz;
    }

    for (let i = 0; i < n; i++) {
      let vx = this.vx[i] + ax[i] * dt, vy = this.vy[i] + ay[i] * dt, vz = this.vz[i] + az[i] * dt;
      const s = Math.hypot(vx, vy, vz) || 1;
      const t = Math.min(this.alarm[i] === 1 ? P.vEscape : P.vMax, Math.max(P.vMin, s)) / s;
      vx *= t; vy *= t; vz *= t;
      this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      this.x[i] += vx * dt; this.y[i] += vy * dt; this.z[i] += vz * dt;
    }
    this.meanYaw = yawSum / n;
    this.time += dt;
    this._wander();
  }

  _wander() {
    const t = this.time, w = this.p.roostWander;
    this.rx = w * Math.sin(0.11 * t) * Math.cos(0.037 * t);
    this.rz = w * Math.sin(0.07 * t + 1.3);
  }

  run(seconds) { const k = Math.round(seconds / this.p.dt); for (let i = 0; i < k; i++) this.step(); }

  /** Polarisation and spread, for checks. */
  stats() {
    const n = this.x.length;
    let px = 0, py = 0, pz = 0, cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      const s = Math.hypot(this.vx[i], this.vy[i], this.vz[i]);
      px += this.vx[i] / s; py += this.vy[i] / s; pz += this.vz[i] / s;
      cx += this.x[i]; cy += this.y[i]; cz += this.z[i];
    }
    cx /= n; cy /= n; cz /= n;
    let r2 = 0, far = 0;
    for (let i = 0; i < n; i++) {
      const d2 = (this.x[i] - cx) ** 2 + (this.y[i] - cy) ** 2 + (this.z[i] - cz) ** 2;
      r2 += d2; if (d2 > 40 * 40) far++;
    }
    return { P: Math.hypot(px, py, pz) / n, rms: Math.sqrt(r2 / n), centre: [cx, cy, cz], strays: far };
  }
}
