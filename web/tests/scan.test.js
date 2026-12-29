import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_RATE } from '../src/engine.js';
import { measure, scanPlan, frequencyAt, readingAt, synthesize, notes, duration } from '../src/scan.js';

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
    const signal = synthesize(plan, 'raw', false).channels[0];
    assert.deepEqual(signal, synthesize(scanPlan(measure(image(edge)), false), 'raw', false).channels[0]);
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

test('Dust has deterministic stereo ambience and only schedules visible beats if enabled', () => {
  const plan = scanPlan(measure(image(silhouettes.trees)), true);
  const raw = synthesize(plan, 'raw', true);
  const air = synthesize(plan, 'dust', false);
  const full = synthesize(plan, 'dust', true);
  assert.equal(raw.hits.length, 0);
  assert.equal(air.hits.length, 0);
  assert.ok(full.hits.length > 0);
  assert.deepEqual(raw.channels[0], raw.channels[1]);
  assert.notDeepEqual(air.channels[0], air.channels[1]);
  assert.deepEqual(full, synthesize(plan, 'dust', true));
  for (const channel of full.channels) {
    assert.equal(channel.length, duration * SAMPLE_RATE);
    assert.ok(channel.every(sample => Number.isFinite(sample) && Math.abs(sample) < .9));
  }
  for (const { time } of full.hits) {
    const frame = Math.round(time * SAMPLE_RATE);
    assert.ok(full.channels[0].subarray(frame, frame + 1024).some((sample, i) => sample !== air.channels[0][frame + i]));
  }
});
