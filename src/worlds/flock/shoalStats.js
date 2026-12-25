// What Part two measures about a shoal in a wrap-around box. Shared by the
// figure, the experiment script (scripts/shoal-rules.mjs) and the tests, so the
// numbers a reader sees are computed exactly as the numbers in the article.
//
//   P        how much they agree on a direction: |mean heading|, 0 to 1
//   nearest  mean distance to each fish's nearest neighbour, in body lengths
//   overlap  share of fish whose nearest neighbour is closer than OVERLAP
//   largest  share of fish in the biggest cluster, where two fish are linked
//            when closer than LINK (clusters are the connected pieces)
//
// Distances use the minimum image: across the edge of the box if that is
// shorter. O(N²), which is nothing for the sixty fish of Figure 2.

import { nearest } from './zoneModel.js';

export const LINK = 2;       // body lengths
export const OVERLAP = 0.3;  // body lengths: closer than this, two fish overlap

export function measure(f) {
  const n = f.x.length, L = f.p.box;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const best = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(nearest(f.x[j] - f.x[i], L), nearest(f.y[j] - f.y[i], L));
      if (d < best[i]) best[i] = d;
      if (d < best[j]) best[j] = d;
      if (d < LINK) { const a = find(i), b = find(j); if (a !== b) parent[a] = b; }
    }
  }
  let sum = 0, over = 0;
  const size = new Map();
  for (let i = 0; i < n; i++) {
    sum += best[i];
    if (best[i] < OVERLAP) over++;
    const r = find(i);
    size.set(r, (size.get(r) ?? 0) + 1);
  }
  let vx = 0, vy = 0;
  for (let i = 0; i < n; i++) { vx += f.vx[i]; vy += f.vy[i]; }
  return {
    P: Math.hypot(vx, vy) / n,
    nearest: sum / n,
    overlap: over / n,
    largest: Math.max(...size.values()) / n,
    each: best, // each fish's nearest-neighbour distance, for drawing
  };
}

// The eight ways to set the three switches, in the order the article uses.
export const COMBOS = [
  ['none', { keepApart: false, match: false, stayClose: false }],
  ['keep apart', { keepApart: true, match: false, stayClose: false }],
  ['match', { keepApart: false, match: true, stayClose: false }],
  ['stay close', { keepApart: false, match: false, stayClose: true }],
  ['keep apart + match', { keepApart: true, match: true, stayClose: false }],
  ['keep apart + stay close', { keepApart: true, match: false, stayClose: true }],
  ['match + stay close', { keepApart: false, match: true, stayClose: true }],
  ['all three', { keepApart: true, match: true, stayClose: true }],
];

// Figure 2's world.
export const BOX = Object.freeze({ count: 60, box: 60, dOri: 3, dAtt: 9 });
