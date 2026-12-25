// Wonderfield · Issue 2 · Shoals. The cover: you are the shark.
//
// A shoal of 1,200 fish holds station in open water. Fish within the shark's
// reach flee it; everyone else only follows neighbours. To show how far the
// news travels, a shadow shoal swims alongside: an exact copy made the moment
// the shark arrives, sharing the same random jostling but never seeing the
// shark. A fish whose heading differs from its twin's by more than 30° is
// "swimming differently because of the shark". Nothing here is guessed.

import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/instrument-sans/index.css';
import './style.css';

import { School3D } from './worlds/flock/school3d.js';
import { ShoalView } from './worlds/flock/shoalView.js';
import { randomSeed } from './utils/random.js';
import { prefersReducedMotion } from './utils/helpers.js';
import { renderWordmarks } from './ui/wordmark.js';
import { createMenu } from './ui/menu.js';
import { renderMath } from './ui/layout.js';
import { mountBirdEyes } from './ui/birdEyes.js';
import { mountBuildShoal } from './ui/buildShoal.js';
import 'katex/dist/katex.min.css';

const $ = (id) => document.getElementById(id);
const reduced = prefersReducedMotion();

export const COVER = Object.freeze({ count: 1200 });
const DIFFER = Math.PI / 6; // 30°

const flock = new School3D(COVER, randomSeed());
flock.run(12); // let it find its shape before anyone sees it

let shadow = null;
let pointer = null;
const saw = new Uint8Array(COVER.count);
const moved = new Uint8Array(COVER.count);
let pass = { saw: 0, moved: 0, left: null };

const canvas = $('cover-sky');
const view = new ShoalView({
  canvas,
  school: flock,
  speed: () => (reduced ? 0.6 : 1),
  pointer: () => pointer,
  focus: () => (window.innerWidth > 900 ? { x: 0.64, y: 0.42 } : { x: 0.5, y: 0.36 }),
  colour: (i) => (saw[i] ? 'rgba(255, 138, 101, 0.95)' : moved[i] ? 'rgba(255, 214, 120, 0.9)' : null),
  onStep,
});

let steps = 0;
function onStep() {
  if (!shadow) return;
  shadow.step();
  if (++steps % 5) return; // count a few times a second
  let s = 0, m = 0;
  for (let i = 0; i < COVER.count; i++) {
    if (flock.alarm[i] === 1) saw[i] = 1;
    const dot = flock.vx[i] * shadow.vx[i] + flock.vy[i] * shadow.vy[i] + flock.vz[i] * shadow.vz[i];
    const na = Math.hypot(flock.vx[i], flock.vy[i], flock.vz[i]), nb = Math.hypot(shadow.vx[i], shadow.vy[i], shadow.vz[i]);
    moved[i] = Math.acos(Math.max(-1, Math.min(1, dot / (na * nb)))) > DIFFER ? 1 : 0;
    s += saw[i];
    m += moved[i] && !saw[i] ? 1 : 0;
  }
  pass.saw = s;
  pass.moved = Math.max(pass.moved, m);
  $('cover-saw').textContent = s;
  $('cover-moved').textContent = m;
  // the story, a little behind the numbers
  if (pass.left !== null && flock.time - pass.left > 6) {
    $('cover-caption').textContent = s === 0
      ? 'The shark came close, but no fish saw it, so none of them turned.'
      : `Only ${s} fish ever saw the shark. ${pass.moved} others changed course anyway, because a neighbour did, and then a neighbour’s neighbour.`;
    if (flock.time - pass.left > 25) { shadow = null; saw.fill(0); moved.fill(0); }
  } else if (pointer && s > 0) {
    $('cover-caption').textContent = m === 0
      ? `${s} fish ${s === 1 ? 'has' : 'have'} seen you. Watch what their neighbours do.`
      : `${s} fish ${s === 1 ? 'has' : 'have'} seen you. ${m} more ${m === 1 ? 'is' : 'are'} already swimming differently, and none of those saw you at all.`;
  }
}

function arrive() {
  if (shadow && pass.left === null) return;
  const s = randomSeed();
  flock.reseed(s);
  shadow = flock.clone();
  shadow.reseed(s);
  saw.fill(0); moved.fill(0);
  pass = { saw: 0, moved: 0, left: null };
  $('cover-hint').textContent = 'Now hunt. Dive at the edge of the flock.';
}

function place(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
const cover = $('cover');
cover.addEventListener('pointermove', (e) => {
  if (e.target.closest('.desk, .cover__mast, a, button')) { leave(); return; }
  if (!pointer) arrive();
  pointer = place(e);
});
cover.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' && !e.target.closest('.desk, .cover__mast, a, button')) { if (!pointer) arrive(); pointer = place(e); }
});
function leave() {
  if (!pointer) return;
  pointer = null;
  pass.left = flock.time;
  $('cover-hint').textContent = 'Watch the colours. Then go again.';
}
cover.addEventListener('pointerleave', leave);
cover.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') leave(); });
canvas.style.touchAction = 'pan-y';

renderWordmarks();
createMenu({
  base: '../',
  current: 'shoals',
  sections: [
    ['#cover', 'The shark'],
    ['#one', 'Part one · Follow one fish'],
    ['#two', 'Part two · Build your own shoal'],
    ['make-a-shape/index.html', 'Challenge · Make a Shape'],
  ],
});
void view;
mountBirdEyes(document.getElementById('figure-eyes'));
const build = mountBuildShoal(document.getElementById('figure-build'));
// links in the prose set the switches: data-rules="110" is keep apart, match, stay close
document.querySelectorAll('[data-rules]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  const [k, m, c] = a.dataset.rules.split('').map((d) => d === '1');
  build.setRules({ keepApart: k, match: m, stayClose: c });
  build.scatter();
  document.getElementById('fig-2').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
}));
renderMath();
