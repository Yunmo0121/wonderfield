// Make a shape: the pure parts. Classifying a flock's shape, the reading
// instrument, the field notes and the stage-2 test. No drawing code, so all
// of it is tested in Node against the real zone model.

export const SHAPE = Object.freeze({
  count: 100,
  dOriMax: 15,
  dAttMin: 2,
  dAttMax: 15,
  start: { dOri: 0, dAtt: 14 },
  speed: 3,          // simulated seconds per real second while watching
  fastSpeed: 10,     // … while the instrument waits and reads
  settleMin: 20,
  settleWindow: 10,
  settleTolerance: 0.04, // P and M are noisier than r: both must drift less than this
  settleCap: 120,
  readWindow: 10,
  sameRules: 0.5,    // dials closer than this count as the same rules (body lengths)
});

/** The four readings. Thresholds from the model check in the design doc. */
export function classify(P, M, groups = 1) {
  if (groups > 1) return 'split';
  if (M > 0.5) return 'mill';
  if (P > 0.6) return 'school';
  if (P < 0.35 && M < 0.35) return 'swarm';
  return 'unclear';
}

export const SHAPE_WORDS = {
  swarm: 'a swarm',
  mill: 'a mill',
  school: 'a school',
  split: 'a shoal in pieces',
  unclear: 'no clear shape',
};

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Waits until both P and M stop drifting, then averages them over 10 s. */
export class ShapeInstrument {
  constructor(settings = SHAPE) {
    this.s = settings;
    this.cancel();
  }

  get busy() { return this.phase === 'settling' || this.phase === 'reading'; }

  cancel() {
    this.phase = 'idle';
    this.samples = [];
    this.drift = null;
    this.settleTime = 0;
  }

  start(t) {
    this.cancel();
    this.phase = 'settling';
    this.t0 = t;
  }

  /** Feed (t, P, M). Returns { P, M, settled, settleTime } once, when done. */
  push(t, P, M) {
    if (!this.busy) return null;
    this.samples.push({ t, P, M });
    const { settleMin, settleWindow: w, settleTolerance, settleCap, readWindow } = this.s;
    if (this.phase === 'settling') {
      while (this.samples.length && this.samples[0].t <= t - 2 * w) this.samples.shift();
      const elapsed = t - this.t0;
      if (elapsed >= settleMin) {
        const a = this.samples.filter((p) => p.t > t - w);
        const b = this.samples.filter((p) => p.t <= t - w);
        if (a.length && b.length) {
          this.drift = Math.max(
            Math.abs(mean(a.map((p) => p.P)) - mean(b.map((p) => p.P))),
            Math.abs(mean(a.map((p) => p.M)) - mean(b.map((p) => p.M))),
          );
        }
        if ((this.drift !== null && this.drift < settleTolerance) || elapsed >= settleCap) {
          this.phase = 'reading';
          this.readStart = t;
          this.settleTime = elapsed;
          this.samples = [];
        }
      }
      return null;
    }
    if (t - this.readStart >= readWindow - 1e-9) {
      this.phase = 'done';
      return {
        P: mean(this.samples.map((p) => p.P)),
        M: mean(this.samples.map((p) => p.M)),
        settled: true,
        settleTime: this.settleTime,
      };
    }
    return null;
  }

  progress(t) {
    return { phase: this.phase, elapsed: t - (this.t0 ?? t), drift: this.drift, readFor: this.phase === 'reading' ? t - this.readStart : 0 };
  }
}

/**
 * Watches one flock's live shape to catch it changing its mind: a shape held
 * for 30 s, then a different one held for 20 s, with no dial moved between.
 */
export class MindWatcher {
  constructor() { this.reset(); }
  reset() { this.held = null; this.since = 0; this.cand = null; this.candSince = 0; }
  /** Returns { from, to } when a switch is confirmed, else null. */
  push(t, shape) {
    if (shape === 'unclear' || shape === 'split') { this.cand = null; return null; }
    if (this.held === null) { this.held = shape; this.since = t; return null; }
    if (shape === this.held) { this.cand = null; return null; }
    if (this.cand !== shape) { this.cand = shape; this.candSince = t; return null; }
    if (t - this.candSince >= 20 && this.candSince - this.since >= 30) {
      const ev = { from: this.held, to: shape };
      this.held = shape; this.since = this.candSince; this.cand = null;
      return ev;
    }
    return null;
  }
}

const near = (a, b) => Math.abs(a - b) <= SHAPE.sameRules;
const f1 = (x) => x.toFixed(1);

/**
 * Stage 2: both flocks' latest readings, taken at their current dials, are a
 * mill and a school, and the two flocks have the same rules.
 * @param {object|null} a  { shape, dOri, dAtt, fresh } fresh = dials unmoved since the reading
 */
export function sameRulesTwoShapes(a, b) {
  if (!a || !b || !a.fresh || !b.fresh) return false;
  if (!near(a.dOri, b.dOri) || !near(a.dAtt, b.dAtt)) return false;
  const shapes = new Set([a.shape, b.shape]);
  return shapes.has('mill') && shapes.has('school');
}

/** True when both flocks read the same shape with the same rules (a stage-2 near miss). */
export function sameRulesSameShape(a, b) {
  return !!(a && b && a.fresh && b.fresh && near(a.dOri, b.dOri) && near(a.dAtt, b.dAtt) && a.shape === b.shape);
}

/**
 * Field notes. history: readings { shape, P, M, dOri, dAtt, flock, n };
 * events: { switches: [{from,to,dOri,dAtt}], solved: bool }.
 */
export const SHAPE_NOTES = [
  {
    id: 'swarm',
    title: 'A swarm is still a shoal',
    link: ['../../synchrony/index.html#three', 'Issue 1, measuring collective order'],
    find: (h) => h.find((x) => x.shape === 'swarm'),
    text: (x) => `You read P = ${x.P.toFixed(2)} and M = ${x.M.toFixed(2)}: no direction and no turning, yet the fish stayed in one group. Both meters only measure how fish are heading, not where they are. A shoal can be perfectly together and score zero on both, which is why one number is never the whole story of a crowd.`,
  },
  {
    id: 'ring',
    title: 'The ring has no centre',
    link: null,
    find: (h) => h.find((x) => x.shape === 'mill'),
    text: (x) => `With an orientation zone of ${f1(x.dOri)} the shoal turned into a ring, M = ${x.M.toFixed(2)}. Nothing sits at the middle and no fish is steering round it: each one is only chasing the fish just ahead, which are chasing the fish ahead of them. Real fish schools do the same; biologists call it milling, and modellers call the ring a torus.`,
  },
  {
    id: 'split',
    title: 'Pulling apart',
    link: null,
    find: (h) => h.find((x) => x.shape === 'split'),
    text: (x) => `With an attraction zone of ${f1(x.dAtt)}, the shoal came apart. A fish is held only by the neighbours it can see; when two groups drift out of each other’s range, nothing pulls them back. Starlings seem to avoid this by following their nearest six or seven neighbours however far away they are, rather than everyone within a distance; the shoal on this issue’s cover does the same.`,
  },
  {
    id: 'mind',
    title: 'Changing its mind',
    link: null,
    find: (h, ev) => ev.switches?.[0],
    text: (x) => `Without your touching a dial, the shoal went from ${SHAPE_WORDS[x.from]} to ${SHAPE_WORDS[x.to]}, at an orientation zone of ${f1(x.dOri)}. Near the edge of the range where both shapes are possible, one shape is only just stable, and the random jostling of individual fish is enough, sooner or later, to tip the whole shoal into the other.`,
  },
  {
    id: 'remembers',
    title: 'The shoal remembers',
    link: ['../../synchrony/tipping-point/index.html', 'The Tipping Point, Issue 1'],
    find: (h, ev) => {
      if (ev.solved) return { solved: true };
      for (const s of h.filter((x) => x.shape === 'school')) {
        const m = h.find((x) => x.shape === 'mill' && near(x.dOri, s.dOri) && near(x.dAtt, s.dAtt));
        if (m) return { dOri: s.dOri };
      }
      return null;
    },
    text: (x) => `${x.solved ? 'Two shoals, the same rules, two shapes.' : `At an orientation zone of ${f1(x.dOri)} you have read both a mill and a school.`} The rules do not decide the shape on their own: a shoal that arrives as a school stays a school, one that arrives as a ring stays a ring. Physicists call this hysteresis; Couzin and colleagues, who found it in this model in 2002, called it collective memory. In Issue 1 the fireflies only seemed to remember. These fish really do.`,
  },
];

export function earnedShapeNotes(history, events = {}) {
  const out = [];
  for (const note of SHAPE_NOTES) {
    const found = note.find(history, events);
    if (found) out.push({ id: note.id, title: note.title, link: note.link, text: note.text(found) });
  }
  return out;
}
