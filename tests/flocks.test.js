import { describe, it, expect } from 'vitest';
import { ZoneFlock } from '../src/worlds/flock/zoneModel.js';
import {
  classify, ShapeInstrument, MindWatcher, sameRulesTwoShapes, sameRulesSameShape, earnedShapeNotes, SHAPE,
} from '../src/challenges/shapes.js';

const shapeOf = (f) => { const o = f.order(); return classify(o.P, o.M, f.groups()); };

function read(f) {
  const inst = new ShapeInstrument();
  inst.start(f.time);
  for (;;) {
    f.step();
    const o = f.order();
    const res = inst.push(f.time, o.P, o.M);
    if (res) return { ...res, shape: classify(res.P, res.M, f.groups()) };
  }
}

describe('Zone model: the three shapes', () => {
  it('a flock with no orientation zone swarms and stays together', () => {
    const f = new ZoneFlock({ dOri: 0 }, 1);
    f.run(150);
    expect(shapeOf(f)).toBe('swarm');
  });
  it('a ring with a narrow orientation zone keeps milling', () => {
    const f = new ZoneFlock({ dOri: 3 }, 2, 'mill');
    f.run(150);
    expect(shapeOf(f)).toBe('mill');
  });
  it('a wide orientation zone makes a school', () => {
    const f = new ZoneFlock({ dOri: 14 }, 3, 'school');
    f.run(150);
    expect(shapeOf(f)).toBe('school');
  });
  it('a small attraction zone lets the flock split', () => {
    const f = new ZoneFlock({ dOri: 2, dAtt: 3 }, 1);
    f.run(150);
    expect(f.groups()).toBeGreaterThan(1);
  });
});

describe('Zone model: collective memory', () => {
  it('the same rules hold a mill and a school, depending on history', () => {
    const rules = { dOri: 4, dAtt: 14 };
    const mill = new ZoneFlock(rules, 5, 'mill');
    const school = new ZoneFlock({ ...rules, dOri: 14 }, 5, 'school');
    school.run(60);
    school.set(rules); // narrow the school's rules to the mill's
    mill.run(150); school.run(150);
    expect(shapeOf(mill)).toBe('mill');
    expect(shapeOf(school)).toBe('school');
  });
  it('is reproducible with the same seed', () => {
    const a = new ZoneFlock({ dOri: 5 }, 9); const b = new ZoneFlock({ dOri: 5 }, 9);
    a.run(20); b.run(20);
    expect(a.order()).toEqual(b.order());
  });
});

describe('Make a shape: instrument and rules of the game', () => {
  it('reads a school after it settles', () => {
    const r = read(new ZoneFlock({ dOri: 14 }, 3, 'school'));
    expect(r.settleTime).toBeGreaterThanOrEqual(SHAPE.settleMin);
    expect(r.shape).toBe('school');
  });
  it('classifies the four readings', () => {
    expect(classify(0.1, 0.1)).toBe('swarm');
    expect(classify(0.1, 0.8)).toBe('mill');
    expect(classify(0.85, 0.1)).toBe('school');
    expect(classify(0.45, 0.4)).toBe('unclear');
    expect(classify(0.85, 0.1, 2)).toBe('split');
  });
  it('catches a flock changing its mind, and ignores flicker', () => {
    const w = new MindWatcher();
    let ev = null;
    for (let t = 0; t <= 40; t++) ev = w.push(t, 'mill') ?? ev;
    for (let t = 41; t <= 50; t++) ev = w.push(t, t % 2 ? 'school' : 'mill') ?? ev;
    expect(ev).toBeNull();
    for (let t = 51; t <= 80; t++) ev = w.push(t, 'school') ?? ev;
    expect(ev).toEqual({ from: 'mill', to: 'school' });
  });
  it('stage 2 needs the same rules, fresh readings and both shapes', () => {
    const A = { shape: 'mill', dOri: 4, dAtt: 14, fresh: true };
    const B = { shape: 'school', dOri: 4.3, dAtt: 14, fresh: true };
    expect(sameRulesTwoShapes(A, B)).toBe(true);
    expect(sameRulesTwoShapes(A, { ...B, dOri: 5 })).toBe(false);
    expect(sameRulesTwoShapes(A, { ...B, fresh: false })).toBe(false);
    expect(sameRulesTwoShapes(A, { ...B, shape: 'mill' })).toBe(false);
    expect(sameRulesSameShape(A, { ...B, shape: 'mill' })).toBe(true);
  });
  it('earns notes from readings and events', () => {
    const R = (shape, dOri, extra = {}) => ({ shape, P: 0.5, M: 0.5, dOri, dAtt: 14, ...extra });
    const ids = (h, ev) => earnedShapeNotes(h, ev).map((n) => n.id);
    expect(ids([R('swarm', 0)])).toEqual(['swarm']);
    expect(ids([R('mill', 4), R('school', 4.2)])).toEqual(['ring', 'remembers']);
    expect(ids([R('mill', 4), R('school', 8)])).toEqual(['ring']);
    expect(ids([], { switches: [{ from: 'mill', to: 'school', dOri: 12, dAtt: 14 }] })).toEqual(['mind']);
    expect(ids([], { solved: true })).toEqual(['remembers']);
  });
});

describe('Zone model: explaining one bird', () => {
  it('agrees with the step it explains (no noise)', () => {
    const f = new ZoneFlock({ noise: 0, dOri: 3, dAtt: 10, count: 40 }, 4, 'school');
    f.run(5);
    const e = f.explain(7);
    const before = Math.atan2(f.vy[7], f.vx[7]);
    f.step();
    let turned = Math.atan2(f.vy[7], f.vx[7]) - before;
    turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    const expected = Math.max(-e.maxTurn, Math.min(e.maxTurn, e.wantTurn));
    expect(turned).toBeCloseTo(expected, 9);
  });
});

describe('Zone model: the wrap-around box and the rule switches (Part two)', () => {
  it('nearest() picks the closest copy across the edge', async () => {
    const { nearest } = await import('../src/worlds/flock/zoneModel.js');
    expect(nearest(9, 10)).toBeCloseTo(-1, 12);
    expect(nearest(-9, 10)).toBeCloseTo(1, 12);
    expect(nearest(3, 10)).toBe(3);
    expect(nearest(9, 0)).toBe(9); // open plane: unchanged
  });

  it('keeps every bird inside the box', () => {
    const f = new ZoneFlock({ count: 60, box: 20, keepApart: false, match: false, stayClose: false }, 2);
    f.run(60);
    for (let i = 0; i < 60; i++) {
      expect(Math.abs(f.x[i])).toBeLessThanOrEqual(10);
      expect(Math.abs(f.y[i])).toBeLessThanOrEqual(10);
    }
  });

  it('sees a neighbour across the edge of the box', () => {
    const f = new ZoneFlock({ count: 2, box: 20, noise: 0, dOri: 3, dAtt: 9 }, 1);
    f.x[0] = 9.5; f.y[0] = 0; f.x[1] = -9.5; f.y[1] = 0; // 1 apart through the edge, 19 apart inside
    f.vx[0] = 0; f.vy[0] = 1; f.vx[1] = 0; f.vy[1] = 1;
    expect(f.explain(0).zones.match).toEqual([1]);
  });

  it('with every rule off and no noise, birds fly straight', () => {
    const f = new ZoneFlock({ count: 30, box: 40, noise: 0, keepApart: false, match: false, stayClose: false }, 3);
    const before = Array.from(f.vx);
    f.run(20);
    // the heading is rebuilt from its angle each step, so compare to rounding error
    Array.from(f.vx).forEach((v, i) => expect(v).toBeCloseTo(before[i], 10));
  });

  it('a switched-off rule is ignored but its ring keeps its size', () => {
    const f = new ZoneFlock({ count: 2, noise: 0, rr: 1, dOri: 3, dAtt: 9, match: false }, 1);
    f.x[0] = 0; f.y[0] = 0; f.x[1] = 2; f.y[1] = 0; // in the match ring of bird 0
    f.vx[0] = 1; f.vy[0] = 0; f.vx[1] = 0; f.vy[1] = 1;
    const e = f.explain(0);
    expect(e.zones.match).toEqual([]);   // not matched…
    expect(e.zones.follow).toEqual([]);  // …and not moved into the stay-close ring either
  });

  it('match alone brings a crowded box to one heading; keep apart prevents overlaps', () => {
    const matchOnly = new ZoneFlock({ count: 60, box: 60, dOri: 3, dAtt: 9, keepApart: false, stayClose: false }, 1);
    matchOnly.run(90);
    expect(matchOnly.order().P).toBeGreaterThan(0.9);
    const touching = (f) => { let k = 0; for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) if (i !== j && Math.hypot(f.x[j] - f.x[i], f.y[j] - f.y[i]) < 0.3) { k++; break; } return k; };
    const without = new ZoneFlock({ count: 60, box: 60, dOri: 8, dAtt: 9, keepApart: false }, 1);
    const withIt = new ZoneFlock({ count: 60, box: 60, dOri: 8, dAtt: 9 }, 1);
    without.run(90); withIt.run(90);
    expect(touching(without)).toBeGreaterThan(touching(withIt) + 5);
  });

  it('refuses a spatial grid in a box', () => {
    expect(() => new ZoneFlock({ box: 20, grid: true })).toThrow();
  });
});

// ---------------------------------------------------------------- Part two's measurements
import { measure, COMBOS, BOX } from '../src/worlds/flock/shoalStats.js';
import { SAYS, keyOf } from '../src/ui/buildShoal.js';

describe('Part two: measuring a shoal in a box', () => {
  const two = (x1, y1, x2, y2, h1 = 0, h2 = 0) => {
    const f = new ZoneFlock({ count: 2, box: 10 }, 1);
    f.x[0] = x1; f.y[0] = y1; f.x[1] = x2; f.y[1] = y2;
    f.vx[0] = Math.cos(h1); f.vy[0] = Math.sin(h1); f.vx[1] = Math.cos(h2); f.vy[1] = Math.sin(h2);
    return f;
  };

  it('measures distance the short way round, across the edge', () => {
    const m = measure(two(-4.9, 0, 4.9, 0));
    expect(m.nearest).toBeCloseTo(0.2, 10);
    expect(m.overlap).toBe(1);
    expect(m.largest).toBe(1);
  });

  it('P is 1 for fish in step and 0 for fish head to head', () => {
    expect(measure(two(0, 0, 3, 3, 0.7, 0.7)).P).toBeCloseTo(1, 10);
    expect(measure(two(0, 0, 3, 3, 0, Math.PI)).P).toBeCloseTo(0, 10);
  });

  it('fish more than two body lengths apart are separate groups', () => {
    const m = measure(two(0, 0, 0, 2.5));
    expect(m.largest).toBe(0.5);
    expect(m.overlap).toBe(0);
  });

  it('has a caption for every one of the eight switch settings', () => {
    expect(COMBOS).toHaveLength(8);
    for (const [, rules] of COMBOS) expect(SAYS[keyOf(rules)]).toBeTruthy();
  });

  it('no rules: P stays near the random value 1/√60', () => {
    let P = 0;
    for (let s = 1; s <= 6; s++) { const f = new ZoneFlock({ ...BOX, keepApart: false, match: false, stayClose: false }, s); f.run(30); P += measure(f).P; }
    expect(P / 6).toBeLessThan(0.25);
  });

  it('keep apart + match schools, with nobody overlapping (as Table 1 says)', () => {
    const f = new ZoneFlock({ ...BOX, keepApart: true, match: true, stayClose: false }, 3);
    f.run(90);
    const m = measure(f);
    expect(m.P).toBeGreaterThan(0.9);
    expect(m.overlap).toBeLessThan(0.05);
  });
});
