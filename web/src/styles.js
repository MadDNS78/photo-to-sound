// Six ways to play each profile. The colours of a photograph pick the first, Take walks through the rest.
// Sixteen steps a bar, two bars. X accent, x stroke, o light, g ghost. Bass: [beat, length, interval].
export const STYLES = ['Drive', 'Night', 'Electro', 'Glass', 'Gallop', 'Sway'];

// Muted pictures split by brightness, coloured ones by hue and strength.
export function styleOf({ light, chroma, hue }) {
  if (chroma < .11) return light < .5 ? 1 : 3;
  if (hue < 60 || hue >= 330) return chroma < .23 ? 2 : 0;
  return light < .43 ? 4 : 5;
}

// The Punch knob starts on the groove that suits the style.
export const styleGrooves = ['punch', 'half', 'break', 'classic', 'reverse', 'classic'];

const drums = {
  pulse: [
    null,
    { deep: true, kick: ['X.........x.....', 'X......x..x...o.'], snare: ['........X.......', '........X......g'], hat: ['x...x...x...x.xx', 'x...x.x.x...x...'], rim: ['......x......x..', '...x......x.....'] },
    { deep: true, kick: ['X.....x...x.....', 'X..x..x...x..x..'], clap: ['....X.......X...', '....X.......X..o'], hat: ['x.x.x.x.x.x.x.x.', 'x.x.x.xxx.x.x...'], open: ['................', '..............x.'], rim: ['...x..x....x....', '.......x...x..x.'] },
    { late: true, kick: ['X.......o.......', 'X.......o.....o.'], rim: ['X..x..x..x..x...', 'x..x..x..x..x.x.'], hat: ['..x...x...x...x.', '..x...x...x.x.x.'] },
    { kick: ['X...X...X...X...', 'X...X...X...X.x.'], snare: ['....X.......X...', '....X.......X.gg'], open: ['..X...X...X...X.', '..X...X...X...X.'], hat: ['x.xxx.xxx.xxx.xx', 'x.xxx.xxx.xxx.xx'] },
    { deep: true, kick: ['X..x..x.X..x..x.', 'X..x..x.X..x.x..'], clap: ['....X.......X...', '....X..o....X...'], hat: ['x.xxx.xxx.xxx.xx', 'x.xxx.xxx.xxx.x.'], rim: ['..x..x....x..x..', '..x..x....x..x.x'] }
  ],
  drift: [
    null,
    { late: true, drum: ['X...............', 'x...............'] },
    { drum: ['X.........x.....', 'X.....x.........'], rim: ['...x..x...x.x...', '...x..x...x.x...'], hat: ['................', '............x.x.'] },
    { late: true, drum: ['X...............', '................'], rim: ['....x.......x...', '....x..x....x...'], hat: ['..x...x...x...x.', '..x...x...x...x.'] },
    { drum: ['X.....x.x.......', 'X.....x.x...x...'], tom: ['...x........x...', '...x......x...x.'], rim: ['............x...', '........x.......'] },
    { drum: ['X..x..x.........', 'X..x..x....x....'], tom: ['..........x..x..', '..........x..x.x'], hat: ['x...x...x...x...', 'x...x...x...x...'] }
  ]
};

const bass = {
  pulse: [
    null,
    [[0, 2.5, 0], [2.5, 1.4, 0]],
    [[0, .4, 0], [.75, .3, 12], [1.5, .4, 0], [2, .3, 0], [2.75, .3, 12], [3.5, .4, 7]],
    [[0, 3.8, 0]],
    [.25, .5, .75, 1.25, 1.5, 1.75, 2.25, 2.5, 2.75, 3.25, 3.5, 3.75].map((at, i) => [at, .2, i % 3 === 1 ? 12 : 0]),
    [[0, .65, 0], [.75, .65, 0], [1.5, .4, 7], [2, .65, 0], [2.75, .65, 0], [3.5, .4, 12]]
  ],
  dust: [
    null,
    [[0, 3.6, 0]],
    [[0, .5, 0], [.75, .4, 0], [2.5, .5, 12], [3.25, .5, 7]],
    [[0, 1.8, 0], [3, .8, 7]],
    [[0, .85, 0], [1, .85, 7], [2, .85, 12], [3, .85, 7]],
    [[0, .7, 0], [.75, .7, 0], [1.5, .5, 7], [2.75, .6, 0]]
  ]
};

// Sequences read the contour. Offsets are semitones before the note snaps to the chord.
const lines = {
  pulse: [
    null,
    { voice: 'hollow', rate: .5, mask: 'x.xx.xx.', offsets: [-12, 0, -5, 7], level: .62, tone: .55, hold: 1.5 },
    { voice: 'hollow', rate: .25, mask: 'x.xx.x.xx.xx.x..', offsets: [0, 12, 0, 5], level: .5, tone: 1.1, hold: .6 },
    { voice: 'glass', rate: .25, mask: 'x..', offsets: [12, 5, 19, 12], level: .5, tone: 1, hold: 3 },
    { voice: 'saw', rate: .5, mask: 'xxxxxxx.', offsets: [0, 12, 7, 12], level: .55, tone: 1.35, hold: .9 },
    { voice: 'saw', rate: .25, mask: 'x..x..x.x..x..x.', offsets: [0, 0, 5, 0], level: .4, tone: .9, hold: 1.4, stab: true }
  ],
  dust: [
    null,
    { voice: 'hollow', rate: 1, mask: '.x.x', offsets: [-12, -5, 0, -5], level: .63, tone: .5, hold: 1.2 },
    { voice: 'hollow', rate: .25, mask: '..x...x...x..x..', offsets: [0, 5, 0, 7], level: .46, tone: .9, hold: 1.1, stab: true },
    { voice: 'glass', rate: .25, mask: 'x.....', offsets: [12, 19, 12, 7], level: .59, tone: 1, hold: 5 },
    { voice: 'saw', rate: .5, mask: '.x', offsets: [0, 7, 0, 12], level: .50, tone: .8, hold: .6, stab: true },
    { voice: 'glass', rate: .25, mask: 'x..x..x.........', offsets: [12, 7, 12, 5], level: .57, tone: 1, hold: 2 }
  ],
  drift: [
    null,
    null,
    { voice: 'hollow', rate: .5, mask: 'x..x..x.', offsets: [0, 7, 12, 7], level: .46, tone: .6, hold: 1.6 },
    { voice: 'glass', rate: .5, mask: 'x..x....', offsets: [12, 19, 7, 12], level: .57, tone: 1, hold: 4 },
    { voice: 'saw', rate: .25, mask: 'x.x.x.x.x.x.x.xx', offsets: [-12, 0, -5, 0], level: .32, tone: .5, hold: 1 },
    { voice: 'glass', rate: .5, mask: 'x.xx.x..', offsets: [0, 12, 7, 5], level: .42, tone: .8, hold: 2 }
  ]
};

export const styleParts = (id, style) => style ? { drums: drums[id]?.[style], bass: bass[id]?.[style], line: lines[id]?.[style] } : {};
