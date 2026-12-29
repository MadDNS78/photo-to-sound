import { wireDial } from './controls.js';
import { normalize, render } from './engine.js';
import { fixture } from './fixtures.js';
import { createPlayer, playbackBuffer, remapPosition } from './audio.js';

const get = id => document.getElementById(id);
let pcm, playback;
const player = createPlayer((fraction, state) => {
  get('progress').value = fraction;
  get('play').dataset.playing = String(state === 'playing');
  if (get('status').textContent !== state) get('status').textContent = state;
});
wireDial(player);
function draw(canvas, values) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  values.forEach((value, x) => ctx.lineTo(x * canvas.width / (values.length - 1), canvas.height * (0.5 - value * 0.45)));
  ctx.stroke();
}
function update() {
  player.stop();
  const values = fixture(get('fixture').value);
  pcm = render(normalize(values), 'Pure', get('mapping').value);
  playback = playbackBuffer(pcm, get('loop').checked);
  draw(get('geometry'), values);
  draw(get('waveform'), pcm.slice(44100, 44700).map(value => value * 3));
}
get('fixture').onchange = get('mapping').onchange = update;
get('play').onclick = () => player.play(playback.channels, get('loop').checked);
get('stop').onclick = player.stop;
get('loop').onchange = () => {
  const enabled = get('loop').checked;
  const before = playback.duration;
  playback = playbackBuffer(pcm, enabled);
  const fraction = get('progress').value;
  if (get('play').dataset.playing === 'true' || (enabled && fraction >= 1)) {
    void player.play(playback.channels, enabled, remapPosition(fraction, before, playback.duration));
  }
};
window.addEventListener('pagehide', player.stop);
update();
