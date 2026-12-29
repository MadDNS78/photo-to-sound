import { notes, readingAt, duration } from './scan.js';

export function plot(canvas, photo, plan, hits, fraction, scroll) {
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
  const fit = Math.min(width / photo.width, height / photo.height) * (fixed ? 1.65 : 1);
  const w = photo.width * fit;
  const h = photo.height * fit;
  const left = fixed ? width / 2 - active.x * w : (width - w) / 2;
  const top = fixed && h > height ? Math.max(height - h, Math.min(0, height / 2 - active.y * h)) : (height - h) / 2;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(photo, left, top, w, h);
  if (!active) return;

  const x = left + active.x * w, y = top + active.y * h;
  ctx.font = '11px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 3;
  function line(x1, y1, x2, y2, stroke, weight = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
  function dot(px, py, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  let lastLabel = -Infinity;
  for (const hz of [...notes].reverse()) {
    const sourceY = plan.register.top + plan.register.range * Math.log2(notes.at(-1) / hz) * 12 / 22;
    if (sourceY < 0 || sourceY > 1) continue;
    const row = top + h * sourceY;
    line(left, row, left + w, row, '#ffffff40', .8);
    const nearCursor = Math.abs(row - y) < (x < 97 ? 40 : 22);
    if (row < 9 || row > height - 9 || nearCursor || row - lastLabel < 21) continue;
    lastLabel = row;
    const label = Math.round(hz) + ' Hz';
    const axisX = Math.max(9, left + 9);
    ctx.fillStyle = '#000a';
    ctx.fillRect(axisX - 4, row - 8, ctx.measureText(label).width + 8, 16);
    ctx.fillStyle = '#eee';
    ctx.fillText(label, axisX, row);
  }

  const events = plan.events;
  function trace(until, stroke, weight) {
    ctx.beginPath();
    for (let i = 0; i <= until; i++) {
      const point = events[i];
      ctx.lineTo(left + point.x * w, top + point.y * h);
    }
    if (until === active.index) ctx.lineTo(x, y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
  trace(events.length - 1, '#000b', 3);
  trace(events.length - 1, '#ffffffaa', 1.15);
  trace(active.index, '#fff', 2);
  let lastX = -Infinity;
  for (let i = 1; i < events.length - 1; i++) {
    const point = events[i];
    const px = left + point.x * w;
    const changed = plan.snapped ? events[i - 1].frequency !== point.frequency
      : point.slope * events[i - 1].slope <= 0 && point.curvature > .08;
    if (!changed || px - lastX < 13) continue;
    dot(px, top + point.y * h, 2.5, point.time <= active.time ? '#fff' : '#bbb');
    lastX = px;
  }
  for (const hit of hits) {
    const px = left + (plan.first + plan.span * hit.time / duration) * w;
    const length = hit.kick ? 17 : hit.snare ? 11 : 5;
    line(px, height - 11, px, height - 11 - length, hit.time <= active.time ? '#fff' : '#ffffff80', 1.5);
  }
  line(x, Math.max(0, top), x, Math.min(height, top + h), '#fffe');
  dot(x, y, 7, '#111');
  dot(x, y, 5, '#fff');
  const label = active.frequency.toFixed(2) + ' Hz';
  const labelWidth = ctx.measureText(label).width + 16;
  const labelX = Math.max(5, Math.min(width - labelWidth - 5, x + 12));
  const labelY = y < 44 ? y + 26 : y - 25;
  ctx.fillStyle = '#101010ed';
  ctx.beginPath();
  ctx.roundRect(labelX, labelY - 12, labelWidth, 24, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(label, labelX + 8, labelY);
  ctx.shadowBlur = 0;
  return { left, w, active, label };
}
