# SoundScape.

**Find the unheard.**

Turn your visual moments into audible experiences.

**Explore. Listen. Create.**

SoundScape extracts a contour from a photo and uses its shape to control synthesis. Photos and saved moments stay in the browser's local collection.

## Listen experiment (local branch only)

Run `npm --prefix web run dev` and open [Listen](http://127.0.0.1:4173/listen.html). Open an image, press Play, then drag the photo or use the keyboard-accessible play position. Switch between Raw and Dust, Continuous and D minor 7, or the two cursor modes at the same playback position. Beat is optional in Dust. Playback uses a single Web Audio source. Measurements and audio stay in memory. The development server alone renders this screen.

### Audit and mapping

The existing decoder and bounded image analysis already find a dominant edge using luminance gradients, a continuity penalty and gap rejection. Stored moments and the sampled arrangements use a centered 256-point signal and selected phrase landmarks. For this experiment the original normalized segment, local pixels and detected support matter. The prototype reuses the measured segment before resampling, the Web Audio clock with stereo buffer support and the glass controls. It has a separate renderer and does not write to Collection.

The supported span scans linearly from left to right in 12 seconds. Higher points raise the main oscillator frequency. A minimum vertical window of 32% avoids amplifying tiny fluctuations into full-register jumps. The continuous scan interpolates height before converting it to pitch. D minor 7 holds each measured column at its nearest D, F, A or C from D3 to C5. This keeps the underlying photo coordinates intact. Contrast and curvature set level, and the magnitude of the slope sets harmonic brightness. The white past trace, current dot and frequency label follow the same audio position. The grid shows harmonic targets. Small dots indicate pitch changes or contour turns, and beat marks use the actual sample indices of the scheduled hits.

Dust adds a slow, detuned lower voice, restrained cross-channel reflections and an optional 80 BPM rhythm. Contour contrast, slope and curvature affect hit strength and placement. The comparison uses the same primary oscillator in every profile. All layers share a pre-rendered stereo buffer, so starting midway preserves phase, rhythm and the delay history.

### Checks and limits

The local branch passed 25 tests and the normal production build. Chrome checks covered file input, profile and tuning changes, the optional beat, pause, dragging, resuming, end-of-playback, both views and widths of 320, 390, 768 and 1280 px. Five synthetic silhouettes tracked the supplied pixel edges within three pixels. A wooded ridge, tree line, cropped water reflection, building and fruit each produced a distinct PCM hash. Architecture and fruit used OpenCV's [building](https://github.com/opencv/opencv/blob/4.x/samples/data/building.jpg) and [fruits](https://github.com/opencv/opencv/blob/4.x/samples/data/fruits.jpg) test photos.

The extractor follows one continuous left-to-right edge. On overlapping shapes it can switch objects, and short gaps use the existing interpolation. A vertical facade or an image with weak edges may yield only a partial contour. A physical phone check, human A/B listening and review of the visual results are still open. Keep this experiment outside the production release until review.

## Run in VS Code

Open this folder in VS Code. In its terminal, run the following with Node.js 24.

```sh
npm --prefix web ci
npm --prefix web run dev
```

Open [SoundScape](http://127.0.0.1:4173/) or the [Signal Lab](http://127.0.0.1:4173/lab.html).

## Build and publish

GitHub Pages serves `docs/` on `main`. Edit the app in `web/`, then test, rebuild, and refresh the prepared release from this folder.

```sh
npm --prefix web test
npm --prefix web run build
rsync -a --delete --exclude=.nojekyll web/dist/ docs/
```

Commit the source changes and the updated `docs/` folder together. GitHub Pages deploys when the commit reaches `main`. Use the development branch for review and publish when the owner approves the release. The production build excludes the development Signal Lab.

## Listening comparisons

Generate paired Engine 15 and Engine 16 exports. Both versions use A natural minor at octaves 2–5 for the comparison.

```sh
node web/scripts/audition.mjs /tmp/soundscape-auditions
```

Compare Drift and Raw against Engine 15 at a fixed listening volume to hear the flute and cello swells in Drift and the stronger differences between plucks in Raw. Compare all three on the same contour to hear how their instruments, dynamics and space differ. Try the free-pitch Warmth export to hear how the quantizer affects the phrase. Import different photos and keep the same mood to hear how their contours change timing and pitch. The script can also take a JSON file of named arrays of normalized contour samples as its second argument.

## MVP validation

- All 22 tests pass, including scale and register constraints for every root, legacy playback, measured sample pitch, WAV encoding and gain.
- In the in-app browser, verified import, playback, looping, keyboard focus, region controls, save and reopen of originals and remixes, WAV download, PNG and video preparation, and offline playback of a saved remix. The 320, 390 and desktop layouts fit their viewport. A saved Engine 7 moment exported the identical WAV after toggling musical interpretation on and off in the MVP.
- Eight usable photo and geometry fixtures produced eight distinct Warmth audio renders. The very low contrast fixture correctly yielded no usable contour. The engine retained all 18 Engine 7 reference hashes. On the synthetic sine, triangle and step batch, the active-window RMS range across the four refined moods narrowed from 6.6 dB to 3.8 dB. This measures signal level.
- Chrome screenshots were reviewed at 375 × 812, 390 × 844, 768 × 1024, and 1440 × 900. The decorative waveform follows the photo’s reflection line at each size, and both capture actions fit the first view with 44 px tap targets. Import opens the player with Musical interpretation expanded. Enter toggled the section and the scale selector appeared after enabling quantization.
- Engine 9 browser checks verified the checked and expanded capture preset, playback and WAV preparation. Forty-eight Engine 7 and 8 reference renders matched their original PCM hashes. The listening pack compares versions with identical source contours and musical settings.
- Engine 10 browser checks verified a low-contrast JPEG import, A natural minor, playback, and WAV preparation. Twenty-four Engine 9 reference renders matched their original PCM hashes. The unit tests cover the measured low-contrast contour, noise rejection and decaying echo and hall energy.
- Engine 11 browser checks verified photo import, Drift playback and WAV preparation. All 24 Engine 10 reference renders stayed bit-identical. Raw and Pure also matched across the two reference contours with and without quantization. The owner preferred the new phrasing in the listening review.
- Engine 12 browser checks verified the three choices on import, reopening an original Depth moment, saving a Warm remix and preparing a Raw WAV. All 24 Engine 11 reference renders remained bit-identical. The four Drift renders also matched across the two engine versions. The Warm and Raw listening comparison remains open.
- Engine 13 browser checks verified photo import, playback and WAV preparation in Warm, Drift and Raw. All 24 Engine 12 reference renders stayed bit-identical. Nine paired note plans matched, and all 63 recordings are included in the production bundle and offline cache list. The A/B recordings are ready for a listening review.
- Engine 14 browser checks verified photo import, playback and WAV preparation in Warm, Drift and Raw. All 24 Engine 13 reference renders stayed bit-identical. The new note plans retain the original timing and scale, and all 70 recordings are included in the production bundle and offline cache list. Warm piano delay and the new high-note balance are covered by tests. Phone listening remains open.
- Engine 15 browser checks verified the 15-second Warm player, playback and WAV preparation. All 24 Engine 14 reference renders matched bit-for-bit. The Warm comparison adds three seconds to the rendered decay and retains the original note timeline. On-device listening remains open.
- Engine 16 browser checks verified photo import, Drift playback, a live switch to Raw and WAV preparation. All 24 Engine 15 reference renders matched bit-for-bit. Warm also matched Engine 15 across both reference contours with and without quantization. The A/B files and three-preset comparison are ready for a listening review.
- The published **Referenz · Warm** entry opens from Collection in a fresh browser and plays the owner-approved A Lydian setting at octaves 2–5. Its exported WAV matches the saved original byte for byte. A local remix leaves the public reference intact. The published photo preserves the original pixels and color profile with personal image metadata stripped.
- The compact controls were checked at 390 px and desktop widths. The player, region and share controls retained 44 px tap targets, and import, playback and WAV preparation still worked.
- The production build was verified at a local subpath with its service worker and audio assets. The public build is served at [SoundScape on GitHub Pages](https://maddns78.github.io/photo-to-sound/).

Physical iOS and Android checks remain for camera behavior, native sharing, home-screen installation and interruption recovery. Browser support controls video format and file sharing. Quantization applies to frequency mappings. Natural variation remains audible in the recorded instruments.

See [product](PRODUCT.md), [flows](FLOWS.md), [design](DESIGN.md), [engine](ENGINE.md), and [instrument credits](web/assets/INSTRUMENTS.md).
