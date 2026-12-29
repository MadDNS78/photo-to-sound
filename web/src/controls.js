// Only provide a short physical detent on supported touch devices.
const motion = matchMedia('(prefers-reduced-motion: reduce)');
function detent() {
  if (!motion.matches && navigator.vibrate) navigator.vibrate(7);
}

document.addEventListener('pointerup', event => {
  if (event.pointerType === 'touch' && event.isPrimary && event.target.closest('button:enabled, #profile label')) {
    detent();
  }
});

// The range handles keyboard and assistive input. Turn by dragging, tapping a graduation or scrolling.
export function wireDial(player, rhythms = null, onRhythm, onEffect) {
  const input = document.getElementById('character');
  const dial = input.closest('.level-dial');
  const readout = dial.querySelector('.level-readout');
  const values = { Groove: 1, Phase: 0, Space: 0 };
  let mode, touch = false;

  function apply() {
    const value = input.valueAsNumber;
    const percent = value / Number(input.max);
    const changed = values[mode] !== value;
    values[mode] = value;
    const setting = mode === 'Groove' ? rhythms[value].label : value + '%';
    dial.style.setProperty('--sweep', (percent * 270) + 'deg');
    input.setAttribute('aria-valuetext', setting);
    input.title = mode + ' · ' + setting;
    readout.textContent = mode === 'Groove' ? setting : mode;
    dial.dataset.value = setting;
    displayValue();
    if (mode === 'Groove') {
      if (changed) {
        if (touch) detent();
        onRhythm(value);
      }
    } else {
      player.setEffect(mode, percent);
      if (changed) onEffect?.();
    }
  }

  function displayValue() {
    if (mode === 'Groove') return;
    readout.textContent = dial.matches(':hover,:focus-within') ? dial.dataset.value : mode;
  }
  input.onfocus = dial.onmouseenter = displayValue;
  input.onblur = dial.onmouseleave = () => {
    if (mode !== 'Groove') readout.textContent = mode;
  };

  function select(next, initial) {
    if (next === mode && initial === undefined) return;
    if (initial !== undefined) values[next] = initial;
    mode = next;
    input.max = mode === 'Groove' ? rhythms.length - 1 : 100;
    input.setAttribute('aria-label', mode);
    input.value = values[mode];
    if (mode === 'Groove') player.setEffect(null, 0);
    apply();
  }

  input.oninput = apply;
  input.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(event.pointerId);
    touch = event.pointerType === 'touch';
    const start = input.valueAsNumber;
    let dragged = false;
    dial.classList.add('turning');
    input.onpointermove = pointer => {
      const travel = pointer.clientX - event.clientX + event.clientY - pointer.clientY;
      if (Math.abs(travel) < 3 && !dragged) return;
      dragged = true;
      input.value = start + travel * input.max / (pointer.shiftKey ? 510 : 128);
      apply();
    };
    input.onpointerup = pointer => {
      if (dragged) return;
      const box = dial.getBoundingClientRect();
      const dx = pointer.clientX - box.left - box.width / 2;
      const dy = pointer.clientY - box.top - box.height / 2;
      const angle = Math.atan2(dx, -dy) * 180 / Math.PI;
      if (Math.hypot(dx, dy) < box.width * .22 || Math.abs(angle) > 140) return;
      input.value = (angle + 135) * input.max / 270;
      apply();
    };
  };
  input.onlostpointercapture = () => {
    touch = false;
    dial.classList.remove('turning');
    if (mode !== 'Groove') readout.textContent = mode;
    input.onpointermove = input.onpointerup = null;
  };
  input.ondblclick = () => { input.value = mode === 'Groove' ? 1 : 0; apply(); };
  input.onwheel = event => {
    if (document.activeElement !== input) return;
    event.preventDefault();
    input.value = input.valueAsNumber - Math.sign(event.deltaY) * (mode === 'Groove' || event.shiftKey ? 1 : 3);
    apply();
  };
  select(rhythms ? 'Groove' : 'Space');
  return select;
}
