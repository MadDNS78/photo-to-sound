import { extract, SAMPLE_RATE, positionAt } from './engine.js';
import { midiToHz } from './music.js';

const chord = [50, 53, 57, 60, 62, 65, 69, 72];
export const notes = chord.map(midiToHz);
export const dustBpm = 80;
export const duration = 16 * 60 / dustBpm;
const clamp = value => Math.max(0, Math.min(1, value));
const tau = 2 * Math.PI;

// Keep native image coordinates. The normalized 256-value MVP melody loses absolute height.
export function measure(image, geometry = extract(image)) {
  const { segment, samples, width, height } = geometry;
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

export function scanPlan(points, snapped, timeline = null) {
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
  function timeFor(position) {
    if (!timeline) return position * duration;
    const i = timeline.findIndex(point => point.position >= position);
    if (i <= 0) return 0;
    const a = timeline[i - 1], b = timeline[i];
    return a.time + (b.time - a.time) * (position - a.position) / (b.position - a.position);
  }
  const events = points.map(point => ({
    ...point,
    time: timeFor((point.x - first) / span),
    frequency: frequencyAt(point.y, snapped, register)
  }));
  return { events, snapped, first, span, register, timeline, duration };
}

// Looking up the same frame drives both integrated phase and the optical readout.
export function readingAt(plan, fraction) {
  const { events, snapped, first, span } = plan;
  const time = clamp(fraction) * plan.duration;
  const position = plan.timeline ? positionAt(plan.timeline, time) : clamp(fraction);
  let low = 0, high = events.length - 1;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (events[mid].time <= time) low = mid;
    else high = mid;
  }
  const a = events[low], b = events[high];
  const mix = time >= b.time ? 1 : clamp((first + span * position - a.x) / (b.x - a.x));
  const y = a.y + mix * (b.y - a.y);
  const lead = plan.voices?.findLast(voice =>
    voice.instrument === plan.lead && voice.time <= time && time < voice.time + voice.length);
  const frequency = snapped ? (mix >= 1 ? b : a).frequency : frequencyAt(y, false, plan.register);
  return {
    x: first + span * position, y, time,
    frequency: plan.voices ? lead?.frequency : frequency, lead,
    index: mix >= 1 ? high : low
  };
}

// All patterns share the photograph, four bars, attack clock and the same three drum voices.
export const grooves = {
  classic: { label: 'Classic', swing: .14, kicks: [0, 10], snares: [4, 12], hats: [2, 6, 10, 14], drive: 1 },
  punch: { label: 'Punch', swing: .14, kicks: [0, 10], snares: [4, 12], hats: [2, 6, 10, 14], drive: 1.36 },
  break: { label: 'Break', swing: .21, kicks: [0, 3, 10, 13], snares: [4, 9, 12], hats: [2, 5, 6, 11, 14, 15], drive: 1.34 },
  half: { label: 'Half', swing: .08, kicks: [0, 6, 13], snares: [8], hats: [2, 6, 10, 14], drive: 1.42 },
  reverse: { label: 'Reverse', swing: .1, kicks: [0, 6], snares: [4, 12], hats: [2, 5, 10, 14], drive: 1.36 }
};

export function rhythmTrack(plan, frames, pattern = 'classic') {
  const groove = grooves[pattern];
  const rhythm = new Float32Array(frames);
  let seed = 8917;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const subdivision = 60 / dustBpm / 4;
  const hits = [];
  // Four bars, then let the piano and its hall decay.
  for (let step = 0; step < 64; step++) {
    const time = (step + (step % 2 ? groove.swing : 0)) * subdivision;
    const event = plan.events[readingAt(plan, time / plan.duration).index];
    const weight = clamp(event.curvature + event.contrast);
    const slot = step % 16;
    const kick = groove.kicks.includes(slot) || (slot === 7 && weight > .42 && pattern !== 'half');
    const snare = groove.snares.includes(slot);
    const hat = groove.hats.includes(slot) || (step % 2 && Math.abs(event.slope) > .55);
    if (!kick && !snare && !hat) continue;
    const frame = Math.round(time * SAMPLE_RATE);
    const strength = (.72 + .28 * weight) * (step >= 48 ? .84 : 1);
    // Reverse the brushes into the target beat. The kick keeps its forward leading edge.
    const reverse = pattern === 'reverse' && !kick;
    const length = Math.min(reverse ? frame : frames - frame, Math.round(SAMPLE_RATE * (kick ? .55 : snare ? .32 : .11)));
    hits.push({ time: frame / SAMPLE_RATE, kick, snare, hat, strength, reverse });
    let dust = 0;
    for (let i = 0; i < length; i++) {
      const t = i / SAMPLE_RATE;
      const grain = noise();
      dust += .26 * (grain - dust);
      const attack = Math.min(1, t / .0018);
      // The short upper partial keeps the low kick legible on a phone speaker.
      const phase = tau * (47 * t + 2.4 * (1 - Math.exp(-37 * t)));
      const thump = kick ? (.32 * Math.sin(phase) + .086 * Math.sin(phase * 2) * Math.exp(-11 * t)) * Math.exp(-8.8 * t) : 0;
      const brush = snare ? (.34 * dust + .086 * Math.sin(tau * 167 * t) + .059 * (grain - dust)) * Math.exp(-16 * t) : 0;
      const tick = hat ? .051 * (grain - dust) * Math.exp(-48 * t) : 0;
      const release = Math.min(1, (length - 1 - i) / (.01 * SAMPLE_RATE));
      const destination = reverse ? frame - 1 - i : frame + i;
      const shell = pattern === 'break' ? .067 * Math.sin(tau * 286 * t) * Math.exp(-32 * t) : 0;
      const crack = pattern === 'punch' ? .04 * (grain - dust) * Math.exp(-42 * t) : 0;
      const body = pattern === 'half' ? .083 * Math.sin(phase * .5) * Math.exp(-6 * t) : 0;
      const drum = thump + brush + tick + (kick ? body : 0) + (snare ? shell + crack : 0);
      rhythm[destination] += drum * attack * release * strength * groove.drive;
    }
  }
  return { rhythm, hits };
}

export function renderRaw(plan) {
  const frames = Math.round(SAMPLE_RATE * duration);
  const channel = new Float32Array(frames);
  const { events } = plan;
  let phase = 0, index = 0;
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
    const fade = Math.min(1, time / .027, (frames - 1 - i) / (.095 * SAMPLE_RATE));
    channel[i] = signal * fade;
  }
  return { channels: [channel, channel], hits: [] };
}
