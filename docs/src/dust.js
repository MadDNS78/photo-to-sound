import { contourTimeline, MOODS, SAMPLE_RATE } from './engine.js';
import { instrumentEvents, loadInstruments, renderInstruments } from './instruments.js';
import { CAPTURE_MUSIC, midiToHz } from './music.js';
import { rhythmTrack, scanPlan } from './scan.js';

// The published A-minor example uses this version even if the main app advances.
const version = 17;
export const dMinor7 = { ...CAPTURE_MUSIC, root: 2, steps: [0, 3, 7, 10], low: 3, high: 5 };

export function loadWarm(read) {
  return loadInstruments(read, ['pianoWarm', 'clarinet', 'bowedBass']);
}

export function composeDust(points, samples, bank, tuning = 'minor') {
  return composeSampled(points, samples, bank, tuning, 'Warmth', 'piano');
}

export function composeSampled(points, samples, bank, tuning, mood, lead) {
  const baseDuration = MOODS[mood].duration;
  const music = tuning === 'dm7' ? dMinor7 : CAPTURE_MUSIC;
  const timeline = contourTimeline(samples, mood, 'frequency', version);
  const plan = scanPlan(points, false, timeline);
  const pcm = renderInstruments(samples, mood, SAMPLE_RATE, baseDuration, bank, version, music);
  const voices = instrumentEvents(samples, mood, baseDuration, version, music);
  plan.duration = pcm.length / SAMPLE_RATE;
  plan.lead = lead;
  plan.voices = voices.map(event => ({ ...event, frequency: midiToHz(event.note) }));
  return { pcm, plan, music };
}

export function mixDust({ plan, pcm }, enabled, pattern = 'classic') {
  if (!enabled) return { channels: [pcm, pcm], hits: [] };
  const { rhythm, hits } = rhythmTrack(plan, pcm.length, pattern);
  const left = new Float32Array(pcm.length);
  const right = new Float32Array(pcm.length);
  const reflection = Math.round(.021 * SAMPLE_RATE);
  let impact = 0;
  for (let frame = 0; frame < pcm.length; frame++) {
    // Let the drum transients through without raising the level of the Warm recordings.
    const drum = rhythm[frame];
    impact = Math.max(Math.abs(drum), impact * .99973);
    const center = pcm[frame] * (1 - .63 * impact) + drum;
    const room = .085 * (rhythm[frame - reflection] ?? 0);
    left[frame] = center + room;
    right[frame] = center - room;
  }
  return { channels: [left, right], hits };
}
