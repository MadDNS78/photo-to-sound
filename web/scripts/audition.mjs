import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ENGINE_VERSION, normalize, render, SAMPLE_RATE, wav } from '../src/engine.js';
import { fixture } from '../src/fixtures.js';
import { loadInstruments } from '../src/instruments.js';
import { CAPTURE_MUSIC, MOOD_PRESETS } from '../src/music.js';

const [destination, contourFile] = process.argv.slice(2);
if (!destination) throw new Error('Provide an output folder and, optionally, a JSON file of named contours.');
const photos = contourFile ? JSON.parse(await readFile(contourFile, 'utf8')) : {};
const bank = await loadInstruments(async name =>
  Uint8Array.from(await readFile(new URL('../assets/' + name + '.wav', import.meta.url))).buffer);
const shapes = { sine: normalize(fixture('sine')), triangle: normalize(fixture('triangle')), step: normalize(fixture('step')), ...photos };
const previousVersion = 12;
const comparisonName = shapes.lake ? 'lake' : 'triangle';
await mkdir(destination, { recursive: true });

async function example(name, samples, mood, version, music) {
  const pcm = render(samples, mood, 'frequency', SAMPLE_RATE, version, bank, music);
  const bytes = await wav(pcm).arrayBuffer();
  const peak = pcm.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  if (!pcm.every(Number.isFinite) || peak >= .48 || !peak || pcm[0] !== 0 || pcm.at(-1) !== 0) {
    throw new Error(name + ' failed the render checks.');
  }
  await writeFile(join(destination, name + '.wav'), Buffer.from(bytes));
}

for (const [name, samples] of Object.entries(shapes)) {
  if (!/^[a-z0-9-]+$/.test(name) || !Array.isArray(samples) || !samples.some(value => value !== 0)
    || samples.some(value => !Number.isFinite(value) || Math.abs(value) > 1)) {
    throw new Error('Invalid contour fixture: ' + name);
  }
  await example(name + '-warmth-engine-' + previousVersion, samples, 'Warmth', previousVersion, CAPTURE_MUSIC);
  await example(name + '-warmth-engine-' + ENGINE_VERSION, samples, 'Warmth', ENGINE_VERSION, CAPTURE_MUSIC);
}
for (const mood of Object.keys(MOOD_PRESETS)) {
  if (mood === 'Warmth') continue;
  await example(comparisonName + '-' + mood.toLowerCase() + '-engine-' + previousVersion,
    shapes[comparisonName], mood, previousVersion, CAPTURE_MUSIC);
  await example(comparisonName + '-' + mood.toLowerCase() + '-engine-' + ENGINE_VERSION,
    shapes[comparisonName], mood, ENGINE_VERSION, CAPTURE_MUSIC);
}
await example(comparisonName + '-warmth-free-pitch', shapes[comparisonName], 'Warmth', ENGINE_VERSION);
console.log('Wrote comparison WAVs to ' + destination);
