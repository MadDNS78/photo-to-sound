import { createPlayer } from './audio.js';
import { analyze, decode, FULL_REGION } from './pictures.js';
import { duration, measure, scanPlan, synthesize } from './scan.js';
import { plot } from './scan-view.js';

const get = id => document.getElementById(id);
const canvas = get('scan');
const transport = get('transport');
const seek = get('seek');
const profile = get('profile');
const tuning = get('tuning');
const beat = get('beat');
const view = get('view');
const feedback = get('feedback');
const photoSeek = get('scan-seek');
const clock = seconds => '0:' + String(Math.floor(seconds)).padStart(2, '0');
let picture, points, plan, sound, playing = false, fraction = 0, importId = 0;
let imageBox, scrubbing, resume;

function draw() {
  if (!picture?.monochrome) return;
  imageBox = plot(canvas, picture.monochrome, plan, sound?.hits, fraction, view.value === 'scroll');
  if (!imageBox) return;
  const { active, label } = imageBox;
  get('frequency').value = label;
  get('coordinates').textContent = 'X ' + (active.x * 100).toFixed(1) + '%   Y ' + (active.y * 100).toFixed(1) + '%';
}

function showPosition(position) {
  fraction = position;
  seek.value = fraction;
  photoSeek.value = fraction;
  get('clock').value = clock(fraction * duration) + ' / ' + clock(duration);
  seek.setAttribute('aria-valuetext', get('clock').value);
  draw();
}

const player = createPlayer((position, state) => {
  playing = state === 'playing' || state === 'loading';
  const action = playing ? 'Pause' : 'Play';
  if (transport.getAttribute('aria-label') !== action) {
    transport.setAttribute('aria-label', action);
    get('transport-icon').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4L20 12 7 20Z');
  }
  if (state === 'error' || state === 'interrupted') {
    feedback.hidden = false;
    feedback.textContent = 'Playback stopped. Press Play to try again.';
  }
  showPosition(position);
});

function play() {
  if (!sound) return;
  feedback.hidden = true;
  void player.play(sound.channels, false, fraction >= 1 ? 0 : fraction);
}

function prepare() {
  const wasPlaying = playing;
  player.pause(fraction);
  beat.hidden = profile.value !== 'dust';
  if (!points?.length) return;
  plan = scanPlan(points, tuning.value === 'dm7');
  sound = synthesize(plan, profile.value, beat.getAttribute('aria-pressed') === 'true');
  showPosition(fraction);
  if (wasPlaying) play();
}

async function openPhoto(source) {
  const ticket = ++importId;
  plan = sound = points = undefined;
  player.stop();
  scrubbing = resume = false;
  seek.disabled = transport.disabled = photoSeek.disabled = true;
  feedback.hidden = false;
  feedback.textContent = 'Analyzing photo…';
  get('frequency').value = '';
  get('coordinates').textContent = '';
  try {
    const file = source instanceof Blob ? source : await fetch(source).then(response => response.blob());
    const next = await decode(file);
    if (ticket !== importId) { URL.revokeObjectURL(next.url); return; }
    if (picture) URL.revokeObjectURL(picture.url);
    picture = next;
    const { photo } = picture;
    const ratio = photo.naturalWidth / photo.naturalHeight;
    canvas.style.aspectRatio = ratio;
    canvas.style.maxWidth = (ratio * 64) + 'svh';
    // Filter the photo once, before animating. Measurements use the original pixels.
    const mono = document.createElement('canvas');
    const scale = Math.min(1, 2400 / Math.max(photo.naturalWidth, photo.naturalHeight));
    mono.width = Math.round(photo.naturalWidth * scale);
    mono.height = Math.round(photo.naturalHeight * scale);
    const context = mono.getContext('2d');
    context.drawImage(photo, 0, 0, mono.width, mono.height);
    const raster = context.getImageData(0, 0, mono.width, mono.height);
    for (let i = 0; i < raster.data.length; i += 4) {
      const luma = .2126 * raster.data[i] + .7152 * raster.data[i + 1] + .0722 * raster.data[i + 2];
      raster.data[i] = raster.data[i + 1] = raster.data[i + 2] = .83 * luma;
    }
    context.putImageData(raster, 0, 0);
    picture.monochrome = mono;
    draw();
    points = analyze(picture.photo, FULL_REGION, measure);
    if (!points.length) throw new Error('No continuous edge found. Try a tighter crop or another photo.');
    prepare();
    feedback.hidden = true;
    seek.disabled = transport.disabled = photoSeek.disabled = false;
  } catch (error) {
    if (ticket !== importId) return;
    feedback.textContent = error.message;
  }
}

transport.onclick = () => {
  scrubbing = false;
  if (playing) player.pause(fraction);
  else play();
};
get('choose').onclick = () => get('choose-file').click();
get('choose-file').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) void openPhoto(file);
};
profile.onchange = tuning.onchange = prepare;
beat.onclick = () => {
  beat.setAttribute('aria-pressed', String(beat.getAttribute('aria-pressed') !== 'true'));
  prepare();
};
view.onchange = draw;

function seekTo(position) {
  if (!plan) return;
  if (!scrubbing) {
    resume = playing;
    scrubbing = true;
  }
  player.pause(Math.min(1, Math.max(0, position)));
}
function finishSeek() {
  if (!scrubbing) return;
  scrubbing = false;
  if (resume && fraction < 1) play();
}
seek.oninput = () => seekTo(Number(seek.value));
seek.onchange = finishSeek;
photoSeek.onpointerdown = event => {
  if (!plan || !event.isPrimary) return;
  event.preventDefault();
  photoSeek.setPointerCapture(event.pointerId);
  const start = event.clientX;
  const initial = fraction;
  const { left, w } = imageBox;
  const bounds = canvas.getBoundingClientRect();
  const fixed = view.value === 'scroll';
  function move(pointer) {
    const position = fixed ? initial + (start - pointer.clientX) / (w * plan.span)
      : ((pointer.clientX - bounds.left - left) / w - plan.first) / plan.span;
    seekTo(position);
  }
  move(event);
  photoSeek.onpointermove = move;
  photoSeek.onpointerup = photoSeek.onpointercancel = photoSeek.onlostpointercapture = () => {
    photoSeek.onpointermove = null;
    finishSeek();
  };
};
photoSeek.oninput = () => seekTo(Number(photoSeek.value));
photoSeek.onchange = finishSeek;
window.addEventListener('pagehide', player.stop);
new ResizeObserver(draw).observe(canvas);
void openPhoto('./assets/mist-lake.jpg');
