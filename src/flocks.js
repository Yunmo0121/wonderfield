// Wonderfield · Issue 2 · Flocks. The cover: you are the falcon.
//
// A murmuration of 400 birds flies over a dusk sky. Birds within the falcon's
// reach flee it; everyone else only follows neighbours. To show how far the
// news travels, a shadow flock flies alongside: an exact copy made the moment
// the falcon arrives, sharing the same random jostling but never seeing the
// falcon. A bird whose heading differs from its twin's by more than 30° is
// "flying differently because of the falcon". Nothing here is guessed.

import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/instrument-sans/index.css';
import './style.css';

import { Murmuration } from './worlds/flock/murmuration.js';
import { MurmurView } from './worlds/flock/murmurView.js';
import { randomSeed } from './utils/random.js';
import { prefersReducedMotion } from './utils/helpers.js';
import { renderWordmarks } from './ui/wordmark.js';
import { createMenu } from './ui/menu.js';
import { renderMath } from './ui/layout.js';
import { mountBirdEyes } from './ui/birdEyes.js';
import 'katex/dist/katex.min.css';

const $ = (id) => document.getElementById(id);
const reduced = prefersReducedMotion();

export const COVER = Object.freeze({ count: 1200 });
const DIFFER = Math.PI / 6; // 30°

const flock = new Murmuration(COVER, randomSeed());
flock.run(12); // let it find its shape before anyone sees it

let shadow = null;
let pointer = null;
const saw = new Uint8Array(COVER.count);
const moved = new Uint8Array(COVER.count);
let pass = { saw: 0, moved: 0, left: null };

const canvas = $('cover-sky');
const view = new MurmurView({
  canvas,
  flock,
  speed: () => (reduced ? 0.6 : 1),
  pointer: () => pointer,
  focus: () => (window.innerWidth > 900 ? { x: 0.68, y: 0.44 } : { x: 0.5, y: 0.36 }),
  colour: (i) => (saw[i] ? 'rgba(178, 66, 28, 0.9)' : moved[i] ? 'rgba(36, 86, 160, 0.85)' : null),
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
      ? 'The falcon came close, but no bird saw it, so none of them turned.'
      : `Only ${s} bird${s === 1 ? '' : 's'} ever saw the falcon. ${pass.moved} others changed course anyway, because a neighbour did, and then a neighbour’s neighbour.`;
    if (flock.time - pass.left > 25) { shadow = null; saw.fill(0); moved.fill(0); }
  } else if (pointer && s > 0) {
    $('cover-caption').textContent = m === 0
      ? `${s} bird${s === 1 ? ' has' : 's have'} seen you. Watch what their neighbours do.`
      : `${s} bird${s === 1 ? ' has' : 's have'} seen you. ${m} more ${m === 1 ? 'is' : 'are'} already flying differently, and none of those saw you at all.`;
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
  current: 'flocks',
  sections: [
    ['#cover', 'The falcon'],
    ['#one', 'Part one · Follow one bird'],
    ['make-a-shape/index.html', 'Challenge · Make a Shape'],
  ],
});
void view;
mountBirdEyes(document.getElementById('figure-eyes'));
renderMath();
