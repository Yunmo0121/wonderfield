// Issue 2, Figure 1: Through a Fish's Eyes. A small shoal in slow motion, seen
// from above; the camera follows one fish and draws what it attends to: three rings, the
// blind spot behind it, its neighbours coloured by zone, and the arrows that
// add up to the direction it wants to swim. Click any fish to follow it.

import { ZoneFlock } from '../worlds/flock/zoneModel.js';
import { fitCanvasToDisplay, prefersReducedMotion } from '../utils/helpers.js';
import { randomSeed } from '../utils/random.js';

const C = {
  ink: '#14181c', faint: 'rgba(20, 24, 28, 0.32)', grid: 'rgba(20, 24, 28, 0.07)',
  repel: '#a4401f', match: '#2f6db5', follow: '#1c6e77', want: '#14181c',
};
const deg = (r) => Math.round((r * 180) / Math.PI);

export function mountBirdEyes(host) {
  host.innerHTML = `
    <div class="eyes">
      <div class="eyes__stage"><canvas aria-label="A shoal seen from above. One fish is followed: its three rings, its blind spot and its neighbours are drawn, with arrows for each rule."></canvas></div>
      <div class="eyes__side">
        <div class="seg" role="group" aria-label="Speed">
          <button type="button" data-speed="0">Pause</button>
          <button type="button" data-speed="0.3" aria-pressed="true">Slow</button>
          <button type="button" data-speed="1">Normal</button>
        </div>
        <button type="button" class="eyes__another">Follow another fish</button>
        <dl class="eyes__read">
          <div><dt><i class="k k--repel"></i>Too close</dt><dd data-n="repel">0</dd></div>
          <div><dt><i class="k k--match"></i>To match</dt><dd data-n="match">0</dd></div>
          <div><dt><i class="k k--follow"></i>To stay close to</dt><dd data-n="follow">0</dd></div>
          <div><dt><i class="k k--unseen"></i>Behind it, unseen</dt><dd data-n="unseen">0</dd></div>
        </dl>
        <p class="eyes__say" aria-live="polite"></p>
      </div>
    </div>`;
  const canvas = host.querySelector('canvas');
  const g = canvas.getContext('2d');
  const flock = new ZoneFlock({ count: 40, dOri: 3, dAtt: 9 }, randomSeed(), 'school');
  flock.run(30);
  // start with a bird near the middle of the flock, where all three rules are busy
  const centre = flock.centre();
  let me = 0;
  for (let i = 1, best = Infinity; i < 40; i++) {
    const d = Math.hypot(flock.x[i] - centre.x, flock.y[i] - centre.y);
    if (d < best) { best = d; me = i; }
  }
  if (me === 0) me = 1;
  let speed = prefersReducedMotion() ? 0 : 0.3;
  let acc = 0, last = null, cam = null;
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);

  const say = host.querySelector('.eyes__say');
  host.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => {
    speed = Number(b.dataset.speed);
    host.querySelectorAll('[data-speed]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));
  if (speed === 0) host.querySelectorAll('[data-speed]').forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.speed === '0')));
  host.querySelector('.eyes__another').addEventListener('click', () => { me = (me + 1 + Math.floor(Math.random() * 38)) % 40; });

  // world ↔ screen, centred on the followed bird
  const span = () => 2.15 * (flock.p.rr + flock.p.dOri + flock.p.dAtt);
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const z = Math.min(r.width, r.height) / span();
    const wx = cam.x + (e.clientX - r.left - r.width / 2) / z;
    const wy = cam.y - (e.clientY - r.top - r.height / 2) / z;
    let best = me, bd = Infinity;
    for (let i = 0; i < 40; i++) { const d = Math.hypot(flock.x[i] - wx, flock.y[i] - wy); if (d < bd) { bd = d; best = i; } }
    if (bd < 3) me = best;
  });

  function arrow(x, y, ux, uy, len, colour, width, label) {
    const ex = x + ux * len, ey = y - uy * len;
    g.strokeStyle = colour; g.fillStyle = colour; g.lineWidth = width;
    g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    const a = Math.atan2(-uy, ux), h = 5 + width * 2;
    g.beginPath(); g.moveTo(ex, ey);
    g.lineTo(ex - h * Math.cos(a - 0.4), ey - h * Math.sin(a - 0.4));
    g.lineTo(ex - h * Math.cos(a + 0.4), ey - h * Math.sin(a + 0.4));
    g.closePath(); g.fill();
    if (label) {
      g.font = `500 ${12.5 * dpr}px "Instrument Sans Variable", sans-serif`;
      const w = g.measureText(label).width, hgt = 15 * dpr;
      let lx = ex + ux * 10 * dpr + (ux < -0.3 ? -w : ux > 0.3 ? 0 : -w / 2);
      let ly = ey - uy * 10 * dpr + (uy > 0.3 ? -2 * dpr : uy < -0.3 ? hgt : hgt / 2);
      // keep labels clear of each other
      for (let k = 0; k < 6 && placed.some((r) => lx < r.x + r.w && lx + w > r.x && ly - hgt < r.y && ly > r.y - r.h); k++) ly += hgt;
      placed.push({ x: lx, y: ly, w, h: hgt });
      g.fillStyle = 'rgba(244, 242, 234, 0.85)';
      g.fillRect(lx - 3 * dpr, ly - hgt + 2 * dpr, w + 6 * dpr, hgt);
      g.fillStyle = colour;
      g.fillText(label, lx, ly - 2 * dpr);
    }
  }
  let placed = [];

  // a small fish seen from above: a pointed oval body and a forked tail
  function bird(x, y, hx, hy, size, colour) {
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(-hy, hx));
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(size * 1.05, 0);
    g.quadraticCurveTo(size * 0.35, -size * 0.42, -size * 0.55, 0);
    g.quadraticCurveTo(size * 0.35, size * 0.42, size * 1.05, 0);
    g.fill();
    g.beginPath();
    g.moveTo(-size * 0.45, 0);
    g.lineTo(-size * 1.05, -size * 0.4);
    g.lineTo(-size * 0.85, 0);
    g.lineTo(-size * 1.05, size * 0.4);
    g.closePath(); g.fill();
    g.restore();
  }

  let dpr = 1;
  function frame(ts) {
    const dt = last === null ? 0 : Math.min(0.1, (ts - last) / 1000);
    last = ts;
    if (visible) {
      acc += dt * speed;
      while (acc >= flock.p.dt) { flock.step(); acc -= flock.p.dt; }
      draw();
    }
    requestAnimationFrame(frame);
  }

  function draw() {
    dpr = fitCanvasToDisplay(canvas);
    const { width: W, height: H } = canvas;
    const target = { x: flock.x[me], y: flock.y[me] };
    cam = cam ? { x: cam.x + (target.x - cam.x) * 0.15, y: cam.y + (target.y - cam.y) * 0.15 } : target;
    const z = Math.min(W, H) / span();
    const X = (x) => W / 2 + (x - cam.x) * z;
    const Y = (y) => H / 2 - (y - cam.y) * z;
    g.clearRect(0, 0, W, H);

    const e = flock.explain(me);
    const { rr, dOri, dAtt, blind } = flock.p;
    const bx = X(flock.x[me]), by = Y(flock.y[me]);
    const h = Math.atan2(flock.vy[me], flock.vx[me]);

    // the blind spot: a wedge behind the bird
    g.fillStyle = 'rgba(20, 24, 28, 0.05)';
    g.beginPath(); g.moveTo(bx, by);
    g.arc(bx, by, (rr + dOri + dAtt) * z, -(h + Math.PI) - blind, -(h + Math.PI) + blind);
    g.closePath(); g.fill();

    // the three rings
    const rings = [[rr, C.repel], [rr + dOri, C.match], [rr + dOri + dAtt, C.follow]];
    g.lineWidth = 1.2 * dpr;
    g.setLineDash([5 * dpr, 5 * dpr]);
    for (const [r, c] of rings) { g.strokeStyle = c; g.globalAlpha = 0.65; g.beginPath(); g.arc(bx, by, r * z, 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = 1;

    // everyone else, coloured by what they are to this bird
    const role = new Map();
    for (const k of ['repel', 'match', 'follow']) for (const j of e.zones[k]) role.set(j, C[k]);
    const size = Math.max(5 * dpr, 0.75 * z);
    for (let j = 0; j < flock.x.length; j++) {
      if (j === me) continue;
      bird(X(flock.x[j]), Y(flock.y[j]), flock.vx[j], flock.vy[j], size, role.get(j) ?? C.faint);
    }
    // thin lines to the birds it is matching or following
    g.lineWidth = 1 * dpr;
    for (const k of ['match']) {
      g.strokeStyle = C[k]; g.globalAlpha = 0.35;
      for (const j of e.zones[k]) { g.beginPath(); g.moveTo(bx, by); g.lineTo(X(flock.x[j]), Y(flock.y[j])); g.stroke(); }
    }
    g.globalAlpha = 1;

    // the bird itself and its arrows
    bird(bx, by, flock.vx[me], flock.vy[me], size * 1.3, C.ink);
    placed = [];
    const L = Math.min(W, H) * 0.2;
    if (e.repel) arrow(bx, by, e.repel[0], e.repel[1], L * 0.8, C.repel, 2 * dpr, 'keep apart');
    if (e.match) arrow(bx, by, e.match[0], e.match[1], L * 0.8, C.match, 2 * dpr, 'match');
    if (e.follow) arrow(bx, by, e.follow[0], e.follow[1], L * 0.8, C.follow, 2 * dpr, 'stay close');
    arrow(bx, by, e.want[0], e.want[1], L * 1.15, C.want, 3 * dpr, 'wants to go');

    // words
    for (const k of ['repel', 'match', 'follow', 'unseen']) host.querySelector(`[data-n="${k}"]`).textContent = e.zones[k].length;
    const t = deg(e.wantTurn), m = deg(e.maxTurn);
    const side = t > 0 ? 'left' : 'right';
    say.textContent = e.repel
      ? `A neighbour is too close. Keeping apart overrides everything else: it wants to swerve ${Math.abs(t)}° ${side}, and can turn ${m}° in this tenth of a second.`
      : Math.abs(t) < 2
        ? 'It is already flying where its rules point. It holds its course.'
        : `It wants to turn ${Math.abs(t)}° ${side}${Math.abs(t) > m ? `, but can only turn ${m}° in each tenth of a second, so it banks round gradually` : ''}.`;
  }
  requestAnimationFrame(frame);
}
