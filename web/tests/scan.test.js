import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SAMPLE_RATE, render, positionAt } from '../src/engine.js';
import { measure, scanPlan, frequencyAt, readingAt, renderRaw, notes, duration } from '../src/scan.js';
import { CAPTURE_MUSIC, midiToHz } from '../src/music.js';
import { loadWarm, composeDust, mixDust } from '../src/dust.js';

function image(edge, width = 240, height = 144) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const index = (y * width + x) * 4;
      data.fill(y < edge(x) ? 203 : 30, index, index + 3);
      data[index + 3] = 255;
    }
  }
  return { data, width, height };
}

const silhouettes = {
  ridge: x => 28 + Math.abs(x - 106) * .56,
  trees: x => 45 + 6 * Math.sin(x / 4) + 10 * Math.cos(x / 13),
  building: x => 32 + Math.min(37, Math.max(0, Math.abs(x - 96) - 48) * 1.6),
  ripples: x => 86 + Math.sin(x / 17) * 4 + Math.cos(x / 6) * 2,
  organic: x => 65 + 14 * Math.sin(x / 9) + 6 * Math.cos(x / 5) + 13 * Math.sin(x / 32)
};

test('five silhouettes track the pixel edge and give distinct reproducible signals', () => {
  const signals = [];
  for (const edge of Object.values(silhouettes)) {
    const points = measure(image(edge));
    assert.ok(points.length > 200);
    for (const point of points) {
      assert.ok(Math.abs(point.y * 144 - edge(Math.floor(point.x * 240))) <= 3);
      assert.ok(point.contrast > 0);
    }
    const plan = scanPlan(points, false);
    const signal = renderRaw(plan).channels[0];
    assert.deepEqual(signal, renderRaw(scanPlan(measure(image(edge)), false)).channels[0]);
    assert.ok(signals.every(previous => !previous.every((value, i) => value === signal[i])));
    signals.push(signal);
  }
  assert.deepEqual(measure(image(() => 0)), []);
});

test('the optical cursor uses the exact unsnapped path and current oscillator frequency', () => {
  const shape = measure(image(silhouettes.ridge));
  const free = scanPlan(shape, false);
  const snapped = scanPlan(shape, true);
  assert.deepEqual(free.events.map(({ x, y, time }) => [x, y, time]), snapped.events.map(({ x, y, time }) => [x, y, time]));
  assert.ok(snapped.events.every(event => notes.includes(event.frequency)));
  for (let frame = 0; frame <= SAMPLE_RATE * duration; frame += 441) {
    const fraction = frame / SAMPLE_RATE / duration;
    const continuous = readingAt(free, fraction);
    const quantized = readingAt(snapped, fraction);
    assert.ok(Math.abs(continuous.x - (free.first + fraction * free.span)) < 1e-10);
    assert.equal(continuous.y, quantized.y);
    assert.equal(continuous.frequency, frequencyAt(continuous.y, false, free.register));
    assert.equal(quantized.frequency, snapped.events[quantized.index].frequency);
  }
  assert.equal(readingAt(snapped, 1).index, shape.length - 1);
});


test('Dust uses the published Warm sample mix, with a separately switchable beat and synchronized notes', async () => {
  const read = async file => readFile(new URL('../assets/' + file, import.meta.url));
  const bank = await loadWarm(async name => Uint8Array.from(await read(name + '.wav')).buffer);
  const geometry = JSON.parse(await readFile(new URL('./contour.json', import.meta.url)));
  const { width, height, samples, segment } = geometry;
  const pixels = image(x => segment[Math.max(0, Math.min(segment.length - 1, x - 1))][1] * height, width, height);
  const points = measure(pixels, geometry);
  const arrangement = composeDust(points, samples, bank);
  const { plan } = arrangement;
  const dry = mixDust(arrangement, false);
  const full = mixDust(arrangement, true);
  assert.deepEqual(dry.channels[0], render(samples, 'Warmth', 'frequency', SAMPLE_RATE, 17, bank, CAPTURE_MUSIC));
  assert.deepEqual(dry.channels[0], dry.channels[1]);
  assert.equal(dry.hits.length, 0);
  assert.deepEqual(full, mixDust(arrangement, true));
  assert.notDeepEqual(full.channels[0], full.channels[1]);
  assert.ok(full.hits.some(hit => hit.kick) && full.hits.some(hit => hit.snare) && full.hits.some(hit => hit.hat));
  for (const channel of full.channels) {
    assert.equal(channel.length, Math.round(plan.duration * SAMPLE_RATE));
    assert.ok(channel.every(sample => Number.isFinite(sample) && Math.abs(sample) < .9));
  }

  for (const hit of full.hits) {
    const frame = Math.round(hit.time * SAMPLE_RATE);
    const difference = full.channels[0].subarray(frame, frame + 1536).map((sample, i) => sample - dry.channels[0][frame + i]);
    const peak = Math.max(...difference.map(Math.abs));
    assert.ok(peak > (hit.kick ? .12 : hit.snare ? .06 : .008));
  }
  for (const voice of plan.voices.filter(voice => voice.instrument === 'piano')) {
    const cursor = readingAt(plan, (voice.time + .002) / plan.duration);
    const expected = positionAt(plan.timeline, cursor.time);
    assert.ok(Math.abs((cursor.x - plan.first) / plan.span - expected) < 1e-8);
    assert.equal(cursor.frequency, midiToHz(voice.note));
  }
  assert.equal(readingAt(plan, 1).index, points.length - 1);
  assert.equal(readingAt(plan, 1).frequency, undefined);
  const chord = composeDust(points, samples, bank, 'dm7');
  assert.ok(chord.plan.voices.every(voice => [2, 5, 9, 0].includes(voice.note % 12)));
  assert.notDeepEqual(chord.pcm, arrangement.pcm);
});
