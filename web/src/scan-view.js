import { readingAt } from './scan.js';
import { opticalProfile, responseAt } from './film.js';
import { ROOTS } from './music.js';

const rawPrint = opticalProfile('raw', { contrast: 1, grain: 0, bloom: 0 });
// A 24 × 24 luminance map picks light or graphite ink where a mark sits directly on the print.
const tones = new WeakMap();
function inkFor(photo, x0, y0, x1, y1) {
  if (!tones.has(photo)) {
    const map = document.createElement('canvas');
    map.width = map.height = 24;
    const ctx = map.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(photo, 0, 0, 24, 24);
    const { data } = ctx.getImageData(0, 0, 24, 24);
    tones.set(photo, Array.from({ length: 576 }, (_, i) =>
      (.2126 * data[i * 4] + .7152 * data[i * 4 + 1] + .0722 * data[i * 4 + 2]) / 255));
  }
  const cell = value => clamp(Math.floor(value * 24), 0, 23);
  let sum = 0, count = 0;
  for (let y = cell(y0); y <= cell(y1); y++) {
    for (let x = cell(x0); x <= cell(x1); x++, count++) sum += tones.get(photo)[y * 24 + x];
  }
  return sum / count > .93 ? { ink: '#222222', edge: '#f3eee7' } : { ink: '#f3eee7', edge: '#171717' };
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Each line describes a percentile of the rendered stereo signal in consecutive time windows.
export function drawEnvelope(group, channels) {
  group.replaceChildren();
  const bins = Array.from({ length: 161 }, (_, i) => {
    const values = [];
    const start = Math.floor(channels[0].length * i / 161);
    const end = Math.floor(channels[0].length * (i + 1) / 161);
    for (let frame = start; frame < end; frame += 11) {
      values.push(Math.max(Math.abs(channels[0][frame]), Math.abs(channels[1][frame])));
    }
    return values.sort((a, b) => a - b);
  });
  const peak = Math.max(.001, ...bins.map(bin => bin.at(-1)));
  for (const percentile of [.39, .53, .65, .76, .86, .94, .985, 1]) {
    const values = bins.map(bin => bin[Math.floor((bin.length - 1) * percentile)] / peak);
    for (const direction of [-1, 1]) {
      const curve = values.map((value, i) => {
        const adjacent = (values[i - 1] ?? value) + (values[i + 1] ?? value);
        return 64 + direction * 59 * (.55 * value + .225 * adjacent);
      });
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      let d = 'M0 ' + curve[0];
      for (let i = 1; i < curve.length; i++) {
        d += ' Q ' + (i - 1) * 4 + ' ' + curve[i - 1] + ' ' + (i * 4 - 2) + ' ' + (curve[i - 1] + curve[i]) / 2;
      }
      path.setAttribute('d', d + ' L640 ' + curve.at(-1));
      path.setAttribute('opacity', String(.15 + .63 * percentile ** 3));
      group.append(path);
    }
  }
}

// A compact projection of the real note lengths, pitches and percussion onsets.
function drawEvents(ctx, sound, time, width, bottom, reduced, { ink, edge }) {
  const { plan, hits, visual } = sound;
  if (!plan.voices) return;
  const x = t => width * t / sound.playback.duration;
  const { low, high } = plan.range;
  const depth = clamp(bottom * .097, 18, 75);
  const lane = hits.length ? 24 : 0;
  ctx.save();
  ctx.shadowColor = edge;
  ctx.shadowBlur = 3;
  for (const note of plan.voices) {
    const age = time - note.time;
    const active = age >= 0 && age < note.length;
    const tail = age - note.length;
    const y = bottom - lane - 5 - depth * (note.note - low) / Math.max(1, high - low);
    const level = Math.min(1, note.level * 5);
    ctx.globalAlpha = active ? .9 : .16 + level * .24;
    ctx.fillStyle = active ? visual.signal : ink;
    if (!reduced && visual.pulse && tail >= 0 && tail < note.expression.release) {
      ctx.globalAlpha = .2 + .5 * (1 - tail / note.expression.release) ** 2;
      ctx.fillStyle = visual.signal;
    }
    const start = x(note.time), length = Math.max(1.25, x(note.length) - 1);
    ctx.fillRect(start, y, length, .8 + 1.15 * level);
    if (active && time > 0 && note.instrument !== 'pad') {
      // A sounding note smears sideways like phosphor behind glass.
      const smear = ctx.createLinearGradient(start - 26, 0, start + length + 26, 0);
      for (const [stop, alpha] of [[0, '00'], [.2, '70'], [.8, '70'], [1, '00']]) smear.addColorStop(stop, visual.signal + alpha);
      ctx.fillStyle = smear;
      ctx.fillRect(start - 26, y - 3, length + 52, 7);
    }
  }
  for (const hit of hits) {
    const age = hit.reverse ? hit.time - time : time - hit.time;
    const h = hit.kick ? 16 : hit.snare ? 10 : 5;
    const struck = age >= 0 && age < .09;
    ctx.globalAlpha = struck ? .95 : .16 + .2 * hit.strength;
    ctx.fillStyle = struck ? visual.signal : ink;
    ctx.fillRect(x(hit.time), bottom - h, hit.kick ? 2.4 : 1.35, h);
  }
  ctx.fillStyle = visual.signal;
  ctx.fillRect(x(time), bottom - lane - 2, 1, lane + 4);
  ctx.restore();
}

// Height of the measured line around a moment, averaged over a breath so the view glides.
function followed(plan, time) {
  const { events, home } = plan;
  let sum = 0, weight = 0;
  for (let i = 0; i < events.length; i++) {
    const near = 1 - ((events[i].time - time) / 1.7) ** 2;
    if (near > 0) { sum += near * home[i]; weight += near; }
  }
  return weight ? sum / weight : home.at(-1);
}

export function plot(canvas, film, photo, sound, fraction, scroll, frame, reduced) {
  const { panelTop, headingBottom } = frame;
  const plan = sound?.plan;
  const style = sound?.visual ?? rawPrint;
  const accent = style.signal;
  const ctx = canvas.getContext('2d');
  const width = frame.output ? canvas.width : canvas.clientWidth;
  const height = frame.output ? canvas.height : canvas.clientHeight;
  const scale = frame.output ? 1 : Math.min(2, devicePixelRatio);
  if (!width || !height) return;
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const active = plan && readingAt(plan, fraction * sound.playback.duration / plan.duration);
  const fixed = scroll && active && !reduced;
  // With reduced motion, expose the full width once. Only the signal traverses this print.
  let fit = reduced ? width / photo.width :
    Math.max(width / photo.width, height / photo.height) * (fixed ? 1.45 : 1);
  // The window between the masthead and the controls. The line has to be seen inside it.
  const framed = plan?.home && !fixed && !reduced;
  const ceilingY = headingBottom + (frame.output ? 24 : 14), floorY = panelTop - (frame.output ? 40 : 30);
  const reach = framed ? plan.lowest - plan.highest : 0;
  if (reach * photo.height * fit > floorY - ceilingY) {
    // Zoom out as far as the print still fills the width and the space above the controls.
    const least = Math.max(width / photo.width, panelTop / photo.height);
    fit = Math.min(fit, Math.max(least, (floorY - ceilingY) / (reach * photo.height)));
  }
  const w = photo.width * fit, h = photo.height * fit;
  const first = plan?.first ?? 0, span = plan?.span ?? 1;
  // A wide landscape pans under the marker in portrait. Use the same transform for all layers.
  const cursor = fixed ? width * .5 : width * (.065 + .87 * (active ? (active.x - first) / span : .5));
  // At both ends of a moving shot let the marker travel out of the center to keep the photograph edge-to-edge.
  const left = clamp(cursor - (active?.x ?? .5) * w, width - w, 0);
  const middle = plan?.center ?? .43;
  // Leave clearance for the title on high ridges. Only the area under the masthead may bleed over the top of the print.
  const headroom = Math.min(78, height * .095);
  const target = Math.min(height * .45, panelTop * .62);
  const desired = target - (fixed ? active.y : middle) * h;
  const clearance = fixed || !plan ? 0 : clamp(headingBottom + 27 - plan.highest * h, 0, headroom);
  let top = reduced ? clamp(desired, Math.min(0, panelTop - h), Math.max(0, panelTop - h))
    : clamp(Math.max(desired, clearance), height - h, headroom);
  if (framed) {
    const lowest = floorY - plan.lowest * h, highest = ceilingY - plan.highest * h;
    // A low line crops the photograph at the top, even up behind the title. The view stands still.
    // Only a line taller than the whole stage makes it follow the playhead.
    const stands = lowest + plan.highest * h >= Math.min(ceilingY, 24);
    top = stands ? Math.min(top, lowest)
      : clamp((ceilingY + floorY) / 2 - followed(plan, active.time) * h, lowest, Math.max(lowest, Math.min(highest, Math.max(headroom, ceilingY - .5 * h))));
  }
  ctx.clearRect(0, 0, width, height);
  const x = left + (active?.x ?? .5) * w;
  const y = top + (active?.y ?? .5) * h;
  const fx = active ? responseAt(sound, active.time, reduced) : {};
  film(ctx, photo, { width, height, left, top, w, h, x, y, flatten: frame.output, time: active?.time, headingBottom, panelTop }, style, fx);
  if (!active || frame.overlay === false) return { left, top, w, h };

  const px = point => left + point.x * w;
  const py = point => top + point.y * h;

  const events = plan.events;
  ctx.lineJoin = ctx.lineCap = 'round';
  function line(x1, y1, x2, y2, stroke, weight = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
  function square(cx, cy, size, color) {
    ctx.fillStyle = color;
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
  }
  const compact = width < 600;
  const bottom = panelTop - (compact ? 17 : 30);
  const point = compact ? 7 : 8;
  const halo = (7 + 3 * (fx.pulse ?? 0)) * scale;
  const inkAt = (x0, y0, x1, y1) => inkFor(photo, (x0 - left) / w, (y0 - top) / h, (x1 - left) / w, (y1 - top) / h);
  // A fresh import is traced once from left to right before the instrument is ready to play.
  const reveal = frame.reveal ?? 1;
  const front = width * reveal;
  ctx.save();
  if (reveal < 1) {
    ctx.beginPath();
    ctx.rect(0, 0, front, height);
    ctx.clip();
  }
  drawEvents(ctx, sound, active.time, width, bottom, reduced, inkAt(0, bottom - 90, width, bottom));
  // The ink is registered to the measured columns, including the fractional leading edge.
  const path = new Path2D();
  const played = new Path2D();
  for (let i = 0; i < events.length; i++) {
    const ex = px(events[i]), ey = py(events[i]);
    if (ex < -5 && i < active.index - 1 && px(events[i + 1]) < -5) continue;
    if (ex > width + 5 && i > active.index + 1) break;
    path.lineTo(ex, ey);
    if (i <= active.index) played.lineTo(ex, ey);
  }
  played.lineTo(x, y);
  if (frame.original && !frame.output) {
    // The measured line stays visible behind a bent one.
    ctx.beginPath();
    for (const point of frame.original) ctx.lineTo(px(point), py(point));
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = '#f3eee75c';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = '#17171780';
  ctx.lineWidth = 2.8;
  ctx.stroke(path);
  ctx.strokeStyle = '#f3eee7d9';
  ctx.lineWidth = 1;
  ctx.stroke(path);
  if (fraction > 0) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.stroke(played);
  }

  const tail = ctx.createLinearGradient(x - Math.min(width * .45, 196), 0, x + 24, 0);
  tail.addColorStop(0, accent + '00');
  tail.addColorStop(.87, accent);
  tail.addColorStop(1, accent + '00');
  ctx.shadowColor = accent;
  ctx.shadowBlur = halo;
  ctx.strokeStyle = tail;
  ctx.lineWidth = 1.5;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  let lastX = -Infinity, pulse = 0, struck;
  for (const event of frame.grip ? [] : plan.markers) {
    const cx = px(event), cy = py(event);
    if (cx < 0 || cx > width || cx - lastX < (compact ? 18 : 28)) continue;
    lastX = cx;
    const age = active.time - event.time;
    if (!reduced && fraction > 0 && age >= 0 && age < .75) {
      pulse = Math.min(1, age / .035) * Math.exp(-6 * age);
      struck = { cx, cy, age };
    }
    if (Math.abs(cx - x) < 9) continue;
    const triggered = active.time >= event.time && active.time - event.time < .14;
    // Where the line can be bent, notes are plain dots and only the handles are squares.
    if (frame.handles) { square(cx, cy, triggered ? 4 : 2.4, triggered ? accent : '#f3eee7b0'); continue; }
    const size = compact ? 5 : 6;
    square(cx, cy, size + 2, '#171717a6');
    square(cx, cy, size, triggered ? accent : '#f3eee7');
    if (!triggered) square(cx, cy, size - 2.5, '#2b2826');
  }
  for (const handle of frame.output ? [] : frame.handles ?? []) {
    const cx = px(handle), cy = py(handle), held = frame.grip?.i === handle.i;
    if (cx < 0 || cx > width) continue;
    const size = held ? 13 : compact ? 9 : 8;
    if (held) line(cx, cy - 44, cx, cy + 44, accent + '70', .8);
    square(cx, cy, size + 2, '#171717a6');
    square(cx, cy, size, held || handle.moved ? accent : '#f3eee7');
    if (!held) square(cx, cy, size - 2.5, '#2b2826');
  }

  ctx.restore();
  if (reveal < 1) {
    const next = events.findIndex(event => px(event) >= front);
    const at = next < 0 ? events.length - 1 : next;
    const beam = ctx.createLinearGradient(0, 0, 0, panelTop);
    beam.addColorStop(0, accent + '00');
    beam.addColorStop(clamp(py(events[at]) / panelTop, .05, .95), accent);
    beam.addColorStop(1, accent + '00');
    const fade = Math.min(1, (1 - reveal) * 8);
    ctx.globalAlpha = fade;
    ctx.shadowColor = accent;
    ctx.shadowBlur = halo * 1.6;
    line(front, 0, front, panelTop, beam, 1.4);
    square(front, py(events[at]), point + 1, accent);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    return { left, top, w, h, active };
  }

  if (frame.grip) {
    // While a handle moves only its note matters.
    const held = frame.handles[frame.grip.i], hx = px(held), hy = py(held);
    if (frame.grip.note !== undefined) {
      const name = ROOTS[frame.grip.note % 12].split(' / ')[0] + (Math.floor(frame.grip.note / 12) - 1);
      ctx.font = '480 15px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#171717';
      ctx.shadowBlur = 4;
      ctx.fillStyle = accent;
      const side = hx > width - 64 ? -1 : 1;
      ctx.textAlign = side < 0 ? 'right' : 'left';
      ctx.fillText(name, hx + side * 18, Math.max(26, hy - 26));
      ctx.textAlign = 'left';
      ctx.shadowBlur = 0;
    }
    return { left, top, w, h, active };
  }

  // An optical hairline crosses the actual playback position. Its readout follows the active voice.
  const stem = ctx.createLinearGradient(0, 0, 0, panelTop);
  stem.addColorStop(0, accent + '00');
  stem.addColorStop(.12, accent + '36');
  stem.addColorStop(clamp(y / panelTop, .05, .95), accent + 'e8');
  stem.addColorStop(1, accent + '29');
  ctx.shadowColor = accent;
  ctx.shadowBlur = halo * (.6 + 2.2 * pulse);
  line(x, 0, x, panelTop, stem, 1 + 1.9 * pulse);
  if (struck && pulse > .02) {
    const alpha = value => Math.round(255 * clamp(value, 0, 1)).toString(16).padStart(2, '0');
    // The struck marker opens like a shutter while the hairline lights up around it.
    const glow = ctx.createLinearGradient(0, y - 130, 0, y + 130);
    glow.addColorStop(0, '#fff4ea00');
    glow.addColorStop(.5, '#fff4ea' + alpha(.85 * pulse));
    glow.addColorStop(1, '#fff4ea00');
    line(x, y - 130, x, y + 130, glow, 1.2);
    const open = 7 + 24 * (1 - Math.exp(-6 * struck.age));
    ctx.strokeStyle = accent + alpha(.9 * pulse);
    ctx.lineWidth = 1;
    ctx.strokeRect(struck.cx - open / 2, struck.cy - open / 2, open, open);
    // A spark runs down the line to the notes below.
    const travel = struck.age / .32;
    if (travel < 1) {
      const at = y + (bottom - y) * travel ** 1.5;
      line(x, at - 9, x, at + 3, '#fff4ea' + alpha(.9 * (1 - travel)), 2);
    }
  }
  square(x, y, point + 3 * pulse, accent);
  ctx.shadowBlur = 0;
  square(x, y, 3, '#fff4ea');

  const note = active.lead ? ROOTS[active.lead.note % 12].split(' / ')[0] +
    (Math.floor(active.lead.note / 12) - 1) : '';
  const label = active.frequency ? active.frequency.toFixed(1) + ' Hz' : '';
  // One fine line: the frequency recedes, the note carries the profile colour.
  const type = weight => weight + ' ' + (compact ? 10.5 : 12) + 'px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.font = type(480);
  const noteWidth = note ? ctx.measureText(note).width + 8 : 0;
  ctx.font = type(340);
  const measure = Math.max(ctx.measureText(label).width + noteWidth, 40);
  const dx = compact ? 16 : 22;
  const lx = clamp(x + dx + measure < width - 12 ? x + dx : x - dx - measure, 8, width - measure - 10);
  // Place the annotation outside the local ridge, even on a steep descent.
  let highest = y, lowest = y;
  for (const point of events) {
    if (px(point) < lx - 4) continue;
    if (px(point) > lx + measure + 4) break;
    highest = Math.min(highest, py(point));
    lowest = Math.max(lowest, py(point));
  }
  const ceiling = lx < width * .45 ? headingBottom : headingBottom - 68;
  const above = Math.min(y - (compact ? 30 : 36), highest - 24);
  const below = Math.max(y + 38, lowest + 22);
  const ly = clamp(above < ceiling + 15 && below < bottom - 19 ? below : above, 26, bottom - 30);
  // Inside the burned-in title area light ink always reads.
  const { ink, edge } = !frame.output && ly < headingBottom + height * .06 ? { ink: '#f3eee7', edge: '#171717' }
    : inkAt(lx, ly - 10, lx + measure, ly + 30);
  ctx.shadowColor = edge;
  ctx.shadowBlur = 3;
  if (label) {
    ctx.fillStyle = ink;
    ctx.globalAlpha = .82;
    ctx.fillText(label, lx + noteWidth, ly);
    ctx.globalAlpha = 1;
    if (note) {
      ctx.font = type(480);
      ctx.fillStyle = ink === '#222222' ? ink : accent;
      ctx.fillText(note, lx, ly);
    }
    ctx.shadowBlur = 0;
    // A short leader ties the reading to the measured point.
    const end = lx + measure;
    line(lx, ly + 10, end, ly + 10, accent + '80', .6);
    if (ly < y) line(lx > x ? lx : end, ly + 10, x + (lx > x ? point : -point), y - point, accent + '80', .6);
  }
  ctx.shadowBlur = 0;
  return { left, top, w, h, active };
}
