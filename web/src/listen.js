import { wireShare } from './share.js';
import { getMoment, putMoment, deleteMoment } from './storage.js';
import { wireDial } from './controls.js';
import { renderOutput, createPlayer, playbackBuffer, remapPosition } from './audio.js';
import { imageBlob, visual, analyze, decode, FULL_REGION } from './pictures.js';
import { extract } from './engine.js';
import { measure, readingAt, duration as dustBars, grooves } from './scan.js';
import { profiles, arrangeProfile, renderProfile } from './profiles.js';
import { createFilm, measureOutput, opticalProfile } from './film.js';
import { plot, drawEnvelope } from './scan-view.js';

const get = id => document.getElementById(id);
const canvas = get('scan');
const transport = get('transport');
const seek = get('seek');
const profile = get('profile');
const selectedProfile = () => profile.querySelector('input:checked').value;
const heard = get('heard-region');
const tuning = get('tuning');
const beat = get('beat');
const view = get('view');
const feedback = get('feedback');
const photoSeek = get('scan-seek');
const loop = get('repeat');
const controls = document.querySelector('.listen-controls');
const envelope = get('sound-envelope');
const clock = seconds => '00:' + String(Math.floor(seconds)).padStart(2, '0');
let picture, points, plan, sound, playing = false, fraction = 0, importId = 0;
let imageBox, scrubbing, resume, composition;
let selectionId = 0, pendingPlay = false;
const banks = new Map();
const film = createFilm(get('emulsion'), draw);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
motion.addEventListener('change', draw);
const pressed = button => button.getAttribute('aria-pressed') === 'true';

const heading = document.querySelector('.listen-heading');
let frame;
function measureFrame() {
  const origin = canvas.getBoundingClientRect().top;
  frame = { panelTop: controls.getBoundingClientRect().top - origin,
    headingBottom: heading.getBoundingClientRect().bottom - origin };
  draw();
}

function draw() {
  if (!picture?.raster || !frame) return;
  imageBox = plot(canvas, film, picture.raster, sound, fraction, view.value === 'scroll', frame, motion.matches);
}

function showPosition(position) {
  fraction = position;
  seek.value = fraction;
  photoSeek.value = fraction;
  const seconds = sound?.playback?.duration ?? 0;
  const total = clock(Math.round(seconds));
  const timecode = (fraction >= 1 ? total : clock(fraction * seconds)) + ' / ' + total;
  if (get('clock').value !== timecode) {
    get('clock').value = timecode;
    seek.setAttribute('aria-valuetext', timecode);
  }
  seek.style.setProperty('--played', (100 * fraction) + '%');
  heard.setAttribute('width', 640 * fraction);
  draw();
}

const player = createPlayer((position, state) => {
  playing = state === 'playing' || state === 'loading';
  const action = playing ? 'Pause' : 'Play';
  if (transport.getAttribute('aria-label') !== action) {
    transport.setAttribute('aria-label', action);
    transport.classList.toggle('running', playing);
    get('transport-icon').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4L20 12 7 20Z');
  }
  if (state === 'error' || state === 'interrupted') {
    feedback.hidden = false;
    feedback.textContent = 'Playback stopped. Press Play to try again.';
  }
  loop.classList.toggle('at-end', state === 'ended');
  loop.title = state === 'ended' ? 'Replay in a loop' : 'Loop';
  showPosition(position);
});
const patterns = Object.keys(grooves);
let groove = 'punch';
let savedMoment, saving = false;
const saveStatus = get('save-status');
const dial = get('character');
const dialMode = id => id === 'dust' ? 'Groove' : id === 'pulse' ? 'Phase' : 'Space';
const configureDial = wireDial(player, Object.values(grooves), value => {
  groove = patterns[value];
  if (!pressed(beat)) beat.setAttribute('aria-pressed', 'true');
  void prepare();
}, syncActions);

function play() {
  if (!sound?.playback) return;
  feedback.hidden = true;
  void player.play(sound.playback.channels, pressed(loop), fraction >= 1 ? 0 : fraction);
}

function preparePlayback() {
  const id = selectedProfile();
  // Respect the last bar even when a room return continues beyond it.
  const boundary = id === 'dust' && sound.hits.length ? dustBars :
    id === 'pulse' ? plan.timeline.at(-1).time : undefined;
  sound.playback = playbackBuffer(sound.channels, pressed(loop), boundary);
  sound.energy = measureOutput(sound.playback.channels);
  drawEnvelope(envelope, sound.playback.channels);
}

async function prepare() {
  const id = selectedProfile();
  const preset = profiles[id];
  const selection = ++selectionId;
  beat.hidden = id !== 'dust';
  configureDial(dialMode(id));
  if (!points?.length) return;
  const previous = sound?.playback.duration;
  const liveBeat = playing && composition?.id === 'dust' && id === 'dust' && composition.tuning === tuning.value;
  pendingPlay ||= playing;
  if (!liveBeat) player.pause(fraction);
  transport.disabled = seek.disabled = photoSeek.disabled = true;
  syncActions();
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
    sound = renderProfile(composition, id, pressed(beat), groove);
    sound.visual = opticalProfile(id, preset.visual);
    plan = sound.plan;
  } catch (error) {
    if (selection !== selectionId) return;
    banks.delete(id);
    pendingPlay = false;
    if (preset.load) {
      profile.querySelector('input[value=pulse]').checked = true;
      await prepare();
      if (selectionId !== selection + 1) return;
      feedback.textContent = preset.label + ' could not load. Pulse is available.';
    } else {
      feedback.textContent = error.message;
    }
    feedback.hidden = false;
    return;
  }
  transport.disabled = seek.disabled = photoSeek.disabled = false;
  feedback.hidden = true;
  const bpm = preset.bpm && (id !== 'dust' || pressed(beat)) ? preset.bpm + ' BPM' : '';
  get('photo-title').textContent = preset.label;
  get('photo-spec').textContent = [bpm, tuning.selectedOptions[0].text].filter(Boolean).join(' / ');
  document.body.dataset.profile = id;
  plan.highest = Math.min(...plan.events.map(point => point.y));
  plan.center = plan.events.reduce((sum, point) => sum + point.y, 0) / plan.events.length;
  if (plan.voices) {
    const notes = plan.voices.map(voice => voice.note);
    plan.range = { low: Math.min(...notes), high: Math.max(...notes) };
  }
  preparePlayback();
  if (liveBeat) fraction = remapPosition(player.position(), previous, sound.playback.duration);
  plan.markers = plan.voices
    ? plan.voices.filter(voice => voice.instrument === plan.lead).map(voice => {
      const event = readingAt(plan, voice.time / plan.duration);
      return { x: event.x, y: event.y, time: voice.time };
    })
    : plan.events.filter((point, i, events) => i > 0 && (plan.snapped
      ? events[i - 1].frequency !== point.frequency
      : point.slope * events[i - 1].slope <= 0 && point.curvature > .08));
  syncActions();
  showPosition(fraction);
  if (pendingPlay) play();
  pendingPlay = false;
}

async function openPhoto(source, record = null) {
  const ticket = ++importId;
  savedMoment = record;
  selectionId++;
  pendingPlay = false;
  plan = sound = points = composition = undefined;
  if (record) {
    const settings = record.listen;
    profile.querySelector('input[value="' + settings.id + '"]').checked = true;
    tuning.value = settings.tuning;
    view.value = settings.view;
    groove = settings.groove;
    beat.setAttribute('aria-pressed', String(settings.beat));
    loop.setAttribute('aria-pressed', String(settings.loop));
    configureDial(dialMode(settings.id), settings.dial);
  }
  syncActions();
  envelope.replaceChildren();
  player.stop();
  scrubbing = resume = false;
  seek.disabled = transport.disabled = photoSeek.disabled = true;
  feedback.hidden = false;
  feedback.textContent = 'Analyzing photo…';
  get('photo-title').textContent = '';
  get('photo-spec').textContent = '';
  get('image-size').textContent = '';
  try {
    if (source instanceof Blob && source.size > 30 * 1024 * 1024) throw new Error('Choose a photo under 30 MB.');
    const reference = !(source instanceof Blob);
    const [file, stored] = reference ? await Promise.all([
      fetch(source).then(response => response.blob()),
      fetch('./assets/reference-warm-contour.json').then(response => response.json())
    ]) : [source, null];
    const next = await decode(file);
    if (ticket !== importId) { URL.revokeObjectURL(next.url); return; }
    if (picture) URL.revokeObjectURL(picture.url);
    picture = next;
    picture.originalImage = file;
    picture.title = record?.title ?? (file.name?.replace(/\.[^.]+$/, '').slice(0, 80).trim() || 'SoundScape');
    const { photo } = picture;
    get('image-size').textContent = 'Optical input / ' + photo.naturalWidth + ' × ' + photo.naturalHeight;
    const raster = document.createElement('canvas');
    const scale = Math.min(1, 2400 / Math.max(photo.naturalWidth, photo.naturalHeight));
    raster.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    raster.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    raster.getContext('2d').drawImage(photo, 0, 0, raster.width, raster.height);
    picture.raster = raster;
    draw();
    points = analyze(photo, FULL_REGION, image => {
      picture.geometry = record?.geometry ?? stored ?? extract(image);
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
  if (file) {
    history.replaceState(null, '', location.pathname + location.search);
    void openPhoto(file);
  }
};
profile.onchange = prepare;
tuning.onchange = prepare;
loop.onclick = () => {
  const enabled = !pressed(loop);
  loop.setAttribute('aria-pressed', String(enabled));
  if (!sound?.playback) return;
  if (playing) fraction = player.position();
  const before = sound.playback.duration;
  const restart = playing || (enabled && fraction >= 1);
  preparePlayback();
  fraction = remapPosition(fraction, before, sound.playback.duration);
  syncActions();
  if (restart) play();
  else player.pause(fraction);
};
beat.onclick = () => {
  beat.setAttribute('aria-pressed', String(!pressed(beat)));
  prepare();
};
view.onchange = () => { draw(); syncActions(); };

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
    seekTo(time / sound.playback.duration);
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
const layout = new ResizeObserver(measureFrame);
for (const part of [canvas, controls, heading]) layout.observe(part);
measureFrame();

function settings() {
  const id = selectedProfile();
  const pattern = id === 'dust' && pressed(beat) ? grooves[groove].label : '';
  return {
    id, label: [profiles[id].label, pattern, tuning.selectedOptions[0].text].filter(Boolean).join(' · '),
    tuning: tuning.value, groove, beat: pressed(beat), dial: dial.valueAsNumber,
    loop: pressed(loop), view: view.value
  };
}

function syncActions() {
  const available = !!sound?.playback && !transport.disabled;
  const active = available && settings();
  const saved = active && savedMoment && Object.keys(active).every(key =>
    key === 'label' || savedMoment.listen[key] === active[key]);
  const label = saved ? 'Saved' : savedMoment ? 'Save remix' : 'Save';
  get('save').disabled = saving || !available;
  get('share').disabled = !available;
  get('save').dataset.saved = String(Boolean(saved));
  get('save').dataset.remix = String(!saved && !!savedMoment);
  get('save-label').textContent = saving ? 'Saving…' : label;
  get('save').title = saved ? 'Saved · Manage moment' : label;
  get('save').setAttribute('aria-label', get('save').title);
  saveStatus.textContent = '';
}

get('save').onclick = async () => {
  if (saving || !sound?.playback) return;
  if (get('save').dataset.saved === 'true') {
    get('title').value = savedMoment.title;
    get('rename-form').hidden = get('delete').hidden = false;
    get('manage-dialog').showModal();
    return;
  }
  const listen = settings();
  const opened = picture;
  const record = {
    id: crypto.randomUUID(), createdAt: Date.now(), title: picture.title,
    originalImage: picture.originalImage, geometry: picture.geometry, region: FULL_REGION,
    duration: sound.playback.duration, listen,
    ...(savedMoment && { remixOf: savedMoment.remixOf ?? savedMoment.id })
  };
  saving = true;
  syncActions();
  let notice;
  try {
    record.thumbnail = await imageBlob(visual(opened.photo, record.geometry, FULL_REGION, 384), 'image/webp');
    await putMoment(record);
    if (picture !== opened) return;
    savedMoment = record;
    history.replaceState(null, '', '#moment/' + record.id);
    notice = 'Saved to Collection';
  } catch {
    notice = 'Could not save in this browser. Try exporting the file.';
  } finally {
    saving = false;
    syncActions();
    if (picture === opened) saveStatus.textContent = notice;
  }
};

const manage = get('manage-dialog');
get('rename-form').onsubmit = async event => {
  event.preventDefault();
  const title = get('title').value.trim();
  if (!title) return;
  const renamed = { ...savedMoment, title };
  const button = event.target.querySelector('button');
  button.disabled = get('delete').disabled = true;
  try {
    await putMoment(renamed);
    if (savedMoment?.id !== renamed.id) return;
    savedMoment = renamed;
    picture.title = title;
    manage.close();
    saveStatus.textContent = 'Moment renamed';
  } catch {
    manage.close();
    saveStatus.textContent = 'Rename failed. Try again.';
  } finally {
    button.disabled = get('delete').disabled = false;
  }
};
const deletion = get('delete-dialog');
get('delete').onclick = () => {
  deletion.returnValue = '';
  deletion.showModal();
};
deletion.onclose = async () => {
  if (deletion.returnValue !== 'delete' || !savedMoment) return;
  const id = savedMoment.id;
  manage.close();
  try {
    await deleteMoment(id);
    if (savedMoment?.id === id) location.replace('./#collection');
  } catch {
    saveStatus.textContent = 'Could not delete this moment.';
  }
};

let videoFilm;
function videoFrames() {
  const frame = document.createElement('canvas');
  const ratio = Math.max(9 / 16, Math.min(16 / 9, picture.raster.width / picture.raster.height));
  frame.width = 2 * Math.round(480 * Math.min(1, ratio));
  frame.height = 2 * Math.round(480 / Math.max(1, ratio));
  const bounds = { output: true, panelTop: frame.height, headingBottom: 0 };
  videoFilm ??= createFilm(document.createElement('canvas'), () => {});
  return { frame, draw: position => plot(frame, videoFilm, picture.raster, sound, position,
    view.value === 'scroll', bounds, motion.matches) };
}

wireShare({
  player,
  title: () => picture.title + ' · ' + profiles[selectedProfile()].label,
  audio: signal => {
    const id = selectedProfile();
    return renderOutput(sound.playback.channels, id === 'dust' ? null : dialMode(id), dial.valueAsNumber / 100, signal);
  },
  photo: limit => visual(picture.photo, picture.geometry, FULL_REGION, limit),
  video: videoFrames
});

async function loadMoment() {
  const id = location.hash.match(/^#moment\/([a-z0-9-]+)$/i)?.[1];
  if (!id) return openPhoto('./assets/reference-warm.png');
  try {
    const ticket = importId;
    const record = await getMoment(id);
    if (ticket !== importId) return;
    if (!record?.listen || !profile.querySelector('input[value=' + CSS.escape(record.listen.id) + ']')) throw new Error();
    await openPhoto(record.originalImage, record);
  } catch {
    feedback.hidden = false;
    feedback.textContent = 'This moment is unavailable in this browser. Import a photo to begin.';
  }
}

window.addEventListener('pagehide', () => {
  if (get('share-dialog').open) get('share-dialog').close();
});
get('save').disabled = get('share').disabled = true;
void loadMoment();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
