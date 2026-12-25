// Issue 2, Figure 2: Build your own shoal. Sixty fish in a box whose edges
// wrap round, like the screen of an old arcade game, so there are no walls to
// bump into. The reader switches the three rules on and off; a switched-off
// ring keeps its size and is simply ignored. Four live measurements, computed
// by shoalStats.js exactly as in the article's table, show what each rule does.
//
// The captions describe what each combination does on average over ten seeds
// (scripts/shoal-rules.mjs); the numbers beside them are this run's own.

import { ZoneFlock, nearest } from '../worlds/flock/zoneModel.js';
import { measure, BOX, OVERLAP } from '../worlds/flock/shoalStats.js';
import { fitCanvasToDisplay, prefersReducedMotion } from '../utils/helpers.js';
import { randomSeed } from '../utils/random.js';

const C = {
  ink: '#14181c', fish: 'rgba(20, 24, 28, 0.55)', edge: 'rgba(20, 24, 28, 0.28)',
  keepApart: '#a4401f', match: '#2f6db5', stayClose: '#1c6e77',
};
const RULES = [
  ['keepApart', 'Keep apart'],
  ['match', 'Match'],
  ['stayClose', 'Stay close'],
];

// What each combination does, from the ten-seed table. Key: keepApart, match, stayClose as 0/1.
export const SAYS = {
  '000': 'No rules. Each fish swims on alone, nudged only by noise. They spread evenly through the box and point every which way: sixty random arrows agree this little by chance alone.',
  '100': 'Keep apart, on its own, changes almost nothing. In an evenly spread crowd fish seldom come within a body length of each other, so at any moment it is steering only about one fish in twenty.',
  '010': 'Match, on its own. Within a minute or two nearly every fish swims the same way. Nothing pulls them together, yet loose groups form: two fish that meet heading the same way drift apart only slowly, so chance meetings last. Nothing keeps them apart either, and now and then one swims straight through another.',
  '001': 'Stay close, on its own. Fish gather into clumps, but no clump agrees on a direction, so each is a churning knot. With nothing to keep them apart, some fish end up on top of others.',
  '110': 'Keep apart and match: a school. Nearly every fish heads the same way, nobody overlaps, and the spacing evens out.',
  '101': 'Keep apart and stay close: a swarm. Fish hold together in small groups with room between them, but wander with no shared direction.',
  '011': 'Match and stay close, with nothing to keep them apart. The pull together usually wins: fish crowd into tight clumps that rarely agree on a direction.',
  '111': 'All three rules. Groups that hold together and keep their spacing. With these ring sizes they sometimes swim in step and sometimes only drift about together; scatter them and run it again, and you may see both.',
};
export const keyOf = (r) => `${+r.keepApart}${+r.match}${+r.stayClose}`;

export function mountBuildShoal(host, start = { keepApart: false, match: false, stayClose: false }) {
  host.innerHTML = `
    <div class="build">
      <div class="build__stage"><canvas aria-label="Sixty fish in a square box seen from above. The edges wrap round: a fish leaving one side comes back on the opposite side."></canvas></div>
      <div class="build__side">
        <fieldset class="switches">
          <legend>Rules</legend>
          ${RULES.map(([k, name]) => `<button type="button" class="switch switch--${k}" data-rule="${k}" aria-pressed="false"><span class="switch__box" aria-hidden="true"></span>${name}</button>`).join('')}
        </fieldset>
        <div class="build__row">
          <div class="seg" role="group" aria-label="Speed">
            <button type="button" data-speed="0">Pause</button>
            <button type="button" data-speed="1">1×</button>
            <button type="button" data-speed="5" aria-pressed="true">5×</button>
          </div>
          <button type="button" class="eyes__another" data-act="scatter">Scatter them</button>
        </div>
        <dl class="eyes__read build__read">
          <div><dt>Pointing the same way, <i>P</i></dt><dd data-m="P">0</dd></div>
          <div><dt>Nearest neighbour</dt><dd data-m="nearest">0</dd></div>
          <div><dt>Overlapping</dt><dd data-m="overlap">0</dd></div>
          <div><dt>In the biggest group</dt><dd data-m="largest">0</dd></div>
        </dl>
        <p class="build__clock" aria-live="off"></p>
        <p class="eyes__say build__say" aria-live="polite"></p>
      </div>
    </div>`;

  const canvas = host.querySelector('canvas');
  const g = canvas.getContext('2d');
  const rules = { ...start };
  const flock = new ZoneFlock({ ...BOX, ...rules }, randomSeed());
  const L = BOX.box;
  let me = 0;
  let since = 0;               // seconds of simulated time since the rules last changed
  let speed = prefersReducedMotion() ? 0 : 5;
  let acc = 0, last = null, visible = true, stats = measure(flock), tick = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);

  const q = (s) => host.querySelector(s);
  const say = q('.build__say'), clock = q('.build__clock');

  function show() {
    for (const [k] of RULES) q(`[data-rule="${k}"]`).setAttribute('aria-pressed', String(rules[k]));
    say.textContent = SAYS[keyOf(rules)];
  }
  function setRules(patch) {
    Object.assign(rules, patch);
    flock.set({ ...rules });
    since = 0;
    show();
  }
  host.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => setRules({ [b.dataset.rule]: !rules[b.dataset.rule] })));
  const scatter = () => { flock.scatter(randomSeed()); since = 0; stats = measure(flock); };
  q('[data-act="scatter"]').addEventListener('click', scatter);
  host.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => {
    speed = Number(b.dataset.speed);
    host.querySelectorAll('[data-speed]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));
  if (speed === 0) host.querySelectorAll('[data-speed]').forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.speed === '0')));

  // click a fish to draw its rings instead
  let z = 1, ox = 0, oy = 0;
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect(), dpr = canvas.width / r.width;
    const wx = ((e.clientX - r.left) * dpr - ox) / z - L / 2;
    const wy = L / 2 - ((e.clientY - r.top) * dpr - oy) / z;
    let best = me, bd = Infinity;
    for (let i = 0; i < flock.x.length; i++) {
      const d = Math.hypot(nearest(flock.x[i] - wx, L), nearest(flock.y[i] - wy, L));
      if (d < bd) { bd = d; best = i; }
    }
    if (bd < 3) me = best;
  });

  function fish(x, y, hx, hy, size, colour) {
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
    g.moveTo(-size * 0.45, 0); g.lineTo(-size * 1.05, -size * 0.4);
    g.lineTo(-size * 0.85, 0); g.lineTo(-size * 1.05, size * 0.4);
    g.closePath(); g.fill();
    g.restore();
  }

  function draw() {
    const dpr = fitCanvasToDisplay(canvas);
    const { width: W, height: H } = canvas;
    const side = Math.min(W, H);
    z = side / L; ox = (W - side) / 2; oy = (H - side) / 2;
    const X = (x) => ox + (x + L / 2) * z, Y = (y) => oy + (L / 2 - y) * z;
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.rect(ox, oy, side, side); g.clip();

    // the followed fish's three rings, wrapped across the edges like everything else;
    // a switched-off ring keeps its size and fades
    const { rr, dOri, dAtt } = flock.p;
    const rings = [[rr, 'keepApart'], [rr + dOri, 'match'], [rr + dOri + dAtt, 'stayClose']];
    const reach = rr + dOri + dAtt;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const cx = flock.x[me] + a * L, cy = flock.y[me] + b * L;
      if (Math.abs(cx) > L / 2 + reach || Math.abs(cy) > L / 2 + reach) continue;
      for (let k = rings.length - 1; k >= 0; k--) {
        const [r, rule] = rings[k];
        g.fillStyle = C[rule]; g.globalAlpha = rules[rule] ? 0.07 : 0.02;
        g.beginPath(); g.arc(X(cx), Y(cy), r * z, 0, Math.PI * 2); g.fill();
        g.strokeStyle = C[rule]; g.globalAlpha = rules[rule] ? 0.75 : 0.22;
        g.lineWidth = (rules[rule] ? 1.4 : 1) * dpr;
        g.setLineDash(rules[rule] ? [] : [4 * dpr, 5 * dpr]);
        g.beginPath(); g.arc(X(cx), Y(cy), r * z, 0, Math.PI * 2); g.stroke();
      }
    }
    g.setLineDash([]); g.globalAlpha = 1;

    // everyone, with overlapping fish marked, drawn again across any edge they straddle
    const size = Math.max(4 * dpr, 0.7 * z);
    for (let i = 0; i < flock.x.length; i++) {
      const colour = i === me ? C.ink : stats.each[i] < OVERLAP ? C.keepApart : C.fish;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const px = flock.x[i] + a * L, py = flock.y[i] + b * L;
        if (Math.abs(px) > L / 2 + 1.5 || Math.abs(py) > L / 2 + 1.5) continue;
        fish(X(px), Y(py), flock.vx[i], flock.vy[i], i === me ? size * 1.3 : size, colour);
      }
    }
    g.restore();

    // the box: dashed, because it has no walls
    g.strokeStyle = C.edge; g.lineWidth = 1 * dpr; g.setLineDash([3 * dpr, 4 * dpr]);
    g.strokeRect(ox + 0.5, oy + 0.5, side - 1, side - 1);
    g.setLineDash([]);
  }

  function words() {
    q('[data-m="P"]').textContent = stats.P.toFixed(2);
    q('[data-m="nearest"]').textContent = `${stats.nearest.toFixed(1)} BL`;
    q('[data-m="overlap"]').textContent = `${Math.round(stats.overlap * 100)}%`;
    q('[data-m="largest"]').textContent = `${Math.round(stats.largest * 100)}%`;
    clock.textContent = since < 60
      ? `${Math.floor(since)} s since the rules changed. Give it a minute to settle.`
      : `${Math.floor(since)} s since the rules changed.`;
  }

  function frame(ts) {
    const dt = last === null ? 0 : Math.min(0.1, (ts - last) / 1000);
    last = ts;
    if (visible) {
      acc += dt * speed;
      let n = 0;
      while (acc >= flock.p.dt && n++ < 60) { flock.step(); since += flock.p.dt; acc -= flock.p.dt; }
      if (n >= 60) acc = 0; // never try to catch up after a stall
      if (n || !stats) stats = measure(flock);
      if (++tick % 15 === 0) words();
      draw();
    }
    requestAnimationFrame(frame);
  }

  show(); words();
  requestAnimationFrame(frame);
  return { setRules, scatter };
}
