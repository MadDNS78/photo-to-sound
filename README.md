# SoundScape.

**Find the unheard.**

Turn your visual moments into audible experiences.

**Explore. Listen. Create.**

SoundScape extracts a contour from a photo and uses its shape to control synthesis. Photos and saved moments stay in the browser's local collection.

## Listen

Run `npm --prefix web run dev` and open [Listen](http://127.0.0.1:4173/listen.html). Standby traces the measured edge of the lake photograph with a stationary Dust reticle. Import a photograph or use the camera to enter playback in place. Seek from the picture or the playback slider. The production build includes Listen in the main navigation and the offline shell.

### Analog Romanticism

Listen offers Dust, Pulse and Drift. Raw, Image interpretation and Musical interpretation have been removed from the interface. Saved moments that use them still replay. Collection restores the saved profile or the original musical interpretation. The playback print uses the analysis region so the local contour stays aligned.

The masthead, measuring reticle, note readout and console sit over the same edge-to-edge print. The HUD uses the real input dimensions, profile tempo where applicable, active pitch and measured point index. If the lead rests, the point index remains. The four print stocks share the optical controls in film.js. Grain, vignette and halation use a separate GPU image. Reduced motion holds the photo and suppresses reactive movement. The source raster and analysis path remain available unchanged.

### Audit and mapping

The existing edge detector uses luminance gradients, a continuity penalty and gap rejection. All four profiles use its dominant segment in image coordinates, local contrast and slope. The stored reference contour supplies the default path. New images go through the same analysis pipeline. Listen uses the shared native Web Audio player, stereo buffer support and glass controls. Measurements stay in memory until the user chooses Save.

Dust uses the Engine 17 Warm renderer and A natural minor by default. It loads the sampled upright piano, clarinet and bowed bass. D minor 7 is available for comparison. The same image landmarks and phrase timing drive the ridge line, played trace and piano markers. The label reports the latest active piano note and its target frequency. The scan comes to rest when the phrase ends. The time cursor continues through the recorded instruments’ release and reverb.

The 80 BPM rhythm keeps four bars of swung sixteenths. Local contrast, curvature and slope influence emphasis, extra kicks and hats. The kick has an upper partial to help small speakers. A short filtered noise layer and a lower resonance form the snare. The mix reserves space for the attack of each hit. Beat can be switched at the current position. With Beat off, both channels carry the original Warm PCM. Short exposure marks follow the scheduled lead attacks and durations. Rhythm ticks show the actual sample-aligned hits. The player waveform uses amplitude percentiles from both rendered channels.

Pulse reads the measured height at each eighth note over four bars at 96 BPM. Local curvature and contrast shape the attack and brightness. The pad follows the same readings an octave down. Drift uses the existing sampled clarinet, string and flute phrases with long pads at their measured onsets and no drum grid. Both use the shared room processor.

The archived Raw profile scans the supported image span linearly over 12 seconds. The vertical position controls continuous pitch or its nearest D, F, A or C in D minor 7. A minimum vertical window of 32% avoids amplifying tiny fluctuations into full-register jumps. The optical marker uses the same unsnapped contour for both mappings. Contrast, slope and curvature shape level and harmonic brightness.

### Console and loops

The console, saved player, lab and capture controls share the dark optical surface, pressed edges and illuminated selections. On touch devices with vibration support, a button release or groove change gives a short tap. Reduced motion disables vibration. Drag the dial up or to the right, tap its scale or use the arrow keys. Double-click to reset the current dial.

Dust starts on Punch with stronger drums. Classic restores the first mix, Break adds syncopation, Half slows the backbeat and Reverse swells into the snare and hat hits. Turning the dial while Beat is off brings the drums back. Pulse controls phase and Drift controls space. The saved player and lab use Space. The original photo and contour remain unchanged.

Loop repeats four bars for Dust with Beat (12 s) and Pulse (10 s). Free-time material uses the last sustained signal. The player folds the room tail into the start of the loop. Press Loop after playback ends to restart in repeat mode. With Loop off the full recording plays to its natural end.

### Save, share and export

Save stores the photo, measured contour, profile, every knob of the sound sheet, playhead and loop choices in this browser’s Collection. Opening a Listen entry restores the console. Select Saved to rename or delete it. Changed settings create a separate remix. Existing engine-versioned moments still open in the interpretation editor.

Share & export prepares a WAV, a PNG with the contour or a video where supported. Listen exports stereo, including the active beat and dial, and renders the moving trace in video. With Loop enabled it exports a single cycle. After preparing a file, choose Download or Share file on devices that support sharing that file type. Photos and local moments do not travel with a page URL.

### Checks and limits

The release passed all 31 tests and the production build. Chrome checks at the project subpath covered the service worker, offline reopening, original and remixed records, restore after navigation, rename, delete, both editors and desktop and mobile layouts. A Pulse loop produced a ten-second stereo WAV, a contour PNG and a WebM with a moving trace and two non-silent channels. Changing the phase dial changed the exported PCM. The native share handoff was simulated. Physical mobile sharing and Safari’s recorder remain unverified.

The console update passed all 29 tests with `npm --prefix web test` and built with `npm --prefix web run build`. Local Chrome checks covered mouse, keyboard, emulated touch, control widths from 320 to 1440 px, live profile switching, loop wrap, one-shot end and replay across all three profiles and the saved Warm reference. Physical vibration and listening on a phone still need device review.

The earlier four-profile checkpoint passed all 26 tests with `npm --prefix web test` and the regular build with `npm --prefix web run build`. The Analog Romanticism pass was saved separately from the audio checkpoint. After the visual changes, Chrome checks covered mobile and desktop widths from 320 to 1600 CSS pixels, instrument switching during playback, drag and resume, file import, tuning, Beat, keyboard selection, both views, looping, natural end and reduced motion. The instrument, mapping and PCM modules were identical to the profile checkpoint. All four were evaluated against the same 860 measured columns on the reference photograph. Dust with and without Beat and both Raw pitch mappings matched their earlier stereo PCM hashes. The profile test checks the common contour, event times, headroom, decay, silence and reduced motion. The browser presents the photograph on a separate GPU surface with a monochrome fallback. The overlay and effects use the Web Audio clock and the actual scheduled events and amplitude envelopes. The published Warm source and the reference contour matched the deployed files. Beat-off output matched the rendered Engine 17 example sample for sample. The beat-on reference peaked below 0.47 in both channels and left a natural decay. Chrome checks covered file input, live profile and tuning changes, Beat A/B switching while playing, pause, dragging, resuming, looping, playback completion, both views and widths from 320 to 1600 px. Five synthetic silhouettes tracked the supplied pixel edges within three pixels. A wooded ridge, tree line, cropped water reflection, building and fruit each produced a distinct PCM hash. Architecture and fruit used OpenCV's [building](https://github.com/opencv/opencv/blob/4.x/samples/data/building.jpg) and [fruits](https://github.com/opencv/opencv/blob/4.x/samples/data/fruits.jpg) test photos.

The extractor follows one continuous left-to-right edge, starting from the backdrop at the top (see Silhouette search in ENGINE.md). On overlapping shapes it can switch objects, and short gaps use the existing interpolation. A vertical facade or an image with weak edges may yield only a partial contour. A physical phone check, human A/B listening and review of the visual results are still open. Keep this experiment outside the production release until review.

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

Generate paired Engine 16 and Engine 17 exports. Both versions use A natural minor at octaves 2–5 for the comparison.

```sh
node web/scripts/audition.mjs /tmp/soundscape-auditions
```

Compare Warm against Engine 16 on the same image to hear the piano answers between contour notes. Compare all three on the same contour to hear how their instruments, dynamics and space differ. Try the free-pitch Warmth export to hear how the quantizer affects the phrase. Import different photos and keep the same mood to hear how their contours change timing and pitch. The script can also take a JSON file of named arrays of normalized contour samples as its second argument.

Open the [Mountain lake example](https://maddns78.github.io/photo-to-sound/#moment/example-lake) directly, from Collection or with Open example on the first visit. It plays Pulse. Its contour was guided along the summit ridge, where snow and sky have almost the same brightness. Skip dismisses the introduction.

## MVP validation

- Engine 17 passed the mobile-width Chrome check at 390 px for Skip, dismissal after reload, the example, the original Collection entry, identical visible contours, moving playback and WAV preparation. Both the A natural minor comparison WAV and the original A Lydian WAV matched the approved files byte for byte. Physical phone listening remains open.

- All 23 tests pass, including scale and register constraints for every root, legacy playback, measured sample pitch, WAV encoding and gain.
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
- The compact controls were checked at 390 px and desktop widths. The player, region and share controls retained 44 px tap targets, and import, playback and WAV preparation still worked.
- The production build was verified at a local subpath with its service worker and audio assets. The public build is served at [SoundScape on GitHub Pages](https://maddns78.github.io/photo-to-sound/).

Physical iOS and Android checks remain for camera behavior, native sharing, home-screen installation and interruption recovery. Browser support controls video format and file sharing. Quantization applies to frequency mappings. Natural variation remains audible in the recorded instruments.

See [product](PRODUCT.md), [flows](FLOWS.md), [design](DESIGN.md), [engine](ENGINE.md), and [instrument credits](web/assets/INSTRUMENTS.md).

### Listen release verification

All 31 checks passed with `npm --prefix web test`. The production build completed with `npm --prefix web run build`. Local Chrome checks covered the standby trace at desktop and mobile widths, import, playback, seeking, all four profiles, region adjustment, saving and reopening a moment, WAV export and switching to a legacy interpretation. Native camera and sharing on a physical phone still need device review.

### Open instrument verification

All 31 checks passed with `npm --prefix web test`, and the production build completed. Audio, engine and storage modules are unchanged. Headless Chromium checks covered the example, import, play and pause, seeking on the waveform by mouse and keyboard, all three profiles, saving and reopening, WAV preparation, an earlier moment, a saved Raw moment and layouts from 320 to 1440 px. Listening, touch scrubbing, Safari and Firefox still need device review.

The print was checked on a landscape and on synthetic bright, dark and busy images at 390 and 1440 px. Interface text measured at least 4.5:1 and the large profile title at least 3:1 against the rendered photograph.

### Listen engine 2 verification

All 35 checks pass. The new tests cover reproducible output, notes in key, the rise toward the peak, headroom, decay, loop length, distinct takes and distinct pictures for each profile. Earlier Listen moments keep their renderer. On the development machine an arrangement takes about two seconds and a beat change about half a second. Levels and spectrum were measured; human listening on phone speakers and headphones is still open.

Playback declares a media audio session so the iPhone speaker also plays with the silent switch on. Older iOS versions use a silent media element. Both paths were simulated in Chromium and need confirmation on a physical iPhone.

Engine 3 beats and the blended colour prints passed all 35 tests. Engine 2 renders matched their earlier PCM hashes. Listening on devices is still open.

### Listen engine 5 and contour handles verification

Twenty test photographs were arranged with engine 4 and engine 5. The mean correlation of their loudness curves fell from .96 to .59 in Dust, .99 to .70 in Pulse and .93 to .51 in Drift. The single tempo per profile became 15, 18 and 14 tempos. The highest sample peak was .948 and RMS stayed between −18.7 and −15.8 dB (A minor, all profiles). 48 of 48 comparison renders of engines 2 to 4 matched the previous code bit for bit. These numbers measure difference, not musical quality.

Dragging, saving, reopening, resetting by double tap, sideways scrubbing and dragging during playback were checked in headless Chromium with a mouse and with emulated touch. Physical phones, Safari and Firefox still need review.

### Framing low lines

The photograph is placed so that its line ends above the controls. A line in the lower part moves the photograph up and crops it at the top, and the picture scales down as long as it still fills the width. Only a line taller than the whole stage, mostly with the sound sheet open on a phone, makes the view follow the playhead. Checked in headless Chromium with a synthetic low line and the lake photograph at 393 × 852 and 1280 × 800.
