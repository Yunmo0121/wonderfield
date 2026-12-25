// The reading instrument for The Tipping Point. No drawing code: it is fed
// (time, r) samples and decides when the forest has settled and what the
// reading is, so it can be tested in Node against the real simulation.
//
// A reading has two phases.
//   settling  wait until r stops drifting: the mean of the last 10 simulated
//             seconds differs from the 10 before by less than 0.015 (and at
//             least 20 s have passed). Give up waiting after 120 s.
//   reading   average r over the next 10 simulated seconds.
// "Read now" skips the rest of the wait and returns an unsettled reading.

import { TIPPING } from './config.js';

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const spread = (xs) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

export class Instrument {
  constructor(settings = TIPPING) {
    this.s = settings;
    this.cancel();
  }

  /** idle | settling | reading | done */
  get busy() {
    return this.phase === 'settling' || this.phase === 'reading';
  }

  cancel() {
    this.phase = 'idle';
    this.samples = [];
    this.t0 = 0;
    this.readStart = 0;
    this.settleTime = 0;
    this.drift = null;
    this.result = null;
  }

  /** Begin a reading at simulated time t, for coupling K. */
  start(t, K) {
    this.cancel();
    this.phase = 'settling';
    this.t0 = t;
    this.K = K;
  }

  /** Feed one sample. Returns the finished reading once, then null. */
  push(t, r) {
    if (!this.busy) return null;
    this.samples.push({ t, r });
    const { settleMin, settleWindow: w, settleTolerance, settleCap, readWindow } = this.s;
    const elapsed = t - this.t0;

    if (this.phase === 'settling') {
      // keep only what the test needs
      while (this.samples.length && this.samples[0].t <= t - 2 * w) this.samples.shift();
      if (elapsed >= settleMin) {
        const recent = this._window(t - w, t);
        const before = this._window(t - 2 * w, t - w);
        if (recent.length && before.length) this.drift = Math.abs(mean(recent) - mean(before));
        const calm = this.drift !== null && this.drift < settleTolerance;
        if (calm || elapsed >= settleCap) {
          this.phase = 'reading';
          this.readStart = t;
          this.settleTime = elapsed;
          this.samples = [];
        }
      }
      return null;
    }

    // reading
    if (t - this.readStart >= readWindow - 1e-9) {
      return this._finish(true);
    }
    return null;
  }

  /** Stop waiting and read what the forest is doing now: an unsettled reading. */
  readNow(t, rNow) {
    if (!this.busy) return null;
    const from = this.phase === 'reading' ? this.readStart : t - this.s.readWindow;
    const xs = this._window(from, t);
    if (!xs.length) this.samples.push({ t, r: rNow });
    this.settleTime = t - this.t0;
    return this._finish(this.phase === 'reading');
  }

  /** Seconds waited so far, and how far r drifted between the last two windows. */
  progress(t) {
    return {
      phase: this.phase,
      elapsed: t - this.t0,
      drift: this.drift,
      readFor: this.phase === 'reading' ? t - this.readStart : 0,
    };
  }

  _window(a, b) {
    return this.samples.filter((p) => p.t > a && p.t <= b).map((p) => p.r);
  }

  _finish(settled) {
    const xs = this.samples.map((p) => p.r);
    this.result = {
      K: this.K,
      r: mean(xs),
      sd: spread(xs),
      settled,
      settleTime: this.settleTime,
    };
    this.phase = 'done';
    return this.result;
  }
}
