import { createPlayer } from './audio.js';
import { analyze, decode, FULL_REGION } from './pictures.js';
import { extract } from './engine.js';
import { measure, scanPlan, renderRaw, readingAt } from './scan.js';
import { loadWarm, composeDust, mixDust } from './dust.js';
import { plot, drawEnvelope } from './scan-view.js';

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
const loop = get('repeat');
const controls = document.querySelector('.listen-controls');
const envelope = get('sound-envelope');
const clock = seconds => '0:' + String(Math.floor(seconds)).padStart(2, '0');
let picture, points, plan, sound, playing = false, fraction = 0, importId = 0;
let imageBox, scrubbing, resume, recordings, composition;
const pressed = button => button.getAttribute('aria-pressed') === 'true';

function draw() {
  if (!picture?.raster) return;
  const panelTop = controls.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
  imageBox = plot(canvas, picture.raster, plan, sound?.hits, fraction, view.value === 'scroll', panelTop);
}

function showPosition(position) {
  fraction = position;
  seek.value = fraction;
  photoSeek.value = fraction;
  const seconds = plan?.duration ?? 0;
  get('clock').value = clock(fraction * seconds) + ' / ' + clock(seconds);
  seek.style.setProperty('--played', (100 * fraction) + '%');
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
  void player.play(sound.channels, pressed(loop), fraction >= 1 ? 0 : fraction);
}

function prepare() {
  const dust = profile.value === 'dust';
  beat.hidden = !dust;
  tuning.querySelector('[value=continuous]').hidden = dust;
  tuning.querySelector('[value=minor]').hidden = !dust;
  if (!points?.length) return;
  if (dust && !recordings) {
    transport.disabled = seek.disabled = photoSeek.disabled = true;
    return;
  }
  transport.disabled = seek.disabled = photoSeek.disabled = false;
  feedback.hidden = true;
  const wasPlaying = playing;
  player.pause(fraction);
  if (dust) {
    if (composition?.tuning !== tuning.value) {
      composition = composeDust(points, picture.geometry.samples, recordings, tuning.value);
      composition.tuning = tuning.value;
    }
    plan = composition.plan;
    sound = mixDust(composition, pressed(beat));
  } else {
    plan = scanPlan(points, tuning.value === 'dm7');
    sound = renderRaw(plan);
  }

  get('photo-title').textContent = profile.selectedOptions[0].text + ' · ' + tuning.selectedOptions[0].text;
  plan.center = plan.events.reduce((sum, point) => sum + point.y, 0) / plan.events.length;
  plan.levels = drawEnvelope(envelope, sound.channels);
  plan.markers = plan.voices
    ? plan.voices.filter(voice => voice.instrument === 'piano').map(voice => {
      const event = plan.events[readingAt(plan, voice.time / plan.duration).index];
      return { x: event.x, y: event.y, time: voice.time };
    })
    : plan.events.filter((point, i, events) => i > 0 && (plan.snapped
      ? events[i - 1].frequency !== point.frequency
      : point.slope * events[i - 1].slope <= 0 && point.curvature > .08));
  showPosition(fraction);
  if (wasPlaying) play();
}

async function openPhoto(source) {
  const ticket = ++importId;
  plan = sound = points = composition = undefined;
  envelope.replaceChildren();
  player.stop();
  scrubbing = resume = false;
  seek.disabled = transport.disabled = photoSeek.disabled = true;
  feedback.hidden = false;
  feedback.textContent = 'Analyzing photo…';
  get('photo-title').textContent = '';
  try {
    const reference = !(source instanceof Blob);
    const [file, stored] = reference ? await Promise.all([
      fetch(source).then(response => response.blob()),
      fetch('./assets/reference-warm-contour.json').then(response => response.json())
    ]) : [source, null];
    const next = await decode(file);
    if (ticket !== importId) { URL.revokeObjectURL(next.url); return; }
    if (picture) URL.revokeObjectURL(picture.url);
    picture = next;
    const { photo } = picture;
    const raster = document.createElement('canvas');
    const scale = Math.min(1, 2400 / Math.max(photo.naturalWidth, photo.naturalHeight));
    raster.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    raster.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    raster.getContext('2d').drawImage(photo, 0, 0, raster.width, raster.height);
    picture.raster = raster;
    draw();
    points = analyze(photo, FULL_REGION, image => {
      picture.geometry = stored ?? extract(image);
      return measure(image, picture.geometry);
    });
    if (!points.length) throw new Error('No continuous edge found. Try a tighter crop or another photo.');
    if (!recordings) {
      feedback.textContent = 'Loading instruments…';
      const bank = await loadWarm();
      if (ticket !== importId) return;
      recordings = bank;
    }
    prepare();
  } catch (error) {
    if (ticket !== importId) return;
    if (points?.length && !recordings) {
      profile.value = 'raw';
      profile.onchange();
      feedback.hidden = false;
      feedback.textContent = 'Warm recordings could not load. Raw is available. Reload to try Dust again.';
    } else {
      feedback.textContent = error.message;
    }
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
profile.onchange = () => {
  if (tuning.value !== 'dm7') tuning.value = profile.value === 'raw' ? 'continuous' : 'minor';
  prepare();
};
tuning.onchange = prepare;
loop.onclick = () => {
  loop.setAttribute('aria-pressed', String(!pressed(loop)));
  player.setLoop(pressed(loop));
};
beat.onclick = () => {
  beat.setAttribute('aria-pressed', String(!pressed(beat)));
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
  const initial = (imageBox.active.x - plan.first) / plan.span;
  const { left, w } = imageBox;
  const bounds = canvas.getBoundingClientRect();
  const fixed = view.value === 'scroll';
  function move(pointer) {
    const position = fixed ? initial + (start - pointer.clientX) / (w * plan.span)
      : ((pointer.clientX - bounds.left - left) / w - plan.first) / plan.span;
    if (!plan.timeline) { seekTo(position); return; }
    // A drag on the image seeks the musical phrase. The slider also reaches its tail.
    const index = Math.max(0, Math.min(1, position)) * (plan.events.length - 1);
    const point = plan.events[Math.floor(index)];
    const next = plan.events[Math.ceil(index)];
    const time = point.time + (index % 1) * (next.time - point.time);
    seekTo(time / plan.duration);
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
new ResizeObserver(draw).observe(controls);
void openPhoto('./assets/reference-warm.png');
