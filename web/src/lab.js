import { normalize, render } from './engine.js';
import { fixture } from './fixtures.js';
import { createPlayer } from './audio.js';

const get = id => document.getElementById(id);
let pcm;
const player = createPlayer((fraction, state) => {
  get('progress').value = fraction;
  if (get('status').textContent !== state) get('status').textContent = state;
});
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
  draw(get('geometry'), values);
  draw(get('waveform'), pcm.slice(44100, 44700).map(value => value * 3));
}
get('fixture').onchange = get('mapping').onchange = update;
get('play').onclick = () => player.play(pcm, get('loop').checked);
get('stop').onclick = player.stop;
get('loop').onchange = () => player.setLoop(get('loop').checked);
window.addEventListener('pagehide', player.stop);
update();
