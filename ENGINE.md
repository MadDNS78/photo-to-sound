# SoundScape / Engine 001

## Non-negotiable boundary
Image geometry supplies the signal. Mood supplies timbre and processing. No semantic recognition, AI-generated unrelated melody, random placeholder waveforms, or mandatory mirror photos. Geometry must be inspectable and reproducible. A photo is not an acoustic recording; the mapping is an authored sonification.

## Architecture proposal
Browser-only TypeScript/JavaScript, Canvas/ImageBitmap for raster processing, native Web Audio API for sound, SVG/Canvas for traces, IndexedDB for persistence. Select the simplest maintainable stack after inspecting repository. No third-party sound libraries, soundfonts or backend required. Keep pure geometry and PCM functions testable outside UI.

## Extraction pipeline (candidate, to validate)
1. Decode supported image with orientation handled; maintain original for display/export. Resize analysis copy to bounded resolution (e.g. 1024px max dimension, adjustable).
2. Compute luminance and local gradients (e.g. Sobel); optional denoising. Color edges may contribute to geometry if useful, not instrument selection.
3. Find coherent contour candidates across columns, favor strong gradients, continuity, horizontal coverage and selected region. A dynamic-programming path with smoothness penalty is one candidate, not an approved final algorithm. Avoid assuming brightest sky or horizontal horizon.
4. Store actual path coordinates and confidence/coverage. Handle gaps explicitly (interpolate short gaps only, flag large gaps). Show source overlay before playback. Offer user crop/region, candidate selection or reference axis when useful. Manual tracing is an optional recovery experiment, not yet a fixed scope item.
5. Resample geometry to a consistent array, preserve both raw and processed values. Define reference axis (default mean/center as appropriate), convert y orientation consistently, remove DC for audio as needed, smooth gently, normalize with near-flat guard. Avoid division by zero. No forced mirror symmetry.

Interpretation working modes: Contour (coherent path), Horizon/reference axis (same or selected path measured relative to user axis), Fragment (local region). These are extraction controls, not three mandatory separate algorithms. Axis offsets may disappear after DC removal; do not promise audible effects when mathematically absent. Complex textures, vertical-only shapes and low-contrast images can be ambiguous. Show low confidence and allow adjustment; never fabricate success.

## Audio experiment
A landscape scanned once over 5–10 seconds as direct PCM is often mostly subaudible. Do not mistake a slow contour for a naturally audible audio waveform. Test three explicit mappings:
- Raw/wavetable: treat centered resampled geometry as one periodic waveform, repeat at audible pitch (initial test 110–220 Hz); handle endpoint discontinuity and band-limit harmonics to avoid aliasing. Distinguish a repeated cycle from a one-pass scan.
- Frequency mapping: scan contour over duration, map normalized height into a bounded frequency range, integrate oscillator phase continuously. Geometric differences determine pitch movement, no generated note progression.
- Amplitude mapping: scan geometry as envelope for an audible carrier, with bounded gain and short ramps. Mapping is indirect but tied to real geometry.

Begin with known sine/triangle/step/flat paths and evaluate which mapping is pleasant and distinguishable. Use a sensible default only after tests; expose experiments in dev lab. Raw/Pure should be available as a minimally processed interpretation. Duration, pitch range and smoothing are implementation tuning, not approved product commitments. Use gentle gain ramps, headroom, safe default volume, limiter/compressor if necessary, no abrupt clicks. Avoid ultrasonic/DC output and nonfinite samples. Start AudioContext from user gesture; handle suspension, interruption and stop/cleanup. Stereo optional later unless validated without invented channel data.

## Mood engine
Mood suggestion may derive from global luminance, contrast, saturation, color temperature and edge density. These statistics only affect mood recommendation, not substitute for the geometric signal. No scene/object classification. Initial rules deterministic, transparent, overridable; do not imply emotion recognition. Presets below are hypotheses to audition, not finalized DSP values:
| Mood | Candidate treatment |
|---|---|
| Still | softer filter, slow envelope, gentle space |
| Depth | lower register, darker filter, resonance kept safe |
| Warmth | gentle harmonic color and rounded transients |
| Raw | less smoothing/processing, controlled peaks |
| Drift | spacious tails or slower scan |
| Pure | minimal treatment, source mapping exposed |

Apply only controlled processing of the source-derived signal; effects may add harmonics but no unrelated melody or accompaniment. Persist selected mood and parameter/engine versions for reproducibility. Use the same render path for playback/export when feasible (OfflineAudioContext or deterministic PCM renderer). WAV PCM export is the baseline; test audiovisual export separately.

## Validation and release gates
- Unit tests for coordinate conversion, contour tracking on synthetic silhouettes, interpolation, normalization, flat inputs, deterministic output, duration, finite samples, clipping and mapping differences.
- Fixture photos: mountain ridge, treeline, rocks, mirror lake, low contrast and ambiguous non-nature image. Use authorized assets. Inspect overlays against actual pixels; test that input changes alter output.
- Browser tests: desktop and mobile, user gesture audio, interruption, loop/stop, memory, crop, persistence reload, denied camera permissions, share/download fallback and installed/offline behavior. Verify rather than assume iOS support.
- Human listening: compare shapes under same mood and same shape under different moods. Assess distinguishability, pleasantness, harshness, latency. Record limitations and tuning decisions.
- Performance: bound input resolution and processing, dispose old buffers/object URLs; use a worker if measured UI blocking warrants it.

No deployment claim until actual build/test/host verification. Algorithms, defaults and browser support remain unvalidated at specification stage.

## Build 001 production renderers

Engine 2 renders new frequency-mapped moments with a softer contour-to-pitch glide, lightly detuned partials, a low register, and damped reflections. Still, Depth, Warmth, Raw, and Drift vary register, brightness, and room. Pure and the Signal Lab retain the direct mappings. A saved moment uses its stored engine version for playback and export. A newly saved mood variation uses Engine 2. Playback and exports consume the same deterministic PCM, with the original mood durations and mono 44.1 kHz WAV format.

Engine 3 uses seven CC0 recordings of upright piano, concert harp, and bowed and plucked cello. In the five arranged moods, the strongest contour changes in each span set the timing and dynamics of individual notes. Contour height selects pitches within a shared scale, and turning points can add a quieter response from a second instrument. Notes retain their own attacks and decays. There are no stock loops or accompaniment tracks. The mood selects the instrumentation, register, density, and room reflections. Pure and the lab still use their direct mappings, and earlier saved moments still use their stored engine version. [Instrument recordings and credits](web/assets/INSTRUMENTS.md)

Engine 4 adds a soft-knee compressor, early room reflections, and a damped hall to the recorded instrument arrangements. The compressor acts before reflections so the tail can decay naturally. Each mood has its own room and hall levels and adds 1.2–2.2 seconds to the existing phrase for the decay. These effects render into the same PCM used for playback, loops, WAV, and video export. Pure and saved versions 1–3 retain their original rendering.

Engine 5 gives the instrument scan 55% more time, uses two more contour landmarks per arrangement, and varies the timing of the responding instrument with contour movement. Two short modulated delays give the recorded instruments a light chorus before the longer hall decay. The visual playhead uses the lead notes’ contour positions and their scheduled times. It rests at the end during the decay. Pure and saved versions 1–4 retain their original rendering.

Engine 6 gives each recorded instrument its own attack, release, brightness and gain. Descending contours and the strongest interior gesture bring the answering voice forward. Turning points and steep rises also trigger responses, while calmer contours remain sparse. The bus compressor leaves more headroom for differences in presence. The note timeline, total duration, chorus and reverb still match the Engine 5 arrangement. Pure and saved versions 1–5 retain their original rendering.

Engine 7 adds recorded solo contrabass and two additional cello articulations to Still, Depth, Warmth, and Drift. Low notes come from the same contour-derived pitches and are placed at the opening and selected bends and accents. Strong changes can trigger a short spiccato stroke. Longer cello phrases use alternating recorded bows with a varied onset and swell. Raw and Pure render as before, and Engine 1–6 saved audio remains reproducible.

## Engine 8 musical interpretation

The player keeps the existing extraction and note timing. A new interpretation with quantization enabled maps the pitch targets of the lead, response and bass to the nearest permitted note within C2–B5 or a narrower selected range. All twelve roots and twelve scales are supported, including ascending melodic minor. Sample playback uses the measured tuning of each recording. The Pure frequency renderer uses discrete contour-derived pitches and preserves oscillator phase through note changes. Wavetable and amplitude mappings play in their original form.

The sampled and direct renderers expose note events to the audio engine so a future event export can use the same timeline and pitches. Reverb keeps the room treatment. Chorus modulation is omitted on quantized renders. Recorded vibrato and overtones remain part of the instruments. The app renders a single PCM buffer per interpretation for playback, visualization, WAV and video.

Saved moments keep their engine version. Musical settings are optional in IndexedDB and older records require no migration. Saving a remix creates a distinct ID and keeps the original photo and contour. New remixes point to the source moment. Reopening or reverting to a saved interpretation restores its saved engine.

### Engine 8 mix

Engine 7's synthetic sine, triangle and step references established the comparison baseline. Direct versus reflected energy was adjusted in Still, Depth, Warmth and Drift. These moods now use less chorus and hall, eased sample envelopes, and a single bounded gain per phrase based on active RMS blocks. Relative accents and within-phrase dynamics are preserved. Raw and Pure retain their Engine 7 free-pitch sound. All changes apply only to new Engine 8 interpretations. See the listening comparisons in README.md for human review.


## Engine 9 instrument phrasing

Still, Depth, Warmth and Drift let steady sections of a contour sustain between gestures. The amount and direction of contour movement set note strength, attack, length and the timing of the answering instrument. The strength of a gesture selects a soft or firm piano recording. Bowed cello can sustain a lower note or play a short stroke, and Drift can use a tremolo answer. Raw uses alternate piano and plucked cello takes when quantized. The selected root and scale constrain every sampled voice.

The new engine uses six additional CC0 takes from the existing libraries. Early engine versions and the free Raw and Pure renders stay reproducible. Playback, WAV and video use the same rendered buffer. See [instrument credits](web/assets/INSTRUMENTS.md).


## Photo analysis and Engine 10 space

New imports use a high-quality, bounded 864-pixel render of the selected image region. Analysis uses a one-pixel luminance smooth and estimates its edge threshold from the image. A hard minimum and required measured coverage keep flat areas and noise from producing an invented contour. This lets coherent soft edges contribute even when the source has low contrast. Saved moments keep the geometry they already contain.

The sampled mix has mood-specific room reflections, a longer hall and a damped echo. Chorus movement feeds the hall so the dry notes hold their chosen pitch. A slower soft-knee compressor keeps the attacks audible, and the final peak stays bounded. Depth and Drift have the longest tails, Warmth has a closer room and a shorter repeat, and quantized Raw gets a small amount of space. Free Raw and Pure use their existing renders. The playback envelope, WAV and video still come from one PCM render.


## Engine 11 connected instrument phrases

Drift leads with the recorded cello and answers contour accents with a quieter harp. Depth favors sustained cello, Warmth retains its piano lead with a smoother cello response, and quiet repetitions in the sampled piano and harp take less space in Still. Repeated notes can share one bow. Adjacent cello notes overlap briefly and the loudness and brightness of each sustained bow follow the local height and movement of the source contour. A short crossfade lets the steady section of a cello recording sustain through long spans of the photo while preserving the original attack.

The selected scale still constrains each pitch. The room, hall, echo and compressor use the Engine 10 settings. Raw, Pure and saved engine versions keep their renderer. Listening comparisons use the same contour and musical settings before and after the change.


## Engine 12 production presets

Drift, Warm and Raw use the same contour landmarks and phrasing rules, with instrumentation, register, density, touch and space set per preset. Drift keeps the Engine 11 cello and harp mix. Warm keeps the piano in front and gives the cello answers longer bows. Raw keeps the close, short plucked cello with lighter piano and bass accents. Its soft and strong attacks, gaps between gestures and mix now use the same performance machinery as the other presets. Room, hall and echo remain short in Raw and apply with and without pitch quantization.

New captures suggest Warm for warm, saturated images, Raw for dense edges and Drift otherwise. Still, Depth and Pure stay available on their own saved moments. The label Warm uses the existing stored ID `Warmth`. The Signal Lab retains Pure and its direct mappings.


## Engine 13 expanded CC0 recordings

Warm uses the recorded Knight upright at six pitches and two touch strengths. Drift adds soft and firm sustained cello in five registers plus three tremolo recordings. Raw picks the nearest recorded pluck across five pitches, chooses its recorded dynamic layer from the contour gesture and alternates the two takes of that layer deterministically. Each take is tuned to the chosen note from its measured recorded pitch.

The contour still determines all note pitches, scheduling and gestures. Existing room, hall, echo and compression settings apply to the expanded bank. Older engine versions keep the original recordings. The expanded sample files ship with the offline cache. See [instrument credits](web/assets/INSTRUMENTS.md) for source paths and license.


## Engine 14 clarinet, bowed bass and Warm piano

Drift leads with the recorded clarinet over harp accents. Warm leads with the Knight upright and gives its answers to the clarinet. Raw keeps the quick pizzicato cello and uses the clarinet on its answering phrases. All three use a quiet bowed contrabass. Upper notes get progressively less gain and brightness across roughly an octave, with about 4 dB of attenuation at A4 and above.

Warm sends the piano into two moving, damped delays with gentle feedback. The original attack stays in the foreground and the repeats fade into the existing room and hall. The effect comes entirely from the piano played by the contour. Preset durations, mapped pitches and note timing stay the same as Engine 13. Saved moments keep their version and recordings.


## Engine 15 longer Warm piano decay

Warm keeps the recorded piano attack and sends slower, darker repeats into a longer, more diffuse hall. The echo still follows the piano generated from the image geometry. The rendered tail gains three seconds; note timing and the contour scan use the Engine 14 phrase. The playhead holds at the end of the contour while Warm decays.


## Engine 16 Drift swells and Raw touch

In Drift, longer clarinet notes also drive gently delayed swells from the flute and soft cello recordings. The flute can rise an octave and the cello can drop an octave within the selected register. Their notes retain the phrase's pitch class and the slow swells feed the hall behind the lead. The clearer separation keeps the flute and strings in the ambience.

Raw gives stronger contour gestures firmer plucks and lighter gestures a softer touch. Its short releases and closer room give the attacks more room between notes. Warm uses the Engine 15 piano, delay and hall. All three keep their original contour scan and duration.


## Engine 17 composed Warm

Quantized Warm keeps the contour melody and its onscreen timing. Quieter repeated notes and broken-chord piano answers in longer gaps give the melody more space. A restrained clarinet and two bowed bass entries support the phrase as it returns to the selected root. The approved example uses A natural minor. Earlier saved moments keep their own engine.


## Listen engine 2: cinematic arc and takes

Dust, Pulse and Drift now build eight bars with an opening, a build, a peak at half time and a release (24, 20 and 26.7 seconds, plus 5.2 seconds of decay). The contour still drives the piece. Its measured landmarks place the sampled notes, the average height of each quarter of the picture chooses between two chords, and contrast, bends and slope set drum velocity, extra strokes and the weight of the peak. Pulse and the second half of Dust read the contour height for a sequenced line that snaps to the current chord. Everything stays in the selected key.

New layers are synthesized in `cinema.js`: detuned saw pads, a sub bass with audible upper partials, a rising breath with an impact, low brass and a shared stereo hall. The drum kit has ghost strokes, fills, open hats and its own room. The kick briefly lowers bass and pads. Beat now works in all three profiles. A stereo compressor, level matching and a soft limiter finish the mix.

Take cycles through four interpretations of the same photograph. Take and contour seed the chord progression, sequence pattern, ghosts and fills, so a render is reproducible. New moments store `engine: 2` and `take`. Moments without an engine use the first Listen renderer unchanged.


## Listen engine 3: breakbeats

Engine 3 keeps the arrangement of engine 2 and replaces the drums. Six break families hold four bars each: call, answer, variation and turnaround. The Punch knob sets the home family for Dust, Pulse has its own set and Drift uses slow half-time breaks with skins and rims. The take rotates the bars and picks the family for the second half. Edge contrast, bends and slope add pickup kicks, ghost strokes, hats and chopped rolls, so different pictures and takes play different breaks.

The kick settles at 41 Hz with a longer body and saturated partials. A squashed copy of the kit sits under the dry one. The compressor and the loudness match largely ignore the sub, so the kick no longer pushes the melody down. Moments saved with `engine: 2` keep their earlier beat bit for bit.

Key offers four characters: A minor, D minor 7, A Lydian and E Phrygian. Each has its own progressions for all four takes. Phrygian limits the sampled melody to five notes around its low second and holds an E under the F and D minor chords. The first Listen renderer keeps its two original keys.


## Listen engine 4: two beats for Pulse

In Pulse the Beat key steps through Machine, Break and off. Machine is the straight four-on-the-floor beat with claps and open hats from engine 2, bit for bit. Break is the engine 3 breakbeat. Dust and Drift keep their breakbeats and a plain on and off. New Pulse moments store the choice as `drums`. Moments saved with `engine: 3` keep their break.


## Silhouette search

New imports follow the upper edge of whatever stands before the backdrop. `silhouette.js` starts at the top of the picture and measures how much colour change lies between each pixel and that edge. Slow gradients and grain cost nothing. A border scores by the jump across it, minus the distance already travelled, so the first clear outline wins over a stronger edge further down, such as a waterline or a reflection. The line may climb steeply only along a real upright edge. It ends by settling on the sharpest row of the border.

The search compares colours and distances only. It does not classify objects. Pictures without a calm area at the top, such as aerial views or dense textures, still give a line, but it is less obvious. Saved moments and the published example keep the geometry they were stored with.


## Listen engine 5: the character of the photograph

Engines 2 to 4 gave every photograph the same tempo, the same bar for the peak and the full melodic range. `characterOf` in `shape.js` now measures six traits once at import and stores them with the geometry: motion and relief of the line, its height in the picture, brightness, warmth and the place of the summit.

- Motion sets the tempo (Dust 70 to 92, Pulse 86 to 118, Drift 58 to 82 bpm), the density of drums, bass and sequence, and the length of the room.
- Relief sets the melodic range and the weight of the peak. A flat ridge stays a narrow melody.
- The summit puts the peak in bar 3, 5 or 7. Drums, pads, impact and mix follow it.
- Brightness and warmth open or close the filters. Warmth also picks the progression that Take starts from.

Pulse keeps its four-on-the-floor kick. Without a stored character the arrangement equals engine 4 bit for bit, so earlier moments and the published example replay unchanged.


## Bending the line

Eight handles sit at fixed places on the measured line. Dragging one up or down bends the line around it and fades out at its neighbours. Sideways movement still scrubs. While a handle moves, the melody note nearest to it sounds and is shown in the selected key. On release the piece is composed again. A double tap returns a handle to the photograph.

The offsets are stored with the moment as `shape`. Points, segment, samples and character in the source geometry never change, and the measured line stays visible as a dashed trace. The handles have no keyboard control yet.


## Listen engine 6: six styles per profile

Engine 5 changed tempo and density but kept one written part per profile. Engine 6 adds six styles: Drive, Night, Electro, Glass, Gallop and Sway. `styles.js` holds their two-bar drum patterns, bass figures and sequences. Two voices join the saw pluck, a struck glass and a hollow square. Pulse and Drift have written drums for each style. Dust keeps the breakbeat of the Beat knob, and Style moves that knob until it is set by hand. Drive is the earlier arrangement.

The average colour picks the style. Muted pictures become Glass when bright and Night when dark. Warm hues become Drive when saturated and Electro when softer. Cool and green hues become Gallop when dark and Sway when bright. `take` still counts from the style of the photograph, so take 2 is the next style in the list.

In the published app the character of engine 5 was never measured for new imports, because the import flow hands over finished geometry. Moments saved with `engine: 5` therefore sound like engine 4 and keep doing so. New imports store their character from engine 6 on.


## Sound sheet

Beat, Take, Key and the single dial are replaced by six knobs in a sheet that lies straight on the photograph: Style, Beat, Key, Energy, Tone and Space (Phase in Pulse). A dot marks the setting chosen by the photograph, a double tap returns to it. Energy overrides the measured motion. Style, Beat, Key and Energy compose again shortly after the hand rests, while the earlier piece keeps playing and hands over at the same bar. Tone and Space act on the running sound and are part of the WAV and video export. New moments store `tone` and `energy`.


## Listen engine 7: Drift in the weather

Drift trades its single held root for a slow bass line of root, fifth and octave. A sine carries each note and a driven, bowed saw above it adds the scratch that small speakers can still play. Below it a steady hum on the root, 41 Hz and up, beats slowly and never stops. Pads step back to make room.

A synthesized weather layer surrounds the instruments: an even, mostly dry veil of rain with single close drops, a little wind that climbs with the ridge, distant thunder near the start and a stronger clap at the summit, and high chord tones as sun behind haze after the peak. Energy runs from mist and drizzle to storm, the brightness of the picture sets the sun. The layer stays when Beat is off. No recordings are used. Dust, Pulse and moments of earlier engines are unchanged.
