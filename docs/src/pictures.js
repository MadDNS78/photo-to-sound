import { extract } from './engine.js';

export const FULL_REGION = [0, 0, 1, 1];

export async function decode(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    if (photo.naturalWidth * photo.naturalHeight > 50_000_000) throw new Error('Choose a photo under 50 megapixels.');
    return { photo, url };
  } catch (error) {
    URL.revokeObjectURL(url);
    if (error instanceof DOMException) throw new Error('This photo could not be opened. Try a JPEG, PNG or WebP.');
    throw error;
  }
}

export function analyze(photo, region, inspect = extract) {
  const [left, top, right, bottom] = region;
  const sw = (right - left) * photo.naturalWidth;
  const sh = (bottom - top) * photo.naturalHeight;
  const scale = Math.min(1, 864 / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  if (canvas.width < 8 || canvas.height < 8) throw new Error('Choose a wider or taller region to analyze.');
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(photo, left * photo.naturalWidth, top * photo.naturalHeight, sw, sh, 0, 0, canvas.width, canvas.height);
  return inspect(ctx.getImageData(0, 0, canvas.width, canvas.height));
}

export function drawTrace(ctx, box, geometry, region, preview) {
  const [x, y, w, h] = box;
  function trace(points) {
    let connected = false;
    ctx.beginPath();
    for (const point of points) {
      if (!point) { connected = false; continue; }
      const [px, py] = projectPoint(point, box, region);
      if (connected) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      connected = true;
    }
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.006);
  ctx.strokeStyle = '#000';
  trace(geometry.points);
  ctx.stroke();
  ctx.lineWidth *= 0.55;
  ctx.strokeStyle = '#c3c3c3';
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  trace(geometry.segment);
  ctx.stroke();
  if (preview) {
    const [l, t, r, b] = preview;
    ctx.strokeStyle = '#000';
    ctx.lineWidth *= 2.8;
    ctx.strokeRect(x + l * w, y + t * h, (r - l) * w, (b - t) * h);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth *= 0.34;
    ctx.strokeRect(x + l * w, y + t * h, (r - l) * w, (b - t) * h);
  }
}

export function projectPoint([px, py], [x, y, w, h], [left, top, right, bottom]) {
  return [x + w * (left + px * (right - left)), y + h * (top + py * (bottom - top))];
}

export function drawTracePlayback(ctx, points, position, radius) {
  if (!points.length) return;
  const index = position * (points.length - 1);
  const whole = Math.floor(index);
  const [x, y] = points[whole];
  const [nextX, nextY] = points[whole + 1] ?? points[whole];
  const headX = x + (index - whole) * (nextX - x);
  const headY = y + (index - whole) * (nextY - y);
  const start = Math.max(0, whole - Math.ceil(points.length * 0.095));
  ctx.beginPath();
  ctx.moveTo(...points[start]);
  for (let i = start + 1; i <= whole; i++) ctx.lineTo(...points[i]);
  ctx.lineTo(headX, headY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f4573f';
  ctx.lineWidth = radius * 0.95;
  ctx.shadowColor = '#f4573f';
  ctx.shadowBlur = radius * 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#f4573f';
  ctx.arc(headX, headY, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
}

export function visual(photo, geometry, region, limit) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, limit / Math.max(photo.naturalWidth, photo.naturalHeight));
  canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  drawTrace(ctx, [0, 0, canvas.width, canvas.height], geometry, region);
  return canvas;
}

export function imageBlob(canvas, type = 'image/png') {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The image could not be exported.')), type));
}
