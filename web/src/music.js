export const ROOTS = ['C', 'C♯ / D♭', 'D', 'D♯ / E♭', 'E', 'F', 'F♯ / G♭', 'G', 'G♯ / A♭', 'A', 'A♯ / B♭', 'B'];
export const SCALES = {
  major: { label: 'Major / Ionian', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Natural minor / Aeolian', steps: [0, 2, 3, 5, 7, 8, 10] },
  harmonicMinor: { label: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] },
  melodicMinor: { label: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11] },
  dorian: { label: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { label: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { label: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  locrian: { label: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10] },
  majorPentatonic: { label: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
  minorPentatonic: { label: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
  chromatic: { label: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }
};
export const OCTAVES = [2, 3, 4, 5];
export const DEFAULT_MUSIC = { enabled: false, root: 0, scale: 'major', low: 2, high: 5 };
export const MOOD_PRESETS = { Drift: 'Drift', Warmth: 'Warm', Raw: 'Raw' };
export const CAPTURE_MUSIC = { ...DEFAULT_MUSIC, enabled: true, root: 9, scale: 'minor' };

export function musicSettings(value) {
  const { enabled, root, scale, low, high } = value ?? DEFAULT_MUSIC;
  return {
    enabled: enabled === true,
    root: Number.isInteger(root) && root >= 0 && root < ROOTS.length ? root : DEFAULT_MUSIC.root,
    scale: Object.hasOwn(SCALES, scale) ? scale : DEFAULT_MUSIC.scale,
    low: OCTAVES.includes(low) && low <= high ? low : DEFAULT_MUSIC.low,
    high: OCTAVES.includes(high) && (low ?? DEFAULT_MUSIC.low) <= high ? high : DEFAULT_MUSIC.high
  };
}

export function sameMusic(a, b) {
  return !a?.enabled && !b?.enabled || Boolean(a?.enabled && b?.enabled
    && a.root === b.root && a.scale === b.scale && a.low === b.low && a.high === b.high);
}

export const hasPitch = mapping => mapping === 'frequency';
export const hzToMidi = hz => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = note => 440 * 2 ** ((note - 69) / 12);

export function scaleNotes({ root, scale, steps = SCALES[scale].steps }) {
  return steps.map(step => (root + step) % 12);
}

export function makeQuantizer(settings) {
  const { low, high } = settings;
  const pitches = scaleNotes(settings);
  const notes = [];
  for (let midi = (low + 1) * 12; midi < (high + 2) * 12; midi++) {
    if (pitches.includes(midi % 12)) notes.push(midi);
  }
  return target => notes.reduce((nearest, note) =>
    Math.abs(note - target) < Math.abs(nearest - target) ? note : nearest);
}

// The direct renderer uses these same note events for audio and future event exports.
export function contourNotes(samples, { pitch, span, duration }, music) {
  const quantize = makeQuantizer(music);
  const events = [];
  for (const [index, shape] of samples.entries()) {
    const note = quantize(hzToMidi(pitch) + shape * span * 12);
    if (events.at(-1)?.note !== note) {
      events.push({ time: index * duration / Math.max(1, samples.length - 1), note });
    }
  }
  return events;
}
