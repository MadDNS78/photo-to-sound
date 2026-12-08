import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../src/audio.js';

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
