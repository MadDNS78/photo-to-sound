import { SAMPLE_RATE } from './engine.js';

export function createPlayer(update, Context = globalThis.AudioContext || globalThis.webkitAudioContext) {
  let context, active, animation, generation = 0;

  function halt(fraction, state) {
    generation++;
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
      source.connect(gain).connect(context.destination);
      const started = context.currentTime;
      gain.gain.setValueAtTime(0, started);
      gain.gain.linearRampToValueAtTime(1, started + 0.014);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (active?.source !== source) return;
        active = null;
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
      active = { source, gain, started, duration: buffer.duration, cycle: 0, fraction };
      const tick = () => {
        if (active?.source !== source) return;
        const elapsed = Math.max(0, context.currentTime - started);
        const withinCycle = active.fraction + elapsed / buffer.duration - active.cycle;
        update(source.loop ? withinCycle % 1 : Math.min(1, withinCycle), 'playing');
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

  function setLoop(value) {
    if (!active || active.source.loop === value) return;
    active.cycle = Math.floor(active.fraction + (context.currentTime - active.started) / active.duration);
    active.source.loop = value;
  }

  return { play, pause, stop, setLoop };
}
