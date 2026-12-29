import * as listen from './listen.js';
import { wireDial } from './controls.js';
import { loadInstruments } from './instruments.js';
import { ENGINE_VERSION, SUPPORTED_ENGINE_VERSIONS, SAMPLE_RATE, contourTimeline, durationFor, positionAt, render } from './engine.js';
import { renderOutput, createPlayer, playbackBuffer, remapPosition } from './audio.js';
import { CAPTURE_MUSIC, MOOD_PRESETS, ROOTS, SCALES, hasPitch, musicSettings, sameMusic, scaleNotes } from './music.js';
import { FULL_REGION, analyze, decode, drawTrace, drawTracePlayback, imageBlob, projectPoint, visual } from './pictures.js';
import { deleteMoment, getMoment, listMoments, putMoment } from './storage.js';
import { wireShare } from './share.js';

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
let current, draft, picture, pcm, playback;
let analysisTicket = 0, routeTicket = 0;
let collectionUrls = [];
let audioState = 'idle';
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

function sameInterpretation(moment) {
  return Boolean(moment.record && moment.record.mood === moment.mood && sameMusic(moment.music, moment.record.music));
}

function isSaved(moment) {
  return sameInterpretation(moment) && (moment.space ?? 0) === (moment.record.space ?? 0);
}

function activeMood(mood) {
  return mood !== 'Raw' && Object.hasOwn(MOOD_PRESETS, mood) ? mood : 'Drift';
}

function renderVersion(moment) {
  const legacyMood = moment.record?.mood === moment.mood && !Object.hasOwn(MOOD_PRESETS, moment.mood);
  return sameInterpretation(moment) || legacyMood ? moment.record.engineVersion : ENGINE_VERSION;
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
  const duration = playback?.duration ?? 0;
  playedTime = fraction * duration;
  get('played-audio').setAttribute('width', 640 * fraction);
  loop.classList.toggle('at-end', state === 'ended');
  loop.title = state === 'ended' ? 'Replay in a loop' : 'Loop';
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
const configureSpace = wireDial(player, null, null, () => {
  if (!current) return;
  current.space = get('character').valueAsNumber;
  syncControls();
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
  playback = pcm && playbackBuffer(pcm, repeatOn());
  get('total').textContent = clock(playback?.duration ?? 0);
  drawInstrumentWave(playback?.channels[0]);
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

  const scanDuration = playback.duration;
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
  if (!get('listen').hidden) {
    listen.previewRegion(regionForm.hidden ? null : regionValues());
    return;
  }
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

function updateConfidence(geometry = current.geometry) {
  const text = !geometry.samples ? 'No continuous contour found. Adjust the region to isolate a visible edge.'
    : !geometry.samples.some(value => value !== 0) ? 'The extracted contour is nearly flat. Try a region with more variation.'
      : geometry.confidence < 0.65 ? 'The contour has gaps. Playback uses the highlighted segment. Adjust the region to isolate a clearer edge.' : '';
  get('confidence').textContent = text;
  get('confidence').hidden = !text;
}

function syncMoodSelector() {
  const selector = get('mood');
  selector.querySelector('[data-original-mood]')?.remove();
  if (current.record && (current.record.mood === 'Raw' || !Object.hasOwn(MOOD_PRESETS, current.record.mood))) {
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
  configureSpace('Space', moment.space ?? 0);
  if (!hasPitch(current.mapping)) current.music.enabled = false;
  get('moment').hidden = false;
  stage.style.setProperty('--moment-photo', 'url("' + decoded.url + '")');
  stage.style.setProperty('--photo-ratio', picture.photo.naturalWidth + ' / ' + picture.photo.naturalHeight);
  photoElement.src = picture.url;
  get('overlay').checked = true;
  loop.setAttribute('aria-pressed', 'false');
  interpretation.open = false;
  musicPanel.open = false;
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
  if (record.listen) {
    metadata.textContent = record.listen.label + ' · ' + clock(record.duration);
  } else {
    const { enabled, root, scale, low, high } = musicSettings(record.music);
    const octave = low === high ? String(low) : low + '–' + high;
    const musical = enabled ? ' · ' + ROOTS[root] + ' ' + SCALES[scale].label.split(' / ')[0] + ' · ' + octave : '';
    metadata.textContent = (MOOD_PRESETS[record.mood] ?? record.mood) + musical + ' · ' + clock(record.duration);
  }
  open.append(thumbnail, title, metadata);
  item.append(open);
  get('moments').append(item);
}

async function showCollection(ticket) {
  get('collection').hidden = false;
  get('collection-title').focus({ preventScroll: true });
  for (const reference of publicMoments.values()) appendMomentCard(reference);
  const records = (await listMoments()).sort((a, b) => b.createdAt - a.createdAt);
  if (ticket !== routeTicket) return;
  get('empty').hidden = records.length > 0;
  records.forEach(appendMomentCard);
}

const listenStage = get('listen');
const editor = get('advanced');
const fields = get('edit-fields');
const momentActions = document.querySelector('.player-actions');

function positionControls(listening) {
  get(listening ? 'print-moment-actions' : 'original-actions').append(momentActions);
  get(listening ? 'listen-editor' : 'original-editor').append(editor);
  (listening ? get('manage-fields') : get('moment').querySelector('.moment-details')).append(fields);
  interpretation.open = musicPanel.open = false;
  regionForm.hidden = true;
  get('overlay').checked = true;
  get('music-settings').hidden = get('music-note').hidden = listening;
  get('profile-mood').hidden = !listening;
  get('delete').hidden = get('rename-form').hidden = true;
  document.querySelector('.moment-details').prepend(get('confidence'));
  if (listening) get('listen-editor').prepend(get('confidence'));
  musicInputs[0].closest('label').hidden = listening;
  if (listening) {
    get('mood').querySelector('[data-original-mood]')?.remove();
    get('mood').disabled = false;
    get('mood').value = '';
    get('suggested').hidden = true;
  }
}

async function startListen(moment) {
  positionControls(true);
  listenStage.hidden = false;
  get('photo-title').focus({ preventScroll: true });
  await listen.openPhoto(moment.originalImage, moment);
  if (!listenStage.hidden) {
    get('photo-title').focus({ preventScroll: true });
    const data = listen.editSource();
    if (data?.geometry) updateConfidence(data.geometry);
  }
}

async function route() {
  const ticket = ++routeTicket;
  ++analysisTicket;
  resumeAfterSeek = undefined;
  player.stop();
  if (!listenStage.hidden) listen.leaveListen();
  positionControls(false);
  if (!onboardingDialog.hidden) dismissGuide();
  if (shareDialog.open) shareDialog.close();
  if (deleteDialog.open) deleteDialog.close();
  releasePhoto();
  current = null;
  pcm = playback = null;
  for (const url of collectionUrls) URL.revokeObjectURL(url);
  collectionUrls = [];
  get('moments').replaceChildren();
  get('empty').hidden = true;
  for (const name of ['capture', 'listen', 'moment', 'collection']) get(name).hidden = true;
  message();
  window.scrollTo({ top: 0, behavior: 'instant' });
  const hash = location.hash.slice(1);
  document.body.dataset.screen = hash === 'collection' ? 'collection' : 'listen';
  const inCollection = hash === 'collection';
  get(inCollection ? 'nav-listen' : 'nav-collection').removeAttribute('aria-current');
  get(inCollection ? 'nav-collection' : 'nav-listen').setAttribute('aria-current', 'page');
  try {
    if (hash === 'collection') await showCollection(ticket);
    else if (hash === 'draft' && draft) {
      if (draft.profileDraft) await startListen(draft);
      else await showMoment(draft, ticket);
    }
    else if (hash.startsWith('moment/')) {
      const id = hash.slice(7);
      const published = publicMoments.get(id);
      const record = await (published ? loadReferenceMoment(published) : getMoment(id));
      if (ticket !== routeTicket) return;
      if (!record) throw new Error('This moment is no longer in your collection.');
      if (record.listen) return await startListen(record);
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
      profileDraft: true, title: file.name.replace(/\.[^.]+$/, '').slice(0, 80).trim() || 'Untitled moment',
      originalImage: file, geometry, region: FULL_REGION, mapping: 'frequency', mood: activeMood(geometry.suggested),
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
  const source = listenStage.hidden ? current : listen.editSource();
  if (!source) return;
  regionForm.hidden = !regionForm.hidden;
  get('correct').setAttribute('aria-expanded', String(!regionForm.hidden));
  setRegionFields(source.region);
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
  if (!listenStage.hidden) {
    const source = listen.editSource();
    if (!source) return;
    try {
      const geometry = analyze(source.photo, region);
      regionForm.hidden = true;
      get('correct').setAttribute('aria-expanded', 'false');
      await listen.changeRegion(region, geometry);
      if (ticket !== analysisTicket) return;
      updateConfidence(geometry);
      if (draft?.originalImage === source.originalImage) Object.assign(draft, { region, geometry });
      get('correct').focus();
    } catch (error) {
      message(error.message || 'Choose a different region.');
    }
    return;
  }
  player.stop();
  message('Analyzing region…');
  await new Promise(resolve => setTimeout(resolve, 0));
  if (ticket !== analysisTicket || current !== original) return;
  try {
    const geometry = analyze(picture.photo, region);
    const mood = activeMood(current.mood === current.geometry.suggested ? geometry.suggested : current.mood);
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
    void player.play(playback.channels, repeatOn(), position === 1 ? 0 : position);
  }
};
loop.onclick = () => {
  const enabled = !repeatOn();
  loop.setAttribute('aria-pressed', String(enabled));
  if (!pcm) return;
  const before = playback.duration;
  const position = isPlaying() ? player.position() : Number(progress.value);
  const resume = isPlaying() || (enabled && position >= 1);
  playback = playbackBuffer(pcm, enabled);
  drawInstrumentWave(playback.channels[0]);
  const fraction = remapPosition(position, before, playback.duration);
  if (resume) void player.play(playback.channels, enabled, fraction);
  else player.pause(fraction);
};
progress.oninput = () => {
  resumeAfterSeek ??= isPlaying();
  player.pause(Number(progress.value));
};
progress.onchange = () => {
  const position = Number(progress.value);
  const resume = resumeAfterSeek ?? isPlaying();
  resumeAfterSeek = undefined;
  if (resume && pcm && position < 1) void player.play(playback.channels, repeatOn(), position);
  else player.pause(position);
};
function refreshInterpretation() {
  const restart = isPlaying();
  prepareSound();
  if (restart && pcm) void player.play(playback.channels, repeatOn());
}

get('mood').onchange = async () => {
  if (!listenStage.hidden) {
    const opened = listen.editSource();
    if (!opened) return;
    listen.leaveListen();
    listenStage.hidden = true;
    positionControls(false);
    draft = { ...opened, mood: get('mood').value, mapping: 'frequency', music: musicSettings(CAPTURE_MUSIC) };
    delete draft.photo;
    delete draft.record;
    history.replaceState(null, '', '#draft');
    await showMoment(draft, routeTicket);
    musicPanel.open = true;
    get('mood').focus();
    return;
  }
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
  if (!listenStage.hidden) return listen.saveListen();
  if (saving || !current || !pcm || isSaved(current)) return;
  const opened = current;
  const ticket = routeTicket;
  saving = true;
  syncControls();
  const { title, originalImage, geometry, region, mood, mapping, record: original } = opened;
  const music = musicSettings(opened.music);
  const duration = pcm.length / SAMPLE_RATE;
  const space = opened.space ?? 0;
  const engineVersion = renderVersion(opened);
  try {
    const thumbnail = await imageBlob(visual(picture.photo, geometry, region, 384), 'image/webp');
    const record = {
      id: crypto.randomUUID(), createdAt: Date.now(), title, originalImage, geometry, region,
      mood, mapping, music, duration, engineVersion, thumbnail, space,
      ...(original ? { remixOf: original.remixOf ?? original.id } : {})
    };
    await putMoment(record);
    if (routeTicket !== ticket || current !== opened) return;
    if (current.mood === mood && sameMusic(current.music, music) && (current.space ?? 0) === space) {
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
  if (!listenStage.hidden) return listen.renameListen(event);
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
  if (!listenStage.hidden) return listen.deleteListen();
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

wireShare(() => !listenStage.hidden ? listen.shareSource : {
  player,
  title: () => current.title,
  audio: async signal => {
    const [mono] = await renderOutput(playback.channels, 'Space', (current.space ?? 0) / 100, signal);
    return mono;
  },
  photo: limit => visual(picture.photo, current.geometry, current.region, limit)
});

// Standby uses the same measured edge as Listen. The print never changes the analysis image.
const lake = document.querySelector('.hero-image');
const trace = get('standby-trace');
let shoreline;
function exposeStandby() {
  const width = trace.clientWidth, height = trace.clientHeight;
  if (!width || !height || !lake.naturalWidth) return;
  const scale = Math.min(2, devicePixelRatio);
  trace.width = Math.round(width * scale);
  trace.height = Math.round(height * scale);
  const ctx = trace.getContext('2d');
  ctx.scale(scale, scale);
  const crop = Math.max(width / lake.naturalWidth, height / lake.naturalHeight);
  const w = lake.naturalWidth * crop, h = lake.naturalHeight * crop;
  const left = (width - w) * (width <= 740 ? .68 : .5);
  const top = (height - h) * .5;
  shoreline ??= analyze(lake, FULL_REGION).segment;
  const ridge = shoreline.map(([x, y]) => [left + x * w, top + y * h]);
  if (ridge.length < 2) return;
  const cursor = ridge.findIndex(point => point[0] >= width * (width < 700 ? .61 : .71));
  if (cursor < 0) return;
  const [x, y] = ridge[cursor];
  const r = Math.min(34,Math.max(19,width * .024));
  ctx.lineJoin = ctx.lineCap = 'round';
  function stroke(path, color, weight, blur = 0) {
    ctx.strokeStyle = ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.lineWidth = weight;
    ctx.stroke(path);
    ctx.shadowBlur = 0;
  }
  const ridgePath = new Path2D(), exposed = new Path2D();
  ridge.forEach(([px,py], i) => {
    ridgePath.lineTo(px,py);
    if (i <= cursor) exposed.lineTo(px,py);
  });
  const phosphor = '#e77c9f';
  stroke(ridgePath, '#111511b5', 3.2);
  stroke(ridgePath, '#f4ead8ca', 1.15);
  stroke(exposed, phosphor, 1.65, 4);
  // Expose the local roughness as faint secondary impressions on both sides.
  for (const offset of [-2,-1,1,2]) {
    const echo = new Path2D();
    ridge.forEach(([px,py], i) => {
      const relief = Math.abs(ridge[Math.max(0,i-5)][1] - ridge[Math.min(i+5,ridge.length-1)][1]);
      echo.lineTo(px,py + offset * (2.8 + Math.min(6,relief * .4)));
    });
    stroke(echo,'#efe7d3'+(Math.abs(offset) === 1 ? '61' : '32'),.8);
  }
  let previous = -Infinity;
  for (let i=4; i<ridge.length-4; i++) {
    const [px,py] = ridge[i];
    if (px - previous < 30 || Math.abs(px - x) < r * 1.35) continue;
    const before = ridge[i - 4][1], after = ridge[i + 4][1];
    if ((py - before) * (py - after) <= 0 || Math.abs(2 * py - before - after) < .7) continue;
    ctx.fillStyle = i < cursor ? phosphor : '#efeadb';
    ctx.beginPath();
    ctx.arc(px,py,2.2,0,Math.PI*2);
    ctx.fill();
    previous = px;
  }
  const beam = ctx.createLinearGradient(0,0,0,height);
  beam.addColorStop(0,'#e77c9f00');
  beam.addColorStop(.28,'#e77c9f66');
  beam.addColorStop(.57,phosphor);
  beam.addColorStop(.94,'#e77c9f00');
  const rule = new Path2D();
  rule.moveTo(x,0);
  rule.lineTo(x,height);
  stroke(rule,beam,1,4);
  const ring = new Path2D();
  ring.arc(x,y,r,0,2*Math.PI);
  ctx.fillStyle = '#b7416621';
  ctx.fill(ring);
  stroke(ring,phosphor,1.5,7);
  const hair = new Path2D();
  hair.moveTo(x-r*.55,y);
  hair.lineTo(x+r*.55,y);
  hair.moveTo(x,y-r*.55);
  hair.lineTo(x,y+r*.55);
  stroke(hair,phosphor,1.1);
  ctx.beginPath();
  ctx.arc(x,y,3.3,0,Math.PI*2);
  ctx.fillStyle = '#ffeadb';
  ctx.fill();
}
lake.addEventListener('load',exposeStandby);
new ResizeObserver(exposeStandby).observe(trace);

const onboardingKey = 'soundscape:onboarding-seen';
function dismissGuide() {
  onboardingDialog.hidden = true;
  try {
    localStorage.setItem(onboardingKey, '1');
  } catch {
    // When storage is blocked, the guide can still be dismissed for this visit.
  }
}

onboardingDialog.onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  dismissGuide();
  if (button.value === 'example') location.hash = 'moment/' + composedWarmMoment.id;
  else get('capture-title').focus();
};

void route().then(() => {
  if (get('capture').hidden) return;
  try {
    if (localStorage.getItem(onboardingKey)) return;
  } catch {
    // Storage is optional.
  }
  onboardingDialog.hidden = false;
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') console.info('Offline cache unavailable.');
  });
}
