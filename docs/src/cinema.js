import { SAMPLE_RATE } from './engine.js';
import { instrumentEvents, instrumentPlan, renderInstruments } from './instruments.js';
import { CAPTURE_MUSIC, hzToMidi, midiToHz } from './music.js';
import { dMinor7 } from './dust.js';
import { readingAt, scanPlan } from './scan.js';
import { STYLES, styleParts } from './styles.js';

// Listen engines 2 to 4 share the arrangement. Engine 3 plays breakbeats everywhere.
// Engine 4 lets Pulse choose between its straight machine beat and the break.
// Engine 5 lets the character of the photograph set tempo, density, range, tone and the bar of the peak.
// Engine 6 plays each profile in one of six styles, chosen by the colours of the photograph.
// Engine 7 gives Drift a sounding bass line and weather.
// Eight bars with an arc: opening, build, peak and release.
// Every decision comes from the measured contour and the chosen take, so a render is reproducible.
const TAKES = 4;
export const LISTEN_ENGINE = 7;
const forms = {
  dust: { bpm: 80, mood: 'Warmth', lead: 'piano', source: 2.1, pad: .62, bass: .5, verb: .85 },
  pulse: { bpm: 96, lead: 'synth', source: 1, pad: .6, bass: .5, verb: .8 },
  drift: { bpm: 72, mood: 'Drift', lead: 'clarinet', source: 1.7, pad: .62, bass: .46, verb: 1 }
};
const bars = 8;
const tail = 5.2;
const instruments = 17;
const tau = 2 * Math.PI;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const frameAt = time => Math.round(time * SAMPLE_RATE);
const smooth = value => { const x = clamp(value); return x * x * (3 - 2 * x); };

// Bars before and after the peak map onto the original arc, whose peak sits in bar 4.
const arcBar = (bar, peak) => bar < peak ? bar * 4 / peak : 4 + (bar - peak) * 4 / (bars - peak);
const tempos = { dust: [70, 92], pulse: [86, 118], drift: [58, 82] };
const between = ([low, high], mix) => low + (high - low) * mix;

function random(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

function signature(samples, take) {
  let hash = 2166136261;
  for (const value of samples) hash = Math.imul(hash ^ Math.round((value + 1) * 512), 16777619);
  return (hash ^ Math.imul(take, 0x9e3779b1)) >>> 0;
}

// Root first. Pitch classes stay inside the selected key.
const chords = {
  minor: {
    Am: [9, 0, 4, 11], F: [5, 9, 0, 4], C: [0, 4, 7, 2], G: [7, 11, 2, 4], Dm: [2, 5, 9, 0], Em: [4, 7, 11, 2]
  },
  dm7: { D: [2, 5, 9, 0], F: [5, 9, 0, 2], A: [9, 0, 2, 5], C: [0, 5, 9, 2] },
  lydian: { A: [9, 1, 4, 8], B: [11, 3, 6, 1], E: [4, 8, 11, 6], Fsm: [6, 9, 1, 4], Csm: [1, 4, 8, 11], Gsm: [8, 11, 3, 6] },
  phrygian: { Em: [4, 7, 11, 2], F: [5, 9, 0, 4], G: [7, 11, 2, 9], Am: [9, 0, 4, 11], C: [0, 4, 7, 11], Dm: [2, 5, 9, 0] }
};
// Each quarter of the picture picks the left chord when its contour lies low and the right one when it lies high.
const progressions = {
  minor: [
    [['Am', 'Am'], ['F', 'C'], ['Dm', 'C'], ['Em', 'G']],
    [['Am', 'Am'], ['Dm', 'G'], ['F', 'C'], ['G', 'Em']],
    [['F', 'F'], ['Em', 'G'], ['Am', 'C'], ['Dm', 'G']],
    [['Dm', 'Dm'], ['Am', 'C'], ['F', 'F'], ['G', 'Em']]
  ],
  dm7: [
    [['D', 'D'], ['F', 'A'], ['A', 'C'], ['C', 'F']],
    [['D', 'D'], ['C', 'F'], ['F', 'A'], ['A', 'C']],
    [['F', 'F'], ['C', 'A'], ['D', 'D'], ['A', 'C']],
    [['A', 'A'], ['D', 'F'], ['C', 'C'], ['F', 'A']]
  ],
  lydian: [
    [['A', 'A'], ['Fsm', 'B'], ['A', 'E'], ['Csm', 'B']],
    [['A', 'A'], ['B', 'Gsm'], ['Fsm', 'Csm'], ['E', 'B']],
    [['Fsm', 'Fsm'], ['A', 'B'], ['A', 'E'], ['B', 'Gsm']],
    [['E', 'E'], ['B', 'Csm'], ['A', 'A'], ['Fsm', 'B']]
  ],
  phrygian: [
    [['Em', 'Em'], ['F', 'F'], ['Am', 'C'], ['F', 'Dm']],
    [['Em', 'Em'], ['Am', 'Dm'], ['F', 'F'], ['G', 'C']],
    [['F', 'F'], ['Em', 'G'], ['F', 'C'], ['Dm', 'Em']],
    [['Am', 'Am'], ['F', 'F'], ['Em', 'G'], ['F', 'Dm']]
  ]
};

// Phrygian keeps a five-note melody around its low second and holds the root under the chords.
const keys = {
  minor: { music: CAPTURE_MUSIC },
  dm7: { music: dMinor7 },
  lydian: { music: { ...CAPTURE_MUSIC, root: 9, scale: 'lydian' } },
  phrygian: { music: { ...CAPTURE_MUSIC, root: 4, scale: 'phrygian', steps: [0, 1, 3, 7, 8] }, pedal: 40 }
};

function harmony(samples, tuning, take) {
  const size = samples.length / 4;
  const heights = Array.from({ length: 4 }, (_, i) => {
    const part = samples.slice(Math.floor(i * size), Math.floor((i + 1) * size));
    return part.reduce((sum, value) => sum + value, 0) / part.length;
  });
  const middle = heights.reduce((sum, value) => sum + value, 0) / 4;
  return progressions[tuning][take - 1].map((pair, i) => {
    const name = pair[heights[i] > middle ? 1 : 0];
    const tones = chords[tuning][name];
    const center = 57 + 5 * clamp(heights[i], -1, 1);
    const near = (tone, target) => tone + 12 * Math.round((target - tone) / 12);
    // Open voicing: lift any note that would crowd its lower neighbour.
    const voicing = [];
    for (const note of tones.map((tone, j) => near(tone, center + (j - 1.5) * 4.6)).sort((a, b) => a - b)) {
      let open = note;
      while (voicing.some(other => Math.abs(other - open) < 3)) open += 12;
      voicing.push(open);
    }
    voicing.sort((a, b) => a - b);
    return { name, tones, voicing, root: keys[tuning].pedal && ['F', 'Dm'].includes(name) ? keys[tuning].pedal : 33 + (tones[0] + 3) % 12, height: heights[i] };
  });
}

// ---- Synthesis. Pads and hall run at half rate: both are filtered well below its limit.

function saw(phase, step) {
  let value = 2 * phase - 1;
  if (phase < step) { const x = phase / step; value -= x + x - x * x - 1; }
  else if (phase > 1 - step) { const x = (phase - 1) / step; value -= x * x + x + x + 1; }
  return value;
}

const half = SAMPLE_RATE / 2;

// Three drifting oscillators per note, spread over the stereo field, through a slowly opening filter.
function playPad(left, right, notes, start, length, level, open, close, attack, release) {
  const first = Math.round(start * half);
  const frames = Math.min(left.length - first, Math.round((length + release) * half));
  const voices = notes.flatMap((note, i) => [-.0052, .0007, .0047].map((detune, j) => ({
    phase: (i * .37 + j * .29) % 1, step: midiToHz(note) * (1 + detune) / half,
    left: [.86, .6, .3][(i + j) % 3], right: [.3, .6, .86][(i + j) % 3]
  })));
  const gain = level / Math.sqrt(voices.length);
  let l1 = 0, l2 = 0, r1 = 0, r2 = 0;
  for (let i = 0; i < frames; i++) {
    const age = i / half;
    let l = 0, r = 0;
    for (const voice of voices) {
      voice.phase += voice.step;
      if (voice.phase >= 1) voice.phase--;
      const value = saw(voice.phase, voice.step);
      l += value * voice.left;
      r += value * voice.right;
    }
    const sweep = smooth(age / (length * .8));
    const cutoff = (open + (close - open) * sweep) * (1 + .13 * Math.sin(age * 1.7 + start));
    const k = 1 - Math.exp(-tau * cutoff / half);
    l1 += k * (l - l1); l2 += k * (l1 - l2);
    r1 += k * (r - r1); r2 += k * (r1 - r2);
    const envelope = smooth(age / attack) * smooth((length + release - age) / release);
    left[first + i] += l2 * envelope * gain;
    right[first + i] += r2 * envelope * gain;
  }
}

// Two more voices for the sequence: a struck glass and a hollow reed-like square.
function chime(left, right, voice, note, time, length, level, cutoff, pan) {
  const start = frameAt(time);
  const glass = voice === 'glass', release = glass ? .5 : .14;
  const frames = Math.min(left.length - start, frameAt(length + release));
  const step = midiToHz(note) / SAMPLE_RATE;
  const k = 1 - Math.exp(-tau * Math.min(9000, cutoff) / SAMPLE_RATE);
  let low = 0, tone = 0;
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE, at = tau * step * i;
    const wave = glass
      ? .62 * Math.sin(at + 1.5 * Math.exp(-7 * age) * Math.sin(3.01 * at)) + .16 * Math.sin(2 * at) * Math.exp(-5 * age)
      : .7 * (Math.sin(at) + Math.sin(3 * at) / 3 + Math.sin(5 * at) / 5 + Math.sin(7 * at) / 8);
    low += k * (wave - low);
    tone += k * (low - tone);
    const value = tone * level * Math.min(1, age / .004) * (glass ? Math.exp(-2.6 * age) : .35 + .65 * Math.exp(-5 * age)) * smooth((length + release - age) / release);
    left[start + i] += value * (1 - .55 * Math.max(0, pan));
    right[start + i] += value * (1 + .55 * Math.min(0, pan));
  }
}

function pluck(left, right, note, time, length, level, cutoff, pan) {
  const start = frameAt(time);
  const release = .16;
  const frames = Math.min(left.length - start, frameAt(length + release));
  const step = midiToHz(note) / SAMPLE_RATE;
  let a = 0, b = .4, low = 0, tone = 0;
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE;
    a += step * 1.0022; if (a >= 1) a--;
    b += step * .9979; if (b >= 1) b--;
    const k = 1 - Math.exp(-tau * cutoff * (.28 + .95 * Math.exp(-9 * age)) / SAMPLE_RATE);
    low += k * (.5 * (saw(a, step) + saw(b, step)) - low);
    tone += k * (low - tone);
    const value = tone * level * Math.min(1, age / .004) * (.3 + .7 * Math.exp(-4.5 * age)) * smooth((length + release - age) / release);
    left[start + i] += value * (1 - .55 * Math.max(0, pan));
    right[start + i] += value * (1 + .55 * Math.min(0, pan));
  }
}

// The second and third partials keep the line readable on a phone speaker.
function playBass(output, note, time, length, level) {
  const start = frameAt(time);
  const frames = Math.min(output.length - start, frameAt(length + .12));
  const step = tau * midiToHz(note) / SAMPLE_RATE;
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE;
    const wave = Math.sin(i * step) + (.3 + .25 * Math.exp(-5 * age)) * Math.sin(2 * i * step) + .13 * Math.sin(3 * i * step);
    output[start + i] += level * Math.tanh(1.15 * wave) * Math.min(1, age / .012) * smooth((length + .12 - age) / .12);
  }
}

// Eight diffused lines with damped feedback. Left and right read different line signs.
function hall(left, right, seconds, cutoff) {
  const times = [.0371, .0433, .0497, .0571, .0643, .0719, .0797, .0887];
  const lines = times.map(time => {
    const size = Math.round(time * 1.35 * half);
    return { data: new Float32Array(size), at: 0, damp: 0, gain: 10 ** (-3 * size / half / seconds) };
  });
  const diffusers = [[.0047, .7], [.0089, .66], [.0131, .6]].map(([time, gain]) =>
    ({ l: new Float32Array(Math.round(time * half)), r: new Float32Array(Math.round(time * 1.09 * half)), i: 0, j: 0, gain }));
  const wetLeft = new Float32Array(left.length), wetRight = new Float32Array(left.length);
  const damping = 1 - Math.exp(-tau * cutoff / half);
  const lowCut = 1 - Math.exp(-tau * 240 / half);
  const delay = Math.round(.034 * half);
  const out = new Float64Array(8);
  let bassLeft = 0, bassRight = 0;
  for (let i = 0; i < left.length; i++) {
    let l = left[i - delay] ?? 0, r = right[i - delay] ?? 0;
    bassLeft += lowCut * (l - bassLeft); l -= bassLeft;
    bassRight += lowCut * (r - bassRight); r -= bassRight;
    for (const stage of diffusers) {
      const heldLeft = stage.l[stage.i], heldRight = stage.r[stage.j];
      const inLeft = l + stage.gain * heldLeft, inRight = r + stage.gain * heldRight;
      stage.l[stage.i] = inLeft; stage.r[stage.j] = inRight;
      l = heldLeft - stage.gain * inLeft; r = heldRight - stage.gain * inRight;
      if (++stage.i === stage.l.length) stage.i = 0;
      if (++stage.j === stage.r.length) stage.j = 0;
    }
    let sum = 0;
    for (let n = 0; n < 8; n++) {
      const line = lines[n];
      line.damp += damping * (line.data[line.at] - line.damp);
      out[n] = line.damp * line.gain;
      sum += out[n];
    }
    for (let n = 0; n < 8; n++) {
      const line = lines[n];
      line.data[line.at] = (n % 2 ? r : l) + out[n] - sum * .25;
      if (++line.at === line.data.length) line.at = 0;
    }
    wetLeft[i] = .5 * (out[0] - out[3] + out[4] - out[7] + .5 * (out[1] + out[6]));
    wetRight[i] = .5 * (out[1] - out[2] + out[5] - out[6] + .5 * (out[0] + out[7]));
  }
  return [wetLeft, wetRight];
}

const reduce = input => Float32Array.from({ length: Math.ceil(input.length / 2) }, (_, i) =>
  .25 * (input[2 * i - 1] ?? 0) + .5 * input[2 * i] + .25 * (input[2 * i + 1] ?? 0));

function addHalf(output, input, gain) {
  for (let i = 0; i < output.length; i++) {
    const at = i >> 1;
    output[i] += gain * (i % 2 ? .5 * (input[at] + (input[at + 1] ?? 0)) : input[at]);
  }
}

// ---- Engine 7: Drift stands in the weather.

// A bowed, slightly torn bass. The sine carries, the driven saw above it scratches and stays audible on small speakers.
function playGrowl(output, note, time, length, level, grit, noise) {
  const start = frameAt(time), release = .55;
  const frames = Math.min(output.length - start, frameAt(length + release));
  const step = midiToHz(note) / SAMPLE_RATE;
  let a = 0, b = .3, low = 0, body = 0, dust = 0;
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE;
    a += step * 1.0016; if (a >= 1) a--;
    b += step * .9985; if (b >= 1) b--;
    // The bow leans in and out, so a held note keeps moving.
    const lean = .5 + .5 * Math.sin(age * 1.9 + note);
    const k = 1 - Math.exp(-tau * (170 + (260 + 520 * grit) * lean * Math.exp(-.25 * age)) / SAMPLE_RATE);
    dust += .3 * (noise() - dust);
    const edge = Math.tanh((1.6 + 3.2 * grit) * (.5 * (saw(a, step) + saw(b, step)) + .5 * grit * dust * (.4 + a)));
    low += k * (edge - low);
    body += k * (low - body);
    const value = .72 * Math.sin(tau * step * i) + .16 * Math.sin(2 * tau * step * i) + (.42 + .5 * grit) * body;
    output[start + i] += level * value * smooth(age / .09) * smooth((length + release - age) / release);
  }
}

// A hum that never stops: two slightly detuned lows that beat slowly, with a trace of the octave for small speakers.
function playHum(output, note, time, length, level) {
  const start = frameAt(time), fade = .9;
  const frames = Math.min(output.length - start, frameAt(length + fade));
  const step = tau * midiToHz(note) / SAMPLE_RATE, drift = tau * .21 / SAMPLE_RATE;
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE;
    const low = Math.sin((step + drift) * i) + Math.sin((step - drift) * i);
    const value = .5 * Math.tanh(1.3 * low) + .16 * Math.sin(2 * step * i + .4) + .07 * Math.sin(3 * step * i);
    output[start + i] += level * value * smooth(age / fade) * smooth((length + fade - age) / fade);
  }
}

// Rain, wind, distant thunder and a little sun. All of it follows the line, the energy and the light of the picture.
function weather(plan, { frames, phrase, peak, storm, sun, seed, chordAt, section }) {
  const rand = random(seed ^ 0x3ad8025f), noise = () => 2 * rand() - 1;
  const left = new Float32Array(frames), right = new Float32Array(frames);
  const summit = phrase * peak / bars;
  const heights = plan.events.map(event => event.y), high = Math.min(...heights), range = Math.max(.02, Math.max(...heights) - high);
  let airL = 0, airR = 0, floorL = 0, floorR = 0, wind = 0, wander = 0, band = 0, gust = .4, wet = .4;
  for (let i = 0; i < frames; i++) {
    const time = i / SAMPLE_RATE;
    if (i % 512 === 0) {
      const event = plan.events[readingAt(plan, time / plan.duration).index];
      // The wind climbs with the ridge. Rain stays even: a swelling veil would sound like surf.
      gust += .008 * (1 - (event.y - high) / range - gust);
      wet += .004 * (.55 + .2 * event.contrast - wet);
    }
    const edge = smooth(time / 2.2) * smooth((frames / SAMPLE_RATE - time) / 4.6);
    airL += .52 * (noise() - airL); airR += .52 * (noise() - airR);
    floorL += .13 * (airL - floorL); floorR += .13 * (airR - floorR);
    const rain = (.045 + .075 * storm) * wet * edge;
    wind += .05 * (noise() - wind);
    const k = 1 - Math.exp(-tau * (150 + 520 * gust + 90 * Math.sin(time * .53)) / SAMPLE_RATE);
    wander += k * (wind - wander);
    band += .006 * (wander - band);
    const blow = (.2 + .5 * storm) * (.35 + .65 * gust) * edge * (wander - band);
    const lean = .3 * Math.sin(time * .37);
    left[i] += rain * (airL - floorL) + blow * (1 - lean);
    right[i] += rain * (airR - floorR) + blow * (1 + lean);
  }
  // A few single drops close to the ear. Many, or drops that chirp upward, would sound like a brook.
  const drops = Math.round(phrase * (1.2 + 3.8 * storm));
  for (let n = 0; n < drops; n++) {
    const start = frameAt(1 + rand() * (phrase + 1)), pitch = 1100 + 2900 * rand() ** 2, rate = 150 + 200 * rand();
    const level = (.014 + .036 * rand() ** 3), pan = rand();
    for (let i = 0; i < 1800 && start + i < frames; i++) {
      const age = i / SAMPLE_RATE;
      const value = level * Math.min(1, age / .0008) * Math.sin(tau * pitch * age) * Math.exp(-rate * age);
      left[start + i] += value * (1 - pan); right[start + i] += value * pan;
    }
  }
  // Thunder: far away at first, overhead at the peak. Calm pictures only hear it from a distance.
  function thunder(time, level, close, side) {
    const start = frameAt(time), length = frameAt(5.5);
    const claps = Array.from({ length: 5 }, (_, i) => ({ at: (i ? .15 + 2.4 * rand() : 0), size: i ? .25 + .6 * rand() : 1 }));
    let one = 0, two = 0, crack = 0;
    for (let i = 0; i < length && start + i < frames; i++) {
      const age = i / SAMPLE_RATE;
      let roll = 0;
      for (const clap of claps) if (age > clap.at) roll += clap.size * smooth((age - clap.at) / .07) * Math.exp(-1.5 * (age - clap.at));
      const white = noise();
      const k = 1 - Math.exp(-tau * (70 + 230 * close * Math.exp(-1.3 * age)) / SAMPLE_RATE);
      one += k * (white - one); two += k * (one - two);
      crack += .22 * (white - crack);
      const value = level * smooth((5.5 - age) / 1.6) * (7.5 * two * roll + .32 * close * (crack - one) * Math.exp(-7 * age));
      left[start + i] += value * (1 - .4 * Math.max(0, side)); right[start + i] += value * (1 + .4 * Math.min(0, side));
    }
  }
  thunder(section * .5, .2 + .16 * storm, .1, -.7);
  thunder(summit + .04, .26 + .42 * storm, .25 + .75 * storm, .2);
  if (storm > .45) thunder(Math.min(phrase - 1, summit + section * 1.1), .4 * storm, .35, .8);
  // Sun behind the haze: high chord tones that glitter after the peak.
  if (sun > .05) {
    for (let start = summit; start < phrase - .1; start += section) {
      chordAt(start).tones.forEach((tone, n) => {
        const step = tau * midiToHz(84 + (tone + 12 - 9) % 12 - 3) / SAMPLE_RATE, first = frameAt(start), length = frameAt(section + 2.5);
        for (let i = 0; i < length && first + i < frames; i++) {
          const age = i / SAMPLE_RATE;
          const value = .011 * sun * smooth(age / 2) * smooth((section + 2.5 - age) / 2.5) * Math.sin(step * i) * (.55 + .45 * Math.sin(age * (2.1 + n * .7) + n * 2));
          left[first + i] += value * (n % 2 ? .4 : 1); right[first + i] += value * (n % 2 ? 1 : .4);
        }
      });
    }
  }
  return { left, right };
}

// ---- Drums, rendered once and placed with a velocity.

function hit(seconds, voice) {
  const frames = frameAt(seconds);
  const output = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const age = i / SAMPLE_RATE;
    output[i] = voice(age) * Math.min(1, age / .0012) * Math.min(1, (frames - 1 - i) / (.012 * SAMPLE_RATE));
  }
  return output;
}

function drumKit(rand) {
  const noise = () => 2 * rand() - 1;
  function coloured(low, high) {
    let a = 0, b = 0;
    const ka = 1 - Math.exp(-tau * high / SAMPLE_RATE), kb = 1 - Math.exp(-tau * low / SAMPLE_RATE);
    return () => { a += ka * (noise() - a); b += kb * (a - b); return a - b; };
  }
  const sweep = (age, end, drop, rate) => tau * (end * age + drop / rate * (1 - Math.exp(-rate * age)));
  const click = coloured(1200, 6000);
  const kick = hit(.62, age => Math.tanh(1.9 * Math.sin(sweep(age, 50, 150, 34)) * Math.exp(-5.6 * age)) * .82
    + .5 * click() * Math.exp(-190 * age));
  const rattle = coloured(900, 7800), body = coloured(180, 1500);
  const snare = hit(.42, age => .5 * Math.sin(sweep(age, 176, 70, 60)) * Math.exp(-19 * age)
    + 1.05 * rattle() * Math.exp(-13 * age) + .8 * body() * Math.exp(-21 * age));
  const second = coloured(1100, 6800);
  const clap = hit(.38, age => 1.5 * second() * (Math.exp(-15 * Math.max(0, age - .026)) * (age > .026 ? 1 : 0)
    + .7 * Math.exp(-150 * (age % .013)) * (age < .026 ? 1 : 0)));
  const hats = [0, 1, 2].map(i => {
    const air = coloured(6200 + 500 * i, 15000);
    return hit(.09, age => .95 * air() * Math.exp(-(62 - 7 * i) * age));
  });
  const wide = coloured(5600, 14000);
  const open = hit(.34, age => .8 * wide() * Math.exp(-10 * age));
  const rim = hit(.12, age => .55 * Math.sin(tau * 830 * age) * Math.exp(-62 * age) + .4 * Math.sin(tau * 415 * age) * Math.exp(-46 * age));
  const skin = coloured(60, 620);
  const drum = hit(1.5, age => .9 * Math.sin(sweep(age, 57, 46, 17)) * Math.exp(-3.4 * age) + 1.3 * skin() * Math.exp(-15 * age));
  const tom = hit(.7, age => .75 * Math.sin(sweep(age, 96, 60, 20)) * Math.exp(-7 * age) + .5 * skin() * Math.exp(-28 * age));
  const deep = coloured(20, 210);
  const impact = hit(3.4, age => Math.tanh(1.5 * Math.sin(sweep(age, 32, 44, 5)) * Math.exp(-1.35 * age)) * .85 + 1.8 * deep() * Math.exp(-2.6 * age));
  return { kick, snare, clap, hats, open, rim, drum, tom, impact, reversed: snare.slice().reverse() };
}

// Two-bar cycles in sixteenths. Ghosts are quiet strokes around the backbeat.
const beats = {
  classic: { swing: .15, kick: [[0, 10], [0, 7, 10]], snare: [4, 12], ghost: [15], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  punch: { swing: .12, kick: [[0, 6, 10], [0, 3, 10]], snare: [4, 12], ghost: [7, 15], hat: [0, 2, 4, 6, 8, 10, 12, 14], weight: 1.12 },
  break: { swing: .2, kick: [[0, 2, 10], [0, 2, 11, 13]], snare: [4, 12], ghost: [7, 9, 15], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  half: { swing: .08, kick: [[0, 3], [0, 6, 14]], snare: [8], ghost: [13], hat: [0, 4, 6, 8, 12, 14], weight: 1.16 },
  reverse: { swing: .1, kick: [[0, 6], [0, 10]], snare: [4, 12], ghost: [], hat: [2, 6, 10, 14], reverse: true },
  pulse: { swing: 0, kick: [[0, 4, 8, 12], [0, 4, 8, 12, 14]], snare: [4, 12], ghost: [], hat: [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15], open: [2, 6, 10, 14], clap: true },
  drift: { swing: 0, kick: [], snare: [], ghost: [], hat: [], drum: [[0, 11], [0, 6, 14]], rim: [8] }
};

function drums(arrangement, pattern) {
  const { plan, form, id, seed, take, frames } = arrangement;
  const beat = beats[id === 'dust' ? pattern : id];
  const rand = random(seed ^ 0x51f15e);
  const kit = arrangement.kit ??= drumKit(random(8917));
  const left = new Float32Array(frames), right = new Float32Array(frames);
  const send = new Float32Array(frames), key = new Float32Array(frames);
  const hits = [];
  const sixteenth = 15 / form.bpm;
  const phrase = plan.phrase;
  const { peak, motion } = arrangement;

  function place(sound, time, level, pan = 0, wet = 0) {
    const start = frameAt(time);
    for (let i = Math.max(0, -start); i < sound.length && start + i < frames; i++) {
      const value = sound[i] * level;
      left[start + i] += value * (1 - Math.max(0, pan));
      right[start + i] += value * (1 + Math.min(0, pan));
      send[start + i] += value * wet;
    }
  }
  function mark(time, kind, strength, reverse = false) {
    hits.push({ time: frameAt(time) / SAMPLE_RATE, kick: kind === 'kick', snare: kind === 'snare', hat: kind === 'hat', strength: clamp(strength, .3, 1), reverse });
  }

  for (let step = 0; step < bars * 16; step++) {
    const bar = step >> 4, slot = step % 16;
    const swing = step % 2 ? beat.swing * sixteenth : 0;
    const late = step ? (rand() - .5) * .006 : 0;
    const time = step * sixteenth + swing;
    const reading = readingAt(plan, time / plan.duration);
    const event = plan.events[reading.index];
    // Edge contrast and bends in the contour decide how hard the kit is played.
    const image = clamp(event.contrast * .8 + event.curvature + .25 * Math.min(1, Math.abs(event.slope)));
    const arc = [.72, .86, .92, .95, 1, 1, 1, .97][Math.floor(arcBar(bar, peak))];
    const force = arc * (.8 + .2 * image);
    const fill = (bar === peak - 1 || bar === 7) && slot >= 12;
    // A breath before the peak.
    const pause = bar === peak - 1 && slot >= 14;
    if (beat.drum) {
      const extra = bar >= peak && image > .4 && slot === 8;
      if (beat.drum[bar % 2].includes(slot) || extra) {
        place(kit.drum, time + late, .5 * force, 0, .55);
        mark(time, 'kick', force);
      }
      if (bar >= 2 && beat.rim.includes(slot)) { place(kit.rim, time, .12 * force, .35, .8); mark(time, 'snare', force * .6); }
      if (fill && slot % 2 === 0 && !pause) { place(kit.tom, time, (.16 + .04 * (slot - 12)) * force, slot % 4 ? .3 : -.3, .6); mark(time, 'snare', force * .5); }
      continue;
    }
    // The machine keeps its four on the floor. A restless line adds pickups and sixteenths, a calm one leaves air.
    const machine = id === 'pulse' && motion !== null;
    const kicks = machine ? [0, 4, 8, 12, ...(bar % 2 ? motion > .66 ? [7, 14] : motion > .33 ? [14] : [] : motion > .66 ? [10] : [])]
      : beat.kick[(bar + (take > 2 ? 1 : 0)) % 2];
    const hat = !machine || motion > .5 ? beat.hat : motion > .25 ? [0, 4, 7, 8, 12, 15] : [4, 12];
    if ((kicks.includes(slot) || (id === 'dust' && slot === 7 && image > .62 && bar > 3)) && !pause) {
      const strength = force * (slot ? .88 : 1) * (beat.weight ?? 1);
      place(kit.kick, time, .62 * strength);
      const start = frameAt(time);
      for (let i = 0; i < frameAt(.3) && start + i < frames; i++) {
        const age = i / SAMPLE_RATE;
        key[start + i] = Math.max(key[start + i], Math.min(1, age / .004) * Math.exp(-10 * age));
      }
      mark(time, 'kick', strength);
    }
    if (bar && beat.snare.includes(slot) && !pause) {
      const sound = beat.clap ? kit.clap : kit.snare;
      if (beat.reverse) {
        const lead = Math.min(kit.reversed.length / SAMPLE_RATE, time);
        place(kit.reversed, time - kit.reversed.length / SAMPLE_RATE, .34 * force, 0, .3);
        if (lead > 0) mark(time, 'snare', force, true);
        place(kit.snare, time, .3 * force, 0, .4);
      } else {
        place(sound, time + (beat.clap ? 0 : .004), .47 * force * (beat.weight ?? 1), 0, .34);
        mark(time, 'snare', force);
      }
    }
    if (bar && beat.ghost.includes(slot) && !fill && rand() < .55 + .45 * image) {
      place(kit.snare, time + late, .085 * force * (.7 + .6 * rand()), .12, .25);
      mark(time, 'snare', .32);
    }
    if (fill && !pause && id !== 'pulse') {
      const sound = (slot + take) % 2 ? kit.tom : kit.snare;
      place(sound, time + late, (.14 + .055 * (slot - 12)) * force, (slot - 13.5) * .22, .4);
      mark(time, 'snare', .5);
    }
    const busy = bar >= peak && slot % 2 && rand() < (.22 + .5 * image) * (machine ? 1.6 * motion : 1);
    if ((hat.includes(slot) || busy) && !pause) {
      const accent = slot % 4 === 2 ? 1 : slot % 4 === 0 ? .72 : .48;
      place(kit.hats[Math.floor(rand() * 3)], time + late, .19 * accent * force * (.8 + .4 * rand()), slot % 4 === 2 ? .22 : -.16, .05);
      mark(time, 'hat', accent * force);
    }
    if (beat.open?.includes(slot) && bar > 1 && !pause) { place(kit.open, time, .13 * force, .18, .1); mark(time, 'hat', force); }
  }
  // Glue and saturate the kit as one instrument.
  for (let i = 0; i < frames; i++) {
    left[i] = Math.tanh(1.35 * left[i]) / 1.2;
    right[i] = Math.tanh(1.35 * right[i]) / 1.2;
  }
  hits.sort((a, b) => a.time - b.time);
  return { left, right, send, key, hits, phrase };
}

// ---- Engine 3: breakbeats. A phrase moves through two families and never repeats a bar unchanged.

function breakKit() {
  const rand = random(40961);
  let air = 0, dull = 0;
  const noise = high => { air += high * (2 * rand() - 1 - air); return air; };
  // The body settles at 41 Hz and rings on. Saturation adds the partials a phone speaker can play.
  const kick = hit(.95, age => {
    const phase = tau * (41 * age + 118 / 27 * (1 - Math.exp(-27 * age)) + 1.5 * (1 - Math.exp(-260 * age)));
    return .84 * Math.tanh(2.5 * Math.sin(phase) * Math.exp(-4.9 * age)) + .85 * noise(.5) * Math.exp(-140 * age);
  });
  const snare = hit(.36, age => {
    const wire = noise(.8);
    dull += .1 * (wire - dull);
    return .55 * Math.sin(tau * (196 * age + .9 * (1 - Math.exp(-70 * age)))) * Math.exp(-24 * age)
      + .25 * Math.sin(tau * 331 * age) * Math.exp(-33 * age) + .85 * (wire - dull) * Math.exp(-15 * age);
  });
  return { kick, snare, reversed: snare.slice().reverse() };
}

// X accent, x stroke, o light, g ghost. Four bars each: call, answer, variation, turnaround.
const breaks = {
  roll: {
    swing: .1, kick: ['X.x.......xo....', 'X.x.......x..x..', 'X..x......xo....', '..xx......x...o.'],
    snare: ['....X..g.g..X..g', '....X..g.g..X.g.', '....X..g.g....X.', '.g..X..g.g....X.']
  },
  funk: {
    swing: .14, kick: ['X.....xX..x.....', 'X..x..x...x..o..', 'X.....xX.x......', 'X..x....x.x...x.'],
    snare: ['....X..g.g..X...', '....X..g..g.X..g', '.g..X....g..X.g.', '....X.g..g..X.gg']
  },
  step: {
    swing: .12, kick: ['X.........x.....', 'X..o...x..x.....', 'X......x...x....', 'X.x.......x..x..'],
    snare: ['....X.......X..g', '....X..g....X.g.', '....X.g.....X...', '....X..g.g..X.x.']
  },
  heavy: {
    swing: .16, kick: ['X......o..x.....', 'X.x.......x..x..', 'X.....x...x.....', 'X.x....x..xx....'],
    snare: ['....X..g....X...', '....X....g..X..g', '....X..g.g..X...', '....X..g....X.g.']
  },
  half: {
    swing: .1, kick: ['X.....x.......x.', 'X..x......xo....', 'X.x..........x..', 'X..x..x...x...x.'],
    snare: ['........X......g', '...g....X..g..g.', '......g.X....g..', '........X..g.gxg']
  },
  fractured: {
    swing: .08, kick: ['X..x..x...X.....', '..X..x....x..x..', 'X....x.x..X.....', '.x.X..x...x..o..'],
    snare: ['....X....g..X...', '....X.g....X..g.', '..g.X....x..X...', '....X..g.X..g.X.']
  }
};
const partners = {
  classic: ['heavy', 'funk', 'step', 'roll'], punch: ['funk', 'roll', 'heavy', 'fractured'], break: ['roll', 'fractured', 'funk', 'step'],
  half: ['half', 'heavy', 'fractured', 'roll'], reverse: ['fractured', 'half', 'roll', 'funk'], pulse: ['step', 'roll', 'funk', 'fractured']
};
const strokes = { X: 1, x: .8, o: .5, g: .24 };

function breakbeat(arrangement, pattern) {
  const { plan, form, id, seed, take, frames } = arrangement;
  const rand = random(seed ^ 0x2c1b3c6d);
  const kit = arrangement.kit;
  const deep = arrangement.breakKit ??= breakKit();
  const left = new Float32Array(frames), right = new Float32Array(frames);
  const send = new Float32Array(frames), key = new Float32Array(frames);
  const hits = [];
  const sixteenth = 15 / form.bpm;
  const drift = id === 'drift';
  const families = drift ? ['half', 'half', 'heavy', 'half'] : partners[id === 'pulse' ? 'pulse' : pattern];
  // The knob or profile sets the home break. The take chooses where the second half goes.
  const style = arrangement.style ?? 0;
  const home = breaks[drift ? families[(take - 1) % 4] : families[id === 'pulse' ? style % 4 : 0]];
  const wild = arrangement.motion === null ? take - 1 : Math.min(2, Math.floor(arrangement.motion * 3)) + take - 1;
  const away = breaks[drift ? 'heavy' : families[id === 'pulse' ? (style + 1 + wild % 3) % 4 : 1 + wild % 3]];
  const { peak } = arrangement;
  // Without a measured character every density keeps its engine 3 value.
  const stir = arrangement.motion === null ? 1 : .35 + 1.5 * arrangement.motion;
  const turned = pattern === 'reverse' && id === 'dust';

  function place(sound, time, level, pan = 0, wet = 0) {
    const start = frameAt(time);
    for (let i = Math.max(0, -start); i < sound.length && start + i < frames; i++) {
      const value = sound[i] * level;
      left[start + i] += value * (1 - Math.max(0, pan));
      right[start + i] += value * (1 + Math.min(0, pan));
      send[start + i] += value * wet;
    }
  }
  function mark(time, kind, strength, reverse = false) {
    if (time < 0) return;
    hits.push({ time: frameAt(time) / SAMPLE_RATE, kick: kind === 'kick', snare: kind === 'snare', hat: kind === 'hat', strength: clamp(strength, .3, 1), reverse });
  }
  function kick(time, force) {
    place(deep.kick, time, (drift ? .5 : .54) * force, 0, drift ? .3 : .03);
    const start = frameAt(time);
    for (let i = 0; i < frameAt(.4) && start + i < frames; i++) {
      const age = i / SAMPLE_RATE;
      key[start + i] = Math.max(key[start + i], force * Math.min(1, age / .004) * Math.exp(-7.5 * age));
    }
    mark(time, 'kick', force);
  }

  for (let bar = 0; bar < bars; bar++) {
    const family = bar < peak ? home : away;
    const closing = bar === peak - 1 || bar === bars - 1;
    // Rotate the four bars with the take, but keep each half closing on its turnaround.
    const row = closing ? 3 : (bar + take - 1) % 3;
    const arc = [.74, .84, .9, .96, 1, 1, 1, 1][Math.floor(arcBar(bar, peak))];
    for (let slot = 0; slot < 16; slot++) {
      const step = bar * 16 + slot;
      const time = step * sixteenth + (slot % 2 ? family.swing * sixteenth : 0);
      const event = plan.events[readingAt(plan, time / plan.duration).index];
      const image = clamp(event.contrast * .8 + event.curvature + .25 * Math.min(1, Math.abs(event.slope)));
      const force = arc * (.8 + .2 * image);
      const loose = (rand() - .5) * .007;
      const silent = bar === peak - 1 && slot >= 14;
      if (silent) continue;

      let stroke = strokes[family.kick[row][slot]] ?? 0;
      // A busy edge adds a pickup kick, away from the backbeat.
      if (!stroke && slot % 2 && slot % 8 !== 4 && bar > 1 && rand() < (.04 + .26 * image) * stir) stroke = .5;
      if (stroke && (!drift || bar > 1 || slot === 0)) kick(time, stroke * force);

      if (bar || slot >= 12) {
        const sign = family.snare[row][slot];
        const level = sign === 'g' && stir < .7 && slot % 2 ? 0 : strokes[sign] ?? 0;
        if (level && (!drift || bar > 1)) {
          const ghost = sign === 'g';
          if (turned && !ghost) {
            place(deep.reversed, time - deep.reversed.length / SAMPLE_RATE, .3 * force, -.1, .3);
            mark(time, 'snare', force, true);
          }
          const sound = drift ? kit.rim : ghost && rand() < .3 ? kit.rim : deep.snare;
          place(sound, time + (ghost ? loose : .004), (drift ? .34 : ghost ? .84 : .74) * level * force * (ghost ? .75 + .5 * rand() : 1),
            ghost ? .16 : 0, ghost ? .2 : drift ? .8 : .26);
          mark(time, 'snare', ghost ? .32 : force);
        }
      }

      if (closing && slot >= 10 && !drift) {
        // Chopped turnaround: short rolls whose density follows the edge.
        const pieces = slot % 2 === 0 && rand() < .35 + .5 * image ? 3 : rand() < .45 ? 2 : 0;
        for (let i = 0; i < pieces; i++) {
          const at = time + i * sixteenth / pieces;
          const rise = .2 + .03 * (slot - 10) + .035 * i;
          place((slot + take) % 4 === 0 ? kit.tom : deep.snare, at, rise * force, (i - 1) * .28, .22);
          if (!i) mark(at, 'snare', .5);
        }
      }
      if (closing && drift && slot >= 12) { place(kit.tom, time, (.12 + .04 * (slot - 12)) * force, slot % 2 ? .35 : -.35, .7); mark(time, 'snare', .45); }

      // Hats lean on the off-beats, open before a kick and double up near the peak.
      const lively = (bar >= peak ? .75 : bar >= peak / 2 ? .5 : .3) * stir;
      if (drift ? bar >= peak && slot % 4 === 2 : slot % 2 === 0 || rand() < lively * (.35 + .6 * image)) {
        const accent = slot % 4 === 2 ? 1 : slot % 4 === 0 ? .62 : .4;
        const opens = !drift && slot % 8 === 6 && (row % 2 === 1 || bar >= 6);
        place(opens ? kit.open : kit.hats[Math.floor(rand() * 3)], time + loose, (opens ? .24 : .31) * accent * force * (.75 + .5 * rand()), slot % 4 === 2 ? .24 : -.18, drift ? .4 : .05);
        mark(time, 'hat', accent * force);
        if (!drift && bar >= peak && slot % 8 === 7 && rand() < .5) {
          place(kit.hats[1], time + sixteenth / 2, .08 * force, .3, .05);
        }
      }
    }
  }
  if (drift) for (const [bar, slot] of [[0, 0], [2, 0], [4, 0], [4, 11], [6, 0], [6, 6], [7, 8]]) place(kit.drum, (bar * 16 + slot) * sixteenth, .42, 0, .55);

  // Squash a copy of the whole kit and slip it underneath, as on a sampled break.
  let level = 0;
  for (let i = 0; i < frames; i++) {
    level = Math.max(Math.abs(left[i]), Math.abs(right[i]), level * .99985);
    const lift = drift ? 0 : .34 / (.12 + level);
    left[i] = Math.tanh(1.25 * left[i] + .5 * Math.tanh(left[i] * lift)) / 1.18;
    right[i] = Math.tanh(1.25 * right[i] + .5 * Math.tanh(right[i] * lift)) / 1.18;
  }
  hits.sort((a, b) => a.time - b.time);
  return { left, right, send, key, hits };
}

// ---- Engine 6: one written two-bar pattern per style, for the Pulse machine and for Drift.

function styledBeat(arrangement, parts) {
  const { plan, form, id, seed, frames, peak, motion, kit } = arrangement;
  const deep = arrangement.breakKit ??= breakKit();
  const rand = random(seed ^ 0x6d2b79f5);
  const left = new Float32Array(frames), right = new Float32Array(frames);
  const send = new Float32Array(frames), key = new Float32Array(frames);
  const hits = [];
  const sixteenth = 15 / form.bpm;
  const soft = id === 'drift';

  function play(sound, kind, time, level, pan, wet, force) {
    const start = frameAt(time);
    for (let i = 0; i < sound.length && start + i < frames; i++) {
      const value = sound[i] * level * force;
      left[start + i] += value * (1 - Math.max(0, pan));
      right[start + i] += value * (1 + Math.min(0, pan));
      send[start + i] += value * wet;
    }
    if (kind === 'kick' && !soft) {
      for (let i = 0; i < frameAt(.35) && start + i < frames; i++) {
        const age = i / SAMPLE_RATE;
        key[start + i] = Math.max(key[start + i], Math.min(1, force) * Math.min(1, age / .004) * Math.exp(-8.5 * age));
      }
    }
    hits.push({ time: start / SAMPLE_RATE, kick: kind === 'kick', snare: kind === 'snare', hat: kind === 'hat', strength: clamp(force, .3, 1), reverse: false });
  }

  for (let step = 0; step < bars * 16; step++) {
    const bar = step >> 4, slot = step % 16, time = step * sixteenth;
    const event = plan.events[readingAt(plan, time / plan.duration).index];
    const image = clamp(event.contrast * .8 + event.curvature + .25 * Math.min(1, Math.abs(event.slope)));
    const stage = Math.floor(arcBar(bar, peak));
    const force = [.72, .84, .9, .95, 1, 1, 1, .97][stage] * (.8 + .2 * image);
    const closing = bar === peak - 1 || bar === bars - 1;
    if (bar === peak - 1 && slot >= 14) continue;
    const stroke = name => strokes[parts[name]?.[bar % 2][slot]] ?? 0;
    // Quiet styles hold their beat back until the second quarter.
    const open = !parts.late || stage >= 2 || slot === 0;
    const loose = (rand() - .5) * .005;
    if (stroke('kick') && open) play(parts.deep ? deep.kick : kit.kick, 'kick', time, parts.deep ? .56 : .62, 0, .03, force * stroke('kick'));
    if (stroke('drum') && open) play(kit.drum, 'kick', time, .5, 0, .55, force * stroke('drum'));
    if (bar && stroke('snare')) play(deep.snare, 'snare', time + .004, .7, 0, .4, force * stroke('snare'));
    if (bar && stroke('clap')) play(kit.clap, 'snare', time, .5, 0, .34, force * stroke('clap'));
    if (stage >= 1 && stroke('rim')) play(kit.rim, 'snare', time + Math.max(0, loose), soft ? .15 : .24, slot % 4 ? .34 : -.3, soft ? .8 : .4, force * stroke('rim'));
    if (stage >= 2 && stroke('tom')) play(kit.tom, 'snare', time, .24, slot % 4 ? .35 : -.35, .6, force * stroke('tom'));
    if (stage >= 2 && stroke('open')) play(kit.open, 'hat', time, .16, .18, .1, force * stroke('open'));
    // The line decides how many of the written hats sound, and adds its own near the peak.
    const extra = !soft && stage >= 4 && slot % 2 && rand() < .5 * motion * (.4 + image);
    if (stroke('hat') && rand() < .55 + .8 * motion + .3 * image || extra) {
      play(kit.hats[Math.floor(rand() * 3)], 'hat', Math.max(0, time + loose), soft ? .16 : .2, slot % 4 === 2 ? .24 : -.18, soft ? .5 : .06,
        force * (slot % 4 === 2 ? 1 : slot % 4 === 0 ? .7 : .45) * (.8 + .4 * rand()));
    }
    if (closing && slot >= 12 && !parts.late) play(slot % 2 ? kit.tom : soft ? kit.tom : deep.snare, 'snare', time, .13 + .04 * (slot - 12), (slot - 13.5) * .24, .4, force);
  }
  for (let i = 0; i < frames; i++) {
    left[i] = Math.tanh(1.3 * left[i]) / 1.18;
    right[i] = Math.tanh(1.3 * right[i]) / 1.18;
  }
  hits.sort((a, b) => a.time - b.time);
  return { left, right, send, key, hits };
}

// ---- Arrangement

// Everything the character decides, or the fixed values of engines 2 to 4 when there is none.
function treat(character, form, id, take = 1) {
  if (!character) return { form, peak: 4, motion: null, tone: 1, drama: null, melody: samples => samples, lift: 0, route: 0, style: 0 };
  const { motion, relief, height, light, warmth, peak } = character;
  const spread = .5 + .6 * relief, lift = clamp(.7 * (height - .64), -.28, .28);
  return {
    form: { ...form, bpm: Math.round(between(tempos[id], motion)), verb: form.verb * (1.3 - .6 * motion),
      pad: form.pad * (1.12 - .3 * motion), source: form.source * (.94 + .12 * light) },
    peak, motion, drama: relief, lift, tone: 2 ** (1.7 * (light - .5) + .5 * (.5 - warmth)),
    // A flat ridge stays a narrow melody. Only a tall shape uses the whole register.
    melody: samples => samples.map(value => clamp(value * spread + lift, -1, 1)),
    // Cool and warm pictures enter the harmony at different doors.
    route: Math.min(3, Math.floor(warmth * 4)),
    // Engine 5 moments carry no style and keep playing the first one.
    // The bass line of the weather needs room below the pads.
    ...(id === 'drift' && character.weather && { form: { ...form, bpm: Math.round(between(tempos[id], motion)), verb: form.verb * (1.3 - .6 * motion), pad: form.pad * .74, source: form.source * .9 } }),
    style: character.style === undefined ? 0 : (character.style + take - 1) % STYLES.length
  };
}

// The melody note nearest to a place on the line, without rendering any sound.
export function noteNear({ samples, points, character }, id, tuning, position) {
  const { form, melody, lift } = treat(character, forms[id], id);
  const { music } = keys[tuning];
  if (form.mood) {
    const phrase = bars * 240 / form.bpm;
    const base = (phrase + 1.55) / 1.55;
    const line = melody(samples);
    const { points: landmarks } = instrumentPlan(line, form.mood, base, instruments);
    const near = landmarks.reduce((best, point) => Math.abs(point.position - position) < Math.abs(best.position - position) ? point : best);
    return instrumentEvents(line, form.mood, base, instruments, music).filter(event => event.instrument === form.lead)
      .reduce((best, event) => Math.abs(event.time - near.time) < Math.abs(best.time - near.time) ? event : best).note;
  }
  const plan = scanPlan(points, false);
  const target = hzToMidi(readingAt(plan, position).frequency) + 12 * lift;
  const allowed = new Set(Object.values(chords[tuning]).flat());
  return Array.from({ length: 60 }, (_, i) => i + 30).filter(note => allowed.has(note % 12))
    .reduce((best, note) => Math.abs(note - target) < Math.abs(best - target) ? note : best);
}

export function arrangeCinema({ points, samples: line, origin = line, character }, id, tuning, bank, take = 1) {
  const { form, peak, motion, tone, drama: scale, melody, lift, route, style } = treat(character, forms[id], id, take);
  const parts = styleParts(id, style);
  const samples = melody(line);
  const beat = 60 / form.bpm;
  const phrase = bars * 4 * beat;
  const { music } = keys[tuning];
  const seed = signature(origin, take);
  const rand = random(seed);
  const grain = random(seed ^ 0x1b873593);
  const harmonies = harmony(line, tuning, (take - 1 + route) % TAKES + 1);
  const section = phrase / 4;
  const chordAt = time => harmonies[Math.min(3, Math.floor(time / section + 1e-6))];
  const voices = [];
  let plan, source;

  if (form.mood) {
    // Stretch the contour phrase over all eight bars. Notes still land on their measured landmarks.
    const base = (phrase + 1.55) / 1.55;
    const { points: landmarks, phraseEnd } = instrumentPlan(samples, form.mood, base, instruments);
    plan = scanPlan(points, false, [{ time: 0, position: 0 }, ...landmarks, { time: phraseEnd, position: 1 }]);
    source = renderInstruments(samples, form.mood, SAMPLE_RATE, base, bank, instruments, music);
    voices.push(...instrumentEvents(samples, form.mood, base, instruments, music)
      .map(event => ({ ...event, frequency: midiToHz(event.note) })));
  } else {
    plan = scanPlan(points, false, [{ time: 0, position: 0 }, { time: phrase, position: 1 }]);
    source = new Float32Array(0);
  }
  const frames = frameAt(phrase + tail);
  plan.duration = frames / SAMPLE_RATE;
  plan.phrase = phrase;
  plan.lead = form.lead;

  const left = new Float32Array(frames), right = new Float32Array(frames);
  const bass = new Float32Array(frames);
  const padLeft = new Float32Array(Math.ceil(frames / 2)), padRight = new Float32Array(padLeft.length);

  for (const [i, chord] of harmonies.entries()) {
    const start = i * section;
    const rise = { 2: [.72, 1.08, .94, .78], 4: [.62, .8, 1.08, .92], 6: [.55, .68, .86, 1.1] }[peak][i];
    const bright = (1 + .35 * clamp(chord.height, -1, 1)) * tone;
    const attack = i || id === 'pulse' ? .7 : 1.5;
    playPad(padLeft, padRight, chord.voicing, Math.max(0, start - (i ? .12 : 0)), section, .34 * rise * form.pad, 420 * bright, (1150 + 1500 * rise) * bright, attack, 2.4);
    if (i === peak / 2) playPad(padLeft, padRight, chord.voicing.slice(-2).map(note => note + 12), start, section, .17 * form.pad, 1200, 3800, 1.6, 2.6);
    for (const note of chord.voicing) {
      voices.push({ instrument: 'pad', note, frequency: midiToHz(note), time: frameAt(start) / SAMPLE_RATE, length: section, level: .045,
        expression: { attack, release: 2.4, cutoff: .2 } });
    }
    // The bass waits for the second quarter, then follows the root.
    if (id === 'drift' && character?.weather) {
      // The hum sits an octave below the line where a speaker can still move, at 41 Hz and up.
      playHum(bass, chord.root - 12 >= 28 ? chord.root - 12 : chord.root, start, section, .34 * (.75 + .25 * rise));
      // A slow line instead of one held root: root, fifth, root, and a step up into the next chord.
      const fifth = chord.tones.includes((chord.root + 7) % 12) ? 7 : 12;
      for (const [at, length, jump, force] of [[0, 3.3, 0, 1], [3.5, 1.2, fifth, .74], [5, 1.8, 0, .92], [7, .8, 12, .6]]) {
        if (i === 0 && at) continue;
        playGrowl(bass, chord.root + jump, start + .02 + at * beat, (i ? length : 7) * beat, .82 * rise * force, .25 + .6 * motion, () => 2 * grain() - 1);
      }
    } else if (id === 'drift') playBass(bass, chord.root, start + .02, section - .15, .13 * rise);
    else if (parts.bass) {
      if (!i) continue;
      for (let bar = 0; bar < 2; bar++) for (const [at, length, jump] of parts.bass) {
        const interval = jump === 7 && !chord.tones.includes((chord.root + 7) % 12) ? 0 : jump;
        playBass(bass, chord.root + interval, start + (bar * 4 + at) * beat, length * beat, (interval === 12 ? .12 : .17) * rise);
      }
    } else if (i || take % 2 === 0) {
      const pattern = id === 'pulse' ? motion === null || motion > .5 ? [0, .75, 1.5, 2, 2.75, 3.5] : motion > .25 ? [0, 1.5, 2, 3.5] : [0, 2] : motion !== null && motion < .25 ? [0] : motion > .66 ? [0, .75, 1.75, 2.5, 3.5] : take === 3 ? [0, 2.5] : [0, 1.75, 2.5];
      for (let bar = 0; bar < 2; bar++) {
        for (const [n, position] of pattern.entries()) {
          const next = pattern[n + 1] ?? 4;
          const fifth = n === pattern.length - 1 && bar === 1 && chord.tones.includes((chord.root + 7) % 12);
          playBass(bass, chord.root + (fifth ? 7 : 0), start + (bar * 4 + position) * beat, (next - position) * beat * .86, .17 * rise);
        }
      }
    }
  }
  // Resolve into the first chord. In a loop this tail folds back into the opening.
  const home = harmonies[0];
  playPad(padLeft, padRight, home.voicing, phrase - .1, 1.1, .3 * form.pad, 900, 420, .5, 3.6);
  playBass(bass, home.root, phrase, id === 'drift' ? 2 : 1.4, .12);

  // A sequenced line reads the contour height at its own time and snaps to the current chord.
  const patterns = [[0, 1, 2, 1], [0, 2, 1, 3], [2, 1, 0, 1], [0, 3, 2, 1]][(take - 1) % 4];
  const rate = id === 'pulse' ? .25 : motion > .6 ? .25 : .5;
  const top = phrase * peak / bars;
  const begin = id === 'pulse' ? 0 : top;
  const end = id === 'pulse' ? phrase : phrase * .94;
  if (parts.line) {
    const { voice, rate: size, mask, offsets, level: loud, tone: colour, hold, stab } = parts.line;
    const from = id === 'pulse' ? 0 : phrase / 4, until = id === 'pulse' ? phrase : phrase * .96;
    let played = 0;
    for (let i = 0; from + i * size * beat < until - .01; i++) {
      if (mask[i % mask.length] !== 'x') continue;
      const time = from + i * size * beat;
      const reading = readingAt(plan, time / plan.duration), event = plan.events[reading.index];
      const energy = clamp(event.contrast + .7 * event.curvature + .25 * Math.min(1, Math.abs(event.slope)));
      const n = played++;
      // Weak notes drop out of calm pictures, never the first of a bar.
      if (n % 4 && rand() > .55 + .6 * motion + .4 * energy) continue;
      const chord = chordAt(time);
      const raw = hzToMidi(reading.frequency) + Math.round(12 * lift) + offsets[(n + (take - 1)) % 4];
      const snap = target => [-1, 0, 1].flatMap(shift => chord.tones.map(tone => tone + 12 * (Math.floor(target / 12) + shift)))
        .reduce((best, value) => Math.abs(value - target) < Math.abs(best - target) ? value : best);
      const first = snap(raw);
      const swell = .5 + .5 * Math.sin(Math.PI * Math.min(1, arcBar(time / phrase * bars, peak) / bars * 1.15));
      const level = loud * (n % 4 ? .78 : 1) * (.7 + .3 * energy) * swell;
      const length = size * beat * hold;
      const cutoff = (900 + 4200 * swell * (.45 + .55 * energy)) * tone * colour;
      for (const note of stab ? new Set([first, snap(first + 4), snap(first + 8)]) : [first]) {
        const share = stab ? level * .62 : level, pan = n % 2 ? .5 : -.5;
        if (voice === 'saw') pluck(left, right, note, time, length, share, cutoff, pan);
        else chime(left, right, voice, note, time, length, share, cutoff, pan);
        if (id === 'pulse') voices.push({ instrument: 'synth', note, frequency: midiToHz(note), time: frameAt(time) / SAMPLE_RATE, length, level: share,
          expression: { attack: .009, release: .16, cutoff: .3 } });
      }
    }
  } else if (id !== 'drift') {
    const count = Math.round((end - begin) / beat / rate);
    for (let i = 0; i < count; i++) {
      const time = begin + i * rate * beat;
      const reading = readingAt(plan, time / plan.duration);
      const event = plan.events[reading.index];
      const chord = chordAt(time);
      const energy = clamp(event.contrast + .7 * event.curvature + .25 * Math.min(1, Math.abs(event.slope)));
      const raw = (id === 'pulse' ? hzToMidi(reading.frequency) : 62) + Math.round(12 * lift) + [-12, 0, 5, 12][patterns[i % 4]];
      const note = [-1, 0, 1].flatMap(shift => chord.tones.map(tone => tone + 12 * (Math.floor(raw / 12) + shift)))
        .reduce((best, value) => Math.abs(value - raw) < Math.abs(best - raw) ? value : best);
      if (id === 'pulse' && i % 8 === 7 && rand() > .35 + energy) continue;
      // A calm line breathes: its sequence drops the weak sixteenths until the picture gets busy.
      if (id === 'pulse' && motion !== null && i % 2 && rand() > .12 + 1.25 * motion + .4 * energy) continue;
      const progress = time / phrase;
      const swell = id === 'pulse' ? .55 + .45 * Math.sin(Math.PI * Math.min(1, peak === 4 ? progress * 1.15 : arcBar(progress * bars, peak) / bars * 1.15)) : smooth((time - begin) / (phrase * .2)) * smooth((end - time) / (phrase * .12));
      const level = (id === 'pulse' ? .5 : .24) * (i % 4 ? .74 : 1) * (.7 + .3 * energy) * swell;
      const length = rate * beat * (.55 + .4 * energy);
      pluck(left, right, note, time, length, level, (900 + 4200 * swell * (.45 + .55 * energy)) * tone, i % 2 ? .5 : -.5);
      if (id === 'pulse') {
        voices.push({ instrument: 'synth', note, frequency: midiToHz(note), time: frameAt(time) / SAMPLE_RATE, length, level,
          expression: { attack: .009, release: .16, cutoff: .3 } });
      }
    }
  }
  if (id !== 'drift' || parts.line) {
    // Dotted repeats turn single notes into a moving pattern.
    const delay = frameAt(beat * .75);
    for (let i = delay; i < frames; i++) {
      const l = left[i - delay], r = right[i - delay];
      left[i] += .36 * r;
      right[i] += .36 * l;
    }
  }

  // The peak at half time: a rising breath, one impact and a low brass swell. Contrast sets its weight.
  const mean = points.reduce((sum, point) => sum + point.contrast, 0) / points.length;
  const drama = (.6 + .4 * clamp(mean * 2)) * (scale === null ? 1 : .55 + .75 * scale);
  const middle = top;
  const kit = drumKit(random(8917));
  const effects = new Float32Array(frames);
  const add = (sound, time, level) => {
    const start = frameAt(time);
    for (let i = 0; i < sound.length && start + i < frames; i++) effects[start + i] += sound[i] * level;
  };
  add(kit.impact, middle, .36 * drama);
  add(kit.impact, phrase, .24 * drama);
  if (id === 'drift') add(kit.impact, 0, .16 * drama);
  const breath = frameAt(3 * beat);
  let air = 0, floor = 0;
  for (let i = 0; i < breath; i++) {
    const progress = i / breath;
    const k = 1 - Math.exp(-tau * (300 + 4200 * progress ** 2) / SAMPLE_RATE);
    air += k * (2 * rand() - 1 - air);
    floor += .03 * (air - floor);
    effects[frameAt(middle) - breath + i] += .16 * drama * (air - floor) * progress ** 2.4 * Math.min(1, (breath - i) / 260);
  }
  const sky = id === 'drift' && character?.weather
    ? weather(plan, { frames, phrase, peak, storm: motion, sun: character.light, seed, chordAt, section }) : null;
  const root = chordAt(middle).root;
  playPad(padLeft, padRight, [root, root + 12, root + (chordAt(middle).tones.includes((root + 7) % 12) ? 19 : 24)], middle, 1.5 * beat, .3 * drama, 1500, 260, .05, 1.9);

  // The contour must be read before the notes exist: afterwards a reading reports the sounding note.
  plan.voices = voices;

  // Shared hall. The recorded phrase, pads and effects sit in the same space.
  const roomLeft = reduce(left), roomRight = reduce(right), voiceRoom = reduce(source), effectRoom = reduce(effects);
  for (let i = 0; i < roomLeft.length; i++) {
    const common = .42 * (voiceRoom[i] ?? 0) + .5 * (effectRoom[i] ?? 0);
    roomLeft[i] = .5 * roomLeft[i] + .55 * padLeft[i] + common;
    roomRight[i] = .5 * roomRight[i] + .55 * padRight[i] + common;
  }
  const [wetLeft, wetRight] = hall(roomLeft, roomRight, id === 'drift' ? 5.4 : 3.9, 4600);
  if (sky) {
    // The weather is mostly dry. A share of it goes through the same hall, so it surrounds the instruments.
    const [farLeft, farRight] = hall(reduce(sky.left), reduce(sky.right), 3.6, 3200);
    addHalf(sky.left, farLeft, .1); addHalf(sky.right, farRight, .1);
  }
  const airLeft = new Float32Array(frames), airRight = new Float32Array(frames);
  addHalf(airLeft, padLeft, 1); addHalf(airRight, padRight, 1);
  addHalf(airLeft, wetLeft, form.verb); addHalf(airRight, wetRight, form.verb);
  if (sky) for (let i = 0; i < frames; i++) { airLeft[i] += sky.left[i]; airRight[i] += sky.right[i]; }
  return { id, take, seed, form, peak, motion, style, plan, frames, source, left, right, bass, airLeft, airRight, effects, kit };
}

// ---- Mix. Changing the beat reuses the arrangement.

export function renderCinema(arrangement, beat = true, pattern = 'punch', version = LISTEN_ENGINE) {
  const engine = version >= 4 && arrangement.id === 'pulse' && pattern !== 'break' ? 2 : version;
  const { plan, form, id, frames, source, bass, effects, airLeft, airRight } = arrangement;
  const written = styleParts(id, arrangement.style).drums;
  const styled = beat && written && (id === 'drift' || pattern !== 'break');
  const kit = !beat ? null : styled ? styledBeat(arrangement, written) : engine === 2 ? drums(arrangement, pattern) : breakbeat(arrangement, pattern);
  const room = kit && hall(reduce(kit.send), reduce(kit.send), id === 'drift' ? 3.2 : 1.5, 4600);
  const left = new Float32Array(frames), right = new Float32Array(frames);
  if (room) { addHalf(left, room[0], .8); addHalf(right, room[1], .8); }
  const lowCut = 1 - Math.exp(-tau * 27 / SAMPLE_RATE);
  const follow = 1 - Math.exp(-1 / (.012 * SAMPLE_RATE)), recover = 1 - Math.exp(-1 / (.19 * SAMPLE_RATE));
  const barLength = 240 / form.bpm;
  const steps = [.6, .7, .78, .84, 1.12, 1.1, 1.06, .94, .82];
  const arc = steps.map((_, bar) => bar === bars ? steps[bars] : steps[Math.floor(arcBar(bar, arrangement.peak))]);
  // From engine 3 the deep kick no longer steers the compressor or the loudness match.
  const deaf = engine >= 3 || styled ? 1 - Math.exp(-tau * 105 / SAMPLE_RATE) : 0;
  let subLeft = 0, subRight = 0, power = 0, deepLeft = 0, deepRight = 0;
  for (let i = 0; i < frames; i++) {
    // The kick opens a short window in the low end and the pads.
    const key = kit?.key[i] ?? 0;
    const center = form.source * (source[i] ?? 0) * (1 - .22 * key) + form.bass * bass[i] * (1 - .8 * key) + effects[i];
    const air = 1 - .5 * key;
    let l = left[i] + center + arrangement.left[i] * (1 - .3 * key) + airLeft[i] * air + 1.35 * (kit?.left[i] ?? 0);
    let r = right[i] + center + arrangement.right[i] * (1 - .3 * key) + airRight[i] * air + 1.35 * (kit?.right[i] ?? 0);
    subLeft += lowCut * (l - subLeft); l -= subLeft;
    subRight += lowCut * (r - subRight); r -= subRight;
    // One stereo compressor holds the layers together.
    deepLeft += deaf * (l - deepLeft);
    deepRight += deaf * (r - deepRight);
    const level = .5 * ((l - deepLeft) ** 2 + (r - deepRight) ** 2);
    power += (level - power) * (level > power ? follow : recover);
    const over = 10 * Math.log10(Math.max(1e-9, power)) + 19;
    const gain = over > 0 ? 10 ** (-over * .42 / 20) : 1;
    // The mix itself opens toward the peak.
    const bar = i / SAMPLE_RATE / barLength;
    const at = Math.min(arc.length - 1, Math.floor(bar));
    const ride = arc[at] + ((arc[at + 1] ?? arc[at]) - arc[at]) * smooth((bar - at - .8) / .2);
    left[i] = l * gain * ride;
    right[i] = r * gain * ride;
  }
  // Match the loud passages of every photograph, then round the last peaks.
  const block = frameAt(.4);
  const levels = [];
  for (let start = 0; start + block <= frames; start += block) {
    let sum = 0;
    for (let i = start; i < start + block; i += 3) sum += left[i] ** 2 + right[i] ** 2;
    if (deaf) {
      // Count only part of the sub, which phones barely play.
      let slow = 0, low = 0;
      for (let i = start; i < start + block; i++) {
        const value = .5 * (left[i] + right[i]);
        slow += deaf * (value - slow);
        if (i % 3 === 0) low += slow * slow;
      }
      sum = Math.max(sum * .3, sum - 1.3 * low);
    }
    levels.push(Math.sqrt(sum / (2 * block / 3)));
  }
  levels.sort((a, b) => a - b);
  const loud = levels[Math.floor(levels.length * .85)] || 1;
  const gain = Math.min(6, .165 / loud);
  const limit = value => {
    const size = Math.abs(value);
    return size < .7 ? value : Math.sign(value) * (.7 + .26 * Math.tanh((size - .7) / .26));
  };
  const fade = frameAt(1.6);
  for (let i = 0; i < frames; i++) {
    const end = smooth((frames - 1 - i) / fade);
    left[i] = limit(left[i] * gain) * end;
    right[i] = limit(right[i] * gain) * end;
  }
  return { channels: [left, right], hits: kit?.hits ?? [], plan, boundary: plan.phrase };
}
