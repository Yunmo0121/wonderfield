// Wonderfield · Issue 1 · The Tipping Point. The challenge screen: one forest,
// one dial, the reading instrument, the player's own chart, the field notes
// in the margin, and the ending (mark, reveal, journal page).
//
// The maths lives elsewhere: the forest is the laboratory's Simulation, the
// instrument and the notes are pure modules with their own tests.

import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/instrument-sans/index.css';
import '../style.css';

import { Simulation } from '../worlds/firefly/simulation.js';
import { FireflyWorld } from '../worlds/firefly/fireflyWorld.js';
import { defaultParams, GLOBAL_RADIUS } from '../worlds/firefly/parameters.js';
import { randomSeed } from '../utils/random.js';
import { prefersReducedMotion } from '../utils/helpers.js';
import { renderWordmarks } from '../ui/wordmark.js';
import { createMenu } from '../ui/menu.js';
import { TIPPING } from './config.js';
import { Instrument } from './instrument.js';
import { FIELD_NOTES, earnedNotes, missesTheEdge, verdict, KC } from './fieldNotes.js';
import { TIPPING_CURVE } from '../data/tippingCurve.js';
import { loadPages, addPage, loadProgress, saveProgress, clearProgress } from './journal.js';

const $ = (id) => document.getElementById(id);
const f2 = (x) => x.toFixed(2);
const reduced = prefersReducedMotion();

// ------------------------------------------------------------------ state
const saved = loadProgress();
const state = saved?.readings?.length
  ? { ...saved, phase: 'reading', estimate: null }
  : freshSession();
let seenNotes = new Set(earnedNotes(state.readings).map((n) => n.id));

function freshSession(prev) {
  return {
    seed: randomSeed(),
    night: 1,
    readings: [],
    phase: 'reading', // reading | marking | revealed
    estimate: null,
    log: { started: Date.now(), firstReadingMs: null, readNow: 0, cancelled: 0, pagesBefore: prev ?? loadPages().length },
  };
}

function persist() {
  if (state.phase === 'revealed') return;
  saveProgress({ seed: state.seed, night: state.night, readings: state.readings, log: state.log });
}

// ----------------------------------------------------------------- forest
const sim = new Simulation(forestParams(TIPPING.kStart), state.seed);
function forestParams(K) {
  return {
    ...defaultParams(),
    count: TIPPING.count,
    radius: GLOBAL_RADIUS, // everyone sees everyone: the only case Kuramoto's K_c describes
    coupling: K,
    freqSpread: TIPPING.sigma,
    noise: TIPPING.noise,
    speed: TIPPING.speed,
  };
}

const instrument = new Instrument();
let lastSample = -1;
let liveR = sim.order().r;

const world = new FireflyWorld({
  canvas: $('tp-sky'),
  background: $('tp-sky-bg'),
  simulation: sim,
  display: { trails: true, glow: true, connections: false },
  interactive: false,
  onFrame: tick,
});
world.start();

function tick() {
  sim.params.speed = instrument.busy ? TIPPING.fastSpeed : TIPPING.speed;
  $('tp-ff').hidden = !instrument.busy;
  liveR = sim.order().r;
  if (instrument.busy && sim.time > lastSample + 0.05) {
    lastSample = sim.time;
    const result = instrument.push(sim.time, liveR);
    if (result) record(result);
  }
  drawMeter();
  if (instrument.busy) drawStatus();
  liveMarker();
}

// ------------------------------------------------------------- controls
const dial = $('tp-k');
dial.value = TIPPING.kStart;
dial.addEventListener('input', () => {
  const K = Number(dial.value);
  sim.setParams({ coupling: K });
  $('tp-k-value').textContent = `K = ${f2(K)}`;
  if (instrument.busy) {
    instrument.cancel();
    state.log.cancelled++;
    setStatus('Reading cancelled: the dial moved. Take a new reading when you are ready.');
    showBusy(false);
  }
});

$('tp-read').addEventListener('click', () => {
  if (state.phase !== 'reading') return;
  instrument.start(sim.time, sim.params.coupling);
  lastSample = -1;
  showBusy(true);
  drawStatus();
});

$('tp-now').addEventListener('click', () => {
  const result = instrument.readNow(sim.time, liveR);
  if (result) {
    state.log.readNow++;
    record(result);
  }
});

$('tp-night').addEventListener('click', () => {
  if (instrument.busy) instrument.cancel();
  showBusy(false);
  state.night++;
  state.seed = randomSeed();
  sim.reset(forestParams(sim.params.coupling), state.seed);
  world.clear();
  persist();
  setStatus(`Night ${state.night}: a new forest, every firefly starting at a random point in its rhythm. Same dial.`);
  renderBook();
});

function showBusy(busy) {
  $('tp-read').hidden = busy;
  $('tp-now').hidden = !busy;
}

function setStatus(text) {
  $('tp-status').textContent = text;
}

function drawStatus() {
  const p = instrument.progress(sim.time);
  if (p.phase === 'settling') {
    const drift = p.drift === null ? '' : ` · r drifted ${f2(p.drift)} in the last 10 s (settled below 0.015)`;
    setStatus(`Waiting for the forest to settle: ${Math.round(p.elapsed)} s${drift}`);
  } else if (p.phase === 'reading') {
    setStatus(`Settled after ${Math.round(instrument.settleTime)} s. Reading: ${Math.min(10, Math.floor(p.readFor))} of 10 s`);
  }
}

// ---------------------------------------------------------- live meter
function drawMeter() {
  $('tp-needle').style.left = `${(liveR * 100).toFixed(1)}%`;
  $('tp-r').textContent = f2(liveR);
}

// -------------------------------------------------------------- readings
function record(result) {
  showBusy(false);
  const reading = { ...result, night: state.night, n: state.readings.length };
  state.readings.push(reading);
  if (state.log.firstReadingMs === null) state.log.firstReadingMs = Date.now() - state.log.started;
  const kind = reading.settled ? 'settled' : 'not settled, drawn hollow';
  setStatus(`Reading ${state.readings.length}: r = ${f2(reading.r)} at K = ${f2(reading.K)}${reading.settled ? `, after ${Math.round(reading.settleTime)} s to settle` : ' (read early, not settled: no field notes for this one)'}.`);
  announce(`K ${f2(reading.K)}, r ${f2(reading.r)}, ${kind}.`);
  persist();
  renderBook();
}

function announce(text) {
  const a = $('tp-announce');
  a.textContent = '';
  setTimeout(() => { a.textContent = text; }, 30);
}

// ------------------------------------------------------------------ chart
const W = 560;
const H = 380;
const M = { l: 48, r: 18, t: 20, b: 46 };
const X = (K) => M.l + (K / TIPPING.kMax) * (W - M.l - M.r);
const Y = (r) => M.t + (1 - r) * (H - M.t - M.b);
const chart = $('tp-chart');

function chartSvg() {
  const settled = state.readings.filter((x) => x.settled);
  const ticksX = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2];
  const ticksY = [0, 0.25, 0.5, 0.75, 1];
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Your chart: synchrony r against coupling K, one point per reading">`;
  // grid and axes
  for (const r of ticksY) s += `<line class="c-grid" x1="${M.l}" x2="${W - M.r}" y1="${Y(r)}" y2="${Y(r)}"/><text class="c-tick" x="${M.l - 8}" y="${Y(r) + 4}" text-anchor="end">${r}</text>`;
  for (const k of ticksX) s += `<text class="c-tick" x="${X(k)}" y="${H - M.b + 18}" text-anchor="middle">${k.toFixed(1)}</text>`;
  s += `<line class="c-axis" x1="${M.l}" x2="${W - M.r}" y1="${Y(0)}" y2="${Y(0)}"/>`;
  s += `<text class="c-label" x="${M.l}" y="${M.t - 6}">synchrony r</text>`;
  s += `<text class="c-label" x="${W - M.r}" y="${H - 8}" text-anchor="end">coupling K</text>`;

  // the hint, when every reading has avoided the edge
  if (state.phase === 'reading' && missesTheEdge(state.readings)) {
    const lo = Math.max(...settled.filter((x) => x.K < KC).map((x) => x.K), 0);
    const hi = Math.min(...settled.filter((x) => x.K > KC).map((x) => x.K), TIPPING.kMax);
    s += `<rect class="c-gap" x="${X(lo)}" y="${M.t}" width="${X(hi) - X(lo)}" height="${Y(0) - M.t}"/>`;
    s += `<text class="c-gap-text" x="${(X(lo) + X(hi)) / 2}" y="${M.t + 18}" text-anchor="middle">the interesting part is somewhere in here</text>`;
  }

  // the reveal: theory, tipping point
  if (state.phase === 'revealed') {
    const pts = [[0, 0], [KC, 0], ...TIPPING_CURVE.filter(([K]) => K <= TIPPING.kMax)];
    s += `<g class="c-reveal${reduced ? '' : ' is-fading'}">`;
    s += `<path class="c-theory" d="M${pts.map(([K, r]) => `${X(K).toFixed(1)},${Y(r).toFixed(1)}`).join('L')}"/>`;
    s += `<line class="c-kc" x1="${X(KC)}" x2="${X(KC)}" y1="${M.t}" y2="${Y(0)}"/>`;
    s += `<text class="c-kc-text" x="${X(KC) + 6}" y="${Y(0.04)}">tipping point 0.425</text>`;
    s += `<text class="c-theory-text" x="${X(1.25)}" y="${Y(0.97) + 22}" text-anchor="end">Kuramoto’s theory</text>`;
    s += '</g>';
  }

  // the player's estimate
  if (state.phase !== 'reading' && state.estimate !== null) {
    const x = X(state.estimate);
    const left = state.estimate > 0.9;
    s += `<g class="c-est"><line x1="${x}" x2="${x}" y1="${M.t}" y2="${Y(0)}"/><text x="${left ? x - 6 : x + 6}" y="${M.t + 12}" text-anchor="${left ? 'end' : 'start'}">your estimate ${f2(state.estimate)}</text></g>`;
    if (state.phase === 'marking') s += `<rect class="c-hit" x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${Y(0) - M.t}"/>`;
  }

  // the readings
  for (const x of state.readings) {
    const old = x.night !== state.night ? ' is-old' : '';
    const cls = x.settled ? 'c-pt' : 'c-pt is-hollow';
    s += `<g class="${cls}${old}"><line x1="${X(x.K)}" x2="${X(x.K)}" y1="${Y(Math.min(1, x.r + x.sd))}" y2="${Y(Math.max(0, x.r - x.sd))}"/><circle cx="${X(x.K)}" cy="${Y(x.r)}" r="5.5"><title>Night ${x.night}: K = ${f2(x.K)}, r = ${f2(x.r)}${x.settled ? '' : ' (not settled)'}</title></circle></g>`;
  }

  // where the dial is now, and what the forest is doing
  s += '<g class="c-live" id="tp-live"><line/><circle r="7"/></g>';
  s += '</svg>';
  return s;
}

function liveMarker() {
  const g = document.getElementById('tp-live');
  if (!g) return;
  const show = state.phase === 'reading';
  g.style.display = show ? '' : 'none';
  if (!show) return;
  const K = sim.params.coupling;
  const line = g.querySelector('line');
  line.setAttribute('x1', X(K)); line.setAttribute('x2', X(K));
  line.setAttribute('y1', Y(0)); line.setAttribute('y2', Y(0) + 8);
  const c = g.querySelector('circle');
  c.setAttribute('cx', X(K)); c.setAttribute('cy', Y(liveR));
}

// drag the estimate line
chart.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'marking') return;
  chart.setPointerCapture(e.pointerId);
  moveEstimate(e);
});
chart.addEventListener('pointermove', (e) => {
  if (state.phase === 'marking' && chart.hasPointerCapture(e.pointerId)) moveEstimate(e);
});
function moveEstimate(e) {
  const svg = chart.querySelector('svg');
  const box = svg.getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * W;
  const K = Math.round(((x - M.l) / (W - M.l - M.r)) * TIPPING.kMax * 100) / 100;
  setEstimate(Math.min(TIPPING.kMax, Math.max(0, K)));
}
function setEstimate(K) {
  state.estimate = K;
  $('tp-estimate').value = K;
  $('tp-estimate-value').textContent = `K = ${f2(K)}`;
  chart.innerHTML = chartSvg();
}

// ------------------------------------------------------------- the book
function renderBook() {
  chart.innerHTML = chartSvg();
  liveMarker();

  const settled = state.readings.filter((x) => x.settled).length;
  const total = state.readings.length;
  $('tp-meta').textContent = `Night ${state.night} · ${total ? `${total} reading${total === 1 ? '' : 's'}, ${settled} settled` : 'no readings yet'}`;

  // table alternative for screen readers
  $('tp-table').querySelector('tbody').innerHTML = state.readings
    .map((x) => `<tr><td>${x.night}</td><td>${f2(x.K)}</td><td>${f2(x.r)}</td><td>${x.settled ? 'yes' : 'no'}</td></tr>`)
    .join('');

  // field notes, in the order they were found, then blank lines
  const notes = earnedNotes(state.readings);
  const fresh = notes.filter((n) => !seenNotes.has(n.id));
  const list = $('tp-notes');
  const open = new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  const newest = notes.at(-1)?.id;
  list.innerHTML = notes.map((n) => `
      <li class="tp-note${fresh.includes(n) ? ' is-new' : ''}">
        <details data-id="${n.id}"${fresh.length ? (fresh.includes(n) ? ' open' : '') : open.has(n.id) || (!open.size && n.id === newest) ? ' open' : ''}>
          <summary>${n.title}</summary>
          <p>${n.text}</p>
          <a href="${n.link[0]}">Read more: ${n.link[1]}</a>
        </details>
      </li>`).join('')
    + Array.from({ length: FIELD_NOTES.length - notes.length }, () => '<li class="tp-note is-blank"><span>not yet found</span></li>').join('');
  $('tp-notes-count').textContent = `${notes.length} of ${FIELD_NOTES.length}`;
  if (fresh.length) {
    announce(`New field note: ${fresh.map((n) => n.title).join(', ')}.`);
    fresh.forEach((n) => seenNotes.add(n.id));
  }

  // the way to the ending
  const enough = settled >= TIPPING.minReadings;
  $('tp-mark').disabled = !enough;
  $('tp-need').textContent = enough
    ? 'You have enough to make a case. More readings near the edge make it stronger.'
    : `Four settled readings needed (${settled} so far).`;
  $('tp-foot').hidden = state.phase !== 'reading';
  $('tp-mark-panel').hidden = state.phase !== 'marking';
  $('tp-end').hidden = state.phase !== 'revealed';
  for (const b of ['tp-read', 'tp-night']) $(b).disabled = state.phase !== 'reading';
  dial.disabled = state.phase !== 'reading';

  if (state.phase === 'reading' && missesTheEdge(state.readings) && !state.hinted) {
    state.hinted = true;
    setStatus('Your readings are all far from where anything happens. The shaded part of your chart is where to look.');
  }
}

// ------------------------------------------------------------- the ending
$('tp-mark').addEventListener('click', () => {
  if (instrument.busy) { instrument.cancel(); showBusy(false); }
  state.phase = 'marking';
  setEstimate(state.estimate ?? guessMiddle());
  renderBook();
  setStatus('Mark your estimate in the journal.');
  $('tp-estimate').focus();
});
// start the line in the middle of the chart's range, not near the answer
const guessMiddle = () => 0.65;

$('tp-estimate').addEventListener('input', (e) => setEstimate(Number(e.target.value)));
$('tp-mark-cancel').addEventListener('click', () => {
  state.phase = 'reading';
  renderBook();
  setStatus('Back to the forest. Take more readings, then mark again.');
});

$('tp-confirm').addEventListener('click', () => {
  state.phase = 'revealed';
  const v = verdict(state.readings, state.estimate);
  $('tp-verdict-1').textContent = v.estimateSentence;
  $('tp-verdict-2').textContent = v.evidenceSentence;
  const notes = earnedNotes(state.readings);
  $('tp-end-notes').textContent = `This page has ${notes.length} of ${FIELD_NOTES.length} field notes.${notes.length < FIELD_NOTES.length ? ' The rest are still out there, on other nights.' : ' You found every one.'}`;
  state.log.error = v.error;
  addPage({
    date: new Date().toISOString(),
    estimate: state.estimate,
    error: v.error,
    notes: notes.map((n) => n.id),
    readings: state.readings.map(({ K, r, settled, night }) => ({ K, r, settled, night })),
  });
  clearProgress();
  renderBook();
  renderJournal();
  setStatus('The forest keeps flashing. Start a new page whenever you like.');
  announce(`${v.estimateSentence} ${v.evidenceSentence}`);
  $('tp-end').scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
});

$('tp-again').addEventListener('click', () => {
  Object.assign(state, freshSession());
  state.hinted = false;
  seenNotes = new Set();
  sim.reset(forestParams(Number(dial.value)), state.seed);
  world.clear();
  $('tp-copied').textContent = '';
  renderBook();
  setStatus('A new page and a new night. Set the dial, then take a reading.');
});

// playtest summary: everything the design doc's playtest table measures
$('tp-copy').addEventListener('click', async () => {
  const s = state.readings.filter((x) => x.settled);
  const near = s.filter((x) => Math.abs(x.K - KC) / KC <= 0.2).length;
  const text = [
    'Wonderfield · The Tipping Point · playtest summary',
    `time to first reading: ${state.log.firstReadingMs === null ? 'n/a' : `${Math.round(state.log.firstReadingMs / 1000)} s`}`,
    `readings: ${state.readings.length} (${s.length} settled, ${state.log.readNow} read early, ${state.log.cancelled} cancelled)`,
    `readings within 20% of the tipping point: ${near}`,
    `nights: ${state.night}`,
    `field notes: ${earnedNotes(state.readings).map((n) => n.title).join(', ') || 'none'}`,
    `estimate: ${f2(state.estimate)} (${Math.round((state.log.error ?? 0) * 100)}% from 0.425)`,
    `minutes played: ${((Date.now() - state.log.started) / 60000).toFixed(1)}`,
    `journal pages before this one: ${state.log.pagesBefore}`,
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('tp-copied').textContent = 'Copied. Paste it back to whoever sent you the link.';
  } catch {
    $('tp-copied').textContent = text;
  }
});

// ------------------------------------------------------------ the journal
function renderJournal() {
  const pages = loadPages();
  $('tp-journal').hidden = !pages.length;
  $('tp-pages').innerHTML = pages.map((p) => {
    const date = new Date(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const w = 150; const h = 64;
    const x = (K) => (K / TIPPING.kMax) * w;
    const y = (r) => 4 + (1 - r) * (h - 8);
    const dots = p.readings.map((d) => `<circle cx="${x(d.K).toFixed(1)}" cy="${y(d.r).toFixed(1)}" r="2.6" class="${d.settled ? '' : 'is-hollow'}"/>`).join('');
    return `<li>
      <svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><line class="j-axis" x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}"/><line class="j-est" x1="${x(p.estimate)}" x2="${x(p.estimate)}" y1="0" y2="${h}"/>${dots}</svg>
      <div><b>${date}</b><span>${p.readings.length} readings · estimate ${f2(p.estimate)}, ${Math.round(p.error * 100)}% off · ${p.notes.length} of ${FIELD_NOTES.length} notes</span></div>
    </li>`;
  }).join('');
}

// ------------------------------------------------------------------ start
renderWordmarks();
createMenu({
  base: '../../',
  current: 'synchrony',
  sections: [
    ['../index.html#dial', 'The listening dial'],
    ['../index.html#lab', 'The laboratory'],
    ['../index.html#tipping', 'The tipping point, explained'],
    ['#tp-title', 'Challenge · The Tipping Point'],
  ],
});
if (saved?.readings?.length) setStatus(`Welcome back. Your ${saved.readings.length} reading${saved.readings.length === 1 ? ' is' : 's are'} still in the journal; the forest has started a fresh night with the same seed.`);
renderBook();
renderJournal();
