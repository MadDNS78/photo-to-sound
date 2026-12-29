import { styleOf } from './styles.js';

// What a photograph brings to the arrangement, and how a person may bend its line.
export const HANDLES = 8;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const round = value => Math.round(value * 1000) / 1000;

// Measured once at import and stored with the geometry, so a moment replays the same everywhere.
export function characterOf({ data }, { segment, samples }) {
  if (!samples) return null;
  const count = segment.length, reach = Math.max(1, Math.round(count / 100));
  const line = segment.map((_, i) => {
    const near = segment.slice(Math.max(0, i - reach), i + reach + 1);
    return near.reduce((sum, point) => sum + point[1], 0) / near.length;
  });
  let travel = 0, turns = 0, direction = 0, last = line[0], top = 0;
  line.forEach((y, i) => {
    if (i) travel += Math.abs(y - line[i - 1]);
    if (y < line[top]) top = i;
    const side = Math.sign(y - last);
    if (Math.abs(y - last) > .02 && side !== direction) { turns++; direction = side; }
    if (Math.abs(y - last) > .02 || side === direction) last = y;
  });
  const sorted = [...line].sort((a, b) => a - b);
  const relief = sorted[Math.floor(count * .97)] - sorted[Math.floor(count * .03)];
  let light = 0, warmth = 0, chroma = 0, across = 0, up = 0, seen = 0;
  for (let i = 0; i < data.length; i += 68, seen++) {
    light += .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
    warmth += data[i] - data[i + 2];
    chroma += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    across += data[i] - .5 * (data[i + 1] + data[i + 2]);
    up += .866 * (data[i + 1] - data[i + 2]);
  }
  const position = top / (count - 1);
  return {
    // Calm horizon to restless edge.
    motion: round(.65 * clamp(Math.log2(Math.max(.01, travel) / .4) / 2.2) + .35 * clamp(turns / 12)),
    // Flat ridge to full-height shape.
    relief: round(clamp(relief / .6)),
    // Line near the top or the bottom of the picture.
    height: round(1 - line.reduce((sum, y) => sum + y, 0) / count),
    light: round(clamp((light / seen / 255 - .25) / .4)),
    warmth: round(clamp(.5 + warmth / seen / 255 * 1.6)),
    // Brightness, saturation and the average hue choose the style of play.
    style: styleOf({ light: light / seen / 255, chroma: chroma / seen / 255, hue: (Math.atan2(up, across) * 180 / Math.PI + 360) % 360 }),
    // The summit decides in which bar the piece peaks.
    peak: position < .34 ? 2 : position > .66 ? 6 : 4
  };
}

export const handleAt = i => (i + .5) / HANDLES;

// Smooth bend through the handle offsets: each one fades out at its neighbours.
export function bendAt(offsets, position) {
  const at = clamp(position) * HANDLES - .5;
  const left = Math.floor(at), mix = at - left;
  const ease = mix * mix * (3 - 2 * mix);
  const value = i => offsets[clamp(i, 0, HANDLES - 1)];
  return value(left) * (1 - ease) + value(left + 1) * ease;
}

// Bend measured points and the normalized melody together. The source geometry stays as it was.
export function bend(points, geometry, offsets) {
  if (!offsets?.some(Boolean)) return { points, samples: geometry.samples };
  const first = points[0].x, span = points.at(-1).x - first;
  const line = points.map(point => ({ ...point, y: clamp(point.y + bendAt(offsets, (point.x - first) / span), .01, .99) }));
  const shaped = line.map((point, i) => {
    const a = line[Math.max(0, i - 4)], b = line[Math.min(line.length - 1, i + 4)];
    return { ...point, slope: (b.y - a.y) / (b.x - a.x) };
  });
  const heights = points.map(point => point.y);
  const mean = heights.reduce((sum, y) => sum + y, 0) / heights.length;
  const reach = Math.max(.2, ...heights.map(y => Math.abs(y - mean)));
  const { samples } = geometry;
  return { points: shaped, samples: samples.map((value, i) => clamp(value - bendAt(offsets, i / (samples.length - 1)) / reach, -1, 1)) };
}

export const packShape = offsets => offsets.some(Boolean) ? offsets.map(value => Math.round(value * 1000)).join(' ') : '';
export const unpackShape = text => {
  const values = (text || '').split(' ').map(Number);
  return values.length === HANDLES && values.every(Number.isFinite) ? values.map(value => value / 1000) : Array(HANDLES).fill(0);
};
