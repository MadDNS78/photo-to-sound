import { readingAt } from './scan.js';
import { opticalProfile, responseAt } from './film.js';
import { ROOTS } from './music.js';

const rawPrint = opticalProfile('raw', { contrast: 1, grain: 0, bloom: 0 });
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
function drawEvents(ctx, sound, time, width, bottom, reduced) {
  const { plan, hits, visual } = sound;
  if (!plan.voices) return;
  const x = t => width * t / sound.playback.duration;
  const { low, high } = plan.range;
  const depth = clamp(bottom * .097, 18, 75);
  const lane = hits.length ? 24 : 0;
  ctx.save();
  ctx.shadowColor = '#101211';
  ctx.shadowBlur = 3;
  for (const note of plan.voices) {
    const age = time - note.time;
    const active = age >= 0 && age < note.length;
    const tail = age - note.length;
    const y = bottom - lane - 5 - depth * (note.note - low) / Math.max(1, high - low);
    const level = Math.min(1, note.level * 5);
    ctx.globalAlpha = active ? .96 : .35 + level * .5;
    ctx.fillStyle = active ? visual.signal : '#eee9d0';
    if (!reduced && visual.pulse && tail >= 0 && tail < note.expression.release) {
      ctx.globalAlpha = .38 + .48 * (1 - tail / note.expression.release) ** 2;
      ctx.fillStyle = visual.signal;
    }
    ctx.fillRect(x(note.time), y, Math.max(1.25, x(note.length) - 1), .8 + 1.15 * level);
  }
  for (const hit of hits) {
    const age = hit.reverse ? hit.time - time : time - hit.time;
    const h = hit.kick ? 16 : hit.snare ? 10 : 5;
    ctx.globalAlpha = .52 + .42 * hit.strength;
    ctx.fillStyle = age >= 0 && age < .09 ? visual.signal : '#e5e0c3';
    ctx.fillRect(x(hit.time), bottom - h, hit.kick ? 2.4 : 1.35, h);
  }
  ctx.fillStyle = visual.signal;
  ctx.fillRect(x(time), bottom - lane - 2, 1, lane + 4);
  ctx.restore();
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
  const fit = reduced ? width / photo.width :
    Math.max(width / photo.width, height / photo.height) * (fixed ? 1.45 : 1);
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
  const top = reduced ? clamp(desired, Math.min(0, panelTop - h), Math.max(0, panelTop - h))
    : clamp(Math.max(desired, clearance), height - h, headroom);
  ctx.clearRect(0, 0, width, height);
  const x = left + (active?.x ?? .5) * w;
  const y = top + (active?.y ?? .5) * h;
  const fx = active ? responseAt(sound, active.time, reduced) : {};
  film(ctx, photo, { width, height, left, top, w, h, x, y, flatten: frame.output }, style, fx);
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, '#0b100ff2');
  shade.addColorStop(.10, '#0f1712d4');
  shade.addColorStop(.21, '#141d18a8');
  shade.addColorStop(.33, '#131a1524');
  shade.addColorStop(.48, '#0d0f0b06');
  shade.addColorStop(.68, '#0b100d5b');
  shade.addColorStop(1, '#080c0ae4');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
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
  function dot(cx, cy, radius, color) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const compact = width < 600;
  const bottom = panelTop - (compact ? 17 : 30);
  const ring = compact ? 17 : clamp(width * .027, 20, 32);
  const halo = (style.glow + fx.pulse * (style.pulse ?? 0)) * scale;
  const faded = style.grain === 0;
  drawEvents(ctx, sound, active.time, width, bottom, reduced);
  if (!faded && !compact && height > 610) {
    // Registration corners and ruler marks reference the exposed frame and original photo rows.
    const inset = clamp(width * .022, 19, 40);
    const start = clamp(height * .085, 68, 96);
    const leg = clamp(width * .022, 16, 29);
    for (const [edge, direction] of [[inset, 1], [width - inset, -1]]) {
      line(edge, start, edge + leg * direction, start, '#e1cfa184', 1);
      line(edge, start, edge, start + leg, '#e1cfa184', 1);
    }
    const step = h / photo.height * 16;
    const startRow = Math.max(0, Math.ceil((start + leg + 16 - top) / step));
    const endRow = Math.min(photo.height / 16, Math.floor((headingBottom + 60 - top) / step));
    for (let row = startRow; row < endRow; row++) {
      const cy = top + row * step;
      line(inset - (row % 4 ? 3 : 7), cy, inset, cy, '#ece4c781', .8);
    }
  }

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
  ctx.strokeStyle = '#181313b0';
  ctx.lineWidth = faded ? 2.3 : 3.6;
  ctx.stroke(path);
  ctx.strokeStyle = faded ? '#edece5d6' : '#cd6989e8';
  ctx.lineWidth = faded ? 1 : 2.2;
  ctx.stroke(path);
  if (fraction > 0) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = faded ? 1.2 : 2.15;
    ctx.stroke(played);
  }

  const tail = ctx.createLinearGradient(x - Math.min(width * .45, 196), 0, x + 24, 0);
  tail.addColorStop(0, accent + '00');
  tail.addColorStop(.87, accent);
  tail.addColorStop(1, accent + '00');
  ctx.shadowColor = accent;
  ctx.shadowBlur = halo * .7;
  ctx.strokeStyle = tail;
  ctx.lineWidth = 1.85 + fx.pulse * .8;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  let lastX = -Infinity;
  for (const event of plan.markers) {
    const cx = px(event), cy = py(event);
    if (cx < 0 || cx > width || cx - lastX < (compact ? 18 : 28) || Math.abs(cx - x) < 9) continue;
    const triggered = active.time >= event.time && active.time - event.time < .14;
    const r = (faded ? 1.6 : compact ? 2.2 : 3.2) + (triggered ? 1 : 0);
    dot(cx, cy, r + 1.25, '#251c1ade');
    dot(cx, cy, r, triggered ? accent : faded ? '#fff' : '#dfbec0');
    lastX = cx;
  }

  // An optical hairline crosses the actual playback position. Its readout follows the active voice.
  const stem = ctx.createLinearGradient(0, 0, 0, panelTop);
  stem.addColorStop(0, accent + '00');
  stem.addColorStop(.12, accent + '36');
  stem.addColorStop(clamp(y / panelTop, .05, .95), accent + 'e8');
  stem.addColorStop(1, accent + '29');
  ctx.shadowColor = accent;
  ctx.shadowBlur = halo * .7;
  line(x, 0, x, panelTop, stem, 1.08);
  ctx.beginPath();
  ctx.arc(x, y, ring, 0, Math.PI * 2);
  ctx.fillStyle = '#872f4c38';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.45;
  ctx.stroke();
  const cross = ring * .54;
  line(x - cross, y, x + cross, y, accent, 1.1);
  line(x, y - cross, x, y + cross, accent, 1.1);
  dot(x, y, 3.8, accent);
  ctx.shadowBlur = 0;
  dot(x, y, 1.7, '#fff0d4');

  const note = active.lead ? ROOTS[active.lead.note % 12].split(' / ')[0] +
    (Math.floor(active.lead.note / 12) - 1) : '';
  const label = active.frequency ? active.frequency.toFixed(1) + ' Hz' : '';
  const sample = 'POINT ' + String(active.index + 1).padStart(3, '0');
  const detail = note ? note + '  /  ' + sample : sample;
  ctx.font = '510 ' + (compact ? 13 : 16) + 'px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  const measure = Math.max(ctx.measureText(label).width, compact ? 86 : 100);
  const dx = ring + (compact ? 12 : 16);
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
  const above = Math.min(y - (compact ? 43 : 49), highest - (label ? 41 : 23));
  const below = Math.max(y + 38, lowest + 22);
  const ly = clamp(above < ceiling + 15 && below < bottom - 19 ? below : above, 26, bottom - 30);
  const backing = ctx.createRadialGradient(lx + measure / 2, ly + 8, 3, lx + measure / 2, ly + 8, measure * .88);
  backing.addColorStop(0, '#101211a8');
  backing.addColorStop(1, '#10121100');
  ctx.fillStyle = backing;
  ctx.fillRect(lx - measure / 2, ly - measure, 2 * measure, 2 * measure);
  ctx.shadowColor = '#090b09';
  ctx.shadowBlur = 4;
  if (label) {
    ctx.fillStyle = '#fff4d8';
    ctx.fillText(label, lx, ly);
    line(lx, ly + 12, lx + ctx.measureText(label).width, ly + 12, '#ffc1b696', .8);
  }
  ctx.font = '500 ' + (compact ? 10 : 11) + 'px ui-monospace, monospace';
  ctx.fillStyle = '#fff2d6';
  ctx.fillText(detail, lx, ly + (label ? 24 : 3));
  ctx.shadowBlur = 0;
  return { left, top, w, h, active };
}
