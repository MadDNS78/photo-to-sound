import { putMoment, deleteMoment } from './storage.js';
import { wireKnob } from './controls.js';
import { renderOutput, createPlayer, playbackBuffer, remapPosition } from './audio.js';
import { imageBlob, visual, analyze, decode, FULL_REGION } from './pictures.js';
import { extract } from './engine.js';
import { measure, readingAt, duration as dustBars, grooves } from './scan.js';
import { profiles, arrangeProfile, renderProfile } from './profiles.js';
import { STYLES, styleGrooves } from './styles.js';
import { LISTEN_ENGINE, arrangeCinema, noteNear, renderCinema } from './cinema.js';
import { HANDLES, bend, characterOf, handleAt, packShape, unpackShape } from './shape.js';
import { midiToHz } from './music.js';
import { createFilm, measureOutput, opticalProfile } from './film.js';
import { plot, drawEnvelope } from './scan-view.js';

const get = id => document.getElementById(id);
const canvas = get('scan');
const transport = get('transport');
const seek = get('seek');
const profile = get('profile');
const selectedProfile = () => profile.querySelector('input:checked').value;
const heard = get('heard-region');
const feedback = get('feedback');
const photoSeek = get('scan-seek');
const loop = get('repeat');
const stage = get('listen');
const controls = document.querySelector('.listen-controls');
let region = FULL_REGION;
// Saved moments keep the view they were stored with.
let view = 'cursor';
// Engine 1 is the first Listen renderer. Its saved moments keep it.
let engine = LISTEN_ENGINE, take = 1;
// Pulse has two beats. Its Beat key steps through both and off.
let pulseDrums = 'machine';
let beatOn = true, tuning = 'minor', tone = 50, energy = null;
const effects = { Phase: 0, Space: 0 };
const keyNames = { minor: 'A minor', dm7: 'D minor 7', lydian: 'A Lydian', phrygian: 'E Phrygian' };
const tunings = Object.keys(keyNames);
const drumNames = { machine: 'Machine', break: 'Break' };
const choosesDrums = id => id === 'pulse' && engine >= 4;
const envelope = get('sound-envelope');
const clock = seconds => '00:' + String(Math.floor(seconds)).padStart(2, '0');
// The measured line stays untouched. Eight handles store how far a person moved it.
let source, offsets = unpackShape(''), grip;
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
  // Nothing of the reading runs on behind the keys and knobs, and behind the title it only shimmers.
  const mask = `linear-gradient(#0003 ${frame.headingBottom - 34}px, #000 ${frame.headingBottom + 6}px, #000 ${frame.panelTop - 12}px, transparent ${frame.panelTop + 12}px)`;
  canvas.style.maskImage = canvas.style.webkitMaskImage = mask;
  draw();
}

// Measurement coordinates are local to the selected part of the photograph.
function printRegion(photo, [left, top, right, bottom]) {
  const width = (right - left) * photo.naturalWidth;
  const height = (bottom - top) * photo.naturalHeight;
  const scale = Math.min(1, 2400 / Math.max(width, height));
  const raster = document.createElement('canvas');
  raster.width = Math.max(1, Math.round(width * scale));
  raster.height = Math.max(1, Math.round(height * scale));
  raster.getContext('2d').drawImage(photo, left * photo.naturalWidth, top * photo.naturalHeight,
    width, height, 0, 0, raster.width, raster.height);
  return raster;
}

function draw() {
  if (stage.hidden || !picture?.raster || !frame) return;
  imageBox = plot(canvas, film, picture.raster, sound, fraction, view === 'scroll', { ...frame, reveal, handles: handles(), original: offsets.some(Boolean) ? source : null, grip }, motion.matches);
}

const bendable = () => engine >= 2 && selectedProfile() !== 'raw' && !!source?.length && !!plan;
function handles() {
  if (!bendable()) return null;
  const { first, span, events } = plan;
  return Array.from({ length: HANDLES }, (_, i) => {
    const x = first + span * handleAt(i);
    const near = events.findIndex(point => point.x >= x);
    return { i, x, y: events[near < 0 ? events.length - 1 : near].y, moved: offsets[i] !== 0 };
  });
}

function shapeLine() {
  const shaped = bend(source, picture.geometry, offsets);
  points = shaped.points;
  picture.samples = shaped.samples;
}
const drawnGeometry = () => offsets.some(Boolean)
  ? { ...picture.geometry, points: points.map(({ x, y }) => [x, y]), segment: points.map(({ x, y }) => [x, y]) } : picture.geometry;
const styleName = () => {
  const style = engine >= 6 ? picture?.geometry?.character?.style : undefined;
  return style === undefined ? '' : STYLES[(style + take - 1) % STYLES.length];
};
const geometryNow = () => ({ points, samples: picture.samples, origin: picture.geometry.samples, character: engine >= 5 && picture.geometry.character
  ? { ...picture.geometry.character, weather: engine >= 7, ...(energy !== null && { motion: energy / 100 }) } : null });

let reveal = 1, tracing;
function trace() {
  cancelAnimationFrame(tracing);
  if (motion.matches) return;
  const started = performance.now();
  function step(now) {
    const progress = Math.min(1, Math.max(0, now - started) / 1300);
    reveal = playing || scrubbing ? 1 : 1 - (1 - progress) ** 2.2;
    draw();
    if (reveal < 1) tracing = requestAnimationFrame(step);
  }
  reveal = 0;
  tracing = requestAnimationFrame(step);
}

// The Beat lamp follows the bass drum on the audio clock. Paused, it is steady.
let lamp = '';
function lightBeat(seconds) {
  let level = '';
  if (playing && !motion.matches && sound?.hits.length) {
    const hit = sound.hits.findLast(event => event.kick && event.time <= seconds);
    level = (hit ? hit.strength * Math.exp(-8 * (seconds - hit.time)) : 0).toFixed(2);
  }
  if (level === lamp) return;
  lamp = level;
  if (level) knobs.beat.knob.style.setProperty('--kick', level);
  else knobs.beat.knob.style.removeProperty('--kick');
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
  lightBeat(fraction * seconds);
  draw();
}

const player = createPlayer((position, state) => {
  playing = state === 'playing' || state === 'loading';
  get('listen').dataset.state = state;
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
const effectOf = id => id === 'pulse' ? 'Phase' : id === 'drift' || (id === 'dust' && engine >= 6) ? 'Space' : null;

// Composed settings wait until the hand rests. Tone and Space work on the running sound.
let settling;
function settle() {
  clearTimeout(settling);
  settling = setTimeout(prepare, 180);
}
const knobs = {
  style: wireKnob(get('knob-style'), value => {
    const home = picture?.geometry?.character?.style;
    if (engine >= 6 && home !== undefined) {
      // The Dust groove follows its style until a hand sets another one.
      if (groove === styleGrooves[(home + take - 1) % STYLES.length]) groove = styleGrooves[value];
      take = (value - home + STYLES.length) % STYLES.length + 1;
    } else take = value + 1;
    settle();
  }),
  beat: wireKnob(get('knob-beat'), value => {
    beatOn = value > 0;
    if (beatOn && selectedProfile() === 'dust') groove = patterns[value - 1];
    if (beatOn && choosesDrums(selectedProfile())) pulseDrums = value === 2 ? 'break' : 'machine';
    settle();
  }),
  key: wireKnob(get('knob-key'), value => { tuning = tunings[value]; settle(); }),
  energy: wireKnob(get('knob-energy'), value => { energy = value === photoEnergy() ? null : value; settle(); }),
  tone: wireKnob(get('knob-tone'), value => { tone = value; player.setTone(tone / 100); syncActions(); }),
  space: wireKnob(get('knob-space'), value => {
    const mode = effectOf(selectedProfile());
    effects[mode] = value;
    player.setEffect(mode, value / 100);
    syncActions();
  })
};
const photoEnergy = () => Math.round(100 * (picture?.geometry?.character?.motion ?? 0));

function setKnobs() {
  const id = selectedProfile(), cinematic = engine >= 2 && id !== 'raw';
  const character = engine >= 6 ? picture?.geometry?.character : null;
  const home = character?.style;
  knobs.style.set(home === undefined ? { value: take - 1, options: ['Take 1', 'Take 2', 'Take 3', 'Take 4'], hidden: !cinematic }
    : { value: (home + take - 1) % STYLES.length, options: STYLES, origin: home });
  const beats = id === 'dust' ? patterns.map(name => grooves[name].label) : choosesDrums(id) ? Object.values(drumNames) : ['On'];
  knobs.beat.set({
    value: !beatOn ? 0 : id === 'dust' ? patterns.indexOf(groove) + 1 : choosesDrums(id) && pulseDrums === 'break' ? 2 : 1,
    options: ['Off', ...beats], origin: id === 'dust' ? patterns.indexOf(home === undefined ? 'punch' : styleGrooves[(home + take - 1) % STYLES.length]) + 1 : 1,
    hidden: !cinematic && id !== 'dust'
  });
  // The first renderer only knows its two original keys.
  knobs.key.set({ value: tunings.indexOf(tuning), options: tunings.slice(0, cinematic ? 4 : 2).map(key => keyNames[key]) });
  knobs.energy.set({ value: energy ?? photoEnergy(), origin: photoEnergy(), hidden: !character });
  knobs.tone.set({ value: tone, origin: 50 });
  const mode = effectOf(id);
  knobs.space.set({ value: effects[mode] ?? 0, hidden: !mode });
  if (mode) knobs.space.knob.querySelector('.knob-name').textContent = mode;
  if (mode) get('knob-space').setAttribute('aria-label', mode);
  player.setTone(tone / 100);
  player.setEffect(mode, (effects[mode] ?? 0) / 100);
}

const sheet = get('sound-sheet'), sheetKey = get('sound');
function openSheet(open) {
  sheet.inert = !open;
  sheetKey.setAttribute('aria-expanded', String(open));
}
sheetKey.onclick = () => openSheet(sheet.inert);
sheet.addEventListener('keydown', event => {
  if (event.key === 'Escape') { openSheet(false); sheetKey.focus(); }
});

function play() {
  if (!sound?.playback) return;
  feedback.hidden = true;
  void player.play(sound.playback.channels, pressed(loop), fraction >= 1 ? 0 : fraction);
}

function preparePlayback() {
  const id = selectedProfile();
  // Respect the last bar even when a room return continues beyond it.
  const boundary = sound.boundary ?? (id === 'dust' && sound.hits.length ? dustBars :
    id === 'pulse' ? plan.timeline.at(-1).time : undefined);
  sound.playback = playbackBuffer(sound.channels, pressed(loop), boundary);
  sound.energy = measureOutput(sound.playback.channels);
  drawEnvelope(envelope, sound.playback.channels);
}

async function prepare() {
  const id = selectedProfile();
  const preset = profiles[id];
  const selection = ++selectionId;
  const cinematic = engine >= 2 && id !== 'raw';
  setKnobs();
  if (!points?.length) return;
  const previous = sound?.playback.duration;
  const reusable = composition?.id === id && composition.tuning === tuning && (!cinematic || composition.take === take && composition.energy === energy);
  // Turning a knob keeps the old piece sounding until the new one takes over at the same bar.
  const live = playing && composition?.id === id && (cinematic || (reusable && id === 'dust'));
  const phrase = sound?.boundary;
  if (!live) {
    pendingPlay ||= playing;
    player.pause(fraction);
    transport.disabled = seek.disabled = photoSeek.disabled = true;
  }
  syncActions();
  if (preset.load && !banks.has(id)) {
    feedback.hidden = false;
    feedback.textContent = 'Loading instruments…';
    banks.set(id, preset.load());
  }
  try {
    const bank = await banks.get(id);
    if (selection !== selectionId) return;
    if (!reusable) {
      const geometry = geometryNow();
      if (cinematic) {
        if (!live) {
          feedback.hidden = false;
          feedback.textContent = 'Composing…';
        }
        // Let the message appear before the arrangement occupies the thread.
        await new Promise(resolve => setTimeout(resolve, 30));
        if (selection !== selectionId) return;
      }
      composition = cinematic ? arrangeCinema(geometry, id, tuning, bank, take)
        : arrangeProfile(geometry, id, tuning, bank);
      composition.id = id;
      composition.tuning = tuning;
      composition.energy = energy;
    }
    sound = cinematic ? renderCinema(composition, beatOn, choosesDrums(id) ? pulseDrums : groove, engine) : renderProfile(composition, id, beatOn, groove);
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
  document.body.dataset.profile = id;
  get('photo-title').textContent = preset.label;
  // Frame the measured line, so the photograph never jumps while its line is bent.
  plan.home = source.map(point => point.y);
  plan.highest = Math.min(...plan.home);
  plan.lowest = Math.max(...plan.home);
  plan.center = source.reduce((sum, point) => sum + point.y, 0) / source.length;
  if (plan.voices) {
    const notes = plan.voices.map(voice => voice.note);
    plan.range = { low: Math.min(...notes), high: Math.max(...notes) };
  }
  preparePlayback();
  if (live && playing) {
    const seconds = player.position() * previous, ends = phrase && sound.boundary ? sound.boundary / phrase : 1;
    const moved = seconds < (phrase ?? 0) ? seconds * ends : seconds + (ends === 1 ? 0 : sound.boundary - phrase);
    fraction = remapPosition(moved / previous, previous, sound.playback.duration);
  }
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
  if (pendingPlay || (live && playing)) play();
  pendingPlay = false;
}

export async function openPhoto(file, record = null) {
  const ticket = ++importId;
  savedMoment = record?.listen ? record : null;
  region = record?.region ?? FULL_REGION;
  selectionId++;
  pendingPlay = false;
  plan = sound = points = source = composition = grip = undefined;
  offsets = unpackShape(record?.listen?.shape);
  saveStatus.textContent = '';
  if (!record?.listen) {
    profile.querySelector('input[value=dust]').checked = true;
    groove = 'punch';
    engine = LISTEN_ENGINE;
    take = 1;
    pulseDrums = 'machine';
    beatOn = true;
    tone = 50;
    energy = null;
    effects.Phase = effects.Space = 0;
    loop.setAttribute('aria-pressed', 'false');
    view = 'cursor';
    tuning = 'minor';
  }
  if (record?.listen) {
    const settings = record.listen;
    profile.querySelector('input[value="' + settings.id + '"]').checked = true;
    tuning = settings.tuning;
    view = settings.view;
    engine = settings.engine ?? 1;
    take = settings.take ?? 1;
    pulseDrums = settings.drums ?? 'machine';
    groove = settings.groove;
    beatOn = settings.beat;
    tone = settings.tone || settings.tone === 0 ? settings.tone : 50;
    energy = settings.energy || settings.energy === 0 ? settings.energy : null;
    effects.Phase = effects.Space = 0;
    if (effectOf(settings.id)) effects[effectOf(settings.id)] = settings.dial;
    loop.setAttribute('aria-pressed', String(settings.loop));
  }
  // Raw is retired from the selector. Moments saved with it still reopen as they were.
  profile.querySelector('.raw').hidden = record?.listen?.id !== 'raw';
  syncActions();
  envelope.replaceChildren();
  player.stop();
  cancelAnimationFrame(tracing);
  reveal = 1;
  scrubbing = resume = false;
  seek.disabled = transport.disabled = photoSeek.disabled = true;
  feedback.hidden = false;
  feedback.textContent = 'Analyzing photo…';
  get('photo-title').textContent = '';
  try {
    if (file instanceof Blob && file.size > 30 * 1024 * 1024) throw new Error('Choose a photo under 30 MB.');
    const next = await decode(file);
    if (ticket !== importId) { URL.revokeObjectURL(next.url); return; }
    if (picture) URL.revokeObjectURL(picture.url);
    picture = next;
    picture.originalImage = file;
    picture.title = record?.title ?? (file.name?.replace(/\.[^.]+$/, '').slice(0, 80).trim() || 'SoundScape');
    const { photo } = picture;
    picture.raster = printRegion(photo, region);
    draw();
    source = analyze(photo, region, image => {
      picture.geometry = record?.geometry ?? extract(image);
      // A new import arrives with its geometry. Only a saved Listen moment must keep what it was stored with.
      if (!record?.listen) picture.geometry.character ??= characterOf(image, picture.geometry);
      return measure(image, picture.geometry);
    });
    if (!source.length) throw new Error('No continuous edge found. Try a photo with a clearer edge.');
    shapeLine();
    const { character } = picture.geometry;
    if (!record?.listen && character) {
      groove = styleGrooves[character.style];
    }
    await prepare();
    if (ticket === importId && !record?.listen && sound) trace();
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
get('choose').onclick = () => get('import').click();
profile.onchange = prepare;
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
  if (!plan || !imageBox?.active || !event.isPrimary) return;
  event.preventDefault();
  photoSeek.setPointerCapture(event.pointerId);
  const start = event.clientX;
  // The first tap may pan the photograph, so a double tap is matched on the screen, not on the line.
  const again = event.timeStamp - tapped.at < 420 && Math.hypot(event.clientX - tapped.x, event.clientY - tapped.y) < 24;
  const hold = again ? { i: tapped.i, ...handles()?.[tapped.i] } : handleUnder(event);
  if (hold) {
    // Up or down bends the line. Sideways still scrubs, so no mode is needed.
    photoSeek.onpointermove = pointer => {
      const dx = Math.abs(pointer.clientX - event.clientX), dy = Math.abs(pointer.clientY - event.clientY);
      if (Math.max(dx, dy) < 5) return;
      if (dy >= dx) bendLine(hold, event, pointer);
      else { scrubFrom(event, start); photoSeek.onpointermove(pointer); }
    };
    photoSeek.onpointerup = () => { photoSeek.onpointermove = null; if (!tapHandle(hold, event)) { scrubFrom(event, start); photoSeek.onpointerup(); } };
    photoSeek.onpointercancel = photoSeek.onlostpointercapture = () => { photoSeek.onpointermove = null; };
    return;
  }
  scrubFrom(event, start);
};

// The cursor only promises what lies beneath it: a handle, the playhead or nothing.
photoSeek.addEventListener('pointermove', event => {
  if (event.buttons || event.pointerType !== 'mouse') return;
  let cursor = '';
  if (plan && imageBox?.active && !photoSeek.disabled) {
    const playhead = canvas.getBoundingClientRect().left + imageBox.left + imageBox.active.x * imageBox.w;
    if (handleUnder(event)) cursor = 'ns-resize';
    else if (Math.abs(event.clientX - playhead) < 9) cursor = 'ew-resize';
  }
  photoSeek.style.cursor = cursor;
});

// A finger on a handle must not scroll the page.
photoSeek.addEventListener('touchstart', event => {
  if (event.touches.length === 1 && plan && imageBox?.active && handleUnder(event.touches[0])) event.preventDefault();
}, { passive: false });

function handleUnder(pointer) {
  const bounds = canvas.getBoundingClientRect(), { left, top, w, h } = imageBox;
  const reach = pointer.pointerType === 'mouse' ? 13 : 24;
  return handles()?.map(handle => ({ ...handle, away: Math.hypot(left + handle.x * w + bounds.left - pointer.clientX, top + handle.y * h + bounds.top - pointer.clientY) }))
    .filter(handle => handle.away <= reach).sort((a, b) => a.away - b.away)[0];
}

function bendLine(hold, event, first) {
  const { h, top } = imageBox;
  const resumeAfter = playing;
  const before = offsets.slice();
  const y0 = top + hold.y * h, origin = canvas.getBoundingClientRect().top;
  const ceiling = Math.min(y0, frame.headingBottom + 14), floor = Math.max(y0, frame.panelTop - 96);
  const times = plan.events.map(point => point.time);
  if (playing) player.pause(player.position());
  grip = { i: hold.i };
  let heardNote;
  function move(pointer) {
    const y = Math.max(ceiling, Math.min(floor, y0 + pointer.clientY - event.clientY));
    offsets = before.slice();
    offsets[hold.i] += (y - y0) / h;
    // Close to the measured line the handle clicks back onto it.
    if (Math.abs(offsets[hold.i]) * h < 5) offsets[hold.i] = 0;
    shapeLine();
    plan.events = points.map((point, i) => ({ ...plan.events[i], ...point, time: times[i] }));
    const note = noteNear(geometryNow(), selectedProfile(), tuning, handleAt(hold.i));
    if (note !== heardNote) { player.sing(midiToHz(note)); heardNote = note; }
    grip = { i: hold.i, note };
    draw();
  }
  move(first);
  photoSeek.onpointermove = move;
  photoSeek.onpointerup = photoSeek.onpointercancel = photoSeek.onlostpointercapture = () => {
    photoSeek.onpointermove = photoSeek.onpointerup = photoSeek.onpointercancel = photoSeek.onlostpointercapture = null;
    player.hush();
    grip = null;
    recompose(resumeAfter);
  };
}

function recompose(resumeAfter) {
  composition = undefined;
  pendingPlay ||= resumeAfter;
  void prepare();
}

let tapped = { i: -1, at: -Infinity };
function tapHandle(hold, { clientX, clientY, timeStamp: now }) {
  if (tapped.i === hold.i && now - tapped.at < 420 && offsets[hold.i]) {
    offsets[hold.i] = 0;
    shapeLine();
    recompose(playing);
    tapped = { i: -1, at: -Infinity };
    return true;
  }
  tapped = { i: hold.i, at: now, x: clientX, y: clientY };
  return false;
}

function scrubFrom(event, start) {
  photoSeek.style.cursor = 'ew-resize';
  const initial = (imageBox.active.x - plan.first) / plan.span;
  const { left, w } = imageBox;
  const bounds = canvas.getBoundingClientRect();
  const fixed = view === 'scroll' && !motion.matches;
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
    photoSeek.style.cursor = '';
    finishSeek();
  };
};
photoSeek.oninput = () => seekTo(Number(photoSeek.value));
photoSeek.onchange = finishSeek;
window.addEventListener('pagehide', player.stop);
const layout = new ResizeObserver(measureFrame);
for (const part of [canvas, controls, heading]) layout.observe(part);
measureFrame();

export const currentGeometry = () => picture?.geometry;

function settings() {
  const id = selectedProfile();
  const pattern = id === 'dust' && beatOn ? grooves[groove].label
    : choosesDrums(id) && beatOn ? drumNames[pulseDrums] : '';
  const cinematic = engine >= 2 && id !== 'raw';
  return {
    id, label: [profiles[id].label, cinematic && 'Take ' + take, cinematic && styleName(), pattern, keyNames[tuning]].filter(Boolean).join(' · '),
    tuning, groove, beat: beatOn, dial: id === 'dust' && engine < 6 ? patterns.indexOf(groove) : effects[effectOf(id)] ?? 0,
    tone: tone === 50 ? '' : tone, energy: energy ?? '',
    loop: pressed(loop), view, shape: packShape(offsets), ...(engine >= 2 && { engine, take }), ...(choosesDrums(id) && { drums: pulseDrums })
  };
}

function syncActions() {
  if (stage.hidden) return;
  const available = !!sound?.playback && !transport.disabled;
  const active = available && settings();
  const saved = active && savedMoment && region.every((value, i) => value === savedMoment.region[i]) && Object.keys(active).every(key =>
    key === 'label' || (savedMoment.listen[key] ?? '') === active[key]);
  const label = saved ? 'Saved' : savedMoment ? 'Save remix' : 'Save';
  get('save').disabled = saving || !available || Boolean(saved && savedMoment.published);
  get('share').disabled = !available;
  get('save').dataset.saved = String(Boolean(saved));
  get('save').dataset.remix = String(!saved && !!savedMoment);
  get('save-label').textContent = saving ? 'Saving…' : label;
  get('save').title = saved && !savedMoment.published ? 'Saved · Manage moment' : label;
  get('save').setAttribute('aria-label', get('save').title);
  saveStatus.textContent = '';
}

export async function saveListen() {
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
    originalImage: picture.originalImage, geometry: picture.geometry, region,
    duration: sound.playback.duration, listen,
    ...(savedMoment && { remixOf: savedMoment.remixOf ?? savedMoment.id })
  };
  const drawn = drawnGeometry();
  saving = true;
  syncActions();
  let notice;
  try {
    record.thumbnail = await imageBlob(visual(opened.photo, drawn, record.region, 384), 'image/webp');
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
export async function renameListen(event) {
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
}
const deletion = get('delete-dialog');
export async function deleteListen() {
  if (deletion.returnValue !== 'delete' || !savedMoment) return;
  const id = savedMoment.id;
  manage.close();
  try {
    await deleteMoment(id);
    if (savedMoment?.id === id) location.hash = 'collection';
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
    view === 'scroll', bounds, motion.matches) };
}

export const shareSource = {
  player,
  title: () => picture.title + ' · ' + profiles[selectedProfile()].label,
  audio: signal => {
    const id = selectedProfile();
    const mode = effectOf(id);
    return renderOutput(sound.playback.channels, mode, (effects[mode] ?? 0) / 100, signal, tone / 100);
  },
  photo: limit => visual(picture.photo, drawnGeometry(), region, limit),
  video: videoFrames
};

export function leaveListen() {
  ++importId;
  ++selectionId;
  pendingPlay = false;
  player.stop();
  if (picture) URL.revokeObjectURL(picture.url);
  picture = savedMoment = points = source = plan = sound = composition = undefined;
  if (manage.open) manage.close();
}
export const stopListening = () => player.stop();
