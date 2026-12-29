// Finds where the quiet backdrop at the top of a picture ends. It knows nothing about objects:
// it only compares colours, how far they lie from the upper edge and how clear the border is.

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function blur(channel, width, height) {
  const row = new Float32Array(channel.length), output = new Float32Array(channel.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const a = channel[i - Math.min(x, 2)], b = channel[i - Math.min(x, 1)];
      const c = channel[i + Math.min(width - 1 - x, 1)], d = channel[i + Math.min(width - 1 - x, 2)];
      row[i] = (a + 4 * b + 6 * channel[i] + 4 * c + d) / 16;
    }
  }
  for (let y = 0; y < height; y++) {
    const up1 = Math.min(y, 1) * width, up2 = Math.min(y, 2) * width;
    const down1 = Math.min(height - 1 - y, 1) * width, down2 = Math.min(height - 1 - y, 2) * width;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      output[i] = (row[i - up2] + 4 * row[i - up1] + 6 * row[i] + 4 * row[i + down1] + row[i + down2]) / 16;
    }
  }
  return output;
}

function percentile(values, share) {
  const bins = new Uint32Array(512);
  for (const value of values) bins[Math.min(511, Math.floor(value * 4))]++;
  let seen = 0;
  const target = values.length * share;
  return bins.findIndex(count => (seen += count) >= target) / 4;
}

export function silhouette({ data, width, height }) {
  const size = width * height;
  const light = new Float32Array(size), warm = new Float32Array(size), green = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    light[i] = .2126 * r + .7152 * g + .0722 * b;
    warm[i] = .6 * (r - b);
    green[i] = .6 * (g - .5 * (r + b));
  }
  const L = blur(light, width, height), A = blur(warm, width, height), B = blur(green, width, height);
  const step = (i, j) => Math.abs(L[i] - L[j]) + Math.abs(A[i] - A[j]) + Math.abs(B[i] - B[j]);

  // Slow gradients and grain cost nothing. Everything above that adds distance from the upper edge.
  const local = new Float32Array(size);
  for (let y = 1; y < height; y++) for (let x = 1; x < width; x++) local[y * width + x] = step(y * width + x, (y - 1) * width + x);
  const grain = clamp(1.6 * percentile(local.subarray(0, Math.floor(height * .12) * width), .8), .8, 5);
  const cost = (i, j) => Math.max(0, step(i, j) - grain) + .012;
  const far = new Float32Array(size).fill(1e9);
  far.fill(0, 0, width);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let best = far[i];
        if (y) best = Math.min(best, far[i - width] + cost(i, i - width));
        if (x) best = Math.min(best, far[i - 1] + cost(i, i - 1));
        far[i] = best;
      }
      for (let x = width - 2; x >= 0; x--) {
        const i = y * width + x;
        far[i] = Math.min(far[i], far[i + 1] + cost(i, i + 1));
      }
    }
    for (let y = height - 2; y >= 0; y--) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let best = Math.min(far[i], far[i + width] + cost(i, i + width));
        if (x) best = Math.min(best, far[i - 1] + cost(i, i - 1));
        far[i] = best;
      }
      for (let x = width - 2; x >= 0; x--) {
        const i = y * width + x;
        far[i] = Math.min(far[i], far[i + 1] + cost(i, i + 1));
      }
    }
  }

  // Beyond a clear step more contrast earns nothing, so snow against sky can beat rock against snow.
  // A border scores by the jump in distance and colour across it, minus the distance already travelled.
  const reach = Math.max(3, Math.round(height * .009));
  const scores = new Float32Array(size), borders = new Float32Array(size);
  for (let y = reach + 1; y < height - reach - 1; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const above = i - reach * width, below = i + reach * width;
      const jump = clamp(far[below] - far[above], 0, 26);
      const near = Math.min(60, step(i - 2 * width, i + 2 * width));
      const wide = Math.min(60, step(above, below));
      borders[i] = .5 * wide + .5 * near;
      scores[i] = .9 * jump + .7 * Math.min(22, near) + .5 * Math.min(22, wide) - .9 * Math.min(60, far[above]);
    }
  }

  // Follow the best border across the picture. Climbing is dear on open ground and cheap along
  // a real upright edge, so walls and towers keep their shape and flat areas are never crossed.
  let previous = new Float32Array(height), next = new Float32Array(height);
  const from = new Uint16Array(size);
  const origin = new Uint16Array(height), carried = new Float32Array(height), climb = new Float32Array(height);
  for (let x = 0; x < width; x++) {
    const before = Math.max(0, x - 2), after = Math.min(width - 1, x + 1);
    for (let y = 0; y < height; y++) {
      carried[y] = previous[y];
      origin[y] = y;
      climb[y] = clamp(15 - 1.05 * step(y * width + before, y * width + after), .3, 15);
    }
    for (let y = 1; y < height; y++) if (carried[y - 1] - climb[y] > carried[y]) { carried[y] = carried[y - 1] - climb[y]; origin[y] = origin[y - 1]; }
    for (let y = height - 2; y >= 0; y--) if (carried[y + 1] - climb[y] > carried[y]) { carried[y] = carried[y + 1] - climb[y]; origin[y] = origin[y + 1]; }
    for (let y = 0; y < height; y++) {
      from[y * width + x] = origin[y];
      const inside = y > reach && y < height - reach - 1;
      next[y] = carried[y] + (inside ? scores[y * width + x] : -60);
    }
    [previous, next] = [next, previous];
  }
  let y = 0;
  for (let row = 1; row < height; row++) if (previous[row] > previous[y]) y = row;
  const path = new Array(width), strength = new Float32Array(width);
  let distance = 0;
  for (let x = width - 1; x >= 0; x--) {
    path[x] = y;
    strength[x] = borders[y * width + x];
    distance += Math.min(90, far[Math.max(0, y - reach) * width + x]);
    y = from[y * width + x];
  }
  // Settle on the sharpest row of the border that was found.
  for (let x = 0; x < width; x++) {
    let best = -1, row = path[x];
    for (let y = Math.max(1, path[x] - reach); y <= Math.min(height - 2, path[x] + reach); y++) {
      const edge = step((y - 1) * width + x, y * width + x) - .02 * Math.abs(y - path[x]);
      if (edge > best) { best = edge; row = y; }
    }
    // The blur can move steep spots by a pixel or two. Check the untouched rows around it.
    const rawEdge = y => {
      const i = y * width + x;
      return Math.abs(light[i] - light[i - width]) + Math.abs(warm[i] - warm[i - width]) + Math.abs(green[i] - green[i - width]);
    };
    path[x] = row;
    let sharp = rawEdge(row) * 1.6 + 18;
    for (let y = Math.max(1, row - 3); y <= Math.min(height - 1, row + 3); y++) {
      if (rawEdge(y) > sharp) { sharp = rawEdge(y); path[x] = y; }
    }
  }
  // Drop needles: a short excursion that returns to the height it left.
  const narrow = Math.max(3, Math.round(width * .014)), tall = height * .05;
  for (let x = 1; x < width - 1; x++) {
    if (Math.abs(path[x] - path[x - 1]) < tall * .5) continue;
    for (let end = x + 1; end <= Math.min(width - 1, x + narrow); end++) {
      if (Math.abs(path[end] - path[x - 1]) > tall * .4) continue;
      for (let i = x; i < end; i++) path[i] = Math.round(path[x - 1] + (path[end] - path[x - 1]) * (i - x + 1) / (end - x + 1));
      break;
    }
  }
  let walls = 0;
  for (let x = 1; x < width; x++) if (Math.abs(path[x] - path[x - 1]) > tall) walls++;
  return { path, strength, grain, walls, distance: distance / width };
}
