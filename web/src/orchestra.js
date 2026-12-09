const rooms = {
  Still: { room: 0.19, hall: 0.24, decay: 1.8, tail: 1.5 },
  Depth: { room: 0.20, hall: 0.39, decay: 2.5, tail: 2 },
  Warmth: { room: 0.25, hall: 0.31, decay: 2.1, tail: 1.8 },
  Raw: { room: 0.28, hall: 0.16, decay: 1.45, tail: 1.2 },
  Drift: { room: 0.17, hall: 0.43, decay: 2.7, tail: 2.2 }
};

const chorusLevels = { Still: 0.17, Depth: 0.25, Warmth: 0.22, Raw: 0.12, Drift: 0.31 };

export const orchestraTail = (mood, version) => (rooms[mood]?.tail ?? 0) * (version >= 5 ? 1.35 : 1);

export function compress(input, rate, version = 4) {
  const smooth = seconds => 1 - Math.exp(-1 / (seconds * rate));
  const attack = smooth(0.018);
  const release = smooth(0.18);
  const threshold = version >= 6 ? -16 : -20;
  const knee = 8;
  const slope = 1 - 1 / (version >= 6 ? 1.65 : 2.4);
  let power = 0;
  let smoothedGain = 1;

  return input.map(value => {
    const squared = value ** 2;
    power += (squared - power) * (squared > power ? attack : release);
    const over = 10 * Math.log10(Math.max(1e-10, power)) - threshold;
    const kneePosition = Math.max(0, over + knee / 2);
    const reduction = slope * (over >= knee / 2 ? over : kneePosition ** 2 / (2 * knee));
    const gain = 10 ** (-reduction / 20);
    smoothedGain += (gain - smoothedGain) * (gain < smoothedGain ? attack : release);
    return value * smoothedGain * 1.55;
  });
}

function chorus(input, rate, level) {
  function tap(position) {
    const index = Math.floor(position);
    const left = input[index] ?? 0;
    return left + ((input[index + 1] ?? 0) - left) * (position - index);
  }
  const firstRate = 2 * Math.PI * 0.23 / rate;
  const secondRate = 2 * Math.PI * 0.34 / rate;
  const output = new Float32Array(input.length + Math.ceil(rate * 0.036));
  for (let i = 0; i < output.length; i++) {
    const first = i - rate * (0.017 + 0.0032 * Math.sin(i * firstRate));
    const second = i - rate * (0.029 + 0.0043 * Math.sin(i * secondRate + 1.7));
    output[i] = level * (0.56 * tap(first) + 0.44 * tap(second));
  }
  return output;
}

// Match phrase level with one gain value. Silence and quiet tails don't drive the gain.
function levelPhrase(signal, rate) {
  const block = Math.max(1, Math.round(rate * .10));
  const energies = [];
  let peak = 0;
  let energy = 0;
  for (let i = 0; i < signal.length; i++) {
    const value = signal[i];
    peak = Math.max(peak, Math.abs(value));
    energy += value * value;
    if ((i + 1) % block === 0) {
      energies.push(energy / block);
      energy = 0;
    }
  }
  if (!peak || !energies.length) return signal;
  const gate = Math.max(.00005, .06 * Math.max(...energies));
  const active = energies.filter(power => power >= gate);
  if (!active.length) return signal;
  const rms = Math.sqrt(active.reduce((sum, power) => sum + power, 0) / active.length);
  const gain = Math.min(.46 / peak, 1.38, Math.max(.76, .086 / rms));
  return signal.map(value => gain * value);
}

export function renderOrchestra(input, mood, rate, version = 4, tuned = false) {
  const { room, hall, decay } = rooms[mood];
  const refined = version >= 8 && mood !== 'Raw';
  const direct = compress(input, rate, version);
  const double = version >= 5 && !tuned ? chorus(direct, rate, chorusLevels[mood] * (refined ? .6 : 1)) : [];
  const frames = seconds => Math.max(1, Math.round(seconds * rate));
  const reflections = [[0.013, 0.54], [0.023, 0.35], [0.037, -0.23], [0.048, 0.16]]
    .map(([time, gain]) => [frames(time), gain]);
  const preDelay = frames(0.027);
  const lines = [0.0413, 0.0531, 0.0677, 0.0811].map(time => ({
    data: new Float32Array(frames(time)),
    index: 0,
    damped: 0,
    gain: 10 ** (-3 * time / (decay * (version >= 5 ? 1.2 : 1)))
  }));
  const signs = [1, -1, 1, -1];
  const damping = 1 - Math.exp(-2 * Math.PI * 3900 / rate);
  const bassCut = 1 - Math.exp(-2 * Math.PI * 160 / rate);
  let bass = 0;
  const output = new Float32Array(input.length + frames(orchestraTail(mood, version)));
  const fade = frames(0.25);
  const earlyLevel = room * (refined ? .83 : 1);
  const lateLevel = 0.5 * hall * (refined ? .78 : 1);

  for (let i = 0; i < output.length; i++) {
    let early = 0;
    for (const [offset, gain] of reflections) early += (direct[i - offset] ?? 0) * gain;

    const delayedInput = (direct[i - preDelay] ?? 0) + (double[i - preDelay] ?? 0);
    bass += bassCut * (delayedInput - bass);
    const excitation = delayedInput - bass;
    let reflected = 0;
    let sum = 0;
    for (const [index, line] of lines.entries()) {
      line.damped += damping * (line.data[line.index] - line.damped);
      sum += line.damped;
      reflected += line.damped * signs[index];
    }
    // Orthogonal feedback distributes reflections across four different path lengths.
    for (const [index, line] of lines.entries()) {
      line.data[line.index] = 0.5 * signs[index] * excitation + line.gain * (line.damped - 0.5 * sum);
      line.index = (line.index + 1) % line.data.length;
    }
    const blend = (direct[i] ?? 0) + (double[i] ?? 0) + earlyLevel * early + lateLevel * reflected;
    const end = Math.min(1, (output.length - 1 - i) / fade);
    output[i] = end ** 2 * 0.48 * Math.tanh(blend / 0.48);
  }
  return refined ? levelPhrase(output, rate) : output;
}
