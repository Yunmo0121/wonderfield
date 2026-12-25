// Issue 2, Part two: what each combination of rules does on its own.
// Reproduces the table the captions of Figure 2 are written from.
//
//   npm run shoal-rules            (10 seeds, 90 s each)
//   npm run shoal-rules -- 20 120  (seeds, seconds)
//
// Every run is seeded, so the same command prints the same table.

import { ZoneFlock } from '../src/worlds/flock/zoneModel.js';
import { measure, COMBOS, BOX } from '../src/worlds/flock/shoalStats.js';

const seeds = Number(process.argv[2] ?? 10);
const seconds = Number(process.argv[3] ?? 90);
const pct = (x) => `${(x * 100).toFixed(0)}%`.padStart(5);

console.log(`${BOX.count} fish, wrap-around box ${BOX.box}×${BOX.box} body lengths, Δo ${BOX.dOri}, Δa ${BOX.dAtt}`);
console.log(`mean over seeds 1–${seeds} after ${seconds} s (min–max of P in brackets)\n`);
console.log('rules on                     P              nearest  overlap  largest');
for (const [name, rules] of COMBOS) {
  const rows = [];
  for (let s = 1; s <= seeds; s++) {
    const f = new ZoneFlock({ ...BOX, ...rules }, s);
    f.run(seconds);
    rows.push(measure(f));
  }
  const mean = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length;
  const Ps = rows.map((r) => r.P);
  console.log(
    name.padEnd(26),
    `${mean('P').toFixed(2)} (${Math.min(...Ps).toFixed(2)}–${Math.max(...Ps).toFixed(2)})`.padEnd(16),
    `${mean('nearest').toFixed(2)} BL`.padStart(8),
    pct(mean('overlap')).padStart(7),
    pct(mean('largest')).padStart(8),
  );
}

// Part three's teaser: all three rules on, only the match ring's width changes.
console.log(`\nall three rules, ${seeds} seeds, 120 s: how many end schooling (P > 0.8)?`);
for (const dOri of [1, 3, 6, 10, 14]) {
  const Ps = [];
  for (let s = 1; s <= seeds; s++) { const f = new ZoneFlock({ ...BOX, dOri }, s); f.run(120); Ps.push(measure(f).P); }
  console.log(`  Δo ${String(dOri).padStart(2)}: ${Ps.filter((p) => p > 0.8).length} of ${seeds}   (P: ${Ps.map((p) => p.toFixed(2)).join(' ')})`);
}
