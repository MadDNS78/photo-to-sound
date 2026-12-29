import { mixPianoSpace, renderOrchestra } from './orchestra.js';
import { MOOD_PRESETS, makeQuantizer, midiToHz, scaleNotes } from './music.js';

// Expanded banks list the recorded pitch, measured tuning and dynamic layer for each take.
const recordings = {
  piano: [['piano-a3', 57], ['piano-a4', 69]],
  cello: [['cello-c3', 48], ['cello-g3', 55]],
  harp: [['harp-d4', 62], ['harp-a4', 69]],
  pizz: [['pizz-g3', 55]],
  bass: [['bass-d', 38], ['bass-a', 45]],
  bowed: [['cello-bow-g3', 67]],
  spiccato: [['cello-short-c3', 60], ['cello-short-g3', 67]],
  pianoLow: [['piano-low-soft', 57]],
  pianoFirm: [['piano-low-firm', 57], ['piano-mid-firm', 69]],
  celloLow: [['cello-low-bow', 50]],
  celloTremolo: [['cello-tremolo', 60]],
  pizzLow: [['pizz-c3', 60]],
  flute: [['drift-flute-c4', 60, 60], ['drift-flute-e4', 64, 64], ['drift-flute-a4', 69, 69]],
  clarinet: [
    ['clarinet-d3', 50, 50.01, 1], ['clarinet-bb3', 58, 58.04, 1], ['clarinet-d4', 62, 62.05, 1],
    ['clarinet-f4', 65, 65.01, 1], ['clarinet-bb4', 70, 70.05, 1]
  ],
  bowedBass: [['contrabass-bow-d2', 38, 38.01], ['contrabass-bow-a2', 45, 45.02]],
  pianoWarm: [
    ['warm-piano-cs2-v1', 49, 48.99, 1],
    ['warm-piano-cs2-v2', 49, 49.03, 2],
    ['warm-piano-f2-v1', 53, 53.02, 1],
    ['warm-piano-f2-v2', 53, 53.07, 2],
    ['warm-piano-a2-v1', 57, 57.02, 1],
    ['warm-piano-a2-v2', 57, 57.06, 2],
    ['warm-piano-cs3-v1', 61, 61.02, 1],
    ['warm-piano-cs3-v2', 61, 61.05, 2],
    ['warm-piano-f3-v1', 65, 65.02, 1],
    ['warm-piano-f3-v2', 65, 65.05, 2],
    ['warm-piano-a3-v1', 69, 69.01, 1],
    ['warm-piano-a3-v2', 69, 69.05, 2]
  ],
  celloDrift: [
    ['drift-cello-d2-v1', 50, 49.99, 1],
    ['drift-cello-d2-v3', 50, 50.0, 2],
    ['drift-cello-a2-v1', 57, 56.99, 1],
    ['drift-cello-a2-v3', 57, 57.01, 2],
    ['drift-cello-c3-v1', 60, 59.99, 1],
    ['drift-cello-c3-v3', 60, 60.02, 2],
    ['drift-cello-e3-v1', 64, 64.02, 1],
    ['drift-cello-e3-v3', 64, 64.0, 2],
    ['drift-cello-g3-v1', 67, 67.01, 1],
    ['drift-cello-g3-v3', 67, 66.99, 2]
  ],
  tremoloDrift: [
    ['drift-tremolo-a2', 57, 57.03, 1],
    ['drift-tremolo-c3', 60, 60.01, 1],
    ['drift-tremolo-g3', 67, 66.98, 1]
  ],
  pizzRaw: [
    ['raw-cello-b1-v1-1', 47, 46.87, 1],
    ['raw-cello-b1-v1-2', 47, 46.96, 1],
    ['raw-cello-b1-v2-1', 47, 46.92, 2],
    ['raw-cello-b1-v2-2', 47, 46.9, 2],
    ['raw-cello-f2-v1-1', 53, 53.04, 1],
    ['raw-cello-f2-v1-2', 53, 53.14, 1],
    ['raw-cello-f2-v2-1', 53, 52.99, 2],
    ['raw-cello-f2-v2-2', 53, 53.07, 2],
    ['raw-cello-a2-v1-1', 57, 57.05, 1],
    ['raw-cello-a2-v1-2', 57, 56.98, 1],
    ['raw-cello-a2-v2-1', 57, 57.04, 2],
    ['raw-cello-a2-v2-2', 57, 57.02, 2],
    ['raw-cello-c3-v1-1', 60, 59.98, 1],
    ['raw-cello-c3-v1-2', 60, 60.03, 1],
    ['raw-cello-c3-v2-1', 60, 60.06, 2],
    ['raw-cello-c3-v2-2', 60, 60.0, 2],
    ['raw-cello-e3-v1-1', 64, 63.83, 1],
    ['raw-cello-e3-v1-2', 64, 63.99, 1],
    ['raw-cello-e3-v2-1', 64, 63.98, 2],
    ['raw-cello-e3-v2-2', 64, 63.99, 2]
  ]
};

// Median sustained pitch measured from the bundled recordings, in MIDI semitones.
const tunedNotes = {
  'piano-a3': 69.01, 'piano-a4': 81.08, 'cello-c3': 60.03, 'cello-g3': 67.05,
  'harp-d4': 61.88, 'harp-a4': 68.91, 'pizz-g3': 67, 'bass-d': 37.97, 'bass-a': 45.29,
  'cello-bow-g3': 67, 'cello-short-c3': 60.03, 'cello-short-g3': 67.03,
  'piano-low-soft': 57.03, 'piano-low-firm': 57.07, 'piano-mid-firm': 69.05,
  'cello-low-bow': 50.02, 'cello-tremolo': 60.02, 'pizz-c3': 59.97
};

function decodeSample(bytes, note, tunedNote, layer) {
  // The bundled recordings use mono 16-bit PCM with a 44-byte WAV header.
  const view = new DataView(bytes);
  const frames = view.getUint32(40, true) / 2;
  const rate = view.getUint32(24, true);
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(36) !== 0x64617461 ||
    view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || view.getUint16(34, true) !== 16 ||
    !rate || !frames || view.byteLength !== 44 + frames * 2) throw new Error('Invalid instrument recording');
  const pcm = Float32Array.from({ length: frames }, (_, i) => view.getInt16(44 + i * 2, true) / 32768);
  return { pcm, rate, note, tunedNote, layer };
}

async function readRecording(name) {
  const response = await fetch(new URL('../assets/' + name + '.wav', import.meta.url));
  if (!response.ok) throw new Error('Instrument recording unavailable');
  return response.arrayBuffer();
}

export async function loadInstruments(read = readRecording, names = Object.keys(recordings)) {
  const entries = await Promise.all(names.map(async name => [
    name, await Promise.all(recordings[name].map(async ([file, note, pitch, layer]) =>
      decodeSample(await read(file), note, pitch ?? tunedNotes[file], layer)))
  ]));
  return Object.fromEntries(entries);
}

const scale = [50, 53, 55, 57, 60, 62, 65, 67, 69];

const arrangements = {
  Still: { lead: 'piano', reply: 'harp', count: 5, register: 0, room: 0.17 },
  Depth: { lead: 'cello', reply: 'piano', count: 5, register: -12, room: 0.18 },
  Warmth: { lead: 'piano', reply: 'cello', count: 6, register: 0, room: 0.13 },
  Raw: { lead: 'pizz', reply: 'piano', count: 8, register: -5, room: 0.07 },
  Drift: { lead: 'harp', reply: 'cello', count: 7, register: 0, room: 0.21 }
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function landmarks(samples, count) {
  const average = (center, radius) => {
    let sum = 0;
    for (let offset = -radius; offset <= radius; offset++) {
      sum += samples[clamp(center + offset, 0, samples.length - 1)];
    }
    return sum / (radius * 2 + 1);
  };

  const span = (samples.length - 1) / count;
  return Array.from({ length: count }, (_, section) => {
    const start = Math.round((section + 0.17) * span);
    const end = Math.round((section + 0.83) * span);
    const center = average(Math.round((start + end) / 2), 14);
    let at = start;
    let strength = -1;
    for (let index = start; index <= end; index++) {
      const movement = Math.abs(average(index + 4, 3) - average(index - 4, 3));
      const prominence = Math.abs(average(index, 4) - center);
      const score = movement + 0.4 * prominence;
      if (score > strength) { at = index; strength = score; }
    }
    const height = average(at, 5);
    return { position: at / (samples.length - 1), height, strength };
  });
}

function filteredSample(pcm, phase, rate) {
  const cutoff = .92 / rate;
  const radius = Math.ceil(8 * rate);
  let sample = 0;
  let weight = 0;
  for (let index = Math.max(0, Math.ceil(phase - radius)); index <= Math.min(pcm.length - 1, Math.floor(phase + radius)); index++) {
    const offset = index - phase;
    const angle = Math.PI * cutoff * offset;
    const window = .5 + .5 * Math.cos(Math.PI * offset / radius);
    const tap = window * (angle ? Math.sin(angle) / angle : 1);
    weight += tap;
    sample += tap * pcm[index];
  }
  return sample / weight;
}

function takeSample(pcm, phase, rate, tuned) {
  const left = Math.floor(phase);
  return tuned && rate > 1
    ? filteredSample(pcm, phase, rate)
    : pcm[left] + (pcm[left + 1] - pcm[left]) * (phase - left);
}

function bowLoop(source) {
  // Loop the body of the recording, leaving its original attack intact.
  const period = source.rate / midiToHz(source.tunedNote ?? source.note);
  const start = source.pcm.length * .27;
  const span = Math.floor(source.pcm.length * .52 / period) * period;
  const overlap = Math.ceil(source.rate * .14 / period) * period;
  return { start, end: start + span, overlap, span: span - overlap };
}

function mixNote(output, sampleRate, choices, note, at, level, length, expression, tuned) {
  const pitch = recording => tuned ? recording.tunedNote ?? recording.note : recording.note;
  const source = choices.reduce((nearest, recording) => Math.abs(note - pitch(recording)) < Math.abs(note - pitch(nearest)) ? recording : nearest);
  const rate = source.rate / sampleRate * 2 ** ((note - pitch(source)) / 12);
  const start = Math.round(at * sampleRate);
  const takeFrames = Math.floor((source.pcm.length - 1) / rate);
  const lengthFrames = Math.min(Math.floor(length * sampleRate), output.length - start);
  const pressure = expression?.pressure;
  const loop = pressure && lengthFrames > takeFrames && source.pcm.length > source.rate ? bowLoop(source) : null;
  const frames = loop ? lengthFrames : Math.min(lengthFrames, takeFrames);
  const fadeIn = sampleRate * (expression?.attack ?? 0.009);
  const fadeOut = Math.min(frames / 2, sampleRate * (expression?.release ?? 0.27));
  const openness = expression ? 1 - Math.exp(-2 * Math.PI * expression.cutoff / sampleRate) : 1;
  const swell = expression?.swell ?? 0;
  let tone = 0;
  for (let i = 0; i < frames; i++) {
    let phase = i * rate;
    if (loop && phase >= loop.end) phase = loop.start + loop.overlap + (phase - loop.end) % loop.span;
    let value = takeSample(source.pcm, phase, rate, tuned);
    if (loop && phase >= loop.end - loop.overlap) {
      const offset = phase - loop.end + loop.overlap;
      const progress = offset / loop.overlap;
      const blend = progress * progress * (3 - 2 * progress);
      value += blend * (takeSample(source.pcm, loop.start + offset, rate, tuned) - value);
    }
    const ramp = Math.min(1, i / fadeIn, (frames - 1 - i) / fadeOut);
    const envelope = expression?.ease ? ramp * ramp * (3 - 2 * ramp) : ramp;
    const control = pressure ? i / Math.max(1, frames - 1) * (pressure.length - 1) : 0;
    const step = Math.floor(control);
    const bow = pressure ? pressure[step] + ((pressure[step + 1] ?? pressure[step]) - pressure[step]) * (control - step) : 1;
    const cutoff = pressure ? openness * (.67 + .33 * bow) : openness;
    tone = expression ? tone + cutoff * (value - tone) : value;
    const breath = swell ? 1 - swell * (1 - Math.sin(Math.PI * i / frames) ** 2) : 1;
    output[start + i] += level * envelope * tone * breath * bow;
  }
}

export const instrumentDuration = (duration, version) => version >= 5 ? duration * 1.55 : duration;

export function instrumentPlan(samples, mood, baseDuration, version) {
  const duration = instrumentDuration(baseDuration, version);
  const phrase = duration - (version >= 5 ? 1.65 : 1.25);
  const phraseEnd = phrase + 0.1;
  const count = arrangements[mood].count + (version >= 5 ? 2 : 0);
  let landmarksInPhrase = landmarks(samples, count);
  const expressive = version >= 9 && (mood !== 'Raw' || version >= 12);
  if (expressive) {
    // Let stable spans sustain between contour gestures instead of retriggering each segment.
    landmarksInPhrase = landmarksInPhrase.filter((point, index, points) =>
      index === 0 || index === points.length - 1 || point.strength >= .09
      || Math.abs(point.height - points[index - 1].height) >= .16);
  }
  const points = landmarksInPhrase.map((point, index) => ({
    ...point, time: index === 0 ? 0.05 : 0.1 + point.position * phrase
      + (expressive ? .065 * (1 - clamp(point.strength * 2.4, 0, 1)) : 0)
  }));
  return { duration, phraseEnd, points };
}

const touch = {
  piano: { attack: .008, release: .27, cutoff: 4800, weight: 1.03 },
  cello: { attack: .11, release: .49, cutoff: 2650, weight: .89 },
  harp: { attack: .006, release: .34, cutoff: 6200, weight: .81 },
  pizz: { attack: .005, release: .18, cutoff: 3800, weight: 1.07 }
};

function voice(instrument, point, foreground) {
  const shape = touch[instrument];
  const energy = Math.min(1, point.strength * 1.36);
  const arc = Math.sin(Math.PI * point.position) ** 2;
  return {
    attack: shape.attack * (foreground ? 1 : 1.5),
    release: shape.release,
    cutoff: shape.cutoff * (0.32 + .62 * foreground + .63 * energy),
    level: shape.weight * (.065 + (.09 + .24 * foreground) * energy + .09 * arc * foreground)
  };
}

const bassLevels = { Still: .18, Depth: .30, Warmth: .24, Drift: .20, Raw: .12 };

function playGesturedNote(dry, rate, bank, instrument, note, time, length, point, strength, short, alternate, tuned, refined) {
  const expression = voice(instrument, point, strength);
  let recordings = bank[instrument];
  if (instrument === 'cello') {
    // VSCO's octave names differ from its sounding pitches. Keep the legacy mapping separate.
    const soft = bank.cello.map(take => ({ ...take, note: take.note + 12 }));
    recordings = short ? bank.spiccato : alternate ? [soft[0], bank.bowed[0]] : soft;
    Object.assign(expression, short
      ? { attack: .017, release: .16, cutoff: expression.cutoff * 1.5 }
      : { attack: .15 + (1 - strength) * .17, release: .67, swell: .55 - .17 * strength });
    length = short ? .76 : length + .48;
  }
  if (refined) {
    expression.ease = true;
    expression.attack *= 1 + .30 * (1 - strength);
    if (instrument !== 'cello') {
      expression.release *= 1 - .24 * Math.min(1, point.strength);
      expression.cutoff *= .86;
    }
  }
  mixNote(dry, rate, recordings, note, time, expression.level, length, expression, tuned);
}

const phrasing = {
  Still: { hold: 1.12, response: .43, accent: .84 },
  Depth: { hold: 1.28, response: .55, accent: 1 },
  Warmth: { hold: .93, response: .73, accent: .98 },
  Drift: { hold: 1.04, response: .60, accent: .89 },
  Raw: { hold: .66, response: .48, accent: 1.06 }
};

function performedEvents(points, phraseEnd, mood, quantize, version) {
  const legato = version >= 11;
  const drift = legato && mood === 'Drift';
  const raw = mood === 'Raw';
  const shapedTouch = version >= 12 && (raw || mood === 'Warmth');
  const { lead, reply, register } = drift
    ? { lead: 'cello', reply: 'harp', register: 0 }
    : arrangements[mood];
  const { hold, response, accent } = phrasing[mood];
  const strongest = Math.max(.18, ...points.map(point => point.strength));
  const events = [];
  let lastBass = -Infinity;
  let lastResponse = -Infinity;

  function pitch(degree, shift = 0) {
    const position = clamp(degree, 0, scale.length - 1);
    const lower = Math.floor(position);
    if (!quantize) return scale[Math.round(position)] + shift;
    const target = scale[lower] + ((scale[lower + 1] ?? scale[lower]) - scale[lower]) * (position - lower);
    return quantize(target + shift);
  }

  function play(instrument, note, time, length, velocity, presence, articulation, alternate) {
    const shape = touch[instrument] ?? { attack: .028, release: .45, cutoff: 1600 };
    const cello = instrument === 'cello';
    const short = articulation === 'short';
    const expression = {
      attack: short ? .015 : shape.attack * (cello ? 1.38 - velocity * .49 : 1.66 - velocity * .81),
      release: short ? .20 : shape.release * (1.54 - velocity * .32),
      cutoff: shape.cutoff * (.46 + .69 * velocity) * (short ? 1.3 : 1),
      swell: cello && !short ? .58 - .25 * velocity : 0,
      ease: true
    };
    if (shapedTouch && (instrument === 'piano' || instrument === 'pizz')) {
      expression.attack *= 1 + 1.35 * (1 - velocity) ** 2;
      expression.release *= .82 + .28 * velocity;
    }
    events.push({ instrument, note, time, length, level: presence * (.045 + .36 * velocity ** 1.55),
      expression, performance: { velocity, articulation, alternate } });
  }

  for (const [index, point] of points.entries()) {
    const before = points[index - 1];
    const after = points[index + 1];
    const slope = before ? point.height - before.height : 0;
    const turns = before && after && slope * (after.height - point.height) < -.014;
    const energy = clamp((point.strength / strongest) ** 1.65 * .82 + Math.abs(slope) * .12, 0, 1);
    const phraseShape = .83 + .17 * Math.sin(Math.PI * point.position);
    const velocity = clamp((.28 + .67 * energy + (turns ? .07 : 0)) * accent * phraseShape, .22, .97);
    const gap = (after?.time ?? phraseEnd + .65) - point.time;
    const degree = (point.height + 1) * (scale.length - 1) / 2;
    const bowedShort = lead === 'cello' && !drift && energy > (legato ? .76 : .67) && gap < (legato ? 1.18 : 1.65);
    const tremoloLead = drift && energy > .72 && point.strength > .52 && gap > 1.4;
    const holdTime = legato && lead === 'cello'
      ? clamp(gap + .35 + .34 * (1 - energy), .86, 7)
      : clamp(.45 + gap * hold * (1.08 - .30 * energy), .54, 3.25);
    const length = bowedShort ? .71 : raw ? Math.min(holdTime, 1.8) : holdTime;
    play(lead, pitch(degree, register), point.time, length, velocity, 1,
      bowedShort ? 'short' : tremoloLead ? 'tremolo' : 'sustain', index % 2);

    if (after && point.time - lastResponse > 1.2 && (turns || energy > .64 || (mood === 'Warmth' && slope < -.36))) {
      const offset = Math.min(gap * .48, .24 + (1 - energy) * .48);
      const tremolo = reply === 'cello' && mood === 'Drift' && gap > 1.3;
      const replyDegree = degree + (reply === 'cello' ? -1.6 : 1.7);
      const answerLength = shapedTouch && reply === 'cello'
        ? clamp(gap * 1.16 + .58, 1.05, 3.8) : clamp(gap * 1.1 + .48, .85, 2.9);
      play(reply, pitch(replyDegree), point.time + offset, answerLength,
        clamp(velocity * .86 + (turns ? .10 : 0), .22, .96), drift ? response * .68 : response,
        tremolo ? 'tremolo' : 'sustain', (index + 1) % 2);
      lastResponse = point.time;
    }
    if (point.time - lastBass > 1.5 && (index === 0 || (after && (turns || energy > .72)))) {
      const bassTarget = 36 + scale[clamp(Math.round(degree), 0, scale.length - 1)] % 12;
      play('bass', quantize ? quantize(bassTarget) : bassTarget, Math.max(.02, point.time - .028),
        clamp(1 + gap * .67, 1.25, 2.75), .57 + .25 * energy, bassLevels[mood] * 2.05, 'sustain', 0);
      lastBass = point.time;
    }
  }
  return events;
}

function connectPerformance(events, samples, points, phraseEnd) {
  const timeline = [{ time: 0, position: 0 }, ...points, { time: phraseEnd, position: 1 }];
  const performing = [];
  let bow;
  const lastPluck = new Map();

  for (const event of events) {
    if (event.instrument === 'cello') {
      const held = event.performance.articulation !== 'short';
      const previousEnd = bow && bow.time + bow.length;
      if (bow && held && event.time <= previousEnd + .06
        && event.note === bow.note && event.performance.articulation === bow.performance.articulation) {
        bow.length = Math.max(previousEnd, event.time + event.length) - bow.time;
        continue;
      }
      if (bow && event.time < previousEnd) {
        const overlap = held ? .36 : .16;
        bow.length = Math.min(bow.length, event.time - bow.time + overlap);
        bow.expression.release = Math.max(.22, overlap + .05);
        if (held) event.expression.attack *= 1.35;
      }
      bow = held ? event : null;
    } else {
      const previous = lastPluck.get(event.instrument);
      if (previous?.note === event.note && event.time - previous.time < 2.8 && event.performance.velocity < .58) {
        event.level *= .58;
      }
      lastPluck.set(event.instrument, event);
    }
    performing.push(event);
  }

  for (const event of performing) {
    if (event.instrument !== 'cello' || event.performance.articulation === 'short') continue;
    event.expression.swell = 0;
    event.expression.pressure = Array.from({ length: 48 }, (_, index) => {
      const time = event.time + index * event.length / 47;
      const end = timeline.findIndex(point => point.time > time);
      const left = timeline[end - 1];
      const right = timeline[end];
      const position = right ? left.position + (right.position - left.position) *
        (time - left.time) / (right.time - left.time) : 1;
      const center = Math.round(position * (samples.length - 1));
      const first = samples[Math.max(0, center - 6)];
      const last = samples[Math.min(samples.length - 1, center + 6)];
      return .68 + .27 * (samples[center] + 1) / 2 + .27 * Math.min(1, Math.abs(last - first) * 1.7);
    });
  }
  return performing;
}

function pianoTakes(bank, firm) {
  return firm ? [...bank.pianoFirm, bank.piano[1]] : [...bank.pianoLow, ...bank.piano];
}

function performanceTakes(bank, instrument, { velocity, articulation, alternate }) {
  if (instrument === 'piano') return pianoTakes(bank, velocity >= .64);
  if (instrument === 'pizz') return [...bank.pizzLow, ...bank.pizz];
  if (instrument !== 'cello') return bank[instrument];
  if (articulation === 'short') return bank.spiccato;
  if (articulation === 'tremolo') return bank.celloTremolo;
  return [...bank.celloLow, bank.cello[0], alternate ? bank.bowed[0] : bank.cello[1]];
}

function expandedTake(bank, mood, { instrument, note, performance }, repetitions) {
  const { velocity, articulation } = performance;
  let takes;
  let layer = velocity >= .64 ? 2 : 1;
  if (instrument === 'clarinet') {
    takes = bank.clarinet;
    layer = 1;
  }
  if (mood === 'Warmth' && instrument === 'piano') takes = bank.pianoWarm;
  if (mood === 'Raw' && instrument === 'pizz') takes = bank.pizzRaw;
  if (mood === 'Drift' && instrument === 'cello') {
    takes = articulation === 'tremolo' ? bank.tremoloDrift : bank.celloDrift;
    if (articulation === 'tremolo') layer = 1;
  }
  if (instrument === 'celloSwell') {
    takes = bank.celloDrift;
    layer = 1;
  }
  if (!takes?.length) return;

  // Pick a recorded pitch first, then alternate real takes within its dynamic layer.
  const pitch = takes.reduce((nearest, take) =>
    Math.abs(take.note - note) < Math.abs(nearest - note) ? take.note : nearest, takes[0].note);
  const variants = takes.filter(take => take.note === pitch && take.layer === layer);
  if (variants.length < 2) return variants[0];

  const key = pitch + ':' + layer;
  const count = repetitions.get(key) ?? 0;
  repetitions.set(key, count + 1);
  return variants[count % variants.length];
}

function balanceWoodwinds(events, mood) {
  for (const event of events) {
    if (event.instrument === 'bass') {
      event.instrument = 'bowedBass';
      event.level *= .76;
      continue;
    }

    const high = clamp((event.note - 57) / 12, 0, 1);
    event.level *= 1 - .40 * high;
    event.expression.cutoff *= 1 - .28 * high;

    if (event.instrument === 'cello' || (mood === 'Raw' && event.instrument === 'piano')) {
      event.instrument = 'clarinet';
      if (mood !== 'Drift') {
        event.level *= .73;
        event.expression.attack = Math.max(.085, event.expression.attack);
        event.expression.cutoff = Math.min(1950, event.expression.cutoff);
      }
    }
  }
}

function driftSwells(events, music) {
  const low = music ? (music.low + 1) * 12 : 36;
  const high = music ? (music.high + 2) * 12 - 1 : 83;
  const swells = [];
  for (const event of events) {
    if (event.instrument !== 'clarinet') continue;
    event.level *= .86;
    if (event.length < 1.15) continue;

    const delay = Math.min(.38, event.length * .22);
    const bed = {
      ...event,
      time: event.time + delay,
      length: event.length - delay + .50,
      expression: {
        ...event.expression,
        attack: .57 + .40 * (1 - event.performance.velocity),
        release: 1.02
      }
    };
    swells.push({
      ...bed,
      instrument: 'flute',
      note: event.note < 59 && event.note + 12 <= high ? event.note + 12 : event.note,
      level: event.level * .60,
      expression: { ...bed.expression, cutoff: 1650 }
    }, {
      ...bed,
      instrument: 'celloSwell',
      note: event.note - 12 >= low ? event.note - 12 : event.note,
      level: event.level * .52,
      expression: { ...bed.expression, cutoff: 1000 }
    });
  }
  return swells;
}

function shapeRawTouches(events) {
  for (const event of events) {
    if (event.instrument !== 'pizz') continue;
    const touch = clamp((event.performance.velocity - .22) / .56, 0, 1);
    event.level *= .68 + .52 * touch;
    event.expression.attack *= 1 - .30 * touch;
    event.expression.release *= .82;
  }
}

function arrangeWarm(events, music, quantize) {
  const lead = events.filter(event => event.instrument === 'piano');
  if (lead.length < 2) return events;
  const end = lead.at(-1);
  const floor = 12 * (music.low + 1);
  const pitches = scaleNotes(music);
  const notes = Array.from({ length: 12 * (music.high - music.low + 1) }, (_, index) => floor + index)
    .filter(note => pitches.includes(note % 12));
  const tonic = floor + music.root;
  const fifth = quantize(tonic - 5 >= floor ? tonic - 5 : tonic + 7);
  const bass = events.find(event => event.instrument === 'bowedBass');
  const arrangement = [];

  function pianoAnswer(event, note, time, length, level) {
    return {
      ...event, note, time, length, level,
      expression: { ...event.expression, attack: .032, release: .42, cutoff: 2300 },
      performance: { ...event.performance, velocity: .41 }
    };
  }

  for (const [index, event] of lead.entries()) {
    const next = lead[index + 1];
    const position = event.time / end.time;
    const movement = Math.sin(Math.PI * position);
    const degree = notes.indexOf(event.note);
    const gap = (next?.time ?? event.time + 1.6) - event.time;
    const repeated = next?.note === event.note && gap < .6;
    const level = event.level * (repeated ? .53 : .77 + .29 * movement);
    arrangement.push({ ...event, level });

    // Keep the contour melody intact and place piano answers in its longer gaps.
    if (index === 0) {
      arrangement.push(pianoAnswer(event, quantize(tonic + 12), event.time + .18, 1.30, level * .40));
    } else if (next && position < .84 && gap > .53 && (movement > .45 || Math.abs(next.note - event.note) >= 3)) {
      const below = notes[Math.max(0, degree - (index % 2 === 0 ? 2 : 4))];
      arrangement.push(pianoAnswer(event, below, event.time + Math.min(.33, gap * .31), Math.min(1.3, gap * .74), level * .48));
      if (gap > 1 && movement > .62) {
        const second = notes[Math.max(0, degree - 2)];
        const answer = second === below ? notes[Math.max(0, degree - 4)] : second;
        arrangement.push(pianoAnswer(event, answer, event.time + Math.min(.72, gap * .54), .88, level * .32));
      }
    } else if (index === lead.length - 1) {
      const endingNote = quantize(tonic + 12);
      const openFifth = quantize(endingNote + 7);
      arrangement.push(pianoAnswer(event, endingNote === event.note ? tonic : endingNote, event.time + .07, 1.60, .075));
      arrangement.push(pianoAnswer(event, openFifth, event.time + .24, 1.45, .052));
    }
  }

  for (const event of events) {
    if (event.instrument !== 'clarinet' || event.time < .65 || event.time > end.time - .68) continue;
    arrangement.push({
      ...event, length: Math.min(event.length, 1.22), level: event.level * .61,
      expression: { ...event.expression, release: .32 }
    });
  }

  if (bass && lead.length > 2) {
    const middle = lead[Math.floor(lead.length / 2)];
    arrangement.push({ ...bass, note: fifth, time: middle.time - .025, length: 1.55, level: bass.level * .70 });
    arrangement.push({ ...bass, note: tonic, time: end.time - .028, length: 1.66, level: bass.level * .68 });
  }
  return arrangement.sort((a, b) => a.time - b.time);
}

export function instrumentEvents(samples, mood, baseDuration, version, music) {
  const { lead, reply, register } = arrangements[mood];
  const { points, phraseEnd } = instrumentPlan(samples, mood, baseDuration, version);
  const quantize = music ? makeQuantizer(music) : null;
  if (version >= 9 && (mood !== 'Raw' || version >= 12)) {
    const events = performedEvents(points, phraseEnd, mood, quantize, version);
    const phrase = version >= 11 ? connectPerformance(events, samples, points, phraseEnd) : events;
    if (version >= 14 && Object.hasOwn(MOOD_PRESETS, mood)) balanceWoodwinds(phrase, mood);
    if (version >= 17 && mood === 'Warmth' && music) return arrangeWarm(phrase, music, quantize);
    if (version >= 16 && mood === 'Drift') {
      const swells = driftSwells(phrase, music);
      return [...phrase, ...swells];
    }
    if (version >= 16 && mood === 'Raw') shapeRawTouches(phrase);
    return phrase;
  }
  const events = [];
  const schedule = (instrument, note, time, length, level, expression, gesture) => {
    events.push({ instrument, note: quantize ? quantize(note) : note, time, length, level, expression, gesture });
  };
  const accent = version >= 6 ? points.slice(1, -1).reduce((strongest, point) =>
    point.strength > strongest.strength ? point : strongest) : null;
  const acoustic = version >= 7 && mood !== 'Raw';
  let lastBass = -Infinity;

  for (const [index, point] of points.entries()) {
    const degree = clamp(Math.round((point.height + 1) * (scale.length - 1) / 2), 0, scale.length - 1);
    const { time } = point;
    const note = scale[degree] + register;
    if (version >= 6) {
      const before = points[index - 1];
      const after = points[index + 1];
      const fell = before && point.height < before.height - .08;
      const turns = before && after && (point.height - before.height) * (after.height - point.height) < 0;
      const strong = point === accent;
      // Falling slopes bring the answering instrument forward. Stable spans stay sparse.
      const foreground = fell ? .42 : strong ? .65 : 1;
      if (acoustic) {
        const short = point.strength > .46 && !strong;
        const leadTime = lead === 'cello' && !short ? time + .035 : time;
        schedule(lead, note, leadTime, 2.25, undefined, undefined, { point, foreground, short, alternate: index % 2 });
        if (turns || fell || strong || (after && point.strength > .52)) {
          const replyDegree = clamp(degree + (reply === 'cello' ? -2 : 2), 0, scale.length - 1);
          const replyNote = scale[replyDegree];
          schedule(reply, replyNote, time + (fell ? .18 : .39), 2.15, undefined, undefined,
            { point, foreground: fell ? .94 : strong ? .79 : .32, short, alternate: (index + 1) % 2 });
        }
        const bassGesture = index === 0 || strong || turns || (fell && point.strength > .19);
        if (bassGesture && time - lastBass > 1.25) {
          const root = 36 + scale[degree] % 12;
          const level = bassLevels[mood] * (.65 + Math.min(.50, point.strength * .62));
          schedule('bass', root, Math.max(.02, time - .035), 2.3, level,
            { attack: .024, cutoff: strong ? 1800 : 1250, release: .46 });
          lastBass = time;
        }
        continue;
      }
      const main = voice(lead, point, foreground);
      schedule(lead, note, time, lead === 'cello' ? 2.15 : 2.3, main.level, main);
      if (turns || fell || strong || (after && point.strength > .52)) {
        const replyDegree = clamp(degree + (reply === 'cello' ? -3 : 2), 0, scale.length - 1);
        const answer = voice(reply, point, fell ? 1 : strong ? .8 : .35);
        schedule(reply, scale[replyDegree], time + (fell ? .18 : .39), 2.25, answer.level, answer);
      }
      continue;
    }
    const level = version === 5 ? 0.17 + Math.min(0.24, point.strength * 0.35) + 0.06 * (point.height + 1) / 2
      : 0.23 + Math.min(0.17, point.strength * 0.22);
    schedule(lead, note, time, lead === 'cello' ? 1.65 : 2.2, level);
    // Turning points get a quieter answer. Avoid a second layer on every note.
    const before = points[index - 1];
    const after = points[index + 1];
    const turning = before && after && (point.height - before.height) * (after.height - point.height) < 0;
    if (turning || (version === 5 && after && point.strength > 0.49)) {
      const replyNote = reply === 'cello' ? scale[Math.max(0, degree - 3)] - 5
        : scale[Math.min(scale.length - 1, degree + 2)];
      const offset = version === 5 ? 0.26 + 0.22 * (1 - Math.min(1, point.strength)) : 0.19;
      schedule(reply, replyNote, time + offset, version === 5 ? 1.95 : 1.5, level * 0.56);
    }
  }

  return events;
}

export function renderInstruments(samples, mood, sampleRate, baseDuration, bank, version, music) {
  const duration = instrumentDuration(baseDuration, version);
  const dry = new Float32Array(Math.round(sampleRate * duration));
  const piano = version >= 14 && mood === 'Warmth' ? new Float32Array(dry.length) : null;
  const swells = version >= 16 && mood === 'Drift' ? new Float32Array(dry.length) : null;
  const refined = version >= 8 && mood !== 'Raw';
  const repetitions = new Map();
  for (const event of instrumentEvents(samples, mood, baseDuration, version, music)) {
    const { instrument, note, time, length, level, expression, gesture, performance } = event;
    if (performance) {
      const recording = version >= 13 ? expandedTake(bank, mood, event, repetitions) : undefined;
      const takes = recording ? [recording] : performanceTakes(bank, instrument, performance);
      let track = dry;
      if (instrument === 'piano' && piano) track = piano;
      if (instrument === 'flute' || instrument === 'celloSwell') track = swells;
      mixNote(track, sampleRate, takes, note, time, level, length, expression, true);
    } else if (version >= 9 && mood === 'Raw' && music) {
      const takes = instrument === 'pizz' ? [...bank.pizzLow, ...bank.pizz] : pianoTakes(bank, level > .23);
      mixNote(dry, sampleRate, takes, note, time, level, length, { ...expression, ease: true }, true);
    } else if (gesture) {
      const { point, foreground, short, alternate } = gesture;
      playGesturedNote(dry, sampleRate, bank, instrument, note, time, length, point, foreground, short, alternate, Boolean(music), refined);
    } else {
      mixNote(dry, sampleRate, bank[instrument], note, time, level, length, expression, Boolean(music));
    }
  }
  if (piano) mixPianoSpace(dry, piano, sampleRate, version);
  if (version >= 4) return renderOrchestra(dry, mood, sampleRate, version, Boolean(music), swells);

  const { room } = arrangements[mood];

  const offsets = [0.037, 0.073, 0.113].map(seconds => Math.max(1, Math.round(seconds * sampleRate)));
  return dry.map((value, i) => {
    const reflected = offsets.reduce((sum, offset, tap) => sum + (dry[i - offset] ?? 0) / (tap + 1), 0);
    const tail = Math.min(1, (dry.length - 1 - i) / (sampleRate * 0.18));
    return tail ** 2 * 0.48 * Math.tanh(1.45 * (value + room * reflected) / 0.48);
  });
}
