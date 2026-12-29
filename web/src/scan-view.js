import { readingAt } from './scan.js';
import { ROOTS } from './music.js';

const accent = '#ff7950';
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
  return bins.map(bin => bin.at(-1) / peak);
}

function drawScore(ctx, plan, hits, time, width, bottom, cursor) {
  const x = t => width * t / plan.duration;
  const voices = plan.voices ?? [];
  const low = Math.min(...voices.map(voice => voice.note));
  const high = Math.max(...voices.map(voice => voice.note));
  const scale = width < 600 ? 39 : 65;
  for (const voice of voices) {
    const start = x(voice.time), end = x(voice.time + voice.length);
    const y = bottom - 30 - scale * (voice.note - low) / Math.max(1, high - low);
    const active = time >= voice.time && time < voice.time + voice.length;
    ctx.fillStyle = active ? accent : voice.time < time ? '#fffd' : '#ffffff73';
    ctx.fillRect(start, y, Math.max(1, end - start - 2), 1.5 + 9 * voice.level);
  }
  for (const hit of hits) {
    const height = hit.kick ? 18 : hit.snare ? 11 : 5;
    ctx.fillStyle = Math.abs(hit.time - time) < .09 ? accent : hit.time <= time ? '#fffd' : '#ffffff73';
    ctx.fillRect(x(hit.time), bottom - height, hit.kick ? 3 : 1.5, height);
  }
  if (voices.length || hits.length) {
    ctx.fillStyle = '#fffb';
    ctx.fillRect(cursor, bottom - scale - 36, 1, scale + 40);
  }
}

export function plot(canvas, photo, plan, hits, fraction, scroll, panelTop) {
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const scale = Math.min(2, devicePixelRatio);
  if (!width || !height) return;
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const active = plan && readingAt(plan, fraction);
  const fixed = scroll && active;
  const fit = Math.max(width / photo.width, height / photo.height) * (fixed ? 1.45 : 1);
  const w = photo.width * fit, h = photo.height * fit;
  const first = plan?.first ?? 0, span = plan?.span ?? 1;
  // A wide landscape pans under the marker in portrait. Use the same transform for all layers.
  const cursor = fixed ? width * .5 : width * (.065 + .87 * (active ? (active.x - first) / span : .5));
  // At both ends of a moving shot let the marker travel out of the center to keep the photograph edge-to-edge.
  const left = clamp(cursor - (active?.x ?? .5) * w, width - w, 0);
  const middle = plan?.center ?? .43;
  const top = clamp(height * .42 - (fixed ? active.y : middle) * h, height - h, 0);
  ctx.drawImage(photo, left, top, w, h);
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, '#07090cce');
  shade.addColorStop(.24, '#0b0c1130');
  shade.addColorStop(.42, '#07090c13');
  shade.addColorStop(.72, '#08080878');
  shade.addColorStop(1, '#080808c7');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
  if (!active) return;

  const px = point => left + point.x * w;
  const py = point => top + point.y * h;
  const x = px(active), y = py(active);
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
  function trace(until, stroke, weight) {
    ctx.beginPath();
    for (let i = 0; i <= until; i++) ctx.lineTo(px(events[i]), py(events[i]));
    if (until === active.index) ctx.lineTo(x, y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  const bottom = panelTop - 20;
  const axis = width * fraction;
  drawScore(ctx, plan, hits, active.time, width, bottom, axis);
  ctx.shadowColor = '#0008';
  ctx.shadowBlur = 3;
  trace(events.length - 1, '#09090996', 3.2);
  trace(events.length - 1, '#ffffffcc', 1.3);
  trace(active.index, accent, 2.45);

  let lastX = -Infinity;
  for (const event of plan.markers) {
    if (px(event) - lastX < 12) continue;
    dot(px(event), py(event), 3.3, '#0c0c0cb0');
    dot(px(event), py(event), 2.15, event.time <= active.time ? accent : '#fff');
    lastX = px(event);
  }

  const label = active.frequency ? active.frequency.toFixed(2) + ' Hz' : '';
  const name = active.lead ? ROOTS[active.lead.note % 12].split(' / ')[0] + (Math.floor(active.lead.note / 12) - 1) : '';
  const caption = [name, label].filter(Boolean).join('  ·  ');
  const stemTop = Math.max(0, y - Math.min(108, height * .12));
  line(x, stemTop, x, bottom + 3, '#ffffff91', .85);
  line(x - 10, y, x + 10, y, '#fff9');
  const ring = 12 + 6 * (plan.levels[Math.floor(fraction * (plan.levels.length - 1))] ?? 0);
  ctx.strokeStyle = '#ff865dd4';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, ring, 0, Math.PI * 2);
  ctx.stroke();
  dot(x, y, 5, accent);
  dot(x, y, 2.2, '#fff');
  ctx.font = '500 12px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  const labelWidth = ctx.measureText(caption).width + 20;
  const labelX = clamp(x + 10, 6, width - labelWidth - 6);
  const headingBottom = Math.max(150, height * .21);
  const below = y - 65 < headingBottom && y + 67 < bottom;
  const labelY = below ? y + 51 : Math.max(24, y - 51);
  if (caption) {
    ctx.fillStyle = '#0a0a0ac7';
    ctx.beginPath();
    ctx.roundRect(labelX, labelY - 13, labelWidth, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(caption, labelX + 10, labelY);
  }
  ctx.shadowBlur = 0;
  return { left, w, active };
}
