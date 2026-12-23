import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/worlds/firefly/simulation.js';
import { defaultParams, GLOBAL_RADIUS } from '../src/worlds/firefly/parameters.js';
import { criticalCoupling } from '../src/utils/math.js';
import { Instrument } from '../src/challenges/instrument.js';
import { TIPPING } from '../src/challenges/config.js';
import { inducedOrder } from '../src/challenges/theory.js';
import { TIPPING_KC, TIPPING_CURVE } from '../src/data/tippingCurve.js';
import { earnedNotes, missesTheEdge, verdict, FIELD_NOTES } from '../src/challenges/fieldNotes.js';

const KC = criticalCoupling(TIPPING.sigma, TIPPING.noise);

function forest(K, seed) {
  return new Simulation(
    { ...defaultParams(), count: TIPPING.count, radius: GLOBAL_RADIUS, coupling: K, freqSpread: TIPPING.sigma, noise: TIPPING.noise },
    seed,
  );
}

/** Take one reading the way the page does, sampling every 0.1 simulated seconds. */
function takeReading(sim) {
  const inst = new Instrument();
  inst.start(sim.time, sim.params.coupling);
  for (;;) {
    sim.runFor(0.1);
    const res = inst.push(sim.time, sim.order().r);
    if (res) return res;
  }
}

describe('The Tipping Point: the reading instrument', () => {
  it('settles quickly far above the tipping point and reads a synchronised forest', () => {
    const res = takeReading(forest(3 * KC, 11));
    expect(res.settled).toBe(true);
    expect(res.settleTime).toBeGreaterThanOrEqual(TIPPING.settleMin);
    expect(res.settleTime).toBeLessThan(45);
    expect(res.r).toBeGreaterThan(0.9);
  });

  it('waits longer just above the tipping point (critical slowing down)', () => {
    const far = [1, 2, 3].map((s) => takeReading(forest(3 * KC, s)).settleTime);
    const near = [1, 2, 3].map((s) => takeReading(forest(1.15 * KC, s)).settleTime);
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(near)).toBeGreaterThan(avg(far) + 5);
  });

  it('reads chance-level synchrony with almost no coupling', () => {
    const res = takeReading(forest(0.05, 4));
    expect(res.r).toBeGreaterThan(0.01);
    expect(res.r).toBeLessThan(0.1);
  });

  it('reproduces a reading exactly with the same seed', () => {
    expect(takeReading(forest(0.47, 9))).toEqual(takeReading(forest(0.47, 9)));
  });

  it('"Read now" gives an unsettled reading at once', () => {
    const sim = forest(0.5, 3);
    const inst = new Instrument();
    inst.start(sim.time, 0.5);
    for (let i = 0; i < 30; i++) { sim.runFor(0.1); inst.push(sim.time, sim.order().r); }
    const res = inst.readNow(sim.time, sim.order().r);
    expect(res.settled).toBe(false);
    expect(inst.busy).toBe(false);
  });
});

describe('The Tipping Point: theory with noise', () => {
  it('has its tipping point at Sakaguchi’s value', () => {
    expect(TIPPING_KC).toBeCloseTo(KC, 5);
    // small fields: a / h(a) → K_c(D)
    expect(0.002 / inducedOrder(0.002, 0.25, 0.02, { nTheta: 320, nS: 1600, nOmega: 96 })).toBeCloseTo(KC, 2);
  });

  it('gives a curve that rises from the tipping point and stays below 1', () => {
    expect(TIPPING_CURVE[0][0]).toBeGreaterThanOrEqual(KC - 1e-3);
    for (let i = 1; i < TIPPING_CURVE.length; i++) expect(TIPPING_CURVE[i][1]).toBeGreaterThan(TIPPING_CURVE[i - 1][1]);
    expect(TIPPING_CURVE.at(-1)[1]).toBeLessThan(1);
  });
});

// A made-up history, as the page would record it.
const R = (K, r, extra = {}) => ({ K, r, sd: 0.01, settled: true, settleTime: 25, night: 1, ...extra });
const numbered = (xs) => xs.map((x, i) => ({ ...x, n: i }));
const ids = (h) => earnedNotes(numbered(h)).map((n) => n.id);

describe('The Tipping Point: field notes', () => {
  it('ships five notes', () => expect(FIELD_NOTES).toHaveLength(5));

  it('"A crowd is never silent" needs a settled reading below half the tipping point', () => {
    expect(ids([R(0.1, 0.04)])).toContain('quiet');
    expect(ids([R(0.22, 0.05)])).not.toContain('quiet');
    expect(ids([R(0.1, 0.04, { settled: false })])).not.toContain('quiet');
  });

  it('"Something switches on" needs r above 0.3', () => {
    expect(ids([R(0.5, 0.31)])).toContain('switch');
    expect(ids([R(0.5, 0.29)])).not.toContain('switch');
  });

  it('"Waiting at the edge" needs more than 45 s of settling', () => {
    expect(ids([R(0.47, 0.4, { settleTime: 52 })])).toContain('edge');
    expect(ids([R(0.47, 0.4, { settleTime: 44 })])).not.toContain('edge');
  });

  it('"Same dial, different night" needs the same K on two nights', () => {
    expect(ids([R(0.47, 0.3), R(0.47, 0.55, { night: 2 })])).toContain('night');
    expect(ids([R(0.47, 0.3), R(0.47, 0.55)])).not.toContain('night');
    expect(ids([R(0.47, 0.3), R(0.48, 0.55, { night: 2 })])).not.toContain('night');
  });

  it('"Coming down" needs a reading just after the forest was in step higher up', () => {
    expect(ids([R(1.0, 0.95), R(0.43, 0.5)])).toContain('down');
    expect(ids([R(1.0, 0.95), R(0.43, 0.5, { night: 2 })])).not.toContain('down');
    expect(ids([R(1.0, 0.65), R(0.43, 0.5)])).not.toContain('down');
    expect(ids([R(0.43, 0.5), R(1.0, 0.95)])).not.toContain('down');
    expect(ids([R(1.2, 0.96), R(0.6, 0.77)])).not.toContain('down'); // far from the edge
  });

  it('keeps notes in the order they were earned', () => {
    expect(ids([R(0.6, 0.6), R(0.1, 0.04)])).toEqual(['switch', 'quiet']);
  });

  it('notices when every reading avoids the edge', () => {
    expect(missesTheEdge(numbered([R(0.05, 0.04), R(0.1, 0.04), R(1, 0.95), R(1.2, 0.96)]))).toBe(true);
    expect(missesTheEdge(numbered([R(0.05, 0.04), R(0.1, 0.04), R(0.5, 0.5), R(1.2, 0.96)]))).toBe(false);
  });
});

describe('The Tipping Point: the verdict', () => {
  const h = numbered([R(0.1, 0.04), R(0.4, 0.2), R(0.46, 0.4), R(1.0, 0.95)]);
  it('praises an estimate within 15%', () => {
    const v = verdict(h, 0.45);
    expect(v.good).toBe(true);
    expect(v.estimateSentence).toMatch(/within 6%/);
    expect(v.evidenceSentence).toMatch(/both sides/);
  });
  it('points a far-off estimate at the readings that bracket the answer', () => {
    const v = verdict(h, 0.8);
    expect(v.good).toBe(false);
    expect(v.estimateSentence).toMatch(/0\.40 and 0\.46/);
  });
});
