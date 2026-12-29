import { extract, SAMPLE_RATE } from './engine.js';
import { midiToHz } from './music.js';

const chord = [50, 53, 57, 60, 62, 65, 69, 72];
export const notes = chord.map(midiToHz);
const bpm = 80;
export const duration = 16 * 60 / bpm;
const clamp = value => Math.max(0, Math.min(1, value));
const tau = 2 * Math.PI;

// Keep native image coordinates. The normalized 256-value MVP melody loses absolute height.
export function measure(image) {
  const { segment, samples, width, height } = extract(image);
  if (!samples) return [];
  function light(x, y) {
    const index = 4 * (Math.max(0, Math.min(height - 1, y)) * width + x);
    return .2126 * image.data[index] + .7152 * image.data[index + 1] + .0722 * image.data[index + 2];
  }
  return segment.map(([x, y], i) => {
    const column = Math.floor(x * width);
    const row = Math.floor(y * height);
    const contrast = Math.abs(light(column, row - 2) - light(column, row + 2)) / 255;
    const left = segment[Math.max(0, i - 4)];
    const right = segment[Math.min(segment.length - 1, i + 4)];
    const slope = (right[1] - left[1]) / (right[0] - left[0]);
    const curvature = Math.abs(left[1] - 2 * y + right[1]) * height / 8;
    return { x, y, contrast, slope, curvature };
  });
}

// Logarithmic pitch keeps equal vertical distances equal in semitones.
export function frequencyAt(y, snapped, register) {
  const midi = 72 - 22 * clamp((y - register.top) / register.range);
  if (!snapped) return midiToHz(midi);
  return midiToHz(chord.reduce((best, note) =>
    Math.abs(midi - note) < Math.abs(midi - best) ? note : best));
}

export function scanPlan(points, snapped) {
  if (points.length < 2) throw new Error('No continuous edge found. Try a tighter crop or another photo.');
  const first = points[0].x;
  const span = points.at(-1).x - first;
  if (span <= 0) throw new Error('Choose a wider contour.');
  // Retain some absolute height, but give a shallow ridge enough range to cross note boundaries.
  const heights = points.map(point => point.y);
  const min = Math.min(...heights), max = Math.max(...heights);
  const range = Math.min(1, Math.max(.32, (max - min) * 1.18));
  const top = (min + max - range) / 2;
  const register = { top: Math.max(max - range, Math.min(min, top * .75 + (1 - range) * .125)), range };
  const events = points.map(point => ({
    ...point,
    time: (point.x - first) / span * duration,
    frequency: frequencyAt(point.y, snapped, register)
  }));
  return { events, snapped, first, span, register };
}

// Looking up the same frame drives both integrated phase and the optical readout.
export function readingAt(plan, fraction) {
  const { events, snapped, first, span } = plan;
  const time = clamp(fraction) * duration;
  let low = 0, high = events.length - 1;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (events[mid].time <= time) low = mid;
    else high = mid;
  }
  const a = events[low], b = events[high];
  const mix = (time - a.time) / (b.time - a.time);
  const y = a.y + mix * (b.y - a.y);
  return {
    x: first + span * clamp(fraction), y, time,
    frequency: snapped ? (mix >= 1 ? b : a).frequency : frequencyAt(y, false, plan.register),
    index: mix >= 1 ? high : low
  };
}

function rhythmTrack(plan, frames) {
  const rhythm = new Float32Array(frames);
  let seed = 8917;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const subdivision = 60 / bpm / 4;
  const hits = [];
  for (let step = 0; step < 64; step++) {
    const time = (step + (step % 2 ? .14 : 0)) * subdivision;
    const event = plan.events[readingAt(plan, time / duration).index];
    const weight = clamp(event.curvature + event.contrast);
    const slot = step % 16;
    const kick = slot === 0 || slot === 10 || (slot === 7 && weight > .42);
    const snare = slot === 4 || slot === 12;
    const hat = step % 4 === 2 || (step % 2 && Math.abs(event.slope) > .55);
    if (!kick && !snare && !hat) continue;
    const frame = Math.round(time * SAMPLE_RATE);
    hits.push({ time: frame / SAMPLE_RATE, kick, snare, hat });
    let dust = 0;
    const length = Math.min(frames - frame, Math.round(SAMPLE_RATE * (kick ? .49 : snare ? .29 : .09)));
    for (let i = 0; i < length; i++) {
      const t = i / SAMPLE_RATE;
      const grain = noise();
      dust += .26 * (grain - dust);
      const sound = kick ? .112 * Math.sin(tau * (47 * t + 2.4 * (1 - Math.exp(-37 * t)))) * Math.exp(-10 * t)
        : snare ? (.088 * dust + .019 * Math.sin(tau * 167 * t)) * Math.exp(-19 * t)
        : .014 * (grain - dust) * Math.exp(-60 * t);
      rhythm[frame + i] += sound * (.61 + .39 * weight);
    }
  }
  return { rhythm, hits };
}

export function synthesize(plan, profile, beat) {
  const frames = Math.round(SAMPLE_RATE * duration);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const dust = profile === 'dust';
  const { rhythm, hits } = dust && beat ? rhythmTrack(plan, frames) : { hits: [] };
  const { events } = plan;
  let phase = 0, slowPhase = 0, otherPhase = 0;
  let padLevel = 0, lowPass = 0;
  let index = 0;
  let padFrequency = events[0].frequency / 2;
  const delayL = Math.round(.373 * SAMPLE_RATE);
  const delayR = Math.round(.531 * SAMPLE_RATE);
  const spaceL = new Float32Array(delayL);
  const spaceR = new Float32Array(delayR);
  for (let i = 0; i < frames; i++) {
    const time = i / SAMPLE_RATE;
    while (index + 1 < events.length && events[index + 1].time <= time) index++;
    const event = events[index];
    const next = events[index + 1] ?? event;
    const mix = event === next ? 0 : (time - event.time) / (next.time - event.time);
    const y = event.y + (next.y - event.y) * mix;
    const frequency = plan.snapped ? event.frequency : frequencyAt(y, false, plan.register);
    const contrast = event.contrast + mix * (next.contrast - event.contrast);
    const turn = clamp(event.curvature + mix * (next.curvature - event.curvature));
    const tilt = Math.min(1, Math.abs(event.slope) * .75);
    phase += tau * frequency / SAMPLE_RATE;
    const amplitude = .142 + .114 * contrast + .054 * turn;
    const signal = amplitude * (Math.sin(phase) + (.045 + tilt * .17) * Math.sin(2 * phase));
    let l = signal, r = signal;
    if (dust) {
      // A slow lower register follows the scan. Separate phase and delay give it width.
      padFrequency += (frequency / 2 - padFrequency) * .00012;
      padLevel += (.034 + .045 * contrast + .024 * turn - padLevel) * .00006;
      slowPhase += tau * padFrequency * (1 + .0035 * Math.sin(.79 * time)) / SAMPLE_RATE;
      otherPhase += tau * padFrequency * (1.004 - .003 * Math.sin(.54 * time)) / SAMPLE_RATE;
      const bow = Math.sin(slowPhase) + .29 * Math.sin(2 * slowPhase) + .15 * Math.sin(3 * slowPhase);
      const swell = Math.sin(otherPhase) + .30 * Math.sin(otherPhase * 2);
      lowPass += (.033 + .04 * turn) * (bow - lowPass);
      const reflectedL = spaceL[i % delayL];
      const reflectedR = spaceR[i % delayR];
      spaceL[i % delayL] = signal * .11 + lowPass * padLevel * .36 + .36 * reflectedR;
      spaceR[i % delayR] = signal * .11 + swell * padLevel * .36 + .36 * reflectedL;
      const drums = rhythm?.[i] ?? 0;
      l += padLevel * (.75 * lowPass + .25 * swell) + reflectedL + drums;
      r += padLevel * (.75 * swell + .25 * lowPass) + reflectedR + drums;
    }
    const fade = Math.min(1, time / .027, (frames - 1 - i) / (.095 * SAMPLE_RATE));
    left[i] = l * fade;
    right[i] = r * fade;
  }
  return { channels: [left, right], hits };
}
