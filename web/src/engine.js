import { instrumentDuration, instrumentPlan, renderInstruments } from './instruments.js';
import { orchestraTail } from './orchestra.js';
import { contourNotes, hasPitch, midiToHz, musicSettings } from './music.js';

export const ENGINE_VERSION = 11;
export const SUPPORTED_ENGINE_VERSIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ENGINE_VERSION];
export const SAMPLE_RATE = 44100;
export const MOODS = {
  Still: { pitch: 150, span: 0.54, tone: 0.12, attack: 0.35, duration: 7 },
  Depth: { pitch: 100, span: 0.58, tone: 0.09, attack: 0.2, duration: 6 },
  Warmth: { pitch: 175, span: 0.65, tone: 0.34, attack: 0.16, duration: 6 },
  Raw: { pitch: 196, span: 0.95, tone: 0.65, attack: 0.06, duration: 6 },
  Drift: { pitch: 145, span: 0.72, tone: 0.23, attack: 0.42, duration: 9 },
  Pure: { pitch: 165, span: 0.75, tone: 0, attack: 0.09, duration: 6 }
};

const tau = 2 * Math.PI;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

const CINEMATIC = {
  Still: { pitch: 138, span: 0.32, attack: 0.85, release: 1.65, air: 0.27, body: 0.7, room: 0.55 },
  Depth: { pitch: 110, span: 0.45, attack: 0.53, release: 1.5, air: 0.36, body: 1, room: 0.57 },
  Warmth: { pitch: 146, span: 0.49, attack: 0.59, release: 1.3, air: 0.55, body: 0.79, room: 0.42 },
  Raw: { pitch: 164, span: 0.67, attack: 0.24, release: 0.92, air: 0.88, body: 0.56, room: 0.28 },
  Drift: { pitch: 130, span: 0.55, attack: 0.9, release: 2, air: 0.55, body: 0.64, room: 0.65 }
};

export function normalize(values, count = 256) {
  const sampled = Array.from({ length: count }, (_, i) => {
    const at = i * (values.length - 1) / (count - 1);
    const left = Math.floor(at);
    const t = at - left;
    return values[left] * (1 - t) + (values[left + 1] ?? values[left]) * t;
  });
  const smooth = sampled.map((value, i) => (2 * value + (sampled[i - 1] ?? value) + (sampled[i + 1] ?? value)) / 4);
  const mean = smooth.reduce((sum, value) => sum + value, 0) / count;
  const centered = smooth.map(value => value - mean);
  const peak = Math.max(...centered.map(Math.abs));
  return centered.map(value => peak < 0.006 ? 0 : value / peak);
}

export function interpolateGaps(path, supported, maxGap = 8) {
  const filled = [...path];
  for (let x = 0; x < filled.length;) {
    if (supported[x]) { x++; continue; }
    const start = x;
    while (x < filled.length && !supported[x]) x++;
    const length = x - start;
    for (let i = start; i < x; i++) {
      filled[i] = start > 0 && x < filled.length && length <= maxGap
        ? path[start - 1] + (path[x] - path[start - 1]) * (i - start + 1) / (length + 1)
        : null;
    }
  }
  return filled;
}

export function extract({ data, width, height }) {
  if (width < 8 || height < 8) throw new Error('Choose a photo or crop at least 8 pixels wide and tall.');
  const gray = new Float32Array(width * height);
  let brightness = 0, temperature = 0, saturation = 0, squares = 0;
  for (let i = 0; i < gray.length; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    gray[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    brightness += gray[i];
    squares += gray[i] ** 2;
    temperature += r - b;
    saturation += Math.max(r, g, b) - Math.min(r, g, b);
  }
  // Smooth the luminance copy by one pixel to suppress speckle and JPEG block edges.
  const softened = gray.slice();
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const above = gray[i - width - 1] + 2 * gray[i - width] + gray[i - width + 1];
      const row = gray[i - 1] + 2 * gray[i] + gray[i + 1];
      const below = gray[i + width - 1] + 2 * gray[i + width] + gray[i + width + 1];
      softened[i] = (above + 2 * row + below) / 16;
    }
  }

  const scores = new Float32Array(width * height);
  const strengths = new Uint32Array(101);
  let edges = 0;
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      const gx = softened[i + 1 - width] + 2 * softened[i + 1] + softened[i + 1 + width] - softened[i - 1 - width] - 2 * softened[i - 1] - softened[i - 1 + width];
      const gy = softened[i - 1 + width] + 2 * softened[i + width] + softened[i + 1 + width] - softened[i - 1 - width] - 2 * softened[i - width] - softened[i + 1 - width];
      const strength = clamp((Math.abs(gy) + 0.28 * Math.abs(gx)) / 4, 0, 100);
      scores[i] = strength;
      strengths[Math.floor(strength)]++;
      if (strength >= 13) edges++;
    }
  }
  // Estimate the noise floor from the common edge strengths. A minimum still rejects flat photos.
  const percentile = (width - 4) * (height - 4) * .8;
  let observed = 0;
  const ordinaryEdge = strengths.findIndex(count => (observed += count) >= percentile);
  const supportFloor = clamp(4.5 + 1.15 * ordinaryEdge, 4.5, 28);
  const jumpCost = clamp(.43 * supportFloor, 2.4, 6);

  let previous = new Float32Array(height);
  let next = new Float32Array(height);
  const jumps = new Int8Array(width * height);
  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      let best = -Infinity, jump = 0;
      for (let dy = -4; dy <= 4; dy++) {
        if (y + dy < 1 || y + dy > height - 2) continue;
        const score = previous[y + dy] - jumpCost * Math.abs(dy);
        if (score > best) { best = score; jump = dy; }
      }
      next[y] = best + scores[y * width + x];
      jumps[y * width + x] = jump;
    }
    [previous, next] = [next, previous];
  }
  let y = 1;
  for (let row = 2; row < height - 1; row++) if (previous[row] > previous[y]) y = row;
  const path = new Array(width - 2);
  const supported = new Array(width - 2);
  for (let x = width - 2; x >= 1; x--) {
    path[x - 1] = y;
    supported[x - 1] = scores[y * width + x] >= supportFloor;
    y += jumps[y * width + x];
  }
  const filled = interpolateGaps(path, supported, Math.max(2, Math.round(width * 0.026)));
  const coverage = supported.filter(Boolean).length / supported.length;
  let bestStart = 0, bestLength = 0, start = 0;
  for (let i = 0; i <= filled.length; i++) {
    if (i < filled.length && filled[i] !== null) continue;
    if (i - start > bestLength) { bestStart = start; bestLength = i - start; }
    start = i + 1;
  }
  const points = filled.map((row, i) => row === null ? null : [(i + 1.5) / width, (row + 0.5) / height]);
  const segment = points.slice(bestStart, bestStart + bestLength);
  const measured = supported.slice(bestStart, bestStart + bestLength).filter(Boolean).length;
  const usable = bestLength >= Math.max(8, width * 0.12) && measured >= bestLength * .70;
  const samples = usable ? normalize(segment.map(point => 1 - point[1])) : null;
  const mean = brightness / gray.length;
  const contrast = Math.sqrt(Math.max(0, squares / gray.length - mean ** 2));
  const suggested = temperature / gray.length > 12 && saturation / gray.length > 24 ? 'Warmth'
    : mean < 85 ? 'Depth' : edges / gray.length > 0.27 ? 'Raw'
      : contrast < 23 ? 'Still' : saturation / gray.length < 16 ? 'Pure' : 'Drift';
  return { points, segment, width, height, samples, coverage, confidence: coverage * bestLength / path.length, suggested };
}

function harmonics(values, maxHarmonic) {
  return Array.from({ length: maxHarmonic }, (_, index) => {
    let re = 0, im = 0;
    for (let i = 0; i < values.length; i++) {
      const phase = tau * (index + 1) * i / values.length;
      re += values[i] * Math.cos(phase);
      im += values[i] * Math.sin(phase);
    }
    return [2 * re / values.length, 2 * im / values.length];
  });
}

function renderCinematic(samples, mood, sampleRate) {
  const { pitch, span, attack, release, air, body, room } = CINEMATIC[mood];
  const pcm = new Float32Array(Math.round(sampleRate * MOODS[mood].duration));
  const scanEnd = (pcm.length - 1) - release * sampleRate * 0.62;
  const delays = [0.031, 0.047, 0.061, 0.083].map(seconds => ({
    buffer: new Float32Array(Math.max(1, Math.round(seconds * sampleRate))), index: 0, damped: 0
  }));
  const glide = 1 - Math.exp(-1 / (0.023 * sampleRate));
  const damping = 1 - Math.exp(-tau * 1250 / sampleRate);
  let shape = samples[0], phase = 0;
  for (let i = 0; i < pcm.length; i++) {
    const position = Math.min(1, i / scanEnd) * (samples.length - 1);
    const left = Math.floor(position);
    const target = samples[left] + ((samples[left + 1] ?? samples[left]) - samples[left]) * (position - left);
    shape += glide * (target - shape);
    // All partials follow the same contour-derived phase. Offsets add gentle beating.
    phase += tau * pitch * 2 ** (shape * span) / sampleRate;
    const bow = air * (0.87 + 0.22 * shape + Math.min(0.42, Math.abs(target - shape) * 2));
    const fundamental = 0.52 * Math.sin(phase) + 0.17 * Math.sin(phase * 1.004 + 1.2);
    const low = body * (0.2 * Math.sin(phase * 0.5 + 0.8) + 0.09 * Math.sin(phase * 1.5));
    const overtones = bow * (0.29 * Math.sin(phase * 2 + 0.65) + 0.13 * Math.sin(phase * 3)
      + 0.065 * Math.sin(phase * 4.008 + 1.1) + 0.03 * Math.sin(phase * 5));
    const entry = Math.sin(Math.PI / 2 * Math.min(1, i / (attack * sampleRate))) ** 2;
    const remaining = pcm.length - 1 - i;
    const exit = Math.sin(Math.PI / 2 * Math.min(1, remaining / (release * sampleRate))) ** 2;
    const dry = (fundamental + low + overtones) * (0.81 + 0.18 * shape) * entry * exit;
    let reflection = 0;
    for (const delay of delays) {
      const echoed = delay.buffer[delay.index];
      delay.damped += damping * (echoed - delay.damped);
      delay.buffer[delay.index] = dry + (0.57 + room * 0.23) * delay.damped;
      delay.index = (delay.index + 1) % delay.buffer.length;
      reflection += delay.damped;
    }
    const tail = Math.min(1, remaining / (0.2 * sampleRate)) ** 2;
    const mixed = 0.40 * (dry + room * 0.32 * reflection * tail) / (1 + room);
    pcm[i] = 0.32 * Math.tanh(mixed / 0.32);
  }
  return pcm;
}

export function durationFor(mood, mapping, version) {
  const duration = MOODS[mood].duration;
  return version >= 4 && mapping === 'frequency' && CINEMATIC[mood]
    ? instrumentDuration(duration, version) + orchestraTail(mood, version)
    : duration;
}

export function contourTimeline(samples, mood, mapping, version) {
  if (mapping === 'wavetable') return [];
  const duration = MOODS[mood].duration;
  if (version >= 3 && mapping === 'frequency' && CINEMATIC[mood]) {
    const { points, phraseEnd } = instrumentPlan(samples, mood, duration, version);
    return [{ time: 0, position: 0 }, ...points, { time: phraseEnd, position: 1 }];
  }
  const release = version === 2 && mapping === 'frequency' ? CINEMATIC[mood]?.release ?? 0 : 0;
  return [{ time: 0, position: 0 }, { time: duration - release * 0.62, position: 1 }];
}

export function positionAt(timeline, time) {
  const right = timeline.findIndex(point => point.time > time);
  if (right < 0) return 1;
  if (right === 0) return 0;
  const start = timeline[right - 1], end = timeline[right];
  return start.position + (end.position - start.position) * (time - start.time) / (end.time - start.time);
}

export function render(samples, mood = 'Pure', mapping = 'frequency', sampleRate = SAMPLE_RATE, version = ENGINE_VERSION, bank, music) {
  const musical = version >= 8 && hasPitch(mapping) && music?.enabled ? musicSettings(music) : null;
  if (mapping === 'frequency' && CINEMATIC[mood]) {
    if (version >= 3) {
      return renderInstruments(samples, mood, sampleRate, MOODS[mood].duration, bank, version, musical);
    }
    if (version === 2) return renderCinematic(samples, mood, sampleRate);
  }
  const { pitch, span, tone, attack, duration } = MOODS[mood];
  const pcm = new Float32Array(Math.round(sampleRate * duration));
  const coefficients = mapping === 'wavetable' ? harmonics(samples, Math.min(20, Math.floor(sampleRate * 0.45 / pitch))) : [];
  const table = coefficients.length ? Float32Array.from({ length: 1024 }, (_, i) => {
    const angle = tau * i / 1024;
    return coefficients.reduce((sum, [re, im], h) => {
      const phase = angle * (h + 1);
      const taper = 0.5 + 0.5 * Math.cos(Math.PI * h / coefficients.length);
      return sum + taper * (re * Math.cos(phase) + im * Math.sin(phase));
    }, 0);
  }) : null;
  const events = musical ? contourNotes(samples, MOODS[mood], musical) : [];
  let event = 0;
  let phase = 0;
  for (let i = 0; i < pcm.length; i++) {
    if (events[event + 1]?.time <= i / sampleRate) event++;
    const at = i / (pcm.length - 1) * (samples.length - 1);
    const left = Math.floor(at);
    const shape = samples[left] + ((samples[left + 1] ?? samples[left]) - samples[left]) * (at - left);
    const hz = events.length ? midiToHz(events[event].note)
      : mapping === 'frequency' ? pitch * 2 ** (shape * span) : pitch;
    phase = (phase + hz / sampleRate) % 1;
    const wave = table ? table[Math.floor(phase * table.length)] : Math.sin(tau * phase) + tone * 0.27 * Math.sin(2 * tau * phase);
    const envelope = mapping === 'amplitude' ? 0.53 + 0.45 * shape : 1;
    const ramp = Math.sin(Math.PI / 2 * Math.min(1, i / (attack * sampleRate), (pcm.length - 1 - i) / (attack * sampleRate)));
    pcm[i] = 0.21 * ramp ** 2 * envelope * clamp(wave, -1.6, 1.6);
  }
  return pcm;
}

export function wav(pcm, rate = SAMPLE_RATE) {
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const chunk = (offset, value) => Array.from(value).forEach((letter, i) => view.setUint8(offset + i, letter.charCodeAt(0)));
  chunk(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true);
  chunk(8, 'WAVE'); chunk(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  chunk(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  pcm.forEach((value, i) => view.setInt16(44 + i * 2, Math.round(clamp(value, -1, 1) * 32767), true));
  return new Blob([buffer], { type: 'audio/wav' });
}
