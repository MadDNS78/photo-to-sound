import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SAMPLE_RATE } from '../src/engine.js';
import { playbackBuffer } from '../src/audio.js';
import { TAKES, arrangeCinema, renderCinema } from '../src/cinema.js';
import { grooves, readingAt } from '../src/scan.js';
import { profiles } from '../src/profiles.js';

const asset = path => readFile(new URL('../assets/' + path, import.meta.url));
const read = async name => Uint8Array.from(await asset(name + '.wav')).buffer;
const { samples, segment } = JSON.parse(await readFile(new URL('./contour.json', import.meta.url)));
const points = segment.map(([x, y], i) => ({ x, y, contrast: .3, curvature: .1, slope: (segment[i + 1]?.[1] ?? y) - y }));
const flipped = { points: points.map(point => ({ ...point, y: 1 - point.y, slope: -point.slope })), samples: samples.map(value => -value) };
const energy = (channel, from, to) => {
  const part = channel.subarray(Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE));
  return Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / part.length);
};
const allowed = { minor: [0, 2, 4, 5, 7, 9, 11], dm7: [0, 2, 5, 9], lydian: [1, 3, 4, 6, 8, 9, 11], phrygian: [0, 2, 4, 5, 7, 9, 11] };

for (const id of ['dust', 'pulse', 'drift']) {
  test(id + ' builds a reproducible eight-bar arc from the contour, in key and within headroom', async () => {
    const bank = await profiles[id].load?.(read);
    const snapshot = structuredClone({ points, samples });
    const compose = (geometry = { points, samples }, tuning = 'minor', take = 1) => arrangeCinema(geometry, id, tuning, bank, take);
    const first = compose();
    const sound = renderCinema(first);
    assert.deepEqual({ points, samples }, snapshot);
    assert.deepEqual(sound.channels, renderCinema(compose()).channels);
    const [left, right] = sound.channels;
    assert.equal(left.length, Math.round(sound.plan.duration * SAMPLE_RATE));
    assert.ok(sound.channels.every(channel => channel.every(value => Number.isFinite(value) && Math.abs(value) < .98)));
    assert.ok(left.some((value, i) => Math.abs(value - right[i]) > .02));
    assert.ok(sound.plan.events.every((event, i, all) => !i || event.time >= all[i - 1].time));
    // The second half carries the peak and the last seconds fall away.
    const half = sound.boundary / 2;
    assert.ok(energy(left, half, half + 3) > 1.2 * energy(left, 0, 3));
    assert.ok(energy(left, sound.plan.duration - .5, sound.plan.duration) < .02);
    assert.ok(sound.hits.length > 10);
    for (const hit of sound.hits) assert.ok(hit.time >= 0 && hit.time < sound.boundary);

    const melodies = new Set();
    for (const tuning of Object.keys(allowed)) {
      const { plan } = tuning === 'minor' ? first : compose(undefined, tuning);
      for (const voice of plan.voices) assert.ok(allowed[tuning].includes(voice.note % 12), tuning + ' ' + voice.instrument + ' ' + voice.note);
      melodies.add(plan.voices.filter(voice => voice.instrument === plan.lead).map(voice => voice.note).join());
    }
    assert.equal(melodies.size, 4);
    const lead = sound.plan.voices.find(voice => voice.instrument === sound.plan.lead);
    assert.equal(readingAt(sound.plan, (lead.time + .003) / sound.plan.duration).frequency, lead.frequency);

    const calm = renderCinema(first, false);
    assert.equal(calm.hits.length, 0);
    assert.notDeepEqual(calm.channels[0], left);
    const loop = playbackBuffer(sound.channels, true, sound.boundary);
    assert.ok(Math.abs(loop.duration - sound.boundary) < 1e-4);
    assert.ok(loop.channels.every(channel => Math.abs(channel.at(-1) - channel[0]) < .08));

    // Another take or another picture must be another piece.
    const others = [];
    for (let take = 2; take <= TAKES; take++) others.push(compose(undefined, 'minor', take));
    others.push(compose(flipped));
    const pieces = [first, ...others].map(piece => JSON.stringify(piece.plan.voices.map(voice => [voice.note, voice.time])));
    assert.equal(new Set(pieces).size, pieces.length);
  });
}

test('Pulse offers its machine beat and the break, Dust and Drift play breaks', async () => {
  const compose = async id => arrangeCinema({ points, samples }, id, 'minor', await profiles[id].load?.(read));
  const pulse = await compose('pulse');
  const now = renderCinema(pulse);
  assert.deepEqual(now.channels, renderCinema(pulse, true, 'punch', 2).channels);
  const broken = renderCinema(pulse, true, 'break');
  assert.deepEqual(broken.channels, renderCinema(pulse, true, 'punch', 3).channels);
  assert.notDeepEqual(now.hits, broken.hits);
  // Four on the floor: a kick lands on every beat of the second bar.
  const beat = 60 / 96;
  for (let i = 4; i < 8; i++) assert.ok(now.hits.some(hit => hit.kick && Math.abs(hit.time - i * beat) < .002));
  const dust = await compose('dust');
  assert.deepEqual(renderCinema(dust).channels, renderCinema(dust, true, 'punch', 3).channels);
});

test('every Dust groove gives its own beat over the same arrangement', async () => {
  const bank = await profiles.dust.load(read);
  const piece = arrangeCinema({ points, samples }, 'dust', 'minor', bank);
  const source = piece.source.slice();
  const beats = Object.keys(grooves).map(groove => JSON.stringify(renderCinema(piece, true, groove).hits));
  assert.equal(new Set(beats).size, beats.length);
  for (const groove of Object.keys(grooves)) {
    const { hits, boundary } = renderCinema(piece, true, groove);
    const bar = boundary / 8;
    const shapes = Array.from({ length: 8 }, (_, i) => hits.filter(hit => !hit.hat && hit.time >= i * bar - .01 && hit.time < (i + 1) * bar - .01)
      .map(hit => (hit.kick ? 'k' : 's') + Math.round((hit.time - i * bar) * 100)).join());
    assert.ok(new Set(shapes).size >= 7, groove);
    assert.notDeepEqual(renderCinema(piece, true, groove, 2).hits, hits);
  }
  assert.deepEqual(piece.source, source);
});
