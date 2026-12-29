import { SAMPLE_RATE } from './engine.js';
import { voiceEnvelope, voiceLevel, voiceMotion } from './profiles.js';

// Calibrate only the print. The decoded photo and its geometric measurements stay outside this layer.
const stocks = {
  dust: {
    shadow: [.056, .073, .059], white: [.954, .943, .855], saturation: .064,
    wear: .075, leak: .012, scan: .004, halation: .032, signal: '#e77c9f'
  },
  pulse: {
    shadow: [.056, .073, .059], white: [.954, .943, .855], saturation: .064,
    wear: .075, leak: .012, scan: .004, halation: .032, signal: '#e77c9f'
  },
  drift: {
    shadow: [.056, .073, .059], white: [.954, .943, .855], saturation: .064,
    wear: .075, leak: .012, scan: .004, halation: .032, signal: '#e77c9f'
  },
  raw: {
    shadow: [0, 0, 0], white: [1, 1, 1], saturation: 0,
    wear: 0, leak: 0, scan: 0, halation: 0, signal: '#e77c9f'
  }
};

export function opticalProfile(id, visual) {
  const print = id === 'raw' ? {} : { grain: visual.grain * .30, bloom: visual.bloom * .35,
    glow: visual.glow * .5, split: (visual.split ?? 0) * .32, contrast: 1 + (visual.contrast - 1) * .82 };
  return { ...visual, ...stocks[id], ...print };
}

// Cache 10 ms stereo energy bins once. A seek or loop reads exactly the same state as playback.
export function measureOutput(channels) {
  const size = Math.round(SAMPLE_RATE / 100);
  const energy = new Float32Array(Math.ceil(channels[0].length / size));
  for (let i = 0; i < energy.length; i++) {
    let power = 0;
    const end = Math.min(channels[0].length, (i + 1) * size);
    for (let j = i * size; j < end; j++) power += channels[0][j] ** 2 + channels[1][j] ** 2;
    energy[i] = Math.sqrt(power / (size * 2));
  }
  return energy;
}

const clamp = x => Math.max(0, Math.min(1, x));

export function responseAt(sound, time, reduced) {
  const fx = { kick: 0, snare: 0, hat: 0, pulse: 0, drift: 0, swell: 0 };
  if (reduced || time <= 0 || time >= sound.plan.duration) return fx;
  const { energy, hits, plan } = sound;
  const bin = Math.floor(time * 100);
  if (!energy[bin]) return fx;
  for (const hit of hits) {
    const age = hit.reverse ? hit.time - time : time - hit.time;
    if (age < 0 || age > .55) continue;
    const rise = clamp(age / .018);
    const attack = hit.strength * rise * rise * (3 - 2 * rise);
    if (hit.kick) fx.kick = Math.max(fx.kick, attack * Math.exp(-8.8 * age));
    if (hit.snare && age < .32) fx.snare = attack * Math.exp(-16 * age);
    if (hit.hat && age < .11) fx.hat = attack * Math.exp(-48 * age);
  }
  if (!plan.voices || plan.lead === 'piano') return fx;
  let sustained = 0, motion = 0;
  for (const voice of plan.voices) {
    const age = time - voice.time;
    if (age < 0) continue;
    if (voice.instrument === 'synth') {
      // Optical persistence follows this synth's release, including very short gates.
      const level = voiceLevel(voice, age);
      fx.pulse = Math.max(fx.pulse, level * 5);
    }
    if (voice.instrument === 'pad' || voice.instrument === 'celloSwell') {
      const gain = voice.instrument === 'pad' ? voiceLevel(voice, age) : voice.level * voiceEnvelope(voice, age);
      sustained += gain;
      motion += gain * voiceMotion(voice, age);
    }
  }
  // The actual mix gates sustained movement, including the end of the room fade.
  const gate = clamp(energy[bin] * 120);
  fx.pulse = clamp(fx.pulse) * gate;
  fx.swell = clamp(sustained * 10) * gate;
  fx.drift = Math.tanh(motion * 17) * gate;
  return fx;
}

const vertex = `#version 300 es
out vec2 screen;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  screen = vec2(p.x, 1. - p.y);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

// A single pass samples a read-only photograph. Coordinates are CSS pixels in the same crop as the trace.
const fragment = `#version 300 es
precision highp float;
in vec2 screen;
out vec4 color;
uniform sampler2D photo;
uniform vec2 size;
uniform vec4 crop;
uniform vec2 focus;
uniform vec3 printSettings;
uniform vec3 impulse;
uniform vec2 light;
uniform vec3 shadows;
uniform vec3 highlights;
uniform vec4 emulsion;
uniform float retention;
float grey(vec2 uv) { return dot(texture(photo, uv).rgb, vec3(.2126, .7152, .0722)); }
float noise(vec2 xy) {
  vec3 p = fract(vec3(xy.xyx) * .1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
void main() {
  vec2 point = screen * size;
  vec2 delta = point - focus;
  float radius = length(delta);
  float near = exp(-radius / 142.);
  vec2 offset = vec2(0.);
  if (impulse.x > .0 || impulse.y > .0) {
    offset.x = impulse.y * sin(point.y * .38) * near * smoothstep(0., 18., radius);
    offset += delta / (1. + radius) * impulse.x * near * smoothstep(0., 18., radius) * sin(radius * .052 + impulse.x * .4);
  }
  if (impulse.z != .0) {
    offset += impulse.z * (.34 + .66 * near) * vec2(sin(point.y * .009 + screen.x * 3.), cos(point.x * .006 + screen.y * 4.))
      * smoothstep(0., 85., radius);
  }
  vec2 uv = (point + offset - crop.xy) / crop.zw;
  // Project the unexposed margin under the dark header without shifting any analyzed columns.
  float margin = max(-uv.y, uv.y - 1.) * crop.w;
  uv.y = clamp(uv.y, 0., 1.);
  vec3 original = texture(photo, uv).rgb;
  float luma = dot(original, vec3(.2126, .7152, .0722));
  float value = (luma - .42) * printSettings.x + .42;
  float haze = 0.;
  if (printSettings.z > .0) {
    vec2 d = vec2(5.) / crop.zw;
    float halo = .25 * (grey(uv + d) + grey(uv - d) + grey(uv + vec2(d.x, -d.y)) + grey(uv + vec2(-d.x, d.y)));
    haze = smoothstep(.34, .94, halo);
    value += printSettings.z * haze * (1. - value);
  }
  value += light.x * (.06 + .94 * near) * luma;
  vec3 tone = mix(shadows, highlights, clamp(value, 0., 1.)) + retention * (original - luma);
  if (printSettings.y > .0) {
    // The emulsion is stationary. Only a measured hat can raise its density.
    vec2 cell = floor(point);
    float grain = noise(floor(gl_FragCoord.xy)) + noise(floor(point * .76)) - 1.;
    float fleck = smoothstep(.991, 1., noise(cell + 17.)) * noise(floor(cell * .09));
    float hair = step(.995, noise(vec2(cell.x, 71.))) * smoothstep(.74, 1., noise(vec2(cell.x, floor(cell.y / 78.))));
    tone += grain * printSettings.y + emulsion.x * (.22 * fleck + .085 * hair);
    tone += emulsion.z * (noise(vec2(0., cell.y)) - .5);
    // Warm diffusion around highlights and a finite exposure at the edge of the negative.
    tone += emulsion.w * vec3(1., .48, .26) * haze * max(0., .84 - luma);
    float edgeLight = exp(-9. * (1. - screen.x)) * (.68 + .32 * noise(floor(cell * .12)));
    tone += emulsion.y * vec3(1., .34, .27) * edgeLight;
    // Sparse static emulsion clumps and short fine scratches. No autonomous animation clock.
    vec2 grid = vec2(10., 14.);
    vec2 zone = floor(point / grid);
    float density = noise(zone + 91.);
    if (density > .965) {
      vec2 distancePx = mod(point, grid) - grid * .5;
      float dust = 1. - smoothstep(.18, .38 + .93 * noise(zone), length(distancePx));
      tone += dust * emulsion.x * (.13 + .24 * density);
    }
  }
  if (light.y > .0) {
    vec2 edge = vec2(light.y / crop.z, 0.);
    tone.rb += .33 * (vec2(grey(uv - edge), grey(uv + edge)) - luma);
  }
  vec2 vignette = (screen - .5) * vec2(1.34, 1.);
  tone *= 1. - .35 * smoothstep(.27, .88, length(vignette));
  // A stationary full-width exposure can have a wide matte on a reduced-motion portrait screen.
  tone = mix(tone, shadows, smoothstep(0., 72., margin));
  color = vec4(tone, 1.);
}`;

function prepareFilm(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const uniform = key => gl.getUniformLocation(program, key);
  const size = uniform('size'), crop = uniform('crop'), focus = uniform('focus');
  const print = uniform('printSettings'), impulse = uniform('impulse'), light = uniform('light');
  const shadows = uniform('shadows'), highlights = uniform('highlights');
  const emulsion = uniform('emulsion'), retention = uniform('retention');
  let uploaded, stock;
  return (photo, box, style, fx) => {
    if (uploaded !== photo) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
      uploaded = photo;
    }
    if (style !== stock) {
      gl.uniform3fv(shadows, style.shadow);
      gl.uniform3fv(highlights, style.white);
      gl.uniform4f(emulsion, style.wear, style.leak, style.scan, style.halation);
      gl.uniform1f(retention, style.saturation);
      stock = style;
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(size, box.width, box.height);
    gl.uniform4f(crop, box.left, box.top, box.w, box.h);
    gl.uniform2f(focus, box.x, box.y);
    gl.uniform3f(print, style.contrast, style.grain + .32 * fx.hat * (style.hat ?? 0), style.bloom);
    gl.uniform3f(impulse, fx.kick * (style.kick ?? 0) * .52, fx.snare * (style.snare ?? 0) * .56,
      fx.drift * (style.drift ?? 0) * .63);
    gl.uniform2f(light, .038 * fx.pulse + (style.drift ? .045 * fx.swell : 0), (style.split ?? 0) * (.54 + fx.pulse));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export function createFilm(canvas, redraw) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  let previous;
  let render = gl && prepareFilm(gl);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); render = null; redraw(); });
  canvas.addEventListener('webglcontextrestored', () => { previous = null; render = prepareFilm(gl); redraw(); });
  return (ctx, photo, box, style, fx) => {
    const { left, top, w, h } = box;
    // A quiescent print can stay in its compositor layer while the measurement cursor moves.
    const still = !(fx.kick || fx.snare || fx.hat || fx.pulse || fx.drift || fx.swell);
    const cached = still && previous?.photo === photo && previous.style === style &&
      previous.left === left && previous.top === top && previous.w === w && previous.h === h;
    previous = still ? { photo, style, left, top, w, h } : null;
    canvas.style.display = render ? 'block' : 'none';
    if (!render) {
      // Keep the readable photo and synchronized trace even with hardware acceleration disabled.
      ctx.save();
      ctx.fillStyle = '#101211';
      ctx.fillRect(0, 0, box.width, box.height);
      ctx.drawImage(photo, box.left, box.top, box.w, box.h);
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, box.width, box.height);
      const tint = color => 'rgb(' + color.map(component => Math.round(component * 255)).join(' ') + ')';
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = tint(style.white);
      ctx.fillRect(0, 0, box.width, box.height);
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = tint(style.shadow);
      ctx.fillRect(0, 0, box.width, box.height);
      ctx.restore();
      return;
    }
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (box.width * box.height)));
    const width = Math.round(box.width * scale), height = Math.round(box.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    } else if (cached && !box.flatten) return;
    render(photo, box, style, fx);
    if (box.flatten) ctx.drawImage(canvas, 0, 0, box.width, box.height);
  };
}
