import { readingAt } from './scan.js';
import { responseAt } from './film.js';
import { ROOTS } from './music.js';

const accent = '#FF408C';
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

// Small exposure marks retain the measured timing of attacks without covering the photo.
function drawEvents(ctx, sound, time, width, bottom, cursor) {
  const { plan, hits } = sound;
  if (!plan.voices) return;
  const x = t => width * t / plan.duration;
  for (const voice of plan.voices) {
    if (voice.instrument !== plan.lead) continue;
    const active = time >= voice.time && time < voice.time + voice.length;
    ctx.fillStyle = active ? accent : '#ffffff92';
    ctx.fillRect(x(voice.time), bottom - 13, Math.max(1, x(voice.length) - 2), 1.5);
  }
  for (const hit of hits) {
    const age = time - hit.time;
    const height = hit.kick ? 9 : hit.snare ? 6 : 3;
    ctx.fillStyle = age >= 0 && age < .09 ? accent : '#ffffff70';
    ctx.fillRect(x(hit.time), bottom - height, hit.kick ? 2 : 1, height);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(cursor, bottom - 17, 1, 21);
}

export function plot(canvas, film, photo, sound, fraction, scroll, panelTop, reduced) {
  const plan = sound?.plan;
  const style = sound?.visual ?? { contrast: 1, grain: 0, bloom: 0 };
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
  const fixed = scroll && active && !reduced;
  const fit = Math.max(width / photo.width, height / photo.height) * (fixed ? 1.45 : 1);
  const w = photo.width * fit, h = photo.height * fit;
  const first = plan?.first ?? 0, span = plan?.span ?? 1;
  // A wide landscape pans under the marker in portrait. Use the same transform for all layers.
  const cursor = fixed ? width * .5 : width * (.065 + .87 * (active ? (active.x - first) / span : .5));
  // At both ends of a moving shot let the marker travel out of the center to keep the photograph edge-to-edge.
  const left = clamp(cursor - (active?.x ?? .5) * w, width - w, 0);
  const middle = plan?.center ?? .43;
  const top = clamp(height * .42 - (fixed ? active.y : middle) * h, height - h, 0);
  ctx.clearRect(0, 0, width, height);
  const x = left + (active?.x ?? .5) * w;
  const y = top + (active?.y ?? .5) * h;
  const fx = active ? responseAt(sound, active.time, reduced) : {};
  film(ctx, photo, { width, height, left, top, w, h, x, y }, style, fx);
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, '#080808ce');
  shade.addColorStop(.19, '#08080864');
  shade.addColorStop(.31, '#08080815');
  shade.addColorStop(.42, '#0707070e');
  shade.addColorStop(.72, '#08080878');
  shade.addColorStop(1, '#080808c7');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
  if (!active) return;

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
  function trace(until, stroke, weight) {
    ctx.beginPath();
    for (let i = 0; i <= until; i++) ctx.lineTo(px(events[i]), py(events[i]));
    if (until === active.index) ctx.lineTo(x, y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  const bottom = panelTop - 18;
  const axis = width * fraction;
  drawEvents(ctx, sound, active.time, width, bottom, axis);
  trace(events.length - 1, '#0009', 2.8);
  trace(events.length - 1, '#ffffffe5', 1.1);
  // Narrow, sharp core on the played section. Only the live part receives variable diffusion.
  if (fraction > 0) {
    trace(active.index, accent, 1.55);
    ctx.shadowColor = accent;
    ctx.shadowBlur = (style.glow + fx.pulse * (style.pulse ?? 0)) * scale;
    ctx.beginPath();
    for (let i = active.index; i >= 0 && px(events[i]) > x - 90; i--) {
      if (i === active.index) ctx.moveTo(x, y);
      ctx.lineTo(px(events[i]), py(events[i]));
    }
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  let lastX = -Infinity;
  for (const event of plan.markers) {
    if (px(event) - lastX < 13) continue;
    const current = active.time >= event.time && active.time - event.time < .14;
    dot(px(event), py(event), 2.8, '#000a');
    dot(px(event), py(event), 1.75, current ? accent : '#fff');
    lastX = px(event);
  }

  const label = active.frequency ? active.frequency.toFixed(2) + ' Hz' : '';
  const name = active.lead ? ROOTS[active.lead.note % 12].split(' / ')[0] + (Math.floor(active.lead.note / 12) - 1) : '';
  const caption = [name, label].filter(Boolean).join('  ·  ');
  const stemTop = Math.max(0, y - Math.min(108, height * .12));
  line(x, stemTop, x, bottom + 3, '#FF408CBF', .85);
  line(x - 9, y, x + 9, y, accent, .85);
  ctx.shadowColor = accent;
  ctx.shadowBlur = (style.glow + fx.pulse * (style.pulse ?? 0)) * scale;
  const ring = 11 + 4 * fx.kick + 3 * fx.pulse + 2 * fx.swell;
  ctx.strokeStyle = '#FF408CE0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, ring, 0, Math.PI * 2);
  ctx.stroke();
  dot(x, y, 4, accent);
  ctx.shadowBlur = 0;
  dot(x, y, 1.65, '#fff');
  ctx.font = '500 12px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  const labelWidth = ctx.measureText(caption).width + 20;
  const labelX = clamp(x + 10, 6, width - labelWidth - 6);
  const headingBottom = Math.max(150, height * .21);
  const below = y - 65 < headingBottom && y + 67 < bottom;
  const labelY = clamp(below ? y + 51 : y - 51, 24, bottom - 32);
  if (caption) {
    ctx.fillStyle = '#050505ec';
    ctx.beginPath();
    ctx.roundRect(labelX, labelY - 13, labelWidth, 26, 13);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillText(caption, labelX + 10, labelY);
  }
  ctx.shadowBlur = 0;
  return { left, w, active };
}
