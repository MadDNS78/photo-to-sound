const rooms = {
  Still: { room: 0.19, hall: 0.24, decay: 1.8, tail: 1.5 },
  Depth: { room: 0.20, hall: 0.39, decay: 2.5, tail: 2 },
  Warmth: { room: 0.25, hall: 0.31, decay: 2.1, tail: 1.8 },
  Raw: { room: 0.28, hall: 0.16, decay: 1.45, tail: 1.2 },
  Drift: { room: 0.17, hall: 0.43, decay: 2.7, tail: 2.2 }
};

const chorusLevels = { Still: 0.17, Depth: 0.25, Warmth: 0.22, Raw: 0.12, Drift: 0.31 };

const performanceSpaces = {
  Still: { room: .95, hall: .70, decay: 1.16, preDelay: .029, echoTime: .174, echoLevel: .078, feedback: .20, motion: .10, tail: .35 },
  Depth: { room: .94, hall: .99, decay: 1.24, preDelay: .044, echoTime: .284, echoLevel: .135, feedback: .31, motion: .16, tail: .65 },
  Warmth: { room: 1.08, hall: .81, decay: 1.19, preDelay: .031, echoTime: .219, echoLevel: .145, feedback: .27, motion: .14, tail: .45 },
  Raw: { room: .91, hall: .56, decay: 1.07, preDelay: .023, echoTime: .132, echoLevel: .068, feedback: .15, motion: .06, tail: 0 },
  Drift: { room: .88, hall: 1.05, decay: 1.27, preDelay: .048, echoTime: .337, echoLevel: .21, feedback: .38, motion: .23, tail: .9 }
};

const warmPianoHall = { ...performanceSpaces.Warmth, hall: 1.42, decay: 2.7, preDelay: .062, motion: .21, tail: 3.45 };

const driftAirSpace = { ...performanceSpaces.Drift, room: .76, hall: 1.34, decay: 1.48, echoLevel: .15 };
const rawCloseRoom = { ...performanceSpaces.Raw, room: .70, hall: .35, echoLevel: .028, motion: .025 };

function performanceSpace(mood, version) {
  if (version >= 16 && mood === 'Drift') return driftAirSpace;
  if (version >= 16 && mood === 'Raw') return rawCloseRoom;
  return version >= 15 && mood === 'Warmth' ? warmPianoHall : performanceSpaces[mood];
}

export function orchestraTail(mood, version) {
  const base = (rooms[mood]?.tail ?? 0) * (version >= 5 ? 1.35 : 1);
  return version >= 10 ? base + (performanceSpace(mood, version)?.tail ?? 0) : base;
}

export function compress(input, rate, version = 4) {
  const smooth = seconds => 1 - Math.exp(-1 / (seconds * rate));
  const spacious = version >= 10;
  const attack = smooth(spacious ? 0.027 : 0.018);
  const release = smooth(spacious ? 0.24 : 0.18);
  const threshold = spacious ? -18 : version >= 6 ? -16 : -20;
  const knee = 8;
  const slope = 1 - 1 / (spacious ? 1.55 : version >= 6 ? 1.65 : 2.4);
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
    return value * smoothedGain * (spacious ? 1.48 : 1.55);
  });
}

function readDelay(input, position) {
  const index = Math.floor(position);
  const left = input[index] ?? 0;
  return left + ((input[index + 1] ?? 0) - left) * (position - index);
}

function chorus(input, rate, level) {
  const firstRate = 2 * Math.PI * 0.23 / rate;
  const secondRate = 2 * Math.PI * 0.34 / rate;
  const output = new Float32Array(input.length + Math.ceil(rate * 0.036));
  for (let i = 0; i < output.length; i++) {
    const first = i - rate * (0.017 + 0.0032 * Math.sin(i * firstRate));
    const second = i - rate * (0.029 + 0.0043 * Math.sin(i * secondRate + 1.7));
    output[i] = level * (0.56 * readDelay(input, first) + 0.44 * readDelay(input, second));
  }
  return output;
}

const pianoDelay = {
  first: .167, second: .303, firstDepth: .0045, secondDepth: .007, firstRate: .17, secondRate: .29,
  cutoff: 1850, feedback: .42, wet: .36
};

const warmPianoDelay = {
  first: .233, second: .416, firstDepth: .006, secondDepth: .009, firstRate: .13, secondRate: .21,
  cutoff: 1650, feedback: .64, wet: .48
};

// Keep the original attack in front and let the filtered repeats spread underneath it.
export function mixPianoSpace(output, piano, rate, version = 14) {
  const hasLongTail = version >= 15;
  const settings = hasLongTail ? warmPianoDelay : pianoDelay;
  const delay = new Float32Array(piano.length);
  const firstRate = 2 * Math.PI * settings.firstRate / rate;
  const secondRate = 2 * Math.PI * settings.secondRate / rate;
  const damping = 1 - Math.exp(-2 * Math.PI * settings.cutoff / rate);
  const bassCut = 1 - Math.exp(-2 * Math.PI * 140 / rate);
  const fade = Math.max(1, .14 * rate);
  let dark = 0;
  let bass = 0;
  for (let i = 0; i < piano.length; i++) {
    const first = i - rate * (settings.first + settings.firstDepth * Math.sin(i * firstRate));
    const second = i - rate * (settings.second + settings.secondDepth * Math.sin(i * secondRate + 1.4));
    const repeats = .60 * readDelay(delay, first) + .40 * readDelay(delay, second);
    bass += bassCut * (repeats - bass);
    dark += damping * (repeats - bass - dark);
    delay[i] = piano[i] + settings.feedback * dark;
    const wetFade = hasLongTail ? Math.min(1, (piano.length - 1 - i) / fade) : 1;
    output[i] += piano[i] + settings.wet * dark * wetFade;
  }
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

export function renderOrchestra(input, mood, rate, version = 4, tuned = false, swells) {
  const { room, hall, decay } = rooms[mood];
  const refined = version >= 8 && (mood !== 'Raw' || version >= 12);
  const space = version >= 10 && (mood !== 'Raw' || tuned || version >= 12) ? performanceSpace(mood, version) : null;
  const direct = compress(input, rate, space ? version : Math.min(version, 9));
  const double = space ? chorus(direct, rate, space.motion)
    : version >= 5 && !tuned ? chorus(direct, rate, chorusLevels[mood] * (refined ? .6 : 1)) : [];
  const frames = seconds => Math.max(1, Math.round(seconds * rate));
  const echo = space ? new Float32Array(frames(space.echoTime)) : null;
  const echoDamping = 1 - Math.exp(-2 * Math.PI * 2300 / rate);
  const echoBassCut = 1 - Math.exp(-2 * Math.PI * 185 / rate);
  let echoIndex = 0;
  let echoTone = 0;
  let echoBass = 0;
  const reflections = [[0.013, 0.54], [0.023, 0.35], [0.037, -0.23], [0.048, 0.16]]
    .map(([time, gain]) => [frames(time), gain]);
  const preDelay = frames(space?.preDelay ?? 0.027);
  const hallDecay = decay * (version >= 5 ? 1.2 : 1);
  const lines = [0.0413, 0.0531, 0.0677, 0.0811].map(time => ({
    data: new Float32Array(frames(time)),
    index: 0,
    damped: 0,
    gain: 10 ** (-3 * time / (space ? hallDecay * space.decay : hallDecay))
  }));
  const signs = [1, -1, 1, -1];
  const damping = 1 - Math.exp(-2 * Math.PI * 3900 / rate);
  const bassCut = 1 - Math.exp(-2 * Math.PI * 160 / rate);
  let bass = 0;
  const output = new Float32Array(input.length + frames(orchestraTail(mood, version)));
  const fade = frames(0.25);
  const earlyLevel = room * (space?.room ?? (refined ? .83 : 1));
  const lateLevel = space ? hall * space.hall : 0.5 * hall * (refined ? .78 : 1);

  for (let i = 0; i < output.length; i++) {
    let early = 0;
    for (const [offset, gain] of reflections) early += (direct[i - offset] ?? 0) * gain;

    if (echo) {
      // Damped repeats stay clear of the original low notes and decay between gestures.
      const dry = direct[i] ?? 0;
      echoBass += echoBassCut * (dry - echoBass);
      echoTone += echoDamping * (echo[echoIndex] - echoTone);
      echo[echoIndex] = dry - echoBass + echoTone * space.feedback;
      echoIndex = (echoIndex + 1) % echo.length;
    }

    // Engine 10 modulates only the hall send. The direct pitch stays intact.
    const delayed = (direct[i - preDelay] ?? 0) + (double[i - preDelay] ?? 0);
    const delayedInput = space ? delayed + echoTone * .22 + (swells?.[i - preDelay] ?? 0) : delayed;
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
    const extra = space ? space.echoLevel * echoTone : (double[i] ?? 0);
    const blend = (direct[i] ?? 0) + extra + earlyLevel * early + lateLevel * reflected;
    const end = Math.min(1, (output.length - 1 - i) / fade);
    output[i] = end ** 2 * 0.48 * Math.tanh(blend / 0.48);
  }
  return refined ? levelPhrase(output, rate) : output;
}
