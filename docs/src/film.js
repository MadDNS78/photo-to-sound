import { SAMPLE_RATE } from './engine.js';
import { voiceEnvelope, voiceLevel, voiceMotion } from './profiles.js';

// Calibrate only the print. The decoded photo and its geometric measurements stay outside this layer.
const print = { saturation: .2, wear: .11, leak: .2, scan: .012, halation: .05, signal: '#f4573f', fog: [1, .24, .16] };
// Each mood has its own light and three dyes that blend across the picture:
// rust, amber and slate; ice, violet and rose; teal, moss and ochre.
const stocks = {
  dust: { ...print, shadow: [.066, .046, .046], white: [.84, .70, .56],
    tints: [[.84, .56, .48], [.84, .73, .62], [.60, .65, .69]] },
  pulse: { ...print, shadow: [.044, .040, .080], white: [.66, .62, .84],
    tints: [[.52, .72, .82], [.70, .65, .84], [.84, .60, .71]], signal: '#6fdbe4', fog: [.52, .16, .95] },
  drift: { ...print, shadow: [.036, .054, .046], white: [.66, .73, .54],
    tints: [[.50, .68, .65], [.70, .75, .58], [.84, .71, .50]], signal: '#ecdc5a', fog: [.62, .74, .12] },
  raw: { ...print, shadow: [.066, .062, .060], white: [.76, .74, .71],
    tints: [[.76, .74, .71], [.76, .74, .71], [.76, .74, .71]], saturation: 0, wear: 0, leak: 0, scan: 0, halation: 0 }
};

export function opticalProfile(id, visual) {
  const print = id === 'raw' ? {} : { grain: visual.grain * .30, bloom: visual.bloom * .35,
    glow: visual.glow * .5, split: (visual.split ?? 0) * .32, contrast: 1 + (visual.contrast - 1) * .8 };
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
uniform vec4 emulsion;
uniform float retention;
uniform vec2 zones;
uniform float age;
uniform vec3 fog;
uniform mat3 tints;
float grey(vec2 uv) { return dot(texture(photo, uv).rgb, vec3(.2126, .7152, .0722)); }
float noise(vec2 xy) {
  vec3 p = fract(vec3(xy.xyx) * .1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float field(vec2 p) {
  vec2 c = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(noise(c), noise(c + vec2(1., 0.)), f.x), mix(noise(c + vec2(0., 1.)), noise(c + 1.), f.x), f.y);
}
// Specks sit in a coarse grid. A seed that changes with the frame makes them flash; a fixed seed leaves them stuck.
float specks(vec2 point, float cell, float seed, float amount) {
  vec2 zone = floor(point / cell) + seed * vec2(17., 31.);
  if (noise(zone + 5.) > amount) return 0.;
  vec2 at = (floor(point / cell) + .15 + .7 * vec2(noise(zone + 11.), noise(zone + 23.))) * cell;
  vec2 d = point - at;
  float turn = noise(zone + 41.) * 3.14;
  d = vec2(cos(turn) * d.x + sin(turn) * d.y, (cos(turn) * d.y - sin(turn) * d.x) * (1. + 1.8 * noise(zone + 53.)));
  float radius = .45 + 1.25 * pow(noise(zone + 67.), 3.);
  return (1. - smoothstep(radius * .55, radius + .5, length(d))) * (.45 + .55 * noise(zone + 71.));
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
  if (emulsion.x > 0.) {
    // Gate weave and one slow rolling band, both around a pixel, so the contour stays on its edge.
    float band = (screen.y - fract(age * .031) * 1.3 + .15) * 15.;
    offset.x += .55 * sin(point.y * .011 + age * 1.1) + 1.7 * exp(-band * band) * sin(point.y * .21 + age * 5.);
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
  // Three dyes run into each other across the print, like an unevenly developed negative.
  float run = screen.x * .66 + screen.y * .34 + .42 * (field(screen * vec2(1.9, 1.5) + age * .012) - .5);
  vec3 dye = mix(mix(tints[0], tints[1], smoothstep(.04, .5, run)), tints[2], smoothstep(.5, .96, run));
  vec3 tone = mix(shadows * .6 + dye * .035, dye, clamp(value, 0., 1.)) + retention * (original - luma);
  if (printSettings.y > .0) {
    float step12 = floor(age * 12. + .5);
    vec2 shift = mod(step12, 61.) * vec2(37., 17.);
    float grain = noise(floor(gl_FragCoord.xy) + shift) + noise(floor(point * .76) + shift.yx) - 1.;
    tone += grain * printSettings.y;
    tone += emulsion.z * (noise(vec2(0., floor(point.y))) - .5);
    // Warm diffusion around highlights and a finite exposure at the edge of the negative.
    tone += emulsion.w * vec3(1., .48, .26) * haze * max(0., .84 - luma);
    float edgeLight = (exp(-7. * screen.x) + .45 * exp(-9. * (1. - screen.x)) * screen.y) * (.68 + .32 * field(point * .017));
    tone += emulsion.y * fog * edgeLight * (.92 + .08 * sin(age * .6));
    // A narrow amber fog on the far edge.
    tone += emulsion.y * .42 * mix(fog, vec3(1., .62, .2), .5) * exp(-22. * (1. - screen.x)) * (.55 + .45 * field(vec2(3., screen.y * 2.4 + age * .05)));
  }
  if (light.y > .0) {
    vec2 edge = vec2(light.y / crop.z, 0.);
    tone.rb += .33 * (vec2(grey(uv - edge), grey(uv + edge)) - luma);
  }
  if (emulsion.x > 0.) {
    // Faded blacks and slow uneven colour, as in an old print or tube.
    tone = mix(tone, vec3(.27, .225, .19), .1);
    float stain = field(screen * vec2(2.6, 2.) + age * .02) - .5;
    tone += stain * vec3(.05, .024, -.022);
    tone *= 1. + .022 * (noise(vec2(floor(age * 12. + .5), 7.)) - .5);
  }
  vec2 vignette = (screen - .5) * vec2(1.34, 1.);
  tone *= 1. - .46 * smoothstep(.26, .92, length(vignette));
  // Burn in highlights behind the title and the controls. Dark photographs pass almost unchanged.
  float quiet = 0.;
  if (zones.x > 0.) {
    float heading = 1. - smoothstep(zones.x, zones.x + size.y * .24, point.y);
    float desk = smoothstep(zones.y - size.y * .14, zones.y + 90., point.y);
    float title = heading * (1. - smoothstep(.34, .8, screen.x));
    // Divide by luminance so the warm print keeps its hue.
    tone /= 1. + max(1.15 * heading + 1.7 * title, 2.7 * desk) * dot(tone, vec3(.2126, .7152, .0722));
    quiet = max(heading, desk);
  }
  if (emulsion.x > 0.) {
    float frame = floor(age * 12. + .5);
    float dirt = .75 * specks(point, 74., 1., .2) + specks(point + 31., 120., 2. + mod(frame, 97.), .05)
      + .8 * specks(point + 13., 150., 101. + mod(floor(age * 2.5), 89.), .1);
    // Two fine vertical scratches wander and break up along the film.
    for (float i = 0.; i < 2.; i++) {
      float cut = floor(age * .35 + i * .5);
      float column = size.x * noise(vec2(cut, 13. + i * 7.)) + 1.5 * sin(point.y * .006 + age * 2.);
      float gap = smoothstep(.45, .7, field(vec2(cut * 3. + i * 9., point.y * .009)));
      dirt += .3 * gap * (1. - smoothstep(.2, .9, abs(point.x - column)));
    }
    // Occasionally a curved fibre lies on the glass.
    vec2 patch_ = vec2(430.);
    vec2 zone = floor(point / patch_) + floor(age * .4) * vec2(5., 9.);
    if (noise(zone + 83.) > .8) {
      vec2 d = mod(point, patch_) - patch_ * (.35 + .3 * vec2(noise(zone + 2.), noise(zone + 3.)));
      float radius = 12. + 20. * noise(zone + 4.);
      float arc = atan(d.y, d.x) - 6.28 * (noise(zone + 6.) - .5);
      float open = smoothstep(.1, .3, cos(arc) - .35);
      dirt += .28 * open * (1. - smoothstep(.2, 1., abs(length(d) - radius)));
    }
    tone += dirt * emulsion.x * 3.3 * (1. - .7 * quiet) * vec3(1., .94, .86);
  }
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
  const shadows = uniform('shadows');
  const emulsion = uniform('emulsion'), retention = uniform('retention'), burn = uniform('zones'), clock = uniform('age'), glow = uniform('fog'), dyes = uniform('tints');
  let uploaded, stock;
  return (photo, box, style, fx, time) => {
    gl.uniform1f(clock, time);
    if (uploaded !== photo) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
      uploaded = photo;
    }
    if (style !== stock) {
      gl.uniform3fv(shadows, style.shadow);
      gl.uniform3fv(glow, style.fog);
      gl.uniformMatrix3fv(dyes, false, style.tints.flat());
      gl.uniform4f(emulsion, style.wear, style.leak, style.scan, style.halation);
      gl.uniform1f(retention, style.saturation);
      stock = style;
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(size, box.width, box.height);
    gl.uniform4f(crop, box.left, box.top, box.w, box.h);
    gl.uniform2f(focus, box.x, box.y);
    gl.uniform2f(burn, box.flatten ? 0 : box.headingBottom, box.panelTop);
    gl.uniform3f(print, style.contrast, style.grain + .32 * fx.hat * (style.hat ?? 0), style.bloom);
    gl.uniform3f(impulse, fx.kick * (style.kick ?? 0) * .52, fx.snare * (style.snare ?? 0) * .56,
      fx.drift * (style.drift ?? 0) * .63);
    gl.uniform2f(light, .038 * fx.pulse + (style.drift ? .045 * fx.swell : 0), (style.split ?? 0) * (.54 + fx.pulse));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// Twelve exposures a second, like a worn projector. Reduced motion holds one of them.
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const exposure = () => calm?.matches ? 4 : Math.floor(performance.now() * .012) / 12 % 3600;

export function createFilm(canvas, redraw) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  let previous;
  let render = gl && prepareFilm(gl);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); render = null; redraw(); });
  canvas.addEventListener('webglcontextrestored', () => { previous = null; render = prepareFilm(gl); redraw(); });
  let last, shown, running = false;
  function expose() {
    shown = exposure();
    render(...last, shown);
  }
  // Only the photograph is redrawn between playback frames, and only while it is on screen.
  function age() {
    running = Boolean(render && last && canvas.isConnected && canvas.offsetParent && last[2].wear && !calm?.matches);
    if (!running) return;
    if (exposure() !== shown) expose();
    requestAnimationFrame(age);
  }
  return (ctx, photo, box, style, fx) => {
    const { left, top, w, h } = box;
    // A quiescent print can stay in its compositor layer while the measurement cursor moves.
    const still = !(fx.kick || fx.snare || fx.hat || fx.pulse || fx.drift || fx.swell);
    const cached = still && previous?.photo === photo && previous.style === style &&
      previous.left === left && previous.top === top && previous.w === w && previous.h === h &&
      previous.headingBottom === box.headingBottom && previous.panelTop === box.panelTop;
    previous = still ? { photo, style, left, top, w, h, headingBottom: box.headingBottom, panelTop: box.panelTop } : null;
    canvas.style.display = render ? 'block' : 'none';
    if (!render) {
      if (!ctx) return;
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
      ctx.globalCompositeOperation = 'source-over';
      if (!box.flatten) {
        const shade = ctx.createLinearGradient(0, 0, 0, box.height);
        const at = y => Math.max(0, Math.min(1, y / box.height));
        shade.addColorStop(0, '#171717b8');
        shade.addColorStop(at(box.headingBottom), '#171717b8');
        shade.addColorStop(at(box.headingBottom + 110), '#17171700');
        shade.addColorStop(Math.max(at(box.headingBottom + 110), at(box.panelTop - 40)), '#17171700');
        shade.addColorStop(Math.max(at(box.headingBottom + 110), at(box.panelTop + 70)), '#171717b8');
        shade.addColorStop(1, '#171717b8');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, box.width, box.height);
      }
      ctx.restore();
      return;
    }
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(1800000 / (box.width * box.height)));
    const width = Math.round(box.width * scale), height = Math.round(box.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    } else if (cached && !box.flatten) {
      last = [photo, box, style, fx];
      if (!running) age();
      return;
    }
    if (box.flatten) {
      render(photo, box, style, fx, Math.floor((box.time ?? 0) * 12) / 12);
      ctx.drawImage(canvas, 0, 0, box.width, box.height);
      return;
    }
    last = [photo, box, style, fx];
    expose();
    if (!running) age();
  };
}
