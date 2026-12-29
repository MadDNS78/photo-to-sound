import { loadInstruments } from './instruments.js';
import { ENGINE_VERSION, SUPPORTED_ENGINE_VERSIONS, SAMPLE_RATE, contourTimeline, durationFor, positionAt, render, wav } from './engine.js';
import { createPlayer } from './audio.js';
import { CAPTURE_MUSIC, MOOD_PRESETS, ROOTS, SCALES, hasPitch, musicSettings, sameMusic, scaleNotes } from './music.js';
import { FULL_REGION, analyze, decode, drawTrace, drawTracePlayback, imageBlob, projectPoint, visual } from './pictures.js';
import { deleteMoment, getMoment, listMoments, putMoment } from './storage.js';
import { recordVideo, videoType } from './video.js';

const referenceMoment = {
  id: 'reference-warm',
  title: 'Referenz · Warm',
  mood: 'Warmth',
  mapping: 'frequency',
  region: FULL_REGION,
  engineVersion: 16,
  music: { enabled: true, root: 9, scale: 'lydian', low: 2, high: 5 },
  thumbnailUrl: './assets/reference-warm-thumb.webp'
};
referenceMoment.duration = durationFor(referenceMoment.mood, referenceMoment.mapping, referenceMoment.engineVersion);

const composedWarmMoment = {
  ...referenceMoment,
  id: 'reference-warm-composed',
  title: 'Warm · A Minor',
  engineVersion: 17,
  music: CAPTURE_MUSIC
};
const publicMoments = new Map([
  [referenceMoment.id, referenceMoment],
  [composedWarmMoment.id, composedWarmMoment]
]);

async function loadReferenceMoment(moment) {
  const [photo, contour] = await Promise.all([
    fetch('./assets/reference-warm.png'),
    fetch('./assets/reference-warm-contour.json')
  ]);
  if (!photo.ok || !contour.ok) throw new Error('The reference could not load. Try again when online.');
  const [originalImage, geometry] = await Promise.all([photo.blob(), contour.json()]);
  return { ...moment, originalImage, geometry };
}

let instrumentBank;
const instrumentBankReady = loadInstruments().then(bank => { instrumentBank = bank; }).catch(() => {});

const get = id => document.getElementById(id);
const onboardingDialog = get('onboarding-dialog');
const shareDialog = get('share-dialog');
const deleteDialog = get('delete-dialog');
const photoElement = get('photo');
const canvas = get('trace');
const playbackCanvas = get('trace-playback');
const playbackContext = playbackCanvas.getContext('2d');
const stage = document.querySelector('.moment-stage');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const regionForm = get('region-form');
const progress = get('progress');
const loop = get('loop');
const interpretation = get('interpretation');
const musicPanel = get('musical-interpretation');
const musicInputs = ['enabled', 'root', 'scale', 'low', 'high'].map(field => get('music-' + field));
const regionFields = [...regionForm.querySelectorAll('input')];
let current, draft, picture, pcm;
let analysisTicket = 0, routeTicket = 0;
let collectionUrls = [];
let audioState = 'idle';
let exportFile, exportTicket = 0, recording;
let saving = false;
let resumeAfterSeek;
let timeline = [], projected = [], playedTime = 0, lastPosition = null, markerRadius = 4;

function message(text = '') {
  get('notice').textContent = text;
  get('notice').hidden = !text;
}

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function isSaved(moment) {
  return Boolean(moment.record && moment.record.mood === moment.mood && sameMusic(moment.music, moment.record.music));
}

function activeMood(mood) {
  return Object.hasOwn(MOOD_PRESETS, mood) ? mood : 'Drift';
}

function renderVersion(moment) {
  const legacyMood = moment.record?.mood === moment.mood && !Object.hasOwn(MOOD_PRESETS, moment.mood);
  return isSaved(moment) || legacyMood ? moment.record.engineVersion : ENGINE_VERSION;
}

function syncMusicControls() {
  const { enabled, root, scale, low, high } = current.music;
  const supported = hasPitch(current.mapping);
  const [toggle, rootField, scaleField, lowField, highField] = musicInputs;
  toggle.checked = enabled && supported;
  toggle.disabled = !supported || get('mood').disabled;
  get('music-note').hidden = supported;
  get('music-settings').hidden = !toggle.checked;
  rootField.value = root;
  scaleField.value = scale;
  lowField.value = low;
  highField.value = high;
  get('music-notes').textContent = scaleNotes(current.music).map(note => {
    const names = ROOTS[note].split(' / ');
    return names[root === 5 || [1, 3, 8, 10].includes(root) ? names.length - 1 : 0];
  }).join(' · ');
}

const player = createPlayer((fraction, state) => {
  audioState = state;
  const duration = current ? durationFor(current.mood, current.mapping, renderVersion(current)) : 0;
  playedTime = fraction * duration;
  progress.value = fraction;
  progress.style.setProperty('--played', (fraction * 100) + '%');
  progress.setAttribute('aria-valuetext', clock(playedTime) + ' of ' + clock(duration));
  get('elapsed').textContent = clock(playedTime);
  get('total').textContent = clock(duration);
  const playing = ['playing', 'loading'].includes(state);
  const playLabel = playing ? 'Pause' : 'Play';
  get('play').setAttribute('aria-label', playLabel);
  get('play').title = playLabel;
  get('play').dataset.playing = String(playing);
  const notice = state === 'error' ? 'Audio could not start. Press Play to try again.'
    : state === 'interrupted' ? 'Playback was interrupted. Press Play to resume from the beginning.' : '';
  if (get('audio-status').textContent !== notice) get('audio-status').textContent = notice;
  get('audio-status').hidden = !notice;
  drawPlayback();
});

function syncControls() {
  const hasAudio = Boolean(pcm);
  get('play').disabled = loop.disabled = progress.disabled = !hasAudio;
  get('mood').disabled = !current.geometry.samples?.some(value => value !== 0);
  const saved = isSaved(current);
  get('save').disabled = saving || !hasAudio || saved;
  const saveLabel = saved ? 'Saved' : current.record ? 'Save remix' : 'Save';
  const editable = saved && !publicMoments.has(current.record.id);
  get('rename-form').hidden = get('delete').hidden = !editable;
  syncMusicControls();
  get('save').setAttribute('aria-label', saveLabel);
  get('save-label').textContent = saveLabel;
  get('save').title = saveLabel;
  get('save').dataset.saved = String(saved);
  get('share').disabled = !hasAudio;
}

function prepareSound() {
  resumeAfterSeek = undefined;
  player.stop();
  const suggestion = activeMood(current.geometry.suggested);
  get('suggested').textContent = 'Suggested · ' + MOOD_PRESETS[suggestion];
  get('suggested').hidden = current.mood === suggestion;
  const samples = current.geometry.samples;
  const version = renderVersion(current);
  const hasContour = samples?.some(value => value !== 0);
  const unavailable = version >= 3 && current.mapping === 'frequency' && current.mood !== 'Pure' && !instrumentBank;
  pcm = !unavailable && hasContour
    ? render(samples, current.mood, current.mapping, SAMPLE_RATE, version, instrumentBank, current.music)
    : null;
  timeline = pcm ? contourTimeline(samples, current.mood, current.mapping, version) : [];
  drawInstrumentWave(pcm);
  syncControls();
  if (unavailable && hasContour) {
    const status = get('audio-status');
    status.textContent = 'Instrument recordings could not load. Reload the page to try again.';
    status.hidden = false;
  }
}

const wavePercentiles = [.45, .60, .74, .86, .94, 1];
let waveEnvelope = [];

function drawInstrumentWave(signal) {
  const wave = get('audio-wave');
  const profile = get('rendered-amplitude');
  profile.replaceChildren();
  wave.toggleAttribute('hidden', !signal);
  waveEnvelope = [];
  if (signal) {
    const bins = Array.from({ length: 121 }, (_, bin) => {
      const start = Math.floor(bin * signal.length / 121);
      const end = Math.floor((bin + 1) * signal.length / 121);
      const values = [];
      for (let i = start; i < end; i += 13) values.push(Math.abs(signal[i]));
      return values.sort((a, b) => a - b);
    });
    const peak = Math.max(.05, ...bins.map(bin => bin.at(-1)));
    waveEnvelope = wavePercentiles.map(percentile =>
      bins.map(bin => bin[Math.floor((bin.length - 1) * percentile)] / peak));
    drawWavePaths(profile, bins.map((_, i) => [i * 640 / 120, 64]), bins.map((_, i) => i), 58);
  }
  drawPhotoWave();
}

function drawWavePaths(profile, center, bins, height) {
  for (const [layer, envelope] of waveEnvelope.entries()) {
    for (const direction of [-1, 1]) {
      const points = center.map(([x, y], i) => [x, y + direction * height * envelope[bins[i]]]);
      let trace = 'M ' + points[0].join(' ');
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i];
        const [px, py] = points[i - 1];
        trace += ' Q ' + px + ' ' + py + ' ' + (px + x) / 2 + ' ' + (py + y) / 2;
      }
      trace += ' L ' + points.at(-1).join(' ');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', trace);
      path.setAttribute('opacity', String(.12 + wavePercentiles[layer] ** 3 * .55));
      profile.append(path);
    }
  }
}

function drawPhotoWave() {
  const wave = get('photo-wave');
  const profile = get('contour-amplitude');
  profile.replaceChildren();
  const visible = waveEnvelope.length && timeline.length && projected.length >= 2 && current;
  wave.toggleAttribute('hidden', !visible);
  if (!visible) return;

  const scanDuration = durationFor(current.mood, current.mapping, renderVersion(current));
  const lastBin = waveEnvelope[0].length - 1;
  let right = 1;
  const bins = projected.map((_, i) => {
    const position = i / (projected.length - 1);
    while (right < timeline.length - 1 && timeline[right].position < position) right++;
    const start = timeline[right - 1], end = timeline[right];
    const time = start.time + (end.time - start.time) * (position - start.position) / (end.position - start.position);
    return Math.max(0, Math.min(lastBin, Math.round(lastBin * time / scanDuration)));
  });
  wave.setAttribute('viewBox', '0 0 ' + canvas.width + ' ' + canvas.height);
  get('played-wave-window').setAttribute('height', canvas.height);
  drawWavePaths(profile, projected, bins, Math.min(canvas.width * .032, canvas.height * .09));
}

function drawContourProfile(visible) {
  const profile = get('contour-wave');
  profile.replaceChildren();
  const points = current.geometry.segment;
  profile.toggleAttribute('hidden', !visible || points.length < 2);
  if (profile.hidden) return;
  const ys = points.map(point => point[1]);
  const low = Math.min(...ys), high = Math.max(...ys);
  const range = Math.max(.015, high - low);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', points.map((point, i) => (i ? 'L' : 'M') + (640 * i / (points.length - 1)) + ' ' +
    (15 + 98 * (point[1] - low) / range)).join(' '));
  profile.append(path);
}

function regionValues() {
  return regionFields.map(field => Number(field.value) / 100);
}

function drawOverlay() {
  if (!current || !picture || !photoElement.clientWidth) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2000 / photoElement.clientWidth);
  canvas.width = Math.round(photoElement.clientWidth * ratio);
  canvas.height = Math.round(photoElement.clientHeight * ratio);
  playbackCanvas.width = canvas.width;
  playbackCanvas.height = canvas.height;
  const ctx = canvas.getContext('2d');
  const scale = Math.min(canvas.width / picture.photo.naturalWidth, canvas.height / picture.photo.naturalHeight);
  const w = picture.photo.naturalWidth * scale, h = picture.photo.naturalHeight * scale;
  stage.style.setProperty('--photo-visible-height', h / ratio + 'px');
  const preview = regionForm.hidden ? null : regionValues();
  const geometry = get('overlay').checked ? current.geometry : { points: [], segment: [] };
  const box = [(canvas.width - w) / 2, canvas.height - h, w, h];
  canvas.setAttribute('aria-hidden', String(!get('overlay').checked && !preview));
  canvas.setAttribute('aria-label', preview ? 'Analysis region over the source photo' : 'Extracted contour over the source photo');
  drawTrace(ctx, box, geometry, current.region, preview);
  drawContourProfile(get('overlay').checked);
  projected = geometry.segment.map(point => projectPoint(point, box, current.region));
  drawPhotoWave();
  markerRadius = Math.max(3, 4.5 * ratio);
  lastPosition = null;
  drawPlayback();
}

function drawPlayback() {
  const active = (audioState === 'playing' || audioState === 'paused') && projected.length && timeline.length && !reducedMotion.matches;
  const position = active ? positionAt(timeline, playedTime) : null;
  if (position === lastPosition) return;
  playbackContext.clearRect(0, 0, playbackCanvas.width, playbackCanvas.height);
  const clip = get('played-wave-window');
  clip.setAttribute('width', 0);
  if (position !== null) {
    drawTracePlayback(playbackContext, projected, position, markerRadius);
    const index = position * (projected.length - 1);
    const from = Math.floor(index);
    const [head] = projected[from];
    const [next] = projected[from + 1] ?? projected[from];
    const [trail] = projected[Math.max(0, from - Math.ceil(projected.length * .095))];
    clip.setAttribute('x', trail);
    clip.setAttribute('width', head + (index - from) * (next - head) - trail);
  }
  lastPosition = position;
}

photoElement.addEventListener('load', drawOverlay);
new ResizeObserver(drawOverlay).observe(photoElement);
reducedMotion.addEventListener('change', drawPlayback);

function updateConfidence() {
  const { geometry } = current;
  const text = !geometry.samples ? 'No continuous contour found. Adjust the region to isolate a visible edge.'
    : !geometry.samples.some(value => value !== 0) ? 'The extracted contour is nearly flat. Try a region with more variation.'
      : geometry.confidence < 0.65 ? 'The contour has gaps. Playback uses the highlighted segment. Adjust the region to isolate a clearer edge.' : '';
  get('confidence').textContent = text;
  get('confidence').hidden = !text;
}

function syncMoodSelector() {
  const selector = get('mood');
  selector.querySelector('[data-original-mood]')?.remove();
  if (current.record && !Object.hasOwn(MOOD_PRESETS, current.record.mood)) {
    const original = new Option(current.record.mood, current.record.mood);
    original.dataset.originalMood = '';
    selector.add(original);
  }
  selector.value = current.mood;
}

function displayCurrent() {
  get('moment-name').textContent = current.title;
  get('title').value = current.title;
  syncMoodSelector();
  regionForm.hidden = true;
  get('correct').setAttribute('aria-expanded', 'false');
  prepareSound();
  updateConfidence();
  drawOverlay();
}

function releasePhoto() {
  if (picture) URL.revokeObjectURL(picture.url);
  picture = null;
  stage.style.removeProperty('--moment-photo');
  stage.style.removeProperty('--photo-ratio');
  stage.style.removeProperty('--photo-visible-height');
  photoElement.removeAttribute('src');
}

async function showMoment(moment, ticket) {
  const [decoded] = await Promise.all([decode(moment.originalImage), instrumentBankReady]);
  if (ticket !== routeTicket) { URL.revokeObjectURL(decoded.url); return; }
  releasePhoto();
  picture = decoded;
  current = moment;
  current.music = musicSettings(current.music);
  if (!hasPitch(current.mapping)) current.music.enabled = false;
  get('moment').hidden = false;
  stage.style.setProperty('--moment-photo', 'url("' + decoded.url + '")');
  stage.style.setProperty('--photo-ratio', picture.photo.naturalWidth + ' / ' + picture.photo.naturalHeight);
  photoElement.src = picture.url;
  get('overlay').checked = true;
  loop.setAttribute('aria-pressed', 'false');
  interpretation.open = false;
  musicPanel.open = true;
  displayCurrent();
  get('moment-title').focus();
}

function appendMomentCard(record) {
  const item = document.createElement('li');
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'collection-card';
  open.onclick = () => { location.hash = 'moment/' + record.id; };
  const thumbnail = new Image();
  thumbnail.alt = '';
  thumbnail.loading = 'lazy';
  if (record.thumbnailUrl) {
    thumbnail.src = record.thumbnailUrl;
  } else {
    thumbnail.src = URL.createObjectURL(record.thumbnail);
    collectionUrls.push(thumbnail.src);
  }
  const title = document.createElement('strong');
  title.textContent = record.title;
  const metadata = document.createElement('span');
  const { enabled, root, scale, low, high } = musicSettings(record.music);
  const octave = low === high ? String(low) : low + '–' + high;
  const musical = enabled ? ' · ' + ROOTS[root] + ' ' + SCALES[scale].label.split(' / ')[0] + ' · ' + octave : '';
  metadata.textContent = (MOOD_PRESETS[record.mood] ?? record.mood) + musical + ' · ' + clock(record.duration);
  open.append(thumbnail, title, metadata);
  item.append(open);
  get('moments').append(item);
}

async function showCollection(ticket) {
  get('collection').hidden = false;
  get('collection-title').focus();
  appendMomentCard(referenceMoment);
  const records = (await listMoments()).sort((a, b) => b.createdAt - a.createdAt);
  if (ticket !== routeTicket) return;
  get('empty').hidden = records.length > 0;
  records.forEach(appendMomentCard);
}

async function route() {
  const ticket = ++routeTicket;
  ++analysisTicket;
  resumeAfterSeek = undefined;
  player.stop();
  if (onboardingDialog.open) onboardingDialog.close();
  if (shareDialog.open) shareDialog.close();
  if (deleteDialog.open) deleteDialog.close();
  releasePhoto();
  current = null;
  pcm = null;
  for (const url of collectionUrls) URL.revokeObjectURL(url);
  collectionUrls = [];
  get('moments').replaceChildren();
  get('empty').hidden = true;
  for (const name of ['capture', 'moment', 'collection']) get(name).hidden = true;
  message();
  const hash = location.hash.slice(1);
  const inCollection = hash === 'collection' || hash.startsWith('moment/');
  get('nav-capture').toggleAttribute('aria-current', !inCollection);
  get('nav-collection').toggleAttribute('aria-current', inCollection);
  get(inCollection ? 'nav-collection' : 'nav-capture').setAttribute('aria-current', 'page');
  try {
    if (hash === 'collection') await showCollection(ticket);
    else if (hash === 'draft' && draft) await showMoment(draft, ticket);
    else if (hash.startsWith('moment/')) {
      const id = hash.slice(7);
      const published = publicMoments.get(id);
      const record = await (published ? loadReferenceMoment(published) : getMoment(id));
      if (ticket !== routeTicket) return;
      if (!record) throw new Error('This moment is no longer in your collection.');
      if (!SUPPORTED_ENGINE_VERSIONS.includes(record.engineVersion)) throw new Error('This moment was saved with a different audio engine version.');
      await showMoment({ ...record, record }, ticket);
    } else {
      get('capture').hidden = false;
      if (hash) get('capture-title').focus();
    }
  } catch (error) {
    if (ticket !== routeTicket) return;
    if (hash === 'collection') message('The collection could not be opened in this browser.');
    else {
      get('capture').hidden = false;
      get('capture-title').focus();
      message(error.message || 'The moment could not be opened.');
    }
  }
}

async function importPhoto(file) {
  const ticket = ++analysisTicket;
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) { message('Choose a photo under 30 MB.'); return; }
  message('Analyzing photo…');
  player.stop();
  let decoded;
  try {
    decoded = await decode(file);
    if (ticket !== analysisTicket) return;
    const geometry = analyze(decoded.photo, FULL_REGION);
    draft = {
      title: file.name.replace(/\.[^.]+$/, '').slice(0, 80).trim() || 'Untitled moment',
      originalImage: file, geometry, region: FULL_REGION, mapping: 'frequency', mood: geometry.suggested,
      music: musicSettings(CAPTURE_MUSIC)
    };
    if (location.hash === '#draft') await route();
    else location.hash = 'draft';
  } catch (error) {
    if (ticket === analysisTicket) message(error.message || 'The photo could not be analyzed. Try another image.');
  } finally {
    if (decoded) URL.revokeObjectURL(decoded.url);
  }
}

for (const button of document.querySelectorAll('[data-pick]')) {
  button.onclick = () => {
    if (button.dataset.pick === 'camera') message('If the camera is unavailable, choose Import a photo.');
    get(button.dataset.pick).click();
  };
}
for (const input of [get('import'), get('camera')]) {
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (file) void importPhoto(file);
  };
}
get('overlay').onchange = drawOverlay;
interpretation.ontoggle = () => {
  if (interpretation.open || regionForm.hidden) return;
  regionForm.hidden = true;
  get('correct').setAttribute('aria-expanded', 'false');
  drawOverlay();
};
function setRegionFields(region) {
  regionFields[0].max = regionFields[1].max = 90;
  regionFields[2].min = regionFields[3].min = 10;
  regionFields.forEach((field, i) => { field.value = Math.round(region[i] * 100); });
  updateRegionBounds();
}

get('correct').onclick = () => {
  regionForm.hidden = !regionForm.hidden;
  get('correct').setAttribute('aria-expanded', String(!regionForm.hidden));
  setRegionFields(current.region);
  drawOverlay();
  if (!regionForm.hidden) regionFields[0].focus();
};
get('correct').setAttribute('aria-controls', 'region-form');
get('cancel-region').onclick = () => {
  regionForm.hidden = true;
  get('correct').setAttribute('aria-expanded', 'false');
  drawOverlay();
  get('correct').focus();
};
get('reset-region').onclick = () => {
  setRegionFields(FULL_REGION);
  drawOverlay();
};
function updateRegionBounds() {
  regionFields[0].max = Number(regionFields[2].value) - 10;
  regionFields[1].max = Number(regionFields[3].value) - 10;
  regionFields[2].min = Number(regionFields[0].value) + 10;
  regionFields[3].min = Number(regionFields[1].value) + 10;
}
regionForm.oninput = () => {
  updateRegionBounds();
  drawOverlay();
};

regionForm.onsubmit = async event => {
  event.preventDefault();
  const region = regionValues();
  if (region[2] <= region[0] || region[3] <= region[1]) { message('Choose a valid analysis region.'); return; }
  const ticket = ++analysisTicket;
  const original = current;
  player.stop();
  message('Analyzing region…');
  await new Promise(resolve => setTimeout(resolve, 0));
  if (ticket !== analysisTicket || current !== original) return;
  try {
    const geometry = analyze(picture.photo, region);
    const mood = current.mood === current.geometry.suggested ? geometry.suggested : activeMood(current.mood);
    const revised = { ...current, geometry, region, mood, record: undefined };
    draft = revised;
    if (location.hash === '#draft') {
      current = draft;
      displayCurrent();
      message();
      get('correct').focus();
    } else location.hash = 'draft';
  } catch (error) {
    message(error.message || 'The region could not be analyzed.');
  }
};

const repeatOn = () => loop.getAttribute('aria-pressed') === 'true';
const isPlaying = () => audioState === 'playing' || audioState === 'loading';

get('play').onclick = () => {
  if (isPlaying()) player.pause(Number(progress.value));
  else if (pcm) {
    const position = Number(progress.value);
    void player.play(pcm, repeatOn(), position === 1 ? 0 : position);
  }
};
loop.onclick = () => {
  const enabled = !repeatOn();
  loop.setAttribute('aria-pressed', String(enabled));
  player.setLoop(enabled);
};
progress.oninput = () => {
  resumeAfterSeek ??= isPlaying();
  player.pause(Number(progress.value));
};
progress.onchange = () => {
  const position = Number(progress.value);
  const resume = resumeAfterSeek ?? isPlaying();
  resumeAfterSeek = undefined;
  if (resume && pcm && position < 1) void player.play(pcm, repeatOn(), position);
  else player.pause(position);
};
function refreshInterpretation() {
  const restart = isPlaying();
  prepareSound();
  if (restart && pcm) void player.play(pcm, repeatOn());
}

get('mood').onchange = () => {
  current.mood = get('mood').value;
  refreshInterpretation();
};

for (const input of musicInputs) {
  input.onchange = () => {
    const [toggle, rootField, scaleField, lowField, highField] = musicInputs;
    let low = Number(lowField.value);
    let high = Number(highField.value);
    if (input === lowField) high = Math.max(low, high);
    if (input === highField) low = Math.min(low, high);
    current.music = musicSettings({
      enabled: toggle.checked, root: Number(rootField.value), scale: scaleField.value, low, high
    });
    refreshInterpretation();
  };
}
window.addEventListener('pagehide', player.stop);
window.addEventListener('hashchange', route);

get('save').onclick = async () => {
  if (saving || !current || !pcm || isSaved(current)) return;
  const opened = current;
  const ticket = routeTicket;
  saving = true;
  syncControls();
  const { title, originalImage, geometry, region, mood, mapping, record: original } = opened;
  const music = musicSettings(opened.music);
  const duration = pcm.length / SAMPLE_RATE;
  const engineVersion = renderVersion(opened);
  try {
    const thumbnail = await imageBlob(visual(picture.photo, geometry, region, 384), 'image/webp');
    const record = {
      id: crypto.randomUUID(), createdAt: Date.now(), title, originalImage, geometry, region,
      mood, mapping, music, duration, engineVersion, thumbnail,
      ...(original ? { remixOf: original.remixOf ?? original.id } : {})
    };
    await putMoment(record);
    if (routeTicket !== ticket || current !== opened) return;
    if (current.mood === mood && sameMusic(current.music, music)) {
      current.record = record;
      syncMoodSelector();
      history.replaceState(null, '', '#moment/' + record.id);
    }
    message(original ? 'Remix saved to your collection.' : 'Saved to your collection.');
  } catch {
    if (routeTicket === ticket) message('This browser could not save the moment. You can still export it from Share.');
  } finally {
    saving = false;
    if (current) syncControls();
  }
};

get('rename-form').onsubmit = async event => {
  event.preventDefault();
  const opened = current;
  if (!opened?.record || publicMoments.has(opened.record.id)) return;
  const title = get('title').value.trim();
  if (!title) { message('Enter a title for this moment.'); return; }
  const record = { ...opened.record, title };
  const button = get('rename-form').querySelector('button');
  button.disabled = true;
  try {
    await putMoment(record);
    if (current === opened) {
      Object.assign(current, { title, record });
      get('moment-name').textContent = title;
      message('Moment renamed.');
    }
  } catch {
    if (current === opened) message('The moment could not be renamed.');
  } finally {
    button.disabled = false;
  }
};

get('delete').onclick = () => { deleteDialog.returnValue = ''; deleteDialog.showModal(); };
deleteDialog.onclose = async () => {
  const opened = current;
  if (deleteDialog.returnValue !== 'delete' || !opened?.record || publicMoments.has(opened.record.id)) return;
  try {
    await deleteMoment(opened.record.id);
    if (current === opened) {
      if (draft?.record?.id === opened.record.id) draft = null;
      location.hash = 'collection';
    }
  } catch {
    if (current === opened) message('The moment could not be deleted.');
  }
};

function setExportBusy(busy) {
  for (const id of ['export-audio', 'export-photo', 'export-video']) get(id).disabled = busy;
}

get('share').onclick = () => {
  player.stop();
  get('export-video').hidden = !videoType();
  get('share-note').textContent = videoType()
    ? 'Create a video with the photo, contour and sound, or export the audio or visual separately.'
    : 'Video export is unavailable in this browser. You can export the audio and visual separately.';
  get('export-ready').hidden = true;
  get('export-status').textContent = '';
  setExportBusy(false);
  shareDialog.showModal();
};

shareDialog.onclose = () => {
  ++exportTicket;
  recording?.abort();
  recording = null;
  exportFile = null;
};

async function prepareExport(kind) {
  const ticket = ++exportTicket;
  const title = current.title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'soundscape';
  get('export-ready').hidden = true;
  setExportBusy(true);
  get('export-status').textContent = kind === 'video' ? 'Recording the photo and sound…' : 'Preparing file…';
  try {
    let blob, extension;
    if (kind === 'audio') {
      blob = wav(pcm);
      extension = 'wav';
    } else if (kind === 'photo') {
      blob = await imageBlob(visual(picture.photo, current.geometry, current.region, 2048));
      extension = 'png';
    } else {
      const mime = videoType();
      recording = new AbortController();
      const frame = visual(picture.photo, current.geometry, current.region, 960);
      blob = await recordVideo(frame, pcm, mime, recording.signal);
      extension = mime.includes('mp4') ? 'mp4' : 'webm';
    }
    if (ticket !== exportTicket || !shareDialog.open) return;
    exportFile = new File([blob], title + '.' + extension, { type: blob.type });
    get('native-share').hidden = !navigator.canShare?.({ files: [exportFile] });
    get('export-ready').hidden = false;
    get('export-status').textContent = exportFile.name + ' is ready.';
  } catch {
    if (ticket === exportTicket) get('export-status').textContent = 'The file could not be created. Try another format.';
  } finally {
    if (ticket === exportTicket) {
      recording = null;
      setExportBusy(false);
    }
  }
}

get('export-audio').onclick = () => prepareExport('audio');
get('export-photo').onclick = () => prepareExport('photo');
get('export-video').onclick = () => prepareExport('video');
get('native-share').onclick = async () => {
  try {
    await navigator.share({ files: [exportFile], title: current.title });
  } catch (error) {
    if (error.name !== 'AbortError' && shareDialog.open) get('export-status').textContent = 'Sharing is unavailable. Use Download to keep the file.';
  }
};
get('download').onclick = () => {
  const url = URL.createObjectURL(exportFile);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = exportFile.name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

const onboardingKey = 'soundscape:onboarding-seen';
onboardingDialog.onclose = () => {
  try {
    localStorage.setItem(onboardingKey, '1');
  } catch {
    // Browsers with blocked storage can only dismiss this visit's guide.
  }
  if (onboardingDialog.returnValue === 'example') location.hash = 'moment/' + composedWarmMoment.id;
  else if (!get('capture').hidden) get('capture-title').focus();
};

void route().then(() => {
  if (location.hash && location.hash !== '#capture') return;
  try {
    if (localStorage.getItem(onboardingKey)) return;
  } catch {
    // Offer the guide even when storage is disabled.
  }
  onboardingDialog.showModal();
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') console.info('Offline cache unavailable.');
  });
}
