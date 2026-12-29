import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { profiles } from '../src/profiles.js';
import { bend, characterOf, handleAt, packShape, unpackShape } from '../src/shape.js';
import { STYLES, styleOf, styleParts } from '../src/styles.js';
import { arrangeCinema, noteNear, renderCinema } from '../src/cinema.js';

const geometry = JSON.parse(await readFile(new URL('./contour.json', import.meta.url)));
const { samples, segment } = geometry;
const points = segment.map(([x, y], i) => ({ x, y, contrast: .3, curvature: .1, slope: (segment[i + 1]?.[1] ?? y) - y }));
const picture = value => ({ data: new Uint8ClampedArray(68 * 200).fill(value) });
const none = unpackShape('');

test('one handle bends the line around itself and leaves the source alone', () => {
  const before = structuredClone({ points, samples });
  const offsets = none.map((_, i) => i === 3 ? -.1 : 0);
  const shaped = bend(points, geometry, offsets);
  assert.deepEqual({ points, samples }, before);
  assert.equal(bend(points, geometry, none).samples, samples);
  const { x } = points[0], span = points.at(-1).x - x;
  shaped.points.forEach((point, i) => {
    const distance = Math.abs((point.x - x) / span - handleAt(3));
    if (distance > .126) assert.equal(point.y, points[i].y);
    if (distance < .002) assert.ok(Math.abs(points[i].y - point.y - .1) < .002);
  });
  assert.ok(shaped.samples.every(value => value >= -1 && value <= 1));
  assert.deepEqual(unpackShape(packShape(offsets)), offsets);
  assert.equal(packShape(none), '');
  assert.deepEqual(unpackShape('broken'), none);
});

test('character follows brightness, relief and the place of the summit', () => {
  const line = height => Array.from({ length: 400 }, (_, i) => [i / 400, .5 - height * Math.exp(-(((i - 330) / 40) ** 2))]);
  const flat = characterOf(picture(230), { segment: line(.03), samples: [0] });
  const tall = characterOf(picture(60), { segment: line(.45), samples: [0] });
  assert.ok(tall.relief > flat.relief && tall.motion > flat.motion && flat.light > tall.light);
  assert.equal(tall.peak, 6);
  assert.equal(characterOf(picture(9), { samples: null }), null);
});

test('calm and restless pictures become different pieces that stay in key and within headroom', () => {
  const compose = character => arrangeCinema({ points, samples, character }, 'pulse', 'minor', undefined, 1);
  const calm = compose({ motion: .05, relief: .1, height: .5, light: .9, warmth: .2, peak: 6 });
  const wild = compose({ motion: .95, relief: 1, height: .8, light: .1, warmth: .9, peak: 2 });
  assert.ok(wild.form.bpm > calm.form.bpm + 15);
  const count = piece => piece.plan.voices.filter(voice => voice.instrument === 'synth').length;
  assert.ok(count(wild) > 1.25 * count(calm), count(wild) + ' against ' + count(calm));
  for (const piece of [calm, wild]) {
    for (const voice of piece.plan.voices) assert.ok([0, 2, 4, 5, 7, 9, 11].includes(voice.note % 12));
    for (const drums of ['machine', 'break']) {
      const sound = renderCinema(piece, true, drums);
      assert.ok(sound.channels.every(channel => channel.every(value => Number.isFinite(value) && Math.abs(value) < .98)));
      assert.ok(sound.hits.every(hit => hit.time >= 0 && hit.time < sound.boundary));
    }
    const beat = 60 / piece.form.bpm;
    const { hits } = renderCinema(piece, true, 'machine');
    for (let i = 4; i < 7; i++) assert.ok(hits.some(hit => hit.kick && Math.abs(hit.time - i * beat) < .002));
  }
});

test('raising a handle never lowers the note it previews', () => {
  let last = 0;
  for (const lift of [.12, .06, 0, -.06, -.12]) {
    const shaped = bend(points, geometry, none.map((_, i) => i === 4 ? lift : 0));
    const note = noteNear({ ...shaped, character: null }, 'dust', 'minor', handleAt(4));
    assert.ok(note >= last - 1, note + ' after ' + last);
    last = note;
  }
});

test('colours choose the style and every style is its own piece', () => {
  assert.deepEqual([[.6, .05, 0], [.3, .05, 0], [.4, .15, 20], [.4, .3, 20], [.3, .2, 220], [.6, .2, 120]]
    .map(([light, chroma, hue]) => STYLES[styleOf({ light, chroma, hue })]), ['Glass', 'Night', 'Electro', 'Drive', 'Gallop', 'Sway']);
  const traits = { motion: .4, relief: .5, height: .6, light: .5, warmth: .5, peak: 4 };
  const beats = new Set(), melodies = new Set();
  STYLES.forEach((_, style) => {
    const piece = arrangeCinema({ points, samples, character: { ...traits, style } }, 'pulse', 'phrygian');
    const sound = renderCinema(piece, true, 'machine');
    for (const voice of piece.plan.voices) assert.ok([0, 2, 4, 5, 7, 9, 11].includes(voice.note % 12));
    assert.ok(sound.channels.every(channel => channel.every(value => Number.isFinite(value) && Math.abs(value) < .98)));
    beats.add(sound.hits.map(hit => (hit.kick ? 'k' : hit.snare ? 's' : 'h') + hit.time.toFixed(2)).join());
    melodies.add(piece.plan.voices.map(voice => voice.note + '@' + voice.time.toFixed(2)).join());
  });
  assert.equal(beats.size, STYLES.length);
  assert.equal(melodies.size, STYLES.length);
  // Take 2 of one style is the next style.
  const next = arrangeCinema({ points, samples, character: { ...traits, style: 5 } }, 'pulse', 'minor', undefined, 2);
  assert.equal(next.style, 0);
  for (const id of ['pulse', 'drift']) for (let style = 1; style < STYLES.length; style++) {
    for (const rows of Object.values(styleParts(id, style).drums)) if (Array.isArray(rows)) assert.ok(rows.every(row => row.length === 16), id + style);
  }
});

test('weather gives Drift a stronger low end and rain, in key, and only where it is asked for', async () => {
  const bank = await profiles.drift.load(async name => Uint8Array.from(await readFile(new URL('../assets/' + name + '.wav', import.meta.url))).buffer);
  const traits = { motion: .8, relief: .5, height: .6, light: .4, warmth: .5, peak: 4, style: 1 };
  const compose = weather => arrangeCinema({ points, samples, character: { ...traits, weather } }, 'drift', 'phrygian', bank);
  const dry = compose(false), wet = compose(true);
  const power = data => data.reduce((sum, value) => sum + value * value, 0);
  assert.ok(power(wet.bass) > 3 * power(dry.bass));
  // Rain lives in the fast changes from sample to sample.
  const hiss = data => data.reduce((sum, value, i) => sum + (i ? (value - data[i - 1]) ** 2 : 0), 0);
  assert.ok(hiss(wet.airLeft) > 4 * hiss(dry.airLeft));
  const first = renderCinema(wet), again = renderCinema(compose(true));
  assert.deepEqual(first.channels, again.channels);
  assert.ok(first.channels.every(channel => channel.every(value => Number.isFinite(value) && Math.abs(value) < .98)));
  assert.deepEqual(compose(undefined).bass, dry.bass);
});
