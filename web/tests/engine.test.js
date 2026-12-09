import { readFile } from 'node:fs/promises';
import { compress, mixPianoSpace, renderOrchestra } from '../src/orchestra.js';
import { loadInstruments } from '../src/instruments.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE_VERSION, contourTimeline, durationFor, extract, interpolateGaps, normalize, positionAt, render, wav, MOODS, SAMPLE_RATE } from '../src/engine.js';
import { fixture } from '../src/fixtures.js';
import { MOOD_PRESETS } from '../src/music.js';

test('tracks a continuous silhouette in source coordinates', () => {
  const width = 128, height = 80;
  const ridge = x => 32 + Math.round(14 * Math.sin(x / 16));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      data.fill(y < ridge(x) ? 225 : 30, index, index + 3);
      data[index + 3] = 255;
    }
  }
  const result = extract({ data, width, height });
  assert.ok(result.confidence > 0.95);
  for (const [x, y] of result.segment) assert.ok(Math.abs(y * height - ridge(Math.floor(x * width))) <= 1.5);
  assert.ok(result.samples[40] < result.samples[103]);
  data.fill(128);
  assert.equal(extract({ data, width, height }).samples, null);
});

test('interpolates short gaps and leaves unsupported spans open', () => {
  assert.deepEqual(interpolateGaps([0, 9, 2, 8, 8, 8, 6], [1, 0, 1, 0, 0, 0, 1], 2), [0, 1, 2, null, null, null, 6]);
  assert.ok(normalize([0.4, 0.40001, 0.4]).every(value => value === 0));
});

test('three mappings are reproducible, distinct, bounded and ramped', async () => {
  const tones = [];
  for (const mapping of ['frequency', 'amplitude', 'wavetable']) {
    const reference = render(normalize(fixture('sine')), 'Pure', mapping);
    assert.deepEqual(reference, render(normalize(fixture('sine')), 'Pure', mapping));
    for (const name of ['triangle', 'step', 'flat']) assert.notDeepEqual(reference, render(normalize(fixture(name)), 'Pure', mapping));
    assert.equal(reference.length, MOODS.Pure.duration * SAMPLE_RATE);
    assert.ok(reference.every(value => Number.isFinite(value) && Math.abs(value) < 0.35));
    assert.ok(reference[0] === 0 && reference.at(-1) === 0);
    tones.push(reference);
  }
  assert.notDeepEqual(tones[0], tones[1]);
  assert.notDeepEqual(tones[1], tones[2]);
  const file = await wav(tones[0]).arrayBuffer();
  const header = new DataView(file);
  assert.equal(header.getUint32(0), 0x52494646);
  assert.equal(header.getUint32(24, true), SAMPLE_RATE);
  assert.equal(file.byteLength, 44 + tones[0].length * 2);
});

test('cinematic moods remain contour-driven and preserve Pure and legacy rendering', () => {
  const sine = normalize(fixture('sine'));
  const triangle = normalize(fixture('triangle'));
  const power = signal => signal.reduce((sum, value) => sum + value ** 2, 0) / signal.length;
  for (const mood of Object.keys(MOODS).filter(name => name !== 'Pure')) {
    const audio = render(sine, mood, 'frequency', SAMPLE_RATE, 2);
    assert.equal(audio.length, MOODS[mood].duration * SAMPLE_RATE);
    assert.ok(audio.every(value => Number.isFinite(value) && Math.abs(value) <= 0.32));
    assert.ok(audio[0] === 0 && audio.at(-1) === 0);
    assert.ok(power(audio) > 0.0007);
    assert.ok(power(audio.subarray(0, 4410)) < power(audio.subarray(44100, 48510)));
    assert.notDeepEqual(audio, render(triangle, mood, 'frequency', SAMPLE_RATE, 2));
    assert.notDeepEqual(audio, render(sine, mood, 'frequency', SAMPLE_RATE, 1));
  }
  assert.deepEqual(render(sine, 'Drift', 'frequency', SAMPLE_RATE, 2), render(sine, 'Drift', 'frequency', SAMPLE_RATE, 2));
  for (const mapping of ['frequency', 'amplitude', 'wavetable']) {
    assert.deepEqual(render(sine, 'Pure', mapping, SAMPLE_RATE, ENGINE_VERSION),
      render(sine, 'Pure', mapping, SAMPLE_RATE, 1));
  }
});

test('sampled instruments follow the contour and retain natural phrases across moods', async () => {
  const bank = await loadInstruments(async name => {
    const bytes = await readFile(new URL('../assets/' + name + '.wav', import.meta.url));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  });
  const sine = normalize(fixture('sine'));
  const step = normalize(fixture('step'));
  const signals = [];
  const mute = takes => takes.map(take => ({ ...take, pcm: new Float32Array(take.pcm.length) }));
  const mutedBass = { ...bank, bass: mute(bank.bass), bowedBass: mute(bank.bowedBass) };
  for (const mood of Object.keys(MOODS)) {
    if (mood === 'Pure') continue;
    const run = contour => render(contour, mood, 'frequency', SAMPLE_RATE, ENGINE_VERSION, bank);
    const signal = run(sine);
    assert.equal(signal.length, Math.round(SAMPLE_RATE * durationFor(mood, 'frequency', ENGINE_VERSION)));
    const previous = render(sine, mood, 'frequency', SAMPLE_RATE, 3, bank);
    assert.equal(previous.length, MOODS[mood].duration * SAMPLE_RATE);
    assert.notDeepEqual(signal.slice(0, previous.length), previous);
    assert.ok(signal.subarray(previous.length).some(sample => Math.abs(sample) > 0.0001));
    assert.ok(signal.every(sample => Number.isFinite(sample) && Math.abs(sample) < 0.48));
    assert.ok(signal[0] === 0 && signal.at(-1) === 0);
    const power = signal.reduce((sum, value) => sum + value ** 2, 0) / signal.length;
    assert.ok(power > 0.0004, mood + ' should have audible sample energy');
    assert.deepEqual(run(sine), signal);
    assert.notDeepEqual(run(step), signal);
    if (Object.hasOwn(MOOD_PRESETS, mood)) {
      assert.notDeepEqual(signal, render(sine, mood, 'frequency', SAMPLE_RATE, 12, bank));
    }
    const previousMix = render(sine, mood, 'frequency', SAMPLE_RATE, 6, bank);
    if (mood === 'Raw') assert.deepEqual(render(sine, mood, 'frequency', SAMPLE_RATE, 11, bank), previousMix);
    assert.notDeepEqual(signal, previousMix);
    assert.notDeepEqual(signal, render(sine, mood, 'frequency', SAMPLE_RATE, ENGINE_VERSION, mutedBass));
    signals.push(signal);
  }
  assert.notDeepEqual(signals[1], signals[2]);
  assert.notDeepEqual(signals[2], signals[3]);
});

test('the room arrives early, the hall decays, and compression checks loud sustained peaks', () => {
  const impulse = new Float32Array(22050 / 2);
  impulse[0] = 0.5;
  const result = renderOrchestra(impulse, 'Drift', 22050);
  const windowPeak = (a, b) => result.subarray(a * 22050, b * 22050).reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  assert.ok(windowPeak(0.01, 0.048) > 0.04);
  assert.ok(windowPeak(0.12, 0.65) > 0.007);
  assert.ok(windowPeak(1.3, 2.2) < windowPeak(0.12, 0.65) * 0.1);
  assert.ok(result.at(-1) === 0);
  assert.ok(renderOrchestra(new Float32Array(100), 'Raw', 22050).every(value => value === 0));

  const level = peak => compress(Float32Array.from({ length: 22050 }, (_, i) => peak * Math.sin(i / 10)), 22050);
  const outputPeak = values => values.subarray(11025).reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  assert.ok(outputPeak(level(0.03)) > 0.04);
  assert.ok(outputPeak(level(0.75)) < 0.62);
});

test('playback reaches the extracted note positions and rests at the end during reverb', () => {
  const shape = normalize(fixture('triangle'));
  const scan = contourTimeline(shape, 'Drift', 'frequency', ENGINE_VERSION);
  assert.equal(positionAt(scan, 0), 0);
  for (const point of scan) assert.equal(positionAt(scan, point.time), point.position);
  assert.ok(scan.every((point, i) => i === 0 || point.time > scan[i - 1].time && point.position > scan[i - 1].position));
  assert.ok(scan.at(-1).time < durationFor('Drift', 'frequency', ENGINE_VERSION));
  assert.equal(positionAt(scan, durationFor('Drift', 'frequency', ENGINE_VERSION)), 1);
  assert.equal(positionAt(contourTimeline(shape, 'Pure', 'frequency', ENGINE_VERSION), 3), 0.5);
  assert.deepEqual(contourTimeline(shape, 'Pure', 'wavetable', ENGINE_VERSION), []);
});

test('Engine 8 sampled mixes narrow the active level range and retain headroom', async () => {
  const bank = await loadInstruments(async name => Uint8Array.from(await readFile(new URL('../assets/' + name + '.wav', import.meta.url))).buffer);
  const rate = 22050;
  const block = Math.round(rate / 10);
  const range = signals => {
    const levels = signals.map(signal => {
      const blocks = [];
      for (let i = 0; i + block <= signal.length; i += block) {
        const window = signal.subarray(i, i + block);
        const power = window.reduce((sum, value) => sum + value ** 2, 0) / block;
        if (power > .00001) blocks.push(power);
      }
      return 10 * Math.log10(blocks.reduce((sum, power) => sum + power, 0) / blocks.length);
    });
    return Math.max(...levels) - Math.min(...levels);
  };
  const names = ['Still', 'Depth', 'Warmth', 'Drift'];
  const renderMixes = version => ['sine', 'triangle'].flatMap(shape =>
    names.map(mood => render(normalize(fixture(shape)), mood, 'frequency', rate, version, bank)));
  const refined = renderMixes(8);
  assert.ok(range(refined) < range(renderMixes(7)));
  for (const pcm of refined) {
    assert.ok(pcm.every(value => Number.isFinite(value) && Math.abs(value) <= .461));
    assert.ok(pcm[0] === 0 && pcm.at(-1) === 0);
  }
  assert.notDeepEqual(refined[0], refined[4]);
});

test('photo analysis tracks a low-contrast edge and rejects flat or noisy texture', () => {
  const width = 160;
  const height = 96;
  const ridge = x => Math.round(43 + 12 * Math.sin(x / 22) + 4 * Math.cos(x / 9));
  function pixels(contrast, jitter) {
    const data = new Uint8ClampedArray(width * height * 4);
    let seed = 82729;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = Math.round((seed / 2 ** 32 * 2 - 1) * jitter);
        const position = (y * width + x) * 4;
        data.fill(118 + (y < ridge(x) ? contrast : 0) + noise, position, position + 3);
        data[position + 3] = 255;
      }
    }
    return { data, width, height };
  }
  const clean = extract(pixels(85, 0));
  const lowContrast = extract(pixels(12, 4));
  assert.ok(lowContrast.confidence > .9);
  assert.ok(lowContrast.samples.some(value => value !== 0));
  assert.equal(lowContrast.segment.length, clean.segment.length);
  for (const [x, y] of lowContrast.segment) {
    assert.ok(Math.abs(y * height - ridge(Math.floor(x * width))) <= 1.5);
  }
  assert.equal(extract(pixels(4, 0)).samples, null);
  assert.equal(extract(pixels(0, 34)).samples, null);
});

test('Engine 10 adds decaying echo and hall energy with quantization active', () => {
  const rate = 22050;
  const impulse = new Float32Array(rate / 2);
  impulse[0] = .5;
  const previous = renderOrchestra(impulse, 'Drift', rate, 9, true);
  const updated = renderOrchestra(impulse, 'Drift', rate, 10, true);
  const tight = renderOrchestra(impulse, 'Warmth', rate, 10, true);
  const peak = (signal, start, end) => signal.subarray(start * rate, end * rate)
    .reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  assert.ok(peak(updated, .337, .356) > 2 * peak(previous, .337, .356));
  assert.ok(peak(updated, .7, 1.6) > 2 * peak(previous, .7, 1.6));
  assert.ok(peak(updated, 1.75, 2.6) < peak(updated, .7, 1.6));
  assert.ok(updated.length > tight.length);
  assert.ok(updated.every(value => Number.isFinite(value) && Math.abs(value) <= .461));
  assert.ok(updated.at(-1) === 0);
  assert.deepEqual(renderOrchestra(impulse, 'Raw', rate, 10), renderOrchestra(impulse, 'Raw', rate, 9));
});

test('Warm piano space keeps the strike and adds quiet, decaying repeats', () => {
  const rate = 22050;
  const note = new Float32Array(rate * 3);
  note[0] = .5;
  const mix = new Float32Array(note.length);
  mixPianoSpace(mix, note, rate);
  assert.equal(mix[0], note[0]);
  assert.ok(mix.subarray(1, Math.round(.15 * rate)).every(value => value === 0));
  const peak = signal => signal.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const firstRepeat = peak(mix.subarray(Math.round(.15 * rate), rate));
  assert.ok(firstRepeat > .002 && firstRepeat < .12);
  assert.ok(peak(mix.subarray(rate * 2)) < firstRepeat * .05);
});

test('Engine 15 extends Warm with a longer audible decay and the same scan', () => {
  const rate = 22050;
  const piano = new Float32Array(rate);
  for (let i = 0; i < rate * .25; i++) {
    piano[i] = .3 * Math.sin(2 * Math.PI * 440 * i / rate) * Math.sin(Math.PI * i / (rate * .25)) ** 2;
  }
  const mix = version => {
    const send = new Float32Array(piano.length);
    mixPianoSpace(send, piano, rate, version);
    return renderOrchestra(send, 'Warmth', rate, version, true);
  };
  const old = mix(14);
  const extended = mix(15);
  assert.equal(extended.length - old.length, 3 * rate);
  assert.ok(extended.subarray(old.length, old.length + rate).some(value => Math.abs(value) > .0002));
  assert.equal(Math.abs(extended.at(-1)), 0);
  const shape = normalize(fixture('triangle'));
  assert.deepEqual(contourTimeline(shape, 'Warmth', 'frequency', 15), contourTimeline(shape, 'Warmth', 'frequency', 14));
  assert.equal(durationFor('Warmth', 'frequency', 15) - durationFor('Warmth', 'frequency', 14), 3);
});
