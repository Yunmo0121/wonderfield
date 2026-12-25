// Couzin's zone model of collective motion (Couzin et al. 2002), in 2D,
// on an open plane or in a wrap-around box. No drawing code.
//
// Each bird moves at constant speed s and looks at neighbours in three
// nested zones around it:
//   zor  r < rr            repulsion: turn away from them (overrides the rest)
//   zoo  rr ≤ r < rr+Δo     orientation: turn to match their heading
//   zoa  rr+Δo ≤ r < rr+Δo+Δa   attraction: turn towards them
// Birds cannot see a blind cone behind them. The desired direction is
// rotated towards, at most θ·dt per step, with angular noise σ.
//
// Order parameters
//   P = |Σ v̂_i| / N                 polarisation: everyone heading the same way
//   M = |Σ ĉ_i × v̂_i| / N           milling: everyone circling the centre the same way
//
// Two options for Part two, "Build your own flock" (both off by default, so
// the model behaves exactly as before):
//   keepApart, match, stayClose   switch one rule off. The rings keep their
//                                 sizes; a switched-off ring is simply ignored.
//   box                           side of a wrap-around (periodic) world, or 0
//                                 for the open plane. Distances then use the
//                                 nearest copy of each neighbour (the minimum
//                                 image convention).

import { RNG } from '../../utils/random.js';

export const ZONE_DEFAULTS = Object.freeze({
  count: 150,
  rr: 1,          // repulsion radius (body lengths)
  dOri: 2,        // width of the orientation zone
  dAtt: 14,       // width of the attraction zone
  speed: 3,       // body lengths per second
  turn: 0.698,     // max turning rate, rad/s (Couzin: 40°/s)
  blind: 0.785,     // half-angle of the blind cone behind (Couzin: field of view 270°)
  noise: 0.05,    // angular noise, rad / √s
  dt: 0.1,
  grid: false,      // spatial grid for large flocks (the cover); off keeps the challenge bit-identical
  predator: null,   // { x, y } a falcon, or null
  fear: 8,          // birds closer than this to the falcon flee it
  escapeTurn: 2.5,  // fleeing birds turn this many times faster
  keepApart: true,  // the three rules, each of which can be switched off
  match: true,
  stayClose: true,
  box: 0,           // 0: open plane · L > 0: a wrap-around box of side L
});

/** Wrap a separation into (−L/2, L/2]: the nearest copy in a periodic box of side L. */
export const nearest = (d, L) => (L ? d - L * Math.round(d / L) : d);

export class ZoneFlock {
  constructor(params = {}, seed = 1, init = 'random') {
    this.p = { ...ZONE_DEFAULTS, ...params };
    this._check();
    this.scatter(seed, init);
  }

  _check() {
    if (this.p.box && this.p.grid) throw new Error('ZoneFlock: the spatial grid does not support a wrap-around box');
  }

  /** Throw the birds into a fresh start with the same rules: 'random' | 'school' | 'mill'. */
  scatter(seed = 1, init = 'random') {
    this.seed = seed >>> 0;
    this.rng = new RNG(this.seed);
    this.time = 0;
    const n = this.p.count;
    this.x = new Float64Array(n); this.y = new Float64Array(n);
    this.vx = new Float64Array(n); this.vy = new Float64Array(n);
    const R = Math.sqrt(n) * 1.2;
    const L = this.p.box;
    for (let i = 0; i < n; i++) {
      if (L) { // anywhere in the box
        this.x[i] = this.rng.uniform(-L / 2, L / 2); this.y[i] = this.rng.uniform(-L / 2, L / 2);
      } else {
        const a = this.rng.uniform(0, 2 * Math.PI), rad = R * Math.sqrt(this.rng.next());
        this.x[i] = rad * Math.cos(a); this.y[i] = rad * Math.sin(a);
      }
      let h = this.rng.uniform(0, 2 * Math.PI);
      if (init === 'school') h = 0.3 * this.rng.gaussian();
      if (init === 'mill') h = Math.atan2(this.y[i], this.x[i]) + Math.PI / 2;
      this.vx[i] = Math.cos(h); this.vy[i] = Math.sin(h);
    }
  }

  set(patch) { Object.assign(this.p, patch); this._check(); }

  /** Restart the noise from a new seed, keeping every bird where it is. */
  reseed(seed) { this.rng = new RNG(seed >>> 0); }

  /**
   * An exact copy that will fly identically from now on, once both are given
   * the same reseed(): the cover uses one as a "shadow" flock without the falcon.
   */
  clone() {
    const c = Object.create(ZoneFlock.prototype);
    c.p = { ...this.p, predator: null };
    c.time = this.time;
    c.seed = this.seed;
    c.rng = new RNG(this.seed);
    for (const k of ['x', 'y', 'vx', 'vy']) c[k] = Float64Array.from(this[k]);
    c.alarm = new Float32Array(this.x.length);
    return c;
  }

  step() {
    const { rr, dOri, dAtt, speed, turn, blind, noise, dt, keepApart, match, stayClose, box: L } = this.p;
    const n = this.x.length;
    const ro = rr + dOri, ra = ro + dAtt;
    const rr2 = rr * rr, ro2 = ro * ro, ra2 = ra * ra;
    const cosBlind = Math.cos(Math.PI - blind); // a neighbour is seen if cos(angle) > this
    const nx = new Float64Array(n), ny = new Float64Array(n);
    const cells = this.p.grid ? this._buildGrid(ra) : null;
    const pred = this.p.predator;
    const fear2 = this.p.fear * this.p.fear;
    if (!this.alarm || this.alarm.length !== n) this.alarm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let rx = 0, ry = 0, nr = 0, ox = 0, oy = 0, no = 0, ax = 0, ay = 0, na = 0;
      const others = cells ? this._near(cells, ra, i) : null;
      const count = others ? others.length : n;
      for (let q = 0; q < count; q++) {
        const j = others ? others[q] : q;
        if (j === i) continue;
        const dx = nearest(this.x[j] - this.x[i], L), dy = nearest(this.y[j] - this.y[i], L);
        const d2 = dx * dx + dy * dy;
        if (d2 >= ra2) continue;
        const d = Math.sqrt(d2) || 1e-9;
        if (d2 < rr2) { if (keepApart) { rx -= dx / d; ry -= dy / d; nr++; } continue; } // repulsion ignores the blind cone
        if ((dx * this.vx[i] + dy * this.vy[i]) / d <= cosBlind) continue;
        if (d2 < ro2) { if (match) { ox += this.vx[j]; oy += this.vy[j]; no++; } }
        else if (stayClose) { ax += dx / d; ay += dy / d; na++; }
      }
      let dx = this.vx[i], dy = this.vy[i];
      let fleeing = false;
      if (pred) {
        const fx = this.x[i] - pred.x, fy = this.y[i] - pred.y;
        if (fx * fx + fy * fy < fear2) { fleeing = true; this.alarm[i] = 1; }
        else this.alarm[i] = Math.max(0, this.alarm[i] - dt / 1.5);
      } else this.alarm[i] = Math.max(0, this.alarm[i] - dt / 1.5);
      if (fleeing) { const fx = this.x[i] - pred.x, fy = this.y[i] - pred.y; dx = fx; dy = fy; }
      else if (nr) { dx = rx; dy = ry; }
      else if (no && na) { const lo = Math.hypot(ox, oy) || 1, la = Math.hypot(ax, ay) || 1; dx = ox / lo + ax / la; dy = oy / lo + ay / la; }
      else if (no) { dx = ox; dy = oy; }
      else if (na) { dx = ax; dy = ay; }
      // rotate current heading towards desired, at most turn·dt, plus noise
      const h = Math.atan2(this.vy[i], this.vx[i]);
      let delta = Math.atan2(dy, dx) - h;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      const maxT = turn * dt * (fleeing ? this.p.escapeTurn : 1);
      delta = Math.max(-maxT, Math.min(maxT, delta)) + noise * Math.sqrt(dt) * this.rng.gaussian();
      nx[i] = Math.cos(h + delta); ny[i] = Math.sin(h + delta);
    }
    for (let i = 0; i < n; i++) {
      this.vx[i] = nx[i]; this.vy[i] = ny[i];
      this.x[i] += speed * dt * nx[i]; this.y[i] += speed * dt * ny[i];
      if (L) { this.x[i] = nearest(this.x[i], L); this.y[i] = nearest(this.y[i], L); } // back into the box
    }
    this.time += dt;
  }

  /**
   * Why bird i turns the way it does, using exactly the rules in step():
   * its neighbours sorted by zone, the three direction vectors, the one it
   * wants, and how far it may turn in one step. For Part one's figure.
   */
  explain(i) {
    const { rr, dOri, dAtt, turn, blind, dt, keepApart, match: matchOn, stayClose, box: L } = this.p;
    const ro = rr + dOri, ra = ro + dAtt;
    const cosBlind = Math.cos(Math.PI - blind);
    const zones = { repel: [], match: [], follow: [], unseen: [] };
    let rx = 0, ry = 0, ox = 0, oy = 0, ax = 0, ay = 0;
    for (let j = 0; j < this.x.length; j++) {
      if (j === i) continue;
      const dx = nearest(this.x[j] - this.x[i], L), dy = nearest(this.y[j] - this.y[i], L);
      const d = Math.hypot(dx, dy);
      if (d >= ra) continue;
      if (d < rr) { if (keepApart) { zones.repel.push(j); rx -= dx / d; ry -= dy / d; } continue; }
      if ((dx * this.vx[i] + dy * this.vy[i]) / d <= cosBlind) { zones.unseen.push(j); continue; }
      if (d < ro) { if (matchOn) { zones.match.push(j); ox += this.vx[j]; oy += this.vy[j]; } }
      else if (stayClose) { zones.follow.push(j); ax += dx / d; ay += dy / d; }
    }
    const unit = (x, y) => { const l = Math.hypot(x, y); return l ? [x / l, y / l] : null; };
    const repel = zones.repel.length ? unit(rx, ry) : null;
    const match = zones.match.length ? unit(ox, oy) : null;
    const follow = zones.follow.length ? unit(ax, ay) : null;
    let want;
    if (repel) want = repel;
    else if (match && follow) want = unit(match[0] + follow[0], match[1] + follow[1]);
    else want = match ?? follow ?? [this.vx[i], this.vy[i]];
    const h = Math.atan2(this.vy[i], this.vx[i]);
    let delta = Math.atan2(want[1], want[0]) - h;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    return { zones, repel, match, follow, want, heading: [this.vx[i], this.vy[i]], wantTurn: delta, maxTurn: turn * dt };
  }

  _buildGrid(cell) {
    const m = new Map();
    for (let i = 0; i < this.x.length; i++) {
      const k = `${Math.floor(this.x[i] / cell)},${Math.floor(this.y[i] / cell)}`;
      let a = m.get(k); if (!a) m.set(k, (a = [])); a.push(i);
    }
    return m;
  }

  _near(cells, cell, i) {
    const cx = Math.floor(this.x[i] / cell), cy = Math.floor(this.y[i] / cell);
    const out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const c = cells.get(`${cx + a},${cy + b}`);
      if (c) for (const j of c) out.push(j);
    }
    return out;
  }

  run(seconds) { const k = Math.round(seconds / this.p.dt); for (let i = 0; i < k; i++) this.step(); }

  /**
   * Groups: birds linked when closer than the attraction range, counted with
   * union–find. Groups smaller than 5% of the flock are strays, not groups.
   */
  groups() {
    const n = this.x.length;
    const link = this.p.rr + this.p.dOri + this.p.dAtt;
    const L2 = link * link;
    const parent = Int32Array.from({ length: n }, (_, i) => i);
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const B = this.p.box;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = nearest(this.x[j] - this.x[i], B), dy = nearest(this.y[j] - this.y[i], B);
        if (dx * dx + dy * dy < L2) { const a = find(i), b = find(j); if (a !== b) parent[a] = b; }
      }
    }
    const size = new Map();
    for (let i = 0; i < n; i++) { const r = find(i); size.set(r, (size.get(r) ?? 0) + 1); }
    return [...size.values()].filter((k) => k >= Math.max(2, 0.05 * n)).length;
  }

  /** Centre of the flock (for a camera that follows it). */
  centre() {
    let cx = 0, cy = 0;
    const n = this.x.length;
    for (let i = 0; i < n; i++) { cx += this.x[i]; cy += this.y[i]; }
    return { x: cx / n, y: cy / n };
  }

  order() {
    const n = this.x.length;
    let cx = 0, cy = 0, px = 0, py = 0;
    for (let i = 0; i < n; i++) { cx += this.x[i]; cy += this.y[i]; px += this.vx[i]; py += this.vy[i]; }
    cx /= n; cy /= n;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const rx = this.x[i] - cx, ry = this.y[i] - cy, d = Math.hypot(rx, ry) || 1;
      m += (rx * this.vy[i] - ry * this.vx[i]) / d;
    }
    return { P: Math.hypot(px, py) / n, M: Math.abs(m) / n };
  }
}
