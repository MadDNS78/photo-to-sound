import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRenderer, font, fontLicense } from './render.mjs';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const modules = ['listen.js', 'dust.js', 'cinema.js', 'silhouette.js', 'shape.js', 'styles.js', 'film.js', 'profiles.js', 'scan-view.js', 'scan.js', 'share.js', 'app.js', 'audio.js', 'controls.js', 'engine.js', 'instruments.js', 'music.js', 'orchestra.js', 'pictures.js', 'storage.js', 'video.js'];
const files = ['index.html', 'listen.html', 'listen.css', 'style.css', 'manifest.webmanifest', ...modules.map(name => 'src/' + name)];
for (const name of await readdir(new URL('assets/', root))) files.push('assets/' + name);
await Promise.all(['src/', 'assets/'].map(path => mkdir(new URL(path, dist), { recursive: true })));
const render = createRenderer();
for (const path of files) {
  const target = new URL(path, dist);
  if (path.endsWith('.html')) await writeFile(target, render(path));
  else await cp(new URL(path, root), target);
}
await cp(font, new URL('assets/inter.woff2', dist));
await cp(fontLicense, new URL('assets/inter-LICENSE.txt', dist));
files.push('assets/inter.woff2');
const sources = await Promise.all(files.map(path => readFile(new URL(path, dist))));
const worker = await readFile(new URL('sw.js', root), 'utf8');
const hash = createHash('sha256').update(worker);
for (const source of sources) hash.update(source);
await writeFile(new URL('sw.js', dist), worker.replace("'soundscape-build-001-v1'", "'soundscape-build-001-" + hash.digest('hex').slice(0, 12) + "'"));
console.log('Built production files in web/dist');
