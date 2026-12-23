// Kuramoto's self-consistency with noise (N → ∞, all-to-all coupling).
//
// In a forest whose mean field has strength a = K r, a firefly with natural
// frequency offset ω obeys
//
//   dθ = (ω − a sin θ) dt + √(2D) dW,
//
// and settles into the stationary density of a tilted periodic potential
// U(θ) = −ωθ − a cos θ (Risken, The Fokker–Planck Equation, ch. 11):
//
//   p(θ) ∝ ∫₀^{2π} exp(−[U(θ + s) − U(θ)] / D) ds.
//
// The forest's own order is then the average of ⟨cos θ⟩ over all fireflies,
//
//   h(a) = ∫ g(ω) ⟨cos θ⟩_{ω,a} dω,
//
// and a synchronised state needs r = h(K r). Writing it the other way round,
// each field strength a gives one point on the curve: r = h(a), K = a / r.
// No root-finding is needed, which keeps the calculation cheap.
//
// As a → 0, h(a) / a → 1 / K_c(D), Sakaguchi's tipping point: that limit is
// how the tests check this file against criticalCoupling() in utils/math.js.

import { TAU, gaussianDensity } from '../utils/math.js';

/**
 * Mean ⟨cos θ⟩ of a firefly with frequency offset ω ≥ 0 in a field of strength a.
 * (A firefly with −ω has the same ⟨cos θ⟩, by symmetry.)
 */
export function meanCos(omega, a, D, { nTheta = 160, nS = 640 } = {}) {
  const dTheta = TAU / nTheta;
  const ds = TAU / nS;
  let mass = 0;
  let cosSum = 0;
  for (let i = 0; i < nTheta; i++) {
    const th = i * dTheta;
    const c0 = Math.cos(th);
    let p = 0;
    // exponent −(ωs + a(cos(θ+s) − cos θ)) / D is at most 2a / D for ω ≥ 0
    for (let k = 0; k < nS; k++) {
      const s = (k + 0.5) * ds;
      p += Math.exp(-(omega * s + a * (Math.cos(th + s) - c0)) / D);
    }
    mass += p;
    cosSum += p * c0;
  }
  return cosSum / mass;
}

/** h(a): the order a field of strength a induces in the whole forest. */
export function inducedOrder(a, sigma, D, { nOmega = 48, ...grid } = {}) {
  const top = 4.5 * sigma;
  const dw = top / nOmega;
  let sum = 0;
  for (let j = 0; j < nOmega; j++) {
    const w = (j + 0.5) * dw;
    sum += 2 * gaussianDensity(w, sigma) * meanCos(w, a, D, grid) * dw;
  }
  return sum;
}

/**
 * The synchronised branch r(K), traced by field strength.
 * Returns [{ K, r }] sorted by K, starting just above the tipping point.
 */
export function noisyTheoryCurve(sigma, D, { aValues, ...grid } = {}) {
  const as = aValues ?? Array.from({ length: 60 }, (_, i) => 0.004 * Math.pow(1.08, i));
  const points = [];
  for (const a of as) {
    const r = inducedOrder(a, sigma, D, grid);
    if (r > 0) points.push({ K: a / r, r });
  }
  return points.sort((p, q) => p.K - q.K);
}
