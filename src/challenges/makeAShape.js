// Wonderfield · Issue 2 preview · Make a Shape. The challenge screen: one
// flock (two in stage 2), two dials each, the reading instrument, the (P, M)
// map, three stamps, field notes and the journal page.

import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/instrument-sans/index.css';
import '../style.css';

import { ZoneFlock } from '../worlds/flock/zoneModel.js';
import { FlockView } from '../worlds/flock/flockView.js';
import { randomSeed } from '../utils/random.js';
import { prefersReducedMotion } from '../utils/helpers.js';
import { renderWordmarks } from '../ui/wordmark.js';
import { createMenu } from '../ui/menu.js';
import {
  SHAPE, SHAPE_WORDS, SHAPE_NOTES, classify, ShapeInstrument, MindWatcher,
  sameRulesTwoShapes, sameRulesSameShape, earnedShapeNotes,
} from './shapes.js';

const $ = (id) => document.getElementById(id);
const f1 = (x) => x.toFixed(1);
const f2 = (x) => x.toFixed(2);
const reduced = prefersReducedMotion();
const JOURNAL = 'wf-shapes-journal';

// ------------------------------------------------------------------ state
const state = freshState();
function freshState() {
  return { stage: 1, readings: [], switches: [], solved: false, nearMisses: 0, stamps: {}, finished: false, started: Date.now() };
}

// ------------------------------------------------------------------ flocks
const flocks = [];
function makeFlock(id, rules) {
  const host = document.createElement('div');
  host.className = 'ms-flock';
  host.innerHTML = `
    <div class="stage ms-stage">
      <canvas role="img" aria-label="Shoal ${id}: a hundred fish seen from above, following three rules"></canvas>
      <span class="ms-tag">Shoal ${id}</span>
      <span class="tp-ff" hidden>fast-forward ×${SHAPE.fastSpeed}</span>
    </div>
    <div class="tp-controls">
      <div class="tp-dial">
        <label for="ms-${id}-o">Match: how far each fish looks to match headings, <i>Δo</i></label>
        <input type="range" id="ms-${id}-o" min="0" max="${SHAPE.dOriMax}" step="0.5" value="${rules.dOri}" />
        <div class="tp-dial__ends"><span>no one</span><output for="ms-${id}-o">Δo = ${f1(rules.dOri)}</output><span>far</span></div>
      </div>
      <div class="tp-dial">
        <label for="ms-${id}-a">Stay close: how far beyond that it looks for company, <i>Δa</i></label>
        <input type="range" id="ms-${id}-a" min="${SHAPE.dAttMin}" max="${SHAPE.dAttMax}" step="0.5" value="${rules.dAtt}" />
        <div class="tp-dial__ends"><span>near</span><output for="ms-${id}-a">Δa = ${f1(rules.dAtt)}</output><span>far</span></div>
      </div>
      <div class="ms-meters" aria-hidden="true">
        <span>heading together <i>P</i> <b data-p>0.00</b></span>
        <span>circling <i>M</i> <b data-m>0.00</b></span>
      </div>
      <div class="tp-buttons">
        <button class="tp-btn tp-btn--glow" type="button" data-read>Take a reading</button>
        <button class="tp-btn" type="button" data-scatter>Scatter</button>
      </div>
      <p class="tp-status" data-status>Watch the shoal for a while, then take a reading.</p>
    </div>`;
  $('ms-fields').append(host);

  const model = new ZoneFlock({ count: SHAPE.count, ...rules }, randomSeed());
  const fl = {
    id, host, model,
    inst: new ShapeInstrument(),
    watcher: new MindWatcher(),
    last: null, // latest reading { shape, dOri, dAtt, fresh }
    trail: [],
    avg: [],
    live: { P: 0, M: 0 },
    steps: 0,
    q: (sel) => host.querySelector(sel),
  };
  fl.view = new FlockView({
    canvas: fl.q('canvas'),
    flock: model,
    speed: () => (fl.inst.busy ? SHAPE.fastSpeed : reduced ? 1.5 : SHAPE.speed),
    onStep: (t) => onStep(fl, t),
    showZones: () => true,
  });

  const dO = fl.q(`#ms-${id}-o`);
  const dA = fl.q(`#ms-${id}-a`);
  const onDial = () => {
    model.set({ dOri: Number(dO.value), dAtt: Number(dA.value) });
    fl.q(`output[for="ms-${id}-o"]`).textContent = `Δo = ${f1(model.p.dOri)}`;
    fl.q(`output[for="ms-${id}-a"]`).textContent = `Δa = ${f1(model.p.dAtt)}`;
    if (fl.last) fl.last.fresh = false;
    fl.watcher.reset();
    if (fl.inst.busy) { fl.inst.cancel(); busy(fl, false); status(fl, 'Reading cancelled: the rules changed. The shoal keeps swimming with the new ones.'); }
  };
  dO.addEventListener('input', onDial);
  dA.addEventListener('input', onDial);
  fl.q('[data-read]').addEventListener('click', () => {
    fl.inst.start(model.time);
    busy(fl, true);
  });
  fl.q('[data-scatter]').addEventListener('click', () => {
    model.scatter(randomSeed());
    fl.view.recentre();
    fl.trail = []; fl.avg = [];
    fl.watcher.reset();
    if (fl.last) fl.last.fresh = false;
    if (fl.inst.busy) { fl.inst.cancel(); busy(fl, false); }
    status(fl, 'Scattered: the same rules, a fresh start from a random swarm.');
  });
  flocks.push(fl);
  return fl;
}

function busy(fl, on) {
  fl.q('[data-read]').hidden = on;
  fl.q('.tp-ff').hidden = !on;
}
function status(fl, text) { fl.q('[data-status]').textContent = text; }

/** Called after every model step (10 per simulated second). */
function onStep(fl, t) {
  const { P, M } = fl.model.order();
  fl.live = { P, M };
  // a 5-second running mean, for the map's trail and the mind watcher
  fl.avg.push({ t, P, M });
  while (fl.avg.length && fl.avg[0].t < t - 5) fl.avg.shift();
  if (++fl.steps % 10 === 0) { // once per simulated second
    const mP = fl.avg.reduce((s, x) => s + x.P, 0) / fl.avg.length;
    const mM = fl.avg.reduce((s, x) => s + x.M, 0) / fl.avg.length;
    fl.trail.push([mP, mM]);
    if (fl.trail.length > 40) fl.trail.shift();
    const ev = fl.watcher.push(t, classify(mP, mM));
    if (ev && !state.finished) {
      state.switches.push({ ...ev, dOri: fl.model.p.dOri, dAtt: fl.model.p.dAtt });
      announce(`Shoal ${fl.id} changed by itself, from ${SHAPE_WORDS[ev.from]} to ${SHAPE_WORDS[ev.to]}.`);
      renderNotes();
    }
  }
  if (fl.inst.busy) {
    const res = fl.inst.push(t, P, M);
    if (res) record(fl, res);
  }
}

// --------------------------------------------------------------- readings
function record(fl, res) {
  busy(fl, false);
  const groups = fl.model.groups();
  const shape = classify(res.P, res.M, groups);
  const r = { ...res, shape, groups, dOri: fl.model.p.dOri, dAtt: fl.model.p.dAtt, flock: fl.id, n: state.readings.length };
  state.readings.push(r);
  fl.last = { shape, dOri: r.dOri, dAtt: r.dAtt, fresh: true };
  const extra = shape === 'split' ? ` (${groups} separate groups)` : '';
  status(fl, `Reading: ${SHAPE_WORDS[shape]}${extra}. P = ${f2(r.P)}, M = ${f2(r.M)}, after ${Math.round(r.settleTime)} s to settle.`);
  announce(`Shoal ${fl.id}: ${SHAPE_WORDS[shape]}. P ${f2(r.P)}, M ${f2(r.M)}.`);

  if (state.stage === 1 && ['swarm', 'mill', 'school'].includes(shape) && !state.stamps[shape]) {
    state.stamps[shape] = { dOri: r.dOri, dAtt: r.dAtt };
    if (state.stamps.swarm && state.stamps.mill && state.stamps.school) setTimeout(enterStage2, 600);
  }
  if (state.stage === 2) checkStage2();
  renderBook();
}

function checkStage2() {
  const [a, b] = flocks.map((f) => f.last);
  if (sameRulesTwoShapes(a, b)) {
    state.solved = true;
    finish();
  } else if (sameRulesSameShape(a, b)) {
    state.nearMisses++;
    a.fresh = false; b.fresh = false; // count each near miss once
    if (state.nearMisses >= 2) $('ms-nudge').hidden = false;
  }
}

function enterStage2() {
  state.stage = 2;
  document.body.classList.add('is-stage2');
  const A = flocks[0];
  makeFlock('B', { ...SHAPE.start });
  A.view.recentre();
  $('ms-stage2').hidden = false;
  $('ms-meta').textContent = 'Stage 2 · two shoals, one recipe';
  announce('All three stamps. Stage two: a second shoal has appeared.');
  renderBook();
}

function finish() {
  state.finished = true;
  const notes = earnedShapeNotes(state.readings, { switches: state.switches, solved: state.solved });
  $('ms-stage2').hidden = true;
  $('ms-end').hidden = false;
  if (state.solved) {
    const a = flocks[0].last; const b = flocks[1].last;
    $('ms-end-title').textContent = 'Same rules, two shapes';
    $('ms-end-text').textContent = `Shoal A is ${SHAPE_WORDS[a.shape]} and shoal B is ${SHAPE_WORDS[b.shape]}, with Δo ≈ ${f1(a.dOri)} and Δa ≈ ${f1(a.dAtt)} for both. The rules alone did not decide the shape; where each shoal came from did. This page has ${notes.length} of ${SHAPE_NOTES.length} field notes.`;
  } else {
    $('ms-end-title').textContent = 'A page left open';
    $('ms-end-text').textContent = `You made ${Object.keys(state.stamps).length} of the three shapes${state.stage === 2 ? ', and the two shoals have not yet held different shapes with the same rules' : ''}. That puzzle stays open for another evening. This page has ${notes.length} of ${SHAPE_NOTES.length} field notes.`;
  }
  savePage(notes);
  renderBook();
  renderJournal();
  $('ms-end').scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
}

$('ms-finish').addEventListener('click', finish);
$('ms-again').addEventListener('click', () => {
  Object.assign(state, freshState());
  document.body.classList.remove('is-stage2');
  while (flocks.length > 1) flocks.pop().host.remove();
  const A = flocks[0];
  A.model.set({ ...SHAPE.start });
  A.q('#ms-A-o').value = SHAPE.start.dOri; A.q('#ms-A-a').value = SHAPE.start.dAtt;
  A.q('#ms-A-o').dispatchEvent(new Event('input'));
  A.q('[data-scatter]').click();
  A.last = null;
  $('ms-end').hidden = true; $('ms-stage2').hidden = true; $('ms-nudge').hidden = true;
  $('ms-meta').textContent = 'Stage 1 · three shapes';
  seen = new Set();
  renderBook();
});

function announce(text) {
  const a = $('ms-announce');
  a.textContent = '';
  setTimeout(() => { a.textContent = text; }, 30);
}

// --------------------------------------------------------------- the map
const MAP = 300;
const MX = (P) => 34 + P * (MAP - 48);
const MY = (M) => MAP - 34 - M * (MAP - 48);
const GLYPH = {
  swarm: (x, y) => `<g class="g-swarm" transform="translate(${x},${y})"><circle cx="-3" cy="1" r="2.2"/><circle cx="2.5" cy="-2" r="2.2"/><circle cx="2" cy="3" r="2.2"/></g>`,
  mill: (x, y) => `<circle class="g-mill" cx="${x}" cy="${y}" r="5"/>`,
  school: (x, y) => `<path class="g-school" d="M${x - 6},${y}H${x + 5}M${x + 1},${y - 4}L${x + 6},${y}L${x + 1},${y + 4}"/>`,
  split: (x, y) => `<path class="g-split" d="M${x - 5},${y - 5}L${x + 5},${y + 5}M${x - 5},${y + 5}L${x + 5},${y - 5}"/>`,
  unclear: (x, y) => `<circle class="g-unclear" cx="${x}" cy="${y}" r="3"/>`,
};

function mapSvg() {
  let s = `<svg viewBox="0 0 ${MAP} ${MAP}" role="img" aria-label="Map of the shoal's shape: heading together P across, circling M up">`;
  s += `<rect class="r-mill" x="${MX(0)}" y="${MY(1)}" width="${MX(1) - MX(0)}" height="${MY(0.5) - MY(1)}"/>`;
  s += `<rect class="r-school" x="${MX(0.6)}" y="${MY(0.5)}" width="${MX(1) - MX(0.6)}" height="${MY(0) - MY(0.5)}"/>`;
  s += `<rect class="r-swarm" x="${MX(0)}" y="${MY(0.35)}" width="${MX(0.35) - MX(0)}" height="${MY(0) - MY(0.35)}"/>`;
  s += `<text class="r-text" x="${MX(0.5)}" y="${MY(0.78)}" text-anchor="middle">mill</text>`;
  s += `<text class="r-text" x="${MX(0.8)}" y="${MY(0.22)}" text-anchor="middle">school</text>`;
  s += `<text class="r-text" x="${MX(0.175)}" y="${MY(0.15)}" text-anchor="middle">swarm</text>`;
  s += `<line class="r-axis" x1="${MX(0)}" x2="${MX(1)}" y1="${MY(0)}" y2="${MY(0)}"/><line class="r-axis" x1="${MX(0)}" x2="${MX(0)}" y1="${MY(0)}" y2="${MY(1)}"/>`;
  s += `<text class="r-tick" x="${MX(0)}" y="${MY(0) + 15}" text-anchor="middle">0</text><text class="r-tick" x="${MX(1)}" y="${MY(0) + 15}" text-anchor="middle">1</text><text class="r-tick" x="${MX(0) - 8}" y="${MY(1) + 4}" text-anchor="end">1</text>`;
  s += `<text class="r-label" x="${MX(0.5)}" y="${MAP - 4}" text-anchor="middle">heading together, P</text>`;
  s += `<text class="r-label" transform="translate(11 ${MY(0.5)}) rotate(-90)" text-anchor="middle">circling, M</text>`;
  for (const r of state.readings) s += `<g class="m-read${r.flock === 'B' ? ' is-b' : ''}">${GLYPH[r.shape](MX(r.P), MY(r.M))}<title>Shoal ${r.flock}: ${SHAPE_WORDS[r.shape]}, Δo ${f1(r.dOri)}, Δa ${f1(r.dAtt)}</title></g>`;
  for (const fl of flocks) s += `<g class="m-live${fl.id === 'B' ? ' is-b' : ''}" data-live="${fl.id}"><path/><circle r="5.5"/></g>`;
  return `${s}</svg>`;
}

function drawLive() {
  for (const fl of flocks) {
    const g = document.querySelector(`[data-live="${fl.id}"]`);
    if (!g || !fl.trail.length) continue;
    g.querySelector('path').setAttribute('d', `M${fl.trail.map(([P, M]) => `${MX(P).toFixed(1)},${MY(M).toFixed(1)}`).join('L')}`);
    const [P, M] = fl.trail.at(-1);
    const c = g.querySelector('circle');
    c.setAttribute('cx', MX(P)); c.setAttribute('cy', MY(M));
    fl.q('[data-p]').textContent = f2(fl.live.P);
    fl.q('[data-m]').textContent = f2(fl.live.M);
    if (fl.inst.busy) {
      const p = fl.inst.progress(fl.model.time);
      status(fl, p.phase === 'settling'
        ? `Waiting for the shoal to settle: ${Math.round(p.elapsed)} s${p.drift === null ? '' : ` · its shape drifted ${f2(p.drift)} in the last 10 s (settled below ${SHAPE.settleTolerance})`}`
        : `Settled after ${Math.round(fl.inst.settleTime)} s. Reading: ${Math.min(10, Math.floor(p.readFor))} of 10 s`);
    }
  }
  if (flocks[0]?.trail.length) {
    $('ms-map-read').textContent = flocks.map((fl) => {
      const [P, M] = fl.trail.at(-1) ?? [0, 0];
      return `Shoal ${fl.id}: P ${f2(P)}, M ${f2(M)}, ${SHAPE_WORDS[classify(P, M)]}`;
    }).join(' · ');
  }
  requestAnimationFrame(drawLive);
}

// --------------------------------------------------------------- the book
const STAMP_ART = {
  swarm: '<svg viewBox="0 0 40 40" aria-hidden="true"><g class="g-swarm"><circle cx="13" cy="20" r="4"/><circle cx="22" cy="14" r="4"/><circle cx="25" cy="25" r="4"/><circle cx="17" cy="28" r="3"/><circle cx="29" cy="18" r="3"/></g></svg>',
  mill: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="g-mill" cx="20" cy="20" r="11"/><path class="g-school" d="M20,9 l4,-3 M20,9 l4,3"/></svg>',
  school: '<svg viewBox="0 0 40 40" aria-hidden="true"><path class="g-school" d="M8,20H31M24,13L31,20L24,27"/></svg>',
};
let seen = new Set();

function renderBook() {
  $('ms-map').innerHTML = mapSvg();
  $('ms-stamps').innerHTML = ['swarm', 'mill', 'school'].map((k) => {
    const got = state.stamps[k];
    return `<div class="ms-stamp${got ? ' is-got' : ''}">${STAMP_ART[k]}<b>${k[0].toUpperCase() + k.slice(1)}</b><span>${got ? `Δo ${f1(got.dOri)} · Δa ${f1(got.dAtt)}` : 'not yet'}</span></div>`;
  }).join('');
  renderNotes();
}

function renderNotes() {
  const notes = earnedShapeNotes(state.readings, { switches: state.switches, solved: state.solved });
  const fresh = notes.filter((n) => !seen.has(n.id));
  const list = $('ms-notes');
  const open = new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  const newest = notes.at(-1)?.id;
  list.innerHTML = notes.map((n) => `
    <li class="tp-note${fresh.includes(n) ? ' is-new' : ''}">
      <details data-id="${n.id}"${fresh.length ? (fresh.includes(n) ? ' open' : '') : open.has(n.id) || (!open.size && n.id === newest) ? ' open' : ''}>
        <summary>${n.title}</summary>
        <p>${n.text}</p>
        ${n.link ? `<a href="${n.link[0]}">Read more: ${n.link[1]}</a>` : ''}
      </details>
    </li>`).join('')
    + Array.from({ length: SHAPE_NOTES.length - notes.length }, () => '<li class="tp-note is-blank"><span>not yet found</span></li>').join('');
  $('ms-notes-count').textContent = `${notes.length} of ${SHAPE_NOTES.length}`;
  if (fresh.length) {
    announce(`New field note: ${fresh.map((n) => n.title).join(', ')}.`);
    fresh.forEach((n) => seen.add(n.id));
  }
}

// ------------------------------------------------------------- journal
function loadPages() {
  try { return JSON.parse(localStorage.getItem(JOURNAL) ?? '[]'); } catch { return []; }
}
function savePage(notes) {
  const page = { date: new Date().toISOString(), stamps: state.stamps, solved: state.solved, notes: notes.map((n) => n.id), readings: state.readings.length };
  try { localStorage.setItem(JOURNAL, JSON.stringify([page, ...loadPages()].slice(0, 30))); } catch { /* storage unavailable */ }
}
function renderJournal() {
  const pages = loadPages();
  $('ms-journal').hidden = !pages.length;
  $('ms-pages').innerHTML = pages.map((p) => {
    const date = new Date(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const art = ['swarm', 'mill', 'school'].map((k) => `<span class="ms-mini${p.stamps[k] ? ' is-got' : ''}">${STAMP_ART[k]}</span>`).join('');
    return `<li><div class="ms-minis">${art}</div><div><b>${date}</b><span>${p.readings} readings · ${p.solved ? 'same rules, two shapes' : 'two-shoal puzzle open'} · ${p.notes.length} of ${SHAPE_NOTES.length} notes</span></div></li>`;
  }).join('');
}

// ------------------------------------------------------------------ start
renderWordmarks();
createMenu({
  base: '../../',
  current: 'shoals',
  sections: [
    ['#ms-title', 'Challenge · Make a Shape'],
    ['../../synchrony/tipping-point/index.html', 'Issue 1 challenge · The Tipping Point'],
  ],
});
makeFlock('A', { ...SHAPE.start });
renderBook();
renderJournal();
requestAnimationFrame(drawLive);
