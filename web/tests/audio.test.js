import { wav } from '../src/engine.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_RATE } from '../src/engine.js';
import { createPlayer, playbackBuffer, remapPosition } from '../src/audio.js';

test('playback cancels pending starts, handles loop progress, and cleans up interrupted nodes', async () => {
  const priorRequest = globalThis.requestAnimationFrame;
  const priorCancel = globalThis.cancelAnimationFrame;
  let frame;
  globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };

  let context, resume;
  const sources = [];
  class Context {
    constructor() { context = this; }
    currentTime = 0;
    state = 'suspended';
    resume() {
      return new Promise(resolve => {
        resume = () => { this.state = 'running'; resolve(); };
      });
    }
    createBuffer() { return { duration: 1, copyToChannel() {} }; }
    createBufferSource() {
      const source = {
        stopped: false, disconnected: false,
        connect: gain => gain,
        start(_when, offset) { this.offset = offset; },
        stop() { this.stopped = true; },
        disconnect() { this.disconnected = true; }
      };
      sources.push(source);
      return source;
    }
    createBiquadFilter() {
      const set = () => ({ value: 0, setTargetAtTime() {} });
      return { frequency: set(), Q: set(), connect: next => next, disconnect() {} };
    }
    createGain() {
      return {
        connect() {}, disconnect() {},
        gain: { cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }
      };
    }
  }

  try {
    let latest;
    const player = createPlayer((fraction, state) => { latest = { fraction, state }; }, Context);
    const pcm = new Float32Array(44100);
    const pending = player.play(pcm, false);
    player.stop();
    resume();
    await pending;
    assert.equal(sources.length, 0);
    assert.deepEqual(latest, { fraction: 0, state: 'idle' });

    await player.play(pcm, true);
    context.currentTime = 2.25;
    frame();
    assert.deepEqual(latest, { fraction: 0.25, state: 'playing' });
    player.setLoop(false);
    context.currentTime = 2.5;
    frame();
    assert.deepEqual(latest, { fraction: 0.5, state: 'playing' });
    context.state = 'interrupted';
    context.onstatechange();
    assert.equal(frame, null);
    assert.equal(sources[0].stopped, true);
    sources[0].onended();
    assert.equal(sources[0].disconnected, true);
    assert.equal(latest.state, 'interrupted');

    context.state = 'running';
    await player.play(pcm, false, 0.4);
    assert.equal(sources[1].offset, 0.4);
    assert.deepEqual(latest, { fraction: 0.4, state: 'playing' });
    player.pause(0.4);
    assert.deepEqual(latest, { fraction: 0.4, state: 'paused' });
    assert.equal(sources[1].stopped, true);
    await player.play(pcm, false, 0.4);
    sources[2].onended();
    assert.deepEqual(latest, { fraction: 1, state: 'ended' });
  } finally {
    globalThis.requestAnimationFrame = priorRequest;
    globalThis.cancelAnimationFrame = priorCancel;
  }
});

test('loop buffers preserve both channels, exact frame boundaries and the original export', () => {
  const size = SAMPLE_RATE * 2;
  const left = Float32Array.from({ length: size }, (_, i) => .21 * Math.sin(i * .05));
  const right = left.map(sample => -sample);
  const original = [left.slice(), right.slice()];
  const audio = [left, right];
  const normal = playbackBuffer(audio, false, 1.5);
  assert.equal(normal.duration, 2);
  assert.equal(normal.channels[0], left);
  const loop = playbackBuffer(audio, true, 1.5);
  const boundary = 1.5 * SAMPLE_RATE;
  assert.equal(loop.duration, 1.5);
  for (const [i, channel] of loop.channels.entries()) {
    assert.equal(channel.length, boundary);
    assert.equal(channel[0], audio[i][boundary]);
    assert.ok(Math.abs(channel.at(-1) - channel[0]) < .012);
    assert.equal(channel.at(-1), audio[i][boundary - 1]);
  }
  assert.deepEqual(audio, original);
  assert.equal(remapPosition(.4, 2, 1), .8);
  assert.equal(remapPosition(.9, 2, 1), 0);
});

test('release detection trims the quiet recording tail without cutting a pause inside the phrase', () => {
  const signal = new Float32Array(SAMPLE_RATE * 4);
  signal.fill(.006, 120, SAMPLE_RATE);
  signal.fill(.004, SAMPLE_RATE * 2, SAMPLE_RATE * 3);
  const loop = playbackBuffer(signal, true);
  assert.ok(loop.duration > 2.94 && loop.duration < 3.01);
  assert.equal(loop.channels[0][SAMPLE_RATE * 1.6], 0);
  assert.equal(loop.channels[0].at(-1), signal[SAMPLE_RATE * 2]);
  assert.equal(playbackBuffer(signal, false).duration, 4);
});


test('WAV export interleaves stereo frames and preserves the mono byte layout', async () => {
  const left = Float32Array.of(.25, -.5);
  const right = Float32Array.of(-.25, 1);
  const stereo = new DataView(await wav([left, right]).arrayBuffer());
  assert.equal(stereo.getUint16(22, true), 2);
  assert.equal(stereo.getUint32(28, true), SAMPLE_RATE * 4);
  assert.equal(stereo.getUint16(32, true), 4);
  assert.equal(stereo.getUint32(40, true), 8);
  assert.deepEqual([44, 46, 48, 50].map(i => stereo.getInt16(i, true)), [8192, -8192, -16383, 32767]);
  const mono = new DataView(await wav(left).arrayBuffer());
  assert.equal(mono.getUint16(22, true), 1);
  assert.equal(mono.getUint32(40, true), 4);
  assert.equal(mono.getInt16(46, true), -16383);
});
