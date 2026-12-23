import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/worlds/firefly/simulation.js';
import { defaultParams, DT, BASE_OMEGA } from '../src/worlds/firefly/parameters.js';
import { wrapAngle } from '../src/utils/math.js';

// Five fireflies placed by hand on the 1.6 × 1 torus, R = 0.35. Phases are
// quarter turns, so every sine is 0 or ±1 and c_i can be worked out on paper.
//
// A–B are neighbours only across the left/right edge (0.20) and A–C only across
// the top/bottom edge (0.20); B–C (0.28) needs both. D is out of range of
// everyone, but A–D (0.42) and C–D (0.47) are closer than √2 R ≈ 0.49.
// No distance is near R, so rounding cannot change who is a neighbour.
const R = 0.35;
const FIVE = [
  { name: 'A', x: 0.10, y: 0.10, theta: 0,               z: 0,  c: 2 / 3 },  // {A, B, C}: (0 + 1 + 1) / 3
  { name: 'B', x: 1.50, y: 0.10, theta: Math.PI / 2,     z: 1,  c: -1 / 3 }, // {A, B, C}: (−1 + 0 + 0) / 3
  { name: 'C', x: 0.10, y: 0.90, theta: Math.PI / 2,     z: -1, c: -1 / 3 }, // {A, B, C}: (−1 + 0 + 0) / 3
  { name: 'D', x: 0.52, y: 0.10, theta: 3 * Math.PI / 2, z: 2,  c: 0 },      // {D}
  { name: 'E', x: 0.85, y: 0.70, theta: Math.PI,         z: -2, c: 0 },      // {E}
];

function place(params = {}, turn = 0) {
  const sim = new Simulation({ ...defaultParams(), count: FIVE.length, radius: R, noise: 0, ...params }, 1);
  FIVE.forEach(({ x, y, theta, z }, i) => Object.assign(sim.fireflies[i], { x, y, z, theta: wrapAngle(theta + turn) }));
  return sim;
}

describe('local coupling, against values worked out by hand', () => {
  it('averages sin(θ_j − θ_i) over the neighbours within R on the torus, self included', () => {
    const out = new Float64Array(FIVE.length);
    place()._localCoupling(out);
    // Rounding is about 1e-16 here; a wrong neighbour rule moves some c_i by more than 0.2.
    FIVE.forEach(({ name, c }, i) => expect(out[i], name).toBeCloseTo(c, 12));
  });

  // Only phase differences matter, so turning everyone by the same angle must
  // change nothing. The second case makes A cross 2π during the step.
  it.each([
    ['as placed', 0],
    ['with A just short of 2π', -0.01],
  ])('one step moves each phase by (ω₀ + σ z + K c) DT, %s', (_, turn) => {
    const sigma = 0.25;
    const K = 1.5;
    const sim = place({ freqSpread: sigma, coupling: K }, turn);
    const before = sim.fireflies.map((f) => f.theta);
    sim.step();
    FIVE.forEach(({ name, z, c }, i) => {
      const moved = wrapAngle(sim.fireflies[i].theta - before[i] + Math.PI) - Math.PI; // far less than half a turn
      // θ is stored to about 1e-15; dividing by DT makes that about 1e-13.
      expect(moved / DT, name).toBeCloseTo(BASE_OMEGA + sigma * z + K * c, 10);
    });
    if (turn < 0) expect(sim.fireflies[0].theta).toBeLessThan(before[0]); // it did wrap
  });
});
