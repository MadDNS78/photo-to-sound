import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SAMPLE_RATE } from '../src/engine.js';
import { profiles, arrangeProfile, renderProfile } from '../src/profiles.js';
import { measureOutput, responseAt } from '../src/film.js';
import { playbackBuffer } from '../src/audio.js';
import { readingAt, grooves, duration } from '../src/scan.js';

const asset = path => readFile(new URL('../assets/' + path, import.meta.url));
const read = async name => Uint8Array.from(await asset(name + '.wav')).buffer;
const { samples, segment } = JSON.parse(await readFile(new URL('./contour.json', import.meta.url)));
const points = segment.map(([x, y], i) => ({
  x, y, contrast: .5, curvature: .1, slope: (segment[i + 1]?.[1] ?? y) - y
}));

test('four timbres share an untouched contour and sample clock, with no silent or out-of-range audio', async () => {
  const snapshot = structuredClone({ points, samples });
  for (const [id, preset] of Object.entries(profiles)) {
    const bank = await preset.load?.(read);
    const arrangement = arrangeProfile({ points, samples }, id, id === 'raw' ? 'continuous' : 'minor', bank);
    const sound = renderProfile(arrangement, id);
    const { plan, channels } = sound;
    assert.deepEqual(plan.events.map(p => [p.x, p.y]), segment);
    assert.deepEqual({ points, samples }, snapshot);
    for (const channel of channels) {
      assert.equal(channel.length, Math.round(plan.duration * SAMPLE_RATE));
      assert.ok(channel.every(sample => Number.isFinite(sample) && Math.abs(sample) < 1));
      assert.ok(channel.some(sample => Math.abs(sample) > .05));
    }
    sound.energy = measureOutput(channels);
    const state = t => responseAt(sound, t, false);
    const still = state(0);
    assert.deepEqual(state(plan.duration), still);
    assert.deepEqual(responseAt(sound, .08, true), still);
    assert.deepEqual(state(.31), state(.31));
    if (id === 'dust') {
      const first = sound.hits.find(hit => hit.kick);
      assert.ok(state(first.time + .018).kick > state(first.time + .17).kick);
      for (const kind of ['snare', 'hat']) {
        const hit = sound.hits.find(event => event[kind]);
        assert.ok(state(hit.time + .012)[kind] > 0);
      }
      const dry = renderProfile(arrangement, id, false);
      assert.deepEqual(responseAt({ ...dry, energy: measureOutput(dry.channels) }, .02, false), still);
    } else {
      assert.equal(sound.hits.length, 0);
    }
    if (id === 'raw') {
      assert.equal(plan.snapped, false);
      assert.equal(plan.voices, undefined);
      assert.deepEqual(state(.18), still);
      assert.equal(arrangeProfile({ points, samples }, id, 'dm7').plan.snapped, true);
    }
    if (id === 'pulse') {
      const notes = plan.voices.filter(voice => voice.instrument === plan.lead);
      assert.equal(notes.length, 32);
      for (const [i, note] of notes.entries()) {
        assert.ok(Math.abs(note.time - i * 30 / preset.bpm) <= 1 / SAMPLE_RATE);
        const reading = readingAt(plan, (note.time + .002) / plan.duration);
        assert.equal(reading.frequency, note.frequency);
        assert.ok(state(note.time + .017).pulse > state(note.time + .291).pulse);
      }
      const inverted = points.map(p => ({ ...p, y: 1 - p.y, slope: -p.slope }));
      const other = arrangeProfile({ points: inverted, samples }, id, 'minor');
      assert.notDeepEqual(other.plan.voices.map(v => v.note), plan.voices.map(v => v.note));
    }
    if (id === 'drift') {
      assert.ok(plan.voices.some(v => v.instrument === 'celloSwell'));
      const pad = plan.voices.find(v => v.instrument === 'pad');
      assert.ok(pad.expression.release >= 2.5);
      assert.ok(state(pad.time + 1).swell > state(pad.time + .04).swell);
      assert.ok(Math.abs(state(pad.time + 1).drift) > 0);
    }
    const quiet = { ...sound, energy: new Float32Array(sound.energy.length) };
    assert.deepEqual(responseAt(quiet, .05, false), still);
  }
});


test('Dust groove detents keep the same piano and bar length, with distinct beat tracks and reversed event timing', async () => {
  const bank = await profiles.dust.load(read);
  const piece = arrangeProfile({ points, samples }, 'dust', 'minor', bank);
  const dry = piece.pcm.slice();
  const variants = new Set();
  for (const id of Object.keys(grooves)) {
    const mix = renderProfile(piece, 'dust', true, id);
    const loop = playbackBuffer(mix.channels, true, duration);
    const [left, right] = loop.channels;
    assert.equal(loop.duration, 12);
    assert.ok(left.every((x, i) => Number.isFinite(x) && Math.abs(x) < 1 && Math.abs(right[i]) < 1));
    assert.ok(Math.abs(left.at(-1) - left[0]) < .01);
    const variance = left.reduce((energy, x, i) => energy + (x - dry[i]) ** 2, 0);
    variants.add(variance);
    if (id === 'reverse') {
      const room = { ...mix, energy: measureOutput(loop.channels) };
      const snare = mix.hits.find(hit => hit.snare);
      assert.ok(responseAt(room, snare.time - .02).snare > 0);
      assert.equal(responseAt(room, snare.time + .04).snare, 0);
    }
    const without = renderProfile(piece, 'dust', false, id);
    assert.deepEqual(without.channels[0], dry);
    assert.deepEqual(piece.pcm, dry);
  }
  assert.equal(variants.size, 5);
});
