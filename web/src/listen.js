import { createPlayer } from './audio.js';
import { analyze, decode, FULL_REGION } from './pictures.js';
import { extract } from './engine.js';
import { measure, readingAt } from './scan.js';
import { profiles, arrangeProfile, renderProfile } from './profiles.js';
import { createFilm, measureOutput } from './film.js';
import { plot, drawEnvelope } from './scan-view.js';

const get = id => document.getElementById(id);
const canvas = get('scan');
const transport = get('transport');
const seek = get('seek');
const profile = get('profile');
profile.replaceChildren(...Object.entries(profiles).map(([id, preset]) => new Option(preset.label, id)));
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
let imageBox, scrubbing, resume, composition;
let selectionId = 0, pendingPlay = false;
const banks = new Map();
const film = createFilm(get('emulsion'), draw);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
motion.addEventListener('change', draw);
const pressed = button => button.getAttribute('aria-pressed') === 'true';

function draw() {
  if (!picture?.raster) return;
  const panelTop = controls.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
  imageBox = plot(canvas, film, picture.raster, sound, fraction, view.value === 'scroll', panelTop, motion.matches);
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

async function prepare() {
  const id = profile.value;
  const preset = profiles[id];
  const selection = ++selectionId;
  beat.hidden = id !== 'dust';
  tuning.querySelector('[value=continuous]').hidden = id !== 'raw';
  tuning.querySelector('[value=minor]').hidden = id === 'raw';
  if (!points?.length) return;
  pendingPlay ||= playing;
  player.pause(fraction);
  transport.disabled = seek.disabled = photoSeek.disabled = true;
  if (preset.load && !banks.has(id)) {
    feedback.hidden = false;
    feedback.textContent = 'Loading instruments…';
    banks.set(id, preset.load());
  }
  try {
    const bank = await banks.get(id);
    if (selection !== selectionId) return;
    if (composition?.id !== id || composition.tuning !== tuning.value) {
      const geometry = { points, samples: picture.geometry.samples };
      composition = arrangeProfile(geometry, id, tuning.value, bank);
      composition.id = id;
      composition.tuning = tuning.value;
    }
    sound = renderProfile(composition, id, pressed(beat));
    sound.energy = measureOutput(sound.channels);
    sound.visual = preset.visual;
    plan = sound.plan;
  } catch (error) {
    if (selection !== selectionId) return;
    banks.delete(id);
    pendingPlay = false;
    if (id !== 'raw') {
      profile.value = 'raw';
      tuning.value = 'continuous';
      await prepare();
      if (selectionId !== selection + 1) return;
      feedback.textContent = preset.label + ' could not load. Playing is available in Raw.';
    } else {
      feedback.textContent = error.message;
    }
    feedback.hidden = false;
    return;
  }
  transport.disabled = seek.disabled = photoSeek.disabled = false;
  feedback.hidden = true;
  get('photo-title').textContent = profile.selectedOptions[0].text + ' · ' + tuning.selectedOptions[0].text;
  plan.center = plan.events.reduce((sum, point) => sum + point.y, 0) / plan.events.length;
  drawEnvelope(envelope, sound.channels);
  plan.markers = plan.voices
    ? plan.voices.filter(voice => voice.instrument === plan.lead).map(voice => {
      const event = readingAt(plan, voice.time / plan.duration);
      return { x: event.x, y: event.y, time: voice.time };
    })
    : plan.events.filter((point, i, events) => i > 0 && (plan.snapped
      ? events[i - 1].frequency !== point.frequency
      : point.slope * events[i - 1].slope <= 0 && point.curvature > .08));
  showPosition(fraction);
  if (pendingPlay) play();
  pendingPlay = false;
}

async function openPhoto(source) {
  const ticket = ++importId;
  selectionId++;
  pendingPlay = false;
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
    await prepare();
  } catch (error) {
    if (ticket !== importId) return;
    feedback.hidden = false;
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
profile.onchange = () => {
  if (profile.value === 'raw') tuning.value = 'continuous';
  else if (tuning.value === 'continuous') tuning.value = 'minor';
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
  const fixed = view.value === 'scroll' && !motion.matches;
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
