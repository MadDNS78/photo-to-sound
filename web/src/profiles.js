import { SAMPLE_RATE } from './engine.js';
import { loadInstruments } from './instruments.js';
import { composeDust, composeSampled, dMinor7, loadWarm, mixDust } from './dust.js';
import { CAPTURE_MUSIC, makeQuantizer, hzToMidi, midiToHz } from './music.js';
import { readingAt, scanPlan, renderRaw, dustBpm } from './scan.js';
import { renderOrchestra } from './orchestra.js';

// All times are seconds on the same PCM clock. The optical settings are display-only.
export const profiles = {
  dust: {
    label: 'Dust', bpm: dustBpm, load: loadWarm, arrange: composeDust, mix: mixDust,
    visual: { contrast: 1.24, grain: .084, bloom: .045, glow: 6, kick: 5, snare: 1.7, hat: .023 }
  },
  pulse: {
    label: 'Pulse', gain: .50, bpm: 96, step: .5, bars: 4, lead: 'synth',
    pad: { attack: .56, release: 1.9, level: .051, detune: .0045 },
    visual: { contrast: 1.1, grain: .022, bloom: .18, glow: 7, pulse: 8, split: .95 }
  },
  drift: {
    label: 'Drift', gain: .68, lead: 'clarinet',
    load: read => loadInstruments(read, ['clarinet', 'harp', 'bowedBass', 'flute', 'celloDrift', 'tremoloDrift']),
    arrange: (points, samples, bank, tuning) => composeSampled(points, samples, bank, tuning, 'Drift', 'clarinet'),
    pad: { attack: 1.1, release: 2.9, level: .064, detune: .0029 },
    visual: { contrast: .88, grain: .031, bloom: .12, glow: 6, drift: 3.8 }
  },
  raw: {
    label: 'Raw', mix: ({ plan }) => renderRaw(plan),
    visual: { contrast: 1, grain: 0, bloom: 0, glow: 2 }
  }
};

const tau = Math.PI * 2;
const frameAt = time => Math.round(SAMPLE_RATE * time);
const clamp = value => Math.max(0, Math.min(1, value));

function synthEvent(instrument, time, note, length, level, attack, release, cutoff) {
  return {
    instrument, note, frequency: midiToHz(note), time: frameAt(time) / SAMPLE_RATE,
    length, level, expression: { attack, release, cutoff }
  };
}

// A pulse reads one real contour column per subdivision. The register alternates with the slope.
function sequence(plan, profile, music) {
  const quantize = makeQuantizer(music);
  const step = 60 / profile.bpm * profile.step;
  const count = profile.bars * 4 / profile.step;
  const voices = [];
  for (let i = 0; i < count; i++) {
    const time = i * step;
    const point = readingAt(plan, time / plan.duration);
    const edge = plan.events[point.index];
    const energy = clamp(edge.contrast + .7 * edge.curvature + .25 * Math.abs(edge.slope));
    const pitch = hzToMidi(point.frequency);
    const register = i % 4 === 0 ? -12 : i % 4 === 2 ? 0 : edge.slope > 0 ? -7 : 5;
    const note = quantize(pitch + register);
    const level = (.13 + .065 * energy) * (i % 4 === 0 ? 1 : .78);
    voices.push(synthEvent(profile.lead, time, note, step * (.51 + .33 * energy), level,
      .009, .18, .16 + .40 * energy));
    if (i % 4 === 0) {
      voices.push(synthEvent('pad', time, quantize(pitch - 12), 4.35 * step,
        profile.pad.level * (.76 + .36 * energy), profile.pad.attack, profile.pad.release, .19));
    }
  }
  return voices;
}

// The same envelopes drive oscillator gain and the visual event readout.
export function voiceEnvelope(voice, age) {
  const { attack, release } = voice.expression;
  if (age <= 0 || age >= voice.length + release) return 0;
  const rise = Math.min(1, age / attack);
  const tail = clamp(1 - (age - voice.length) / release);
  return rise * rise * (3 - 2 * rise) * tail ** 2;
}

// Slow detuning and the optical displacement follow this same phase for held notes.
export const voiceMotion = (voice, age) => Math.sin(.89 * age + voice.time);

export function voiceLevel(voice, age, motion = voiceMotion(voice, age)) {
  const shape = voice.instrument === 'pad'
    ? .85 + .15 * motion
    : .38 + .62 * Math.exp(-7 * age);
  return shape * voiceEnvelope(voice, age) * voice.level;
}

// Both profiles share these integrated, slightly detuned voices. Smooth partials avoid foldover.
function playVoice(buffer, voice, pad) {
  const start = frameAt(voice.time);
  const frames = Math.min(buffer.length - start, frameAt(voice.length + voice.expression.release));
  const held = voice.instrument === 'pad';
  const step = tau * voice.frequency / SAMPLE_RATE;
  let phase = 0, second = 0, tone = 0;
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE;
    const motion = voiceMotion(voice, age);
    phase += step * (1 + .0013 * motion);
    second += step * (1 + pad.detune - .0015 * motion);
    const fundamental = Math.sin(phase) + .62 * Math.sin(second);
    const partials = .36 * Math.sin(phase * 2) + .23 * Math.sin(second * 3) + .14 * Math.sin(phase * 4);
    const cutoff = voice.expression.cutoff;
    const brightness = held ? cutoff : cutoff + .38 * Math.exp(-13 * age);
    tone += brightness * (fundamental + (.4 + brightness) * partials - tone);
    const level = voiceLevel(voice, age, motion);
    buffer[start + i] += tone * level;
  }
}

function addSpace(arrangement, preset) {
  const { plan, pcm } = arrangement;
  const layer = new Float32Array(pcm.length);
  for (const voice of plan.voices) {
    if (voice.instrument === 'pad' || voice.instrument === 'synth') playVoice(layer, voice, preset.pad);
  }
  // Diffusion, damped reflections, compression and final fade use the existing room processor.
  const room = renderOrchestra(layer, 'Drift', SAMPLE_RATE, 17, true);
  const left = new Float32Array(pcm.length);
  const right = new Float32Array(pcm.length);
  const delay = frameAt(preset.bpm ? 60 / preset.bpm * .75 : .157);
  const close = frameAt(.013);
  const decay = frameAt(.4);
  for (let i = 0; i < pcm.length; i++) {
    const body = pcm[i] + preset.gain * (room[i] + .42 * layer[i]);
    const space = preset.gain * (.19 * (room[i - delay] ?? 0) - .13 * (room[i - close] ?? 0));
    const release = Math.min(1, (pcm.length - 1 - i) / decay);
    left[i] = release * .78 * Math.tanh((body + space) / .78);
    right[i] = release * .78 * Math.tanh((body - space) / .78);
  }
  return { channels: [left, right], hits: [] };
}

function addTimbre(plan, preset, music) {
  if (preset.bpm) {
    plan.voices = sequence(plan, preset, music);
    plan.lead = preset.lead;
    return;
  }
  // Swells inherit the played string pitches, never a separate backing progression.
  const phrases = plan.voices.filter(voice => voice.instrument === preset.lead);
  const pads = phrases.map(voice => synthEvent('pad', voice.time, voice.note - 12,
    Math.max(1.7, voice.length), preset.pad.level * (.55 + voice.level * 2.6),
    preset.pad.attack, preset.pad.release, .17));
  plan.voices.push(...pads);
}

export function arrangeProfile(geometry, id, tuning, bank) {
  const preset = profiles[id];
  const { points, samples } = geometry;
  if (preset.arrange) {
    const arrangement = preset.arrange(points, samples, bank, tuning);
    if (preset.pad) addTimbre(arrangement.plan, preset, arrangement.music);
    return arrangement;
  }
  if (preset.pad) {
    const phrase = preset.bars * 4 * 60 / preset.bpm;
    const plan = scanPlan(points, false, [{ time: 0, position: 0 }, { time: phrase, position: 1 }]);
    plan.duration = phrase + preset.pad.release;
    addTimbre(plan, preset, tuning === 'dm7' ? dMinor7 : CAPTURE_MUSIC);
    return { plan, pcm: new Float32Array(frameAt(plan.duration)) };
  }
  return { plan: scanPlan(points, tuning === 'dm7') };
}

export function renderProfile(arrangement, id, beat = true, pattern = 'classic') {
  const preset = profiles[id];
  const sound = preset.pad ? addSpace(arrangement, preset)
    : preset.mix(arrangement, beat, pattern);
  return { ...sound, plan: arrangement.plan };
}
