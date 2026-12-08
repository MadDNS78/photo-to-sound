export const fixture = name => Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  if (name === 'sine') return 0.7 * Math.sin(x * 2 * Math.PI);
  if (name === 'triangle') return 0.7 * (1 - 4 * Math.abs(x - 0.5));
  if (name === 'step') return x < 0.4 ? -0.5 : 0.5;
  return 0;
});
