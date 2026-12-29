import test from 'node:test';
import assert from 'node:assert/strict';
import { extract } from '../src/engine.js';

const width = 320, height = 220;
function picture(paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  let seed = 4711;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = Math.round((seed / 2 ** 32 - .5) * 5);
      data.set([...paint(x, y).map(value => value + grain), 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
const errors = (result, line) => result.segment.map(([x, y]) => Math.abs(y * height - line(Math.floor(x * width)))).sort((a, b) => a - b);
const ridge = x => Math.round(74 + 18 * Math.sin(x / 31) + 5 * Math.cos(x / 9));
const sky = y => [150 + y * .3, 175 + y * .25, 205 + y * .1];

test('a pale ridge wins over a much stronger waterline and its reflection', () => {
  const result = extract(picture((x, y) => {
    if (y < ridge(x)) return sky(y);
    if (y < 130) return [138, 142, 140];
    if (y < 136) return [250, 250, 245];
    return y < 262 - ridge(x) ? [12, 16, 14] : [215, 225, 235];
  }));
  assert.ok(result.confidence > .95);
  const error = errors(result, ridge);
  assert.ok(error[Math.floor(error.length * .95)] <= 2, 'ridge missed by ' + error[Math.floor(error.length * .95)]);
});

test('colour alone separates an outline of equal brightness', () => {
  const result = extract(picture((x, y) => y < ridge(x) ? [120, 150, 190] : [214, 130, 60]));
  const error = errors(result, ridge);
  assert.ok(result.confidence > .95 && error[Math.floor(error.length * .95)] <= 2);
});

test('a tower keeps its upright walls and soft clouds are ignored', () => {
  const line = x => x > 140 && x < 180 ? 45 : 150;
  const result = extract(picture((x, y) => {
    if (y >= line(x)) return [40, 38, 44];
    const cloud = 26 * Math.exp(-(((x - 80) / 60) ** 2) - ((y - 60) / 16) ** 2);
    return sky(y).map(value => value + cloud);
  }));
  const error = errors(result, line);
  assert.ok(error[Math.floor(error.length * .97)] <= 2);
  assert.ok(result.segment.some(([, y]) => Math.abs(y * height - 45) <= 2));
});
