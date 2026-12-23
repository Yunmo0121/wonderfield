// The field notes of The Tipping Point. Each note is earned by something the
// player did or saw, never by being right. Triggers are pure functions of the
// reading history, so they can be unit-tested on made-up histories.
//
// A reading: { K, r, sd, settled, settleTime, night, n }
//   night  which night (seed) it was taken on; n  its order in the session.
// Only settled readings earn notes: rushing gives points but no notes.

import { TIPPING_KC as KC } from '../data/tippingCurve.js';

const f2 = (x) => x.toFixed(2);
const same = (a, b) => Math.abs(a - b) < 0.005;

/** The five notes the first prototype ships (see the design doc). */
export const FIELD_NOTES = [
  {
    id: 'quiet',
    title: 'A crowd is never silent',
    link: ['../index.html#three', 'Measuring collective order'],
    find: (h) => h.find((x) => x.settled && x.K < 0.5 * KC),
    text: (x) => `You read r = ${f2(x.r)} at K = ${f2(x.K)}. The fireflies were barely listening to each other, yet r was not zero. Add up 400 arrows pointing in random directions and they never cancel exactly: chance alone leaves r near √π / (2√N), about 0.04 for this forest. A forest of 40,000 would be ten times quieter.`,
  },
  {
    id: 'switch',
    title: 'Something switches on',
    link: ['../index.html#tipping', 'The tipping point'],
    find: (h) => h.find((x) => x.settled && x.r > 0.3),
    text: (x) => `At K = ${f2(x.K)} the forest read r = ${f2(x.r)}: a beat that was not there lower down. Nothing about any single firefly changed between your readings. Each one only leans a little harder towards the others, and past a certain point that is enough for the group to find a rhythm none of them has on its own.`,
  },
  {
    id: 'edge',
    title: 'Waiting at the edge',
    link: ['../index.html#fig-6', 'Figure 6, the map of synchrony'],
    find: (h) => h.find((x) => x.settled && x.settleTime > 45),
    text: (x) => `This reading, at K = ${f2(x.K)}, took ${Math.round(x.settleTime)} simulated seconds to settle. Far above the tipping point a forest makes up its mind in under half a minute; close to it, it hesitates, because the pull towards order and the scatter of the fireflies’ own tempos almost cancel. Physicists call this critical slowing down. Ecologists and climate scientists watch for it as a warning that a system is near a tipping point.`,
  },
  {
    id: 'night',
    title: 'Same dial, different night',
    link: ['../index.html#tipping', 'The tipping point'],
    find: (h) => {
      const s = h.filter((x) => x.settled);
      for (const b of s) {
        const a = s.find((x) => x.n < b.n && x.night !== b.night && same(x.K, b.K));
        if (a) return { K: b.K, r1: a.r, r2: b.r };
      }
      return null;
    },
    text: (x) => `At K = ${f2(x.K)} you measured ${f2(x.r1)} on one night and ${f2(x.r2)} on another. Far from the tipping point every night gives the same answer. Near it, the luck of where each firefly starts matters, because the forest is balanced on an edge and small differences grow. One reading close to the edge proves little; several make a case.`,
  },
  {
    id: 'down',
    title: 'Coming down',
    link: ['../index.html#tipping', 'The tipping point'],
    // only near the edge, where the slow forgetting is the lesson
    find: (h) => {
      for (let i = 1; i < h.length; i++) {
        const prev = h[i - 1];
        const x = h[i];
        if (x.settled && prev.night === x.night && prev.r > 0.7 && prev.K > x.K + 0.005 && Math.abs(x.K - KC) / KC <= 0.2) {
          return { K1: prev.K, K2: x.K, r: x.r };
        }
      }
      return null;
    },
    text: (x) => `You lowered the dial from ${f2(x.K1)}, where the forest was in step, to ${f2(x.K2)}, and read ${f2(x.r)}. Coming down, a forest forgets slowly, so for a while it reads higher than a forest that started scattered. Near the tipping point the two meet within about two minutes: what looks like memory is only slowness.`,
  },
];

/**
 * Which notes this history has earned, in the order they were earned.
 * @returns {Array<{id:string,title:string,text:string,link:[string,string]}>}
 */
export function earnedNotes(history) {
  const out = [];
  for (const note of FIELD_NOTES) {
    // earliest prefix of the history that earns it, so notes keep their order
    let at = -1;
    let found = null;
    for (let i = 1; i <= history.length; i++) {
      found = note.find(history.slice(0, i));
      if (found) { at = i; break; }
    }
    if (found) out.push({ id: note.id, title: note.title, link: note.link, text: note.text(found), at });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** True when four or more settled readings all avoid the band where the forest tips. */
export function missesTheEdge(history) {
  const s = history.filter((x) => x.settled);
  return s.length >= 4 && s.every((x) => x.K < 0.5 * KC || x.K > 2 * KC);
}

/**
 * The verdict, in words: one sentence on the estimate, one on the evidence.
 */
export function verdict(history, estimate) {
  const s = history.filter((x) => x.settled);
  const err = Math.abs(estimate - KC) / KC;
  const below = s.filter((x) => x.K < KC).sort((a, b) => b.K - a.K)[0];
  const above = s.filter((x) => x.K > KC).sort((a, b) => a.K - b.K)[0];
  let first;
  if (err <= 0.15) {
    first = `Your estimate, K = ${f2(estimate)}, is within ${Math.max(1, Math.round(err * 100))}% of the tipping point in Kuramoto’s theory, ${KC.toFixed(3)}.`;
  } else if (below && above) {
    first = `You marked K = ${f2(estimate)}; the theory puts the tipping point at ${KC.toFixed(3)}. Your readings at ${f2(below.K)} and ${f2(above.K)} already bracket it: it lies between them.`;
  } else {
    first = `You marked K = ${f2(estimate)}; the theory puts the tipping point at ${KC.toFixed(3)}. None of your readings were ${below ? 'above' : 'below'} it, so your chart had no way to show where the climb ${below ? 'ends' : 'starts'}.`;
  }
  const band = s.filter((x) => Math.abs(x.K - KC) / KC <= 0.2).length;
  const close = s.filter((x) => Math.abs(x.K - KC) / KC <= 0.1);
  let second;
  if (close.some((x) => x.K < KC) && close.some((x) => x.K > KC)) {
    second = `You pinned it from both sides, with ${band} reading${band === 1 ? '' : 's'} in the narrow band where the forest tips.`;
  } else if (band > 0) {
    second = `${band === 1 ? 'One' : band} of your ${s.length} settled readings landed in the narrow band where the forest tips, between ${f2(0.8 * KC)} and ${f2(1.2 * KC)}.`;
  } else {
    second = `None of your readings landed in the narrow band where the forest tips, between ${f2(0.8 * KC)} and ${f2(1.2 * KC)}: next night, that is the place to look.`;
  }
  return { estimateSentence: first, evidenceSentence: second, error: err, good: err <= 0.15 };
}

export { KC };
