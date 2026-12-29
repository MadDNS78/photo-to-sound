import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ENGINE_VERSION, MOODS, contourTimeline, normalize, render, SAMPLE_RATE, wav } from '../src/engine.js';
import { fixture } from '../src/fixtures.js';
import { instrumentEvents, loadInstruments } from '../src/instruments.js';
import { CAPTURE_MUSIC, MOOD_PRESETS, contourNotes, makeQuantizer, midiToHz, musicSettings, sameMusic, SCALES, scaleNotes } from '../src/music.js';

const contour = normalize(fixture('triangle'));
const key = { enabled: true, root: 5, scale: 'lydian', low: 3, high: 4 };

test('all roots and scales choose the closest permitted pitch in the selected octaves', () => {
  for (const scale of Object.keys(SCALES)) {
    for (let root = 0; root < 12; root++) {
      const settings = { ...key, root, scale };
      const pitchClasses = scaleNotes(settings);
      const allowed = Array.from({ length: 24 }, (_, i) => 48 + i).filter(note => pitchClasses.includes(note % 12));
      const quantize = makeQuantizer(settings);
      for (let target = 38.25; target < 80; target += .25) {
        const note = quantize(target);
        assert.ok(allowed.includes(note));
        assert.ok(allowed.every(other => Math.abs(note - target) <= Math.abs(other - target)));
      }
    }
  }
  assert.deepEqual(SCALES.melodicMinor.steps, [0, 2, 3, 5, 7, 9, 11]);
  assert.ok(sameMusic(undefined, musicSettings()));
  assert.deepEqual(musicSettings(CAPTURE_MUSIC), { enabled: true, root: 9, scale: 'minor', low: 2, high: 5 });
  assert.ok(sameMusic(key, { ...key }));
  assert.ok(!sameMusic(key, { ...key, root: 0 }));
  assert.ok(!sameMusic(key, { ...key, enabled: false }));
});

test('musical interpretation preserves Engine 10 note scheduling and constrains all voices', () => {
  for (const mood of ['Still', 'Depth', 'Warmth', 'Raw', 'Drift']) {
    const duration = MOODS[mood].duration;
    const original = instrumentEvents(contour, mood, duration, 10);
    const previous = instrumentEvents(contour, mood, duration, 10, key);
    assert.deepEqual(previous.map(({ note, ...event }) => event), original.map(({ note, ...event }) => event));
    const quantized = instrumentEvents(contour, mood, duration, ENGINE_VERSION, key);
    assert.ok(quantized.every(({ note }) => note >= 48 && note < 72 && scaleNotes(key).includes(note % 12)));
    assert.notDeepEqual(quantized, instrumentEvents(normalize(fixture('sine')), mood, duration, ENGINE_VERSION, key));
  }
});

test('quantized Pure changes actual pitch and WAV encodes the active render sample for sample', async () => {
  const pure = render(contour, 'Pure', 'frequency', SAMPLE_RATE, ENGINE_VERSION, undefined, key);
  const notes = contourNotes(contour, MOODS.Pure, key);
  const length = Math.floor(notes[1].time * SAMPLE_RATE);
  const cycles = pure.subarray(1, length).reduce((count, sample, index) => count + (sample > 0 && pure[index] <= 0 ? 1 : 0), 0);
  assert.ok(Math.abs(cycles - notes[1].time * midiToHz(notes[0].note)) <= 1);
  assert.ok(pure[0] === 0 && pure.at(-1) === 0);
  const free = render(contour, 'Pure', 'frequency', SAMPLE_RATE, ENGINE_VERSION);
  assert.notDeepEqual(pure, free);
  assert.deepEqual(render(contour, 'Pure', 'frequency', SAMPLE_RATE, ENGINE_VERSION, undefined, { ...key, enabled: false }), free);
  for (const mapping of ['wavetable', 'amplitude']) {
    assert.deepEqual(render(contour, 'Pure', mapping, SAMPLE_RATE, ENGINE_VERSION, undefined, key), render(contour, 'Pure', mapping));
  }
  const bytes = new DataView(await wav(pure).arrayBuffer());
  assert.equal(bytes.byteLength, 44 + pure.length * 2);
  assert.ok(pure.every((sample, i) => bytes.getInt16(44 + i * 2, true) === Math.round(sample * 32767)));
});

test('sampled quantization calibrates the audible piano fundamental', async () => {
  const bank = await loadInstruments(async name => Uint8Array.from(await readFile(new URL('../assets/' + name + '.wav', import.meta.url))).buffer);
  for (const instrument of ['harp', 'bass']) {
    bank[instrument] = bank[instrument].map(take => ({ ...take, pcm: new Float32Array(take.pcm.length) }));
  }
  const music = { enabled: true, root: 0, scale: 'majorPentatonic', low: 4, high: 4 };
  const events = instrumentEvents(contour, 'Still', MOODS.Still.duration, ENGINE_VERSION, music);
  const lead = events.find(event => event.instrument === 'piano');
  const pcm = render(contour, 'Still', 'frequency', SAMPLE_RATE, ENGINE_VERSION, bank, music);
  const first = Math.round((lead.time + .12) * SAMPLE_RATE);
  const length = Math.round(.32 * SAMPLE_RATE);
  const correlation = lag => {
    let cross = 0, power = 0;
    for (let i = first; i < first + length; i++) {
      cross += pcm[i] * pcm[i + lag];
      power += (pcm[i] ** 2 + pcm[i + lag] ** 2) / 2;
    }
    return cross / power;
  };
  const expected = Math.round(SAMPLE_RATE / midiToHz(lead.note));
  assert.ok(correlation(expected) > .9);
  assert.ok(correlation(Math.round(expected / 2)) < .5);
});

test('Engine 9 changes articulation and note strength with the contour', () => {
  const smooth = normalize(fixture('sine'));
  const step = normalize(fixture('step'));
  const duration = MOODS.Depth.duration;
  const planned = instrumentEvents(smooth, 'Depth', duration, 9, key);
  const sparse = instrumentEvents(step, 'Depth', duration, 9, key);
  const leads = planned.filter(note => note.instrument === 'cello');
  const held = sparse.filter(note => note.instrument === 'cello');
  assert.ok(held.length < leads.length);
  assert.ok(Math.max(...leads.map(note => note.level)) > Math.min(...leads.map(note => note.level)) * 1.8);
  assert.ok(leads.some(note => note.performance.articulation === 'short'));
  assert.ok(leads.some(note => note.performance.articulation === 'sustain'));
  assert.ok(planned.every(note => scaleNotes(key).includes(note.note % 12)));
});

test('Engine 11 Drift uses contour-driven cello bows with soft harp accents', () => {
  const shape = normalize(fixture('step'));
  const duration = MOODS.Drift.duration;
  const previous = instrumentEvents(shape, 'Drift', duration, 10, CAPTURE_MUSIC);
  const current = instrumentEvents(shape, 'Drift', duration, 11, CAPTURE_MUSIC);
  const bows = current.filter(event => event.instrument === 'cello');
  const harp = current.filter(event => event.instrument === 'harp');
  assert.equal(previous[0].instrument, 'harp');
  assert.equal(current[0].instrument, 'cello');
  assert.ok(bows.some(bow => bow.length > 4));
  assert.ok(bows.some(bow => {
    const pressure = bow.expression.pressure;
    return pressure && Math.max(...pressure) - Math.min(...pressure) > .15;
  }));
  assert.ok(harp.length > 0 && Math.max(...harp.map(event => event.level)) < Math.max(...bows.map(event => event.level)));
  assert.ok(current.every(event => makeQuantizer(CAPTURE_MUSIC)(event.note) === event.note));
});

test('Engine 12 gives the three presets distinct contour-driven phrasing', () => {
  const shape = normalize(fixture('sine'));
  const sparse = normalize(fixture('step'));
  const events = (shape, mood, version = 12) =>
    instrumentEvents(shape, mood, MOODS[mood].duration, version, CAPTURE_MUSIC);
  assert.deepEqual(Object.values(MOOD_PRESETS), ['Drift', 'Warm', 'Raw']);
  assert.deepEqual(events(shape, 'Drift'), events(shape, 'Drift', 11));
  const warm = events(shape, 'Warmth');
  const raw = events(shape, 'Raw');
  assert.equal(warm[0].instrument, 'piano');
  assert.equal(raw[0].instrument, 'pizz');
  assert.ok(warm.some(event => event.instrument === 'cello' && event.expression.pressure));
  const plucks = raw.filter(event => event.instrument === 'pizz');
  assert.ok(plucks.length > events(sparse, 'Raw').filter(event => event.instrument === 'pizz').length);
  assert.ok(Math.max(...plucks.map(event => event.level)) > Math.min(...plucks.map(event => event.level)) * 2);
  assert.ok(raw.some(event => event.instrument === 'bass'));
  assert.ok(raw.every(event => makeQuantizer(CAPTURE_MUSIC)(event.note) === event.note));
});

test('Engine 14 pairs soft clarinet and bowed bass with each preset while keeping the contour pitches', () => {
  const shape = normalize(fixture('sine'));
  const melody = { Drift: 'clarinet', Warmth: 'piano', Raw: 'pizz' };
  const quantize = makeQuantizer(CAPTURE_MUSIC);
  for (const [mood, lead] of Object.entries(melody)) {
    const plan = version => instrumentEvents(shape, mood, MOODS[mood].duration, version, CAPTURE_MUSIC);
    const before = plan(13);
    const current = plan(14);
    const timing = events => events.map(({ note, time, length }) => ({ note, time, length }));
    assert.deepEqual(timing(current), timing(before));
    assert.equal(current[0].instrument, lead);
    assert.ok(current.some(event => event.instrument === 'clarinet'));
    assert.ok(current.some(event => event.instrument === 'bowedBass' && event.level < .15));
    assert.ok(current.every(event => quantize(event.note) === event.note));
    assert.ok(current.some((event, index) => event.note >= 64 && event.level < .80 * before[index].level));
  }
});

test('Engine 16 adds quiet contour swells to Drift and widens Raw touch variation', () => {
  const shape = normalize(fixture('sine'));
  const events = (mood, version) =>
    instrumentEvents(shape, mood, MOODS[mood].duration, version, CAPTURE_MUSIC);
  const oldDrift = events('Drift', 15);
  const drift = events('Drift', 16);
  for (const instrument of ['flute', 'celloSwell']) {
    const swells = drift.filter(event => event.instrument === instrument);
    assert.ok(swells.length > 0);
    for (const swell of swells) {
      const phrase = oldDrift.find(event => event.instrument === 'clarinet'
        && swell.time > event.time && swell.time - event.time <= .39);
      assert.ok(phrase);
      assert.equal(swell.note % 12, phrase.note % 12);
      assert.ok(swell.level < phrase.level && swell.expression.attack > .5);
    }
  }
  const pitch = makeQuantizer(CAPTURE_MUSIC);
  assert.ok(drift.every(event => event.note === pitch(event.note)));
  const oldRaw = events('Raw', 15).filter(event => event.instrument === 'pizz');
  const raw = events('Raw', 16).filter(event => event.instrument === 'pizz');
  const span = notes => Math.max(...notes.map(note => note.level)) / Math.min(...notes.map(note => note.level));
  assert.ok(span(raw) > span(oldRaw) * 1.15);
  assert.deepEqual(events('Warmth', 16), events('Warmth', 15));
});

test('composed Warm keeps contour timing and lead notes while adding in-key answers', () => {
  const shape = normalize(fixture('sine'));
  const warm = (version, music) => instrumentEvents(shape, 'Warmth', MOODS.Warmth.duration, version, music);
  const piano = events => events.filter(event => event.instrument === 'piano');
  for (const music of [CAPTURE_MUSIC, { ...key, high: key.low }]) {
    const before = piano(warm(16, music));
    const composed = warm(17, music);
    const after = piano(composed);
    const pitch = makeQuantizer(music);
    assert.ok(after.length > before.length);
    assert.ok(before.every(event => after.some(note => note.note === event.note && note.time === event.time)));
    assert.ok(composed.every(event => pitch(event.note) === event.note));
  }
  assert.deepEqual(contourTimeline(shape, 'Warmth', 'frequency', 17), contourTimeline(shape, 'Warmth', 'frequency', 16));
  assert.deepEqual(warm(17), warm(16));
});
