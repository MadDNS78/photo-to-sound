# SoundScape Lakeform

Turn a photo into a playable sound. SoundScape extracts a contour from the image and uses its shape to control playback. Photos and saved moments stay in the browser's local collection.

## Run in VS Code

Open this folder in VS Code. In its terminal, run the following with Node.js 24.

```sh
npm --prefix web ci
npm --prefix web run dev
```

Open [SoundScape](http://127.0.0.1:4173/) or the [Signal Lab](http://127.0.0.1:4173/lab.html).

## Build and publish

GitHub Pages serves the `docs/` folder on `main`. Edit the app in `web/`, then test, rebuild, and refresh the published copy from this folder.

```sh
npm --prefix web test
npm --prefix web run build
rsync -a --delete --exclude=.nojekyll web/dist/ docs/
```

Commit the source changes and the updated `docs/` folder together. GitHub Pages deploys when the commit reaches `main`. The production build excludes the development Signal Lab.

See the [design system](DESIGN.md), [audio engine](ENGINE.md), and [instrument credits](web/assets/INSTRUMENTS.md).
