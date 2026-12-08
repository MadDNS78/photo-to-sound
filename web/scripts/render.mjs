import { buildSync } from 'esbuild';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const bundle = fileURLToPath(new URL('.generated/screens.cjs', root));
const screen = new URL('ui/screens.jsx', root);
const theme = new URL('ui/theme.js', root);
const require = createRequire(import.meta.url);

export const font = new URL('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', root);
export const fontLicense = new URL('node_modules/@fontsource-variable/inter/LICENSE', root);

export function createRenderer({ development = false } = {}) {
  let renderScreen, revision;

  return filename => {
    const currentRevision = development ? [screen, theme].map(file => statSync(file).mtimeMs).join('/') : null;
    if (!renderScreen || revision !== currentRevision) {
      buildSync({
        entryPoints: [fileURLToPath(screen)], outfile: bundle, bundle: true, platform: 'node',
        define: { 'process.env.NODE_ENV': JSON.stringify('production') }, jsx: 'automatic'
      });
      delete require.cache[require.resolve(bundle)];
      ({ renderScreen } = require(bundle));
      revision = currentRevision;
    }
    const { markup, styles } = renderScreen(filename);
    return readFileSync(new URL(filename, root), 'utf8')
      .replace('<!-- theme -->', () => styles)
      .replace('<!-- screen -->', () => markup);
  };
}
