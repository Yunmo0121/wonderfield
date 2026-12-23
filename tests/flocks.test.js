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
