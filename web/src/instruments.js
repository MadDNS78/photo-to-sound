import { renderOrchestra } from './orchestra.js';

const recordings = {
  piano: [['piano-a3', 57], ['piano-a4', 69]],
  cello: [['cello-c3', 48], ['cello-g3', 55]],
  harp: [['harp-d4', 62], ['harp-a4', 69]],
  pizz: [['pizz-g3', 55]],
  bass: [['bass-d', 38], ['bass-a', 45]],
  bowed: [['cello-bow-g3', 67]],
  spiccato: [['cello-short-c3', 60], ['cello-short-g3', 67]]
};

function decodeSample(bytes, note) {
  // The bundled recordings use mono 16-bit PCM with a 44-byte WAV header.
  const view = new DataView(bytes);
  const frames = view.getUint32(40, true) / 2;
  const rate = view.getUint32(24, true);
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(36) !== 0x64617461 ||
    view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || view.getUint16(34, true) !== 16 ||
    !rate || !frames || view.byteLength !== 44 + frames * 2) throw new Error('Invalid instrument recording');
  const pcm = Float32Array.from({ length: frames }, (_, i) => view.getInt16(44 + i * 2, true) / 32768);
  return { pcm, rate, note };
}

async function readRecording(name) {
  const response = await fetch(new URL('../assets/' + name + '.wav', import.meta.url));
  if (!response.ok) throw new Error('Instrument recording unavailable');
  return response.arrayBuffer();
}

export async function loadInstruments(read = readRecording) {
  const entries = await Promise.all(Object.entries(recordings).map(async ([name, samples]) => [
    name, await Promise.all(samples.map(async ([file, note]) => decodeSample(await read(file), note)))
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

function mixNote(output, sampleRate, choices, note, at, level, length, expression) {
  const source = choices.reduce((nearest, recording) => Math.abs(note - recording.note) < Math.abs(note - nearest.note) ? recording : nearest);
  const rate = source.rate / sampleRate * 2 ** ((note - source.note) / 12);
  const start = Math.round(at * sampleRate);
  const frames = Math.min(Math.floor(length * sampleRate), Math.floor((source.pcm.length - 1) / rate), output.length - start);
  const fadeIn = sampleRate * (expression?.attack ?? 0.009);
  const fadeOut = Math.min(frames / 2, sampleRate * (expression?.release ?? 0.27));
  const openness = expression ? 1 - Math.exp(-2 * Math.PI * expression.cutoff / sampleRate) : 1;
  const swell = expression?.swell ?? 0;
  let tone = 0;
  for (let i = 0; i < frames; i++) {
    const phase = i * rate;
    const left = Math.floor(phase);
    const value = source.pcm[left] + (source.pcm[left + 1] - source.pcm[left]) * (phase - left);
    const envelope = Math.min(1, i / fadeIn, (frames - 1 - i) / fadeOut);
    tone = expression ? tone + openness * (value - tone) : value;
    const breath = swell ? 1 - swell * (1 - Math.sin(Math.PI * i / frames) ** 2) : 1;
    output[start + i] += level * envelope * tone * breath;
  }
}

export const instrumentDuration = (duration, version) => version >= 5 ? duration * 1.55 : duration;

export function instrumentPlan(samples, mood, baseDuration, version) {
  const duration = instrumentDuration(baseDuration, version);
  const phrase = duration - (version >= 5 ? 1.65 : 1.25);
  const phraseEnd = phrase + 0.1;
  const count = arrangements[mood].count + (version >= 5 ? 2 : 0);
  const points = landmarks(samples, count).map((point, index) => ({
    ...point, time: index === 0 ? 0.05 : 0.1 + point.position * phrase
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

const bassLevels = { Still: .18, Depth: .30, Warmth: .24, Drift: .20 };

function playGesturedNote(dry, rate, bank, instrument, note, time, length, point, strength, short, alternate) {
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
  mixNote(dry, rate, recordings, note, time, expression.level, length, expression);
}

export function renderInstruments(samples, mood, sampleRate, baseDuration, bank, version) {
  const { lead, reply, register, room } = arrangements[mood];
  const { duration, points } = instrumentPlan(samples, mood, baseDuration, version);
  const dry = new Float32Array(Math.round(sampleRate * duration));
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
        playGesturedNote(dry, sampleRate, bank, lead, note, leadTime, 2.25, point, foreground, short, index % 2);
        if (turns || fell || strong || (after && point.strength > .52)) {
          const replyDegree = clamp(degree + (reply === 'cello' ? -2 : 2), 0, scale.length - 1);
          const replyNote = scale[replyDegree];
          playGesturedNote(dry, sampleRate, bank, reply, replyNote, time + (fell ? .18 : .39),
            2.15, point, fell ? .94 : strong ? .79 : .32, short, (index + 1) % 2);
        }
        const bassGesture = index === 0 || strong || turns || (fell && point.strength > .19);
        if (bassGesture && time - lastBass > 1.25) {
          const root = 36 + scale[degree] % 12;
          const level = bassLevels[mood] * (.65 + Math.min(.50, point.strength * .62));
          mixNote(dry, sampleRate, bank.bass, root, Math.max(.02, time - .035), level, 2.3,
            { attack: .024, cutoff: strong ? 1800 : 1250, release: .46 });
          lastBass = time;
        }
        continue;
      }
      const main = voice(lead, point, foreground);
      mixNote(dry, sampleRate, bank[lead], note, time, main.level, lead === 'cello' ? 2.15 : 2.3, main);
      if (turns || fell || strong || (after && point.strength > .52)) {
        const replyDegree = clamp(degree + (reply === 'cello' ? -3 : 2), 0, scale.length - 1);
        const answer = voice(reply, point, fell ? 1 : strong ? .8 : .35);
        mixNote(dry, sampleRate, bank[reply], scale[replyDegree], time + (fell ? .18 : .39), answer.level, 2.25, answer);
      }
      continue;
    }
    const level = version === 5 ? 0.17 + Math.min(0.24, point.strength * 0.35) + 0.06 * (point.height + 1) / 2
      : 0.23 + Math.min(0.17, point.strength * 0.22);
    mixNote(dry, sampleRate, bank[lead], note, time, level, lead === 'cello' ? 1.65 : 2.2);
    // Turning points get a quieter answer. Avoid a second layer on every note.
    const before = points[index - 1];
    const after = points[index + 1];
    const turning = before && after && (point.height - before.height) * (after.height - point.height) < 0;
    if (turning || (version === 5 && after && point.strength > 0.49)) {
      const replyNote = reply === 'cello' ? scale[Math.max(0, degree - 3)] - 5
        : scale[Math.min(scale.length - 1, degree + 2)];
      const offset = version === 5 ? 0.26 + 0.22 * (1 - Math.min(1, point.strength)) : 0.19;
      mixNote(dry, sampleRate, bank[reply], replyNote, time + offset, level * 0.56, version === 5 ? 1.95 : 1.5);
    }
  }

  if (version >= 4) return renderOrchestra(dry, mood, sampleRate, version);

  const offsets = [0.037, 0.073, 0.113].map(seconds => Math.max(1, Math.round(seconds * sampleRate)));
  return dry.map((value, i) => {
    const reflected = offsets.reduce((sum, offset, tap) => sum + (dry[i - offset] ?? 0) / (tap + 1), 0);
    const tail = Math.min(1, (dry.length - 1 - i) / (sampleRate * 0.18));
    return tail ** 2 * 0.48 * Math.tanh(1.45 * (value + room * reflected) / 0.48);
  });
}
