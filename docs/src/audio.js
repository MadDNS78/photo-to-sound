import { SAMPLE_RATE } from './engine.js';

// Locate the last sustained signal in free-time material. Compare 25 ms windows
// to the energy of this recording, so a quiet photo keeps its final phrase.
function releasePoint(channels) {
  const size = channels[0].length;
  const block = Math.round(SAMPLE_RATE * .025);
  const energy = new Float64Array(Math.ceil(size / block));
  let total = 0;
  for (const channel of channels) {
    for (let i = 0; i < size; i += 4) {
      const power = channel[i] ** 2;
      energy[Math.floor(i / block)] += power;
      total += power;
    }
  }
  if (!total) return size;
  const threshold = total / energy.length * .025;
  const last = energy.findLastIndex(level => level > threshold);
  // A continuous trace only needs a short overlap across its existing fade.
  return Math.max(Math.floor(size / 2), Math.min(size - Math.round(SAMPLE_RATE * .083), last * block));
}

// Only the monitor copy is folded. Web Audio repeats the resulting integer frame range natively.
export function playbackBuffer(pcm, repeat, barEnd) {
  const channels = Array.isArray(pcm) ? pcm : [pcm];
  const frames = channels[0].length;
  if (!repeat) return { channels, duration: frames / SAMPLE_RATE };
  const end = barEnd ? Math.round(barEnd * SAMPLE_RATE) : releasePoint(channels);
  if (end <= 0 || end >= frames) return { channels, duration: frames / SAMPLE_RATE };
  const overlap = Math.min(end, frames - end);
  const cycle = channels.map(channel => channel.slice(0, end));
  const attack = Math.min(overlap, Math.round(SAMPLE_RATE * .003));
  for (let i = 0; i < overlap; i++) {
    // At the seam the next sample is the old room's continuation. Keep the new attack in time.
    const blend = Math.min(1, i / attack);
    const fade = Math.cos(Math.PI / 2 * i / overlap);
    let peak = 0;
    for (let c = 0; c < cycle.length; c++) {
      const value = channels[c][end + i] * fade + channels[c][i] * blend;
      cycle[c][i] = value;
      peak = Math.max(peak, Math.abs(value));
    }
    if (peak > .99) for (const channel of cycle) channel[i] *= .99 / peak;
  }
  return { channels: cycle, duration: end / SAMPLE_RATE };
}

// Keep the same instant when Loop is toggled, or restart if playback already reached the release.
export function remapPosition(fraction, oldDuration, newDuration) {
  const elapsed = fraction * oldDuration;
  return elapsed >= newDuration ? 0 : elapsed / newDuration;
}

// Reuse the live insert for a single stereo pass, including the selected loop boundary.
export async function renderOutput(channels, mode, amount, signal, tone = .5) {
  if ((!mode || !amount) && tone === .5) return channels;
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const offline = new Offline(channels.length, channels[0].length, SAMPLE_RATE);
  const buffer = offline.createBuffer(channels.length, offline.length, SAMPLE_RATE);
  channels.forEach((channel, index) => buffer.copyToChannel(channel, index));
  const source = offline.createBufferSource();
  source.buffer = buffer;
  chain(offline, source, offline.destination, mode)(amount, tone);
  source.start();
  const rendered = await offline.startRendering();
  signal.throwIfAborted();
  return channels.map((_, index) => rendered.getChannelData(index));
}

// Tone sits in front of the profile effect. Centred, both filters rest outside the audible range.
function chain(context, source, output, mode) {
  const dark = context.createBiquadFilter(), thin = context.createBiquadFilter();
  dark.type = 'lowpass'; thin.type = 'highpass';
  dark.frequency.value = 20000; thin.frequency.value = 10;
  dark.Q.value = thin.Q.value = .3;
  source.connect(dark).connect(thin);
  const adjust = mode && insert(context, thin, output, mode);
  if (!mode) thin.connect(output);
  return (depth, tone) => {
    const now = context.currentTime;
    dark.frequency.setTargetAtTime(tone < .5 ? 420 * (20000 / 420) ** (tone * 2) : 20000, now, .02);
    thin.frequency.setTargetAtTime(tone > .5 ? 10 * 70 ** (tone * 2 - 1) : 10, now, .02);
    adjust?.(depth);
  };
}

function insert(context, source, output, mode) {
  const shifter = mode === 'Phase';
  const filter = context.createBiquadFilter();
  const dry = context.createGain(), wet = context.createGain();
  filter.type = shifter ? 'allpass' : 'lowpass';
  filter.frequency.value = shifter ? 380 : 2300;
  source.connect(dry).connect(output);
  if (shifter) {
    source.connect(filter);
  } else {
    const delay = context.createDelay(.4);
    const feedback = context.createGain();
    delay.delayTime.value = .227;
    feedback.gain.value = .52;
    source.connect(delay).connect(filter);
    filter.connect(feedback).connect(delay);
  }
  filter.connect(wet).connect(output);
  wet.gain.value = 0;
  return depth => {
    const now = context.currentTime;
    const mix = depth * (shifter ? .48 : .44);
    if (shifter) filter.frequency.setTargetAtTime(110 * 30 ** depth, now, .025);
    dry.gain.setTargetAtTime(1 - mix * (shifter ? 1 : .45), now, .018);
    wet.gain.setTargetAtTime(mix, now, .018);
  };
}

// iOS treats Web Audio like a ringtone and mutes the speaker with the silent switch.
// Declare media playback. Older versions follow a silent media element instead.
let silence;
function openSpeaker() {
  const session = globalThis.navigator?.audioSession;
  if (session) {
    try { session.type = 'playback'; } catch { /* Keep the default session. */ }
    return;
  }
  if (!globalThis.Audio || !/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;
  if (!silence) {
    const rate = 8000, bytes = new Uint8Array(44 + rate).fill(128);
    const view = new DataView(bytes.buffer);
    const text = (at, value) => [...value].forEach((letter, i) => { bytes[at + i] = letter.charCodeAt(0); });
    text(0, 'RIFF'); view.setUint32(4, 36 + rate, true); text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
    text(36, 'data'); view.setUint32(40, rate, true);
    silence = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
    silence.loop = true;
    silence.setAttribute('playsinline', '');
  }
  silence.play().catch(() => {});
}

export function createPlayer(update, Context = globalThis.AudioContext || globalThis.webkitAudioContext) {
  let context, active, animation, generation = 0;
  let effect, amount = 0, tone = .5;

  function setEffect(mode, depth) {
    effect = mode;
    amount = Math.max(0, Math.min(1, depth));
    active?.adjust(amount, tone);
  }
  function setTone(value) {
    tone = value;
    active?.adjust(amount, tone);
  }

  function halt(fraction, state) {
    generation++;
    if (state !== 'loading') silence?.pause();
    cancelAnimationFrame(animation);
    if (active) {
      const { source, gain } = active;
      active = null;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.006);
      source.stop(now + 0.035);
    }
    update(fraction, state);
  }

  function stop() { halt(0, 'idle'); }
  function pause(fraction) { halt(fraction, 'paused'); }

  async function play(pcm, loop, fraction = 0) {
    halt(fraction, 'loading');
    const ticket = generation;
    // Both calls must stay inside the tap, before the first await.
    openSpeaker();
    try {
      context ??= new Context();
      context.onstatechange = () => {
        if (active && context.state !== 'running') {
          stop();
          update(0, 'interrupted');
        }
      };
      if (context.state !== 'running') await context.resume();
      if (ticket !== generation) return;
      if (context.state !== 'running') throw new Error('Audio is unavailable');
      const channels = Array.isArray(pcm) ? pcm : [pcm];
      const buffer = context.createBuffer(channels.length, channels[0].length, SAMPLE_RATE);
      channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = loop;
      gain.connect(context.destination);
      const adjust = chain(context, source, gain, effect);
      adjust(amount, tone);
      const started = context.currentTime;
      gain.gain.setValueAtTime(0, started);
      gain.gain.linearRampToValueAtTime(1, started + 0.014);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (active?.source !== source) return;
        active = null;
        silence?.pause();
        cancelAnimationFrame(animation);
        update(1, 'ended');
      };
      try {
        source.start(started, fraction * buffer.duration);
      } catch (error) {
        source.disconnect();
        gain.disconnect();
        throw error;
      }
      active = { source, gain, adjust, started, duration: buffer.duration, cycle: 0, fraction };
      const tick = () => {
        if (active?.source !== source) return;
        update(position(), 'playing');
        animation = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (ticket === generation) {
        stop();
        update(0, 'error');
      }
    }
  }

  function position() {
    if (!active) return 0;
    const age = Math.max(0, context.currentTime - active.started);
    const offset = active.fraction + age / active.duration - active.cycle;
    return active.source.loop ? offset % 1 : Math.min(1, offset);
  }

  function setLoop(value) {
    if (!active || active.source.loop === value) return;
    active.cycle = Math.floor(active.fraction + (context.currentTime - active.started) / active.duration);
    active.source.loop = value;
  }

  // One soft tone while a contour handle moves. It never touches the transport.
  let voice;
  function sing(frequency) {
    openSpeaker();
    try {
      context ??= new Context();
      if (context.state !== 'running') void context.resume();
      const now = context.currentTime;
      if (!voice) {
        const tone = context.createOscillator(), filter = context.createBiquadFilter(), gain = context.createGain();
        tone.type = 'triangle';
        filter.frequency.value = 1500;
        gain.gain.value = 0;
        tone.frequency.value = frequency;
        tone.connect(filter).connect(gain).connect(context.destination);
        tone.start();
        voice = { tone, gain };
      }
      voice.tone.frequency.setTargetAtTime(frequency, now, .008);
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(.16, now, .012);
      voice.gain.gain.setTargetAtTime(.05, now + .12, .2);
    } catch { /* The preview tone is optional. */ }
  }
  function hush() {
    if (!voice) return;
    const { tone, gain } = voice;
    voice = null;
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, .05);
    tone.onended = () => gain.disconnect();
    tone.stop(now + .4);
    if (!active) silence?.pause();
  }

  return { play, pause, stop, position, setLoop, setEffect, setTone, sing, hush };
}
