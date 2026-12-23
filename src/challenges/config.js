// The Tipping Point's fixed forest and instrument settings. The design
// document's "Tuning values" table, in code.

export const TIPPING = Object.freeze({
  count: 400,          // a sharper transition than the laboratory's 150
  sigma: 0.25,         // individuality, the issue's default
  noise: 0.02,         // the issue's default
  kMax: 1.3,           // the dial runs 0 … 1.30, so K_c sits a third of the way
  kStep: 0.01,
  kStart: 0.1,
  speed: 4,            // simulated seconds per real second while watching
  fastSpeed: 8,        // … and while the instrument waits and reads
  settleMin: 20,       // simulated seconds before the settling test can pass
  settleWindow: 10,    // compare the means of two windows this long
  settleTolerance: 0.015,
  settleCap: 120,      // stop waiting after this long, and read anyway
  readWindow: 10,      // a reading is the mean r over this many simulated seconds
  minReadings: 4,      // settled readings needed to mark the tipping point
});
