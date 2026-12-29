import { Fragment } from 'react';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import createEmotionServer from '@emotion/server/create-instance';
import { renderToString } from 'react-dom/server';
import { GlobalStyles, ThemeProvider } from '@mui/material';
import { MOOD_PRESETS, OCTAVES, ROOTS, SCALES } from '../src/music.js';
import { InstrumentButton, GlassButton, GlassIconButton, GlassInput, GlassSelect, GlassSurface, PlaybackProgress, PlaybackSlider, RegionSlider, theme, variables } from './theme.js';

function CameraIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>;
}

function PhotoIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 4-4 5 5M15 8h.1"/></svg>;
}

const signals = {
  dust: 'M2 12h.2M6 9h.2M6 15h.2M11 6h.2M11 12h.2M11 18h.2M16 3h.2M16 9h.2M16 15h.2M16 21h.2M21 6h.2M21 12h.2M21 18h.2M26 9h.2M26 15h.2M30 12h.2',
  pulse: 'M2 9v6m5-9v12m5-16v20m5-15v10m5-13v16m5-11v6',
  drift: 'M1 12C6 -1 12 0 16 12S26 25 31 12',
  raw: 'M1 17h4V9h5v5h5V5h5v13h5v-7h6',
};

function ToneDial({ id = 'character' }) {
  return <label className="level-dial">
    <input id={id} type="range" min="0" max="100" step="1" defaultValue="0" aria-label="Space" />
    <span className="dial-face" aria-hidden="true" />
    <span className="level-readout" aria-hidden="true">Space</span>
  </label>;
}

function ProfileKeys() {
  return <fieldset id="profile">
    <legend>Profile</legend>
    {Object.entries(signals).map(([id, path]) =>
      <label key={id} className={id}>
        <input type="radio" name="mood" value={id} defaultChecked={id === 'dust'} />
        <svg aria-hidden="true" viewBox="0 0 32 24"><path d={path} /></svg>
        <span>{id[0].toUpperCase() + id.slice(1)}</span>
      </label>)}
  </fieldset>;
}

function ShareDialog() {
  return <GlassSurface as="dialog" id="share-dialog" aria-labelledby="share-title">
    <h2 id="share-title">Share &amp; export</h2>
    <p id="share-note"></p>
    <div className="actions">
      <GlassButton id="export-audio" type="button">Audio · WAV</GlassButton>
      <GlassButton id="export-photo" type="button">Photo and contour · PNG</GlassButton>
      <GlassButton id="export-video" type="button">Create video</GlassButton>
    </div>
    <div id="export-ready" className="actions" hidden><GlassButton type="button" id="native-share">Share file</GlassButton><GlassButton type="button" id="download">Download</GlassButton></div>
    <p id="export-status" role="status"></p>
    <form method="dialog"><GlassButton type="submit">Close</GlassButton></form>
  </GlassSurface>;
}

function DeleteDialog() {
  return <GlassSurface as="dialog" id="delete-dialog" aria-labelledby="delete-title">
    <h2 id="delete-title">Delete this moment?</h2>
    <p>It will be removed from this browser’s collection.</p>
    <form method="dialog" className="actions"><GlassButton type="submit" value="cancel" autoFocus>Cancel</GlassButton><GlassButton type="submit" value="delete">Delete moment</GlassButton></form>
  </GlassSurface>;
}

function MomentActions() {
  return <div className="actions player-actions">
    <GlassButton id="save" type="button" aria-label="Save" title="Save">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path className="bookmark" d="M6 4h12v16l-6-4-6 4z" /><path className="saved-mark" d="m6 12 4 4 8-8" /></svg><span id="save-label">Save</span>
    </GlassButton>
    <GlassButton id="share" type="button" aria-label="Share & export" title="Share & export">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 10H4v10h16V10h-3" /></svg><span>Share<span className="export-label"> &amp; export</span></span>
    </GlassButton>
  </div>;
}

function EditMoment() {
  return <Fragment>
    <form id="rename-form" hidden>
      <label htmlFor="title">Title</label>
      <div className="actions"><GlassInput id="title" maxLength="80" required /><GlassButton type="submit">Rename</GlassButton></div>
    </form>
    <GlassButton type="button" id="delete" hidden>Delete moment</GlassButton>
  </Fragment>;
}

function Masthead() {
  return <header className="masthead">
    <a className="wordmark" href="#capture">
      <svg viewBox="0 0 34 24" width="34" height="24" aria-hidden="true">
        <path d="M2 11v2m5-5v8m5-12v16m5-19v22m5-17v12m5-9v6m5-4v2"/>
      </svg>
      SoundScape.
    </a>
    <nav aria-label="Main">
      <a id="nav-listen" href="#capture">Listen</a>
      <a id="nav-collection" href="#collection">Collection</a>
    </nav>
  </header>;
}

function Listen() {
  return <section id="listen" className="listen" aria-labelledby="photo-title" hidden>
      <figure id="photograph">
        <canvas id="emulsion" aria-hidden="true" />
        <canvas id="scan" role="img" aria-label="Photograph with the measured contour, current note and scheduled rhythm" />
        <input id="scan-seek" type="range" min="0" max="1" step=".001" defaultValue="0" aria-label="Scrub the photograph" />
      </figure>
      <div className="listen-heading">
        <div className="print-title">
          <p className="source-label">Listen</p>
          <h1 id="photo-title" tabIndex="-1">Dust</h1>
          <p id="photo-spec" />
          <p id="source-name" />
        </div>
        <div className="print-actions">
          <GlassButton type="button" id="choose" aria-label="Import a photo" title="Import a photo"><PhotoIcon />Import a photo</GlassButton>
          <div id="print-moment-actions" />
          <span id="save-status" role="status" />
        </div>

      </div>
      <p id="feedback" role="status">Analyzing photo…</p>
      <GlassSurface className="listen-controls">
        <div className="listen-transport">
          <GlassIconButton id="transport" type="button" aria-label="Play" variant="contained">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path id="transport-icon" d="M7 4L20 12 7 20Z" /></svg>
          </GlassIconButton>
          <GlassIconButton id="repeat" type="button" aria-label="Loop" aria-pressed="false" title="Loop · play seamlessly">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15m-14 16-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3" /></svg>
          </GlassIconButton>
          <div className="listen-timing">
            <svg id="sound-wave" viewBox="0 0 640 128" preserveAspectRatio="none" role="img" aria-label="Audio amplitude">
              <defs>
                <clipPath id="heard"><rect id="heard-region" width="0" height="128" /></clipPath>
              </defs>
              <g id="sound-envelope" />
              <use href="#sound-envelope" clipPath="url(#heard)" />
            </svg>
            <PlaybackSlider id="seek" type="range" min="0" max="1" step=".001" defaultValue="0" aria-label="Playback position" disabled />
          </div>
          <output id="clock">00:00 / 00:00</output>
          <ToneDial id="listen-dial" />
        </div>
        <div className="listen-options">
          <ProfileKeys />
          <div className="mapping">
            <div className="beat-switch">
              <span className="dial-label">Beat</span>
              <GlassButton type="button" id="beat" aria-pressed="true" aria-label="Beat" title="Beat">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 8v4m4-8v12m4-10v8m4-12v16m4-10v4" /></svg>
              </GlassButton>
            </div>
            <div><label className="dial-label" htmlFor="tuning">Key</label>
              <GlassSelect id="tuning" label="Pitch mapping">
                <option value="minor">A minor</option><option value="dm7">D minor 7</option>
              </GlassSelect>
            </div>
          </div>
        </div>
        <div id="listen-editor" />
      </GlassSurface>
      <footer className="print-edge">
        <span id="image-size" />
        <span>Explore. Listen. Create.</span>
      </footer>
    </section>;
}

function ManagementDialog() {
  return <GlassSurface as="dialog" id="manage-dialog" aria-labelledby="manage-title">
      <h2 id="manage-title">Saved moment</h2>
      <div id="manage-fields" />
      <form method="dialog"><GlassButton type="submit">Close</GlassButton></form>
    </GlassSurface>;
}

function App() {
  return <Fragment>
  <Masthead />
  <main>
    <Listen />
    <p id="notice" className="status-note" role="status" hidden></p>
    <section id="capture" aria-labelledby="capture-title">
      <figure className="brand-photo">
        <div className="hero-landscape">
          <img className="hero-image" src="./assets/mist-lake.jpg" alt="" width="1137" height="631" fetchPriority="high" />
          <canvas id="standby-trace" aria-hidden="true" />
        </div>
      </figure>
      <div className="hero-copy">
        <p className="source-label standby"><span aria-hidden="true" />Standby</p>
        <h1 id="capture-title" tabIndex="-1">Find the unheard<span>.</span></h1>
        <p className="hero-support">Turn your visual moments into audible experiences.</p>
      </div>
      <GlassSurface className="standby-controls">
        <div className="actions">
          <InstrumentButton type="button" variant="contained" className="import-action" data-pick="import"><PhotoIcon />Import a photo</InstrumentButton>
          <InstrumentButton type="button" data-pick="camera"><CameraIcon />Use camera</InstrumentButton>
        </div>
      </GlassSurface>
      <footer className="print-edge">
        <span>Explore. Listen. Create.</span>
        <div id="onboarding-dialog" hidden>
          <GlassButton type="button" value="example">Open example</GlassButton>
          <GlassButton type="button" value="skip" aria-label="Skip introduction">Skip</GlassButton>
        </div>
      </footer>
    </section>
    <section id="moment" aria-labelledby="moment-title" hidden>
      <div className="moment-stage">
        <div className="moment-heading">
          <div>
            <h1 id="moment-title" tabIndex="-1">Listen</h1>
            <p id="moment-name"></p>
          </div>
          <GlassButton type="button" className="import-action" data-pick="import"><PhotoIcon />Import a photo</GlassButton>
        </div>
        <div className="photo">
          <img id="photo" alt="Photo used for this SoundScape" />
          <svg id="photo-wave" preserveAspectRatio="none" aria-hidden="true" hidden>
            <defs>
              <clipPath id="played-wave-clip"><rect id="played-wave-window" width="0" /></clipPath>
            </defs>
            <g id="contour-amplitude" />
            <use href="#contour-amplitude" clipPath="url(#played-wave-clip)" />
          </svg>
          <canvas id="trace" role="img" aria-label="Extracted contour over the source photo"></canvas>
          <canvas id="trace-playback" aria-hidden="true"></canvas>
        </div>
        <GlassSurface className="player-panel">
          <div className="transport">
            <GlassIconButton id="play" type="button" variant="contained" aria-label="Play" title="Play">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path className="play-symbol" d="m9 5 11 7-11 7z" />
                <path className="pause-symbol" d="M9 5v14m6-14v14" />
              </svg>
            </GlassIconButton>
            <svg id="audio-wave" viewBox="0 0 640 128" preserveAspectRatio="none" role="img" aria-label="Amplitude of the rendered audio" hidden>
              <defs><clipPath id="heard-clip"><rect id="played-audio" width="0" height="128" /></clipPath></defs>
              <g id="rendered-amplitude" />
              <use href="#rendered-amplitude" clipPath="url(#heard-clip)" />
            </svg>
            <GlassIconButton id="loop" type="button" aria-label="Loop" aria-pressed="false" title="Loop · play seamlessly">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15m-14 16-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3" /></svg>
            </GlassIconButton>
            <ToneDial />
          </div>
          <div className="timing">

            <PlaybackSlider id="progress" type="range" min="0" max="1" step="0.01" defaultValue="0" aria-label="Playback position" disabled />
            <span aria-hidden="true"><span id="elapsed">0:00</span> / <span id="total">0:00</span></span>
          </div>
          <p id="audio-status" className="status-note" role="status" hidden></p>
          <div className="player-options">
            <div id="original-actions"><MomentActions /></div>
          </div>
          <div id="original-editor">
          <div id="advanced">
          <details id="interpretation" className="interpretation">
            <summary>Image interpretation</summary>
            <div id="profile-view" className="listen-setting">
            <div><label className="dial-label" htmlFor="view">Playhead</label>
              <GlassSelect id="view" label="Playhead">
                <option value="cursor">Moving cursor</option><option value="scroll">Moving photo</option>
              </GlassSelect>
            </div>
            </div>
            <div className="trace-options">
              <label><input id="overlay" type="checkbox" defaultChecked /> Extracted contour</label>
              <svg id="contour-wave" viewBox="0 0 640 128" preserveAspectRatio="none" role="img" aria-label="Extracted contour profile" hidden></svg>
              <GlassButton id="correct" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>Adjust Region</GlassButton>
            </div>
            <form id="region-form" hidden>
              <fieldset>
                <legend>Analysis region</legend>
                <p>Move the four edges to isolate a shape, then analyze the region.</p>
                <div className="region-controls">
                  <label>Left <RegionSlider name="left" type="range" min="0" max="90" defaultValue="0" /></label>
                  <label>Top <RegionSlider name="top" type="range" min="0" max="90" defaultValue="0" /></label>
                  <label>Right <RegionSlider name="right" type="range" min="10" max="100" defaultValue="100" /></label>
                  <label>Bottom <RegionSlider name="bottom" type="range" min="10" max="100" defaultValue="100" /></label>
                </div>
                <div className="actions"><GlassButton type="submit" variant="contained">Analyze region</GlassButton><GlassButton type="button" id="reset-region">Use full photo</GlassButton><GlassButton type="button" id="cancel-region">Cancel</GlassButton></div>
              </fieldset>
            </form>
          </details>
          <details id="musical-interpretation" className="interpretation">
            <summary>Musical interpretation</summary>
            <div className="mood">
              <label htmlFor="mood">Mood</label>
              <GlassSelect id="mood" label="Mood">
                <option id="profile-mood" value="" disabled hidden>Dust</option>
                {Object.entries(MOOD_PRESETS).filter(([id]) => id !== 'Raw').map(([mood, label]) => <option key={mood} value={mood}>{label}</option>)}
              </GlassSelect>
              <p id="suggested" hidden></p>
            </div>
            <label><input id="music-enabled" type="checkbox" aria-describedby="music-note" /> Quantize pitch</label>
            <p id="music-note" hidden>Quantization is available for pitch-based interpretations.</p>
            <div id="music-settings" className="music-settings" hidden>
              <label>Root note <GlassSelect id="music-root" label="Root note">{ROOTS.map((name, root) =>
                <option key={root} value={root}>{name}</option>
              )}</GlassSelect></label>
              <label>Scale <GlassSelect id="music-scale" label="Scale">{Object.entries(SCALES).map(([scale, { label }]) =>
                <option key={scale} value={scale}>{label}</option>
              )}</GlassSelect></label>
              <label>Lowest octave <GlassSelect id="music-low" label="Lowest octave">{OCTAVES.map(octave =>
                <option key={octave}>{octave}</option>
              )}</GlassSelect></label>
              <label>Highest octave <GlassSelect id="music-high" label="Highest octave">{OCTAVES.map(octave =>
                <option key={octave}>{octave}</option>
              )}</GlassSelect></label>
              <p><span className="micro">Scale notes</span> <span id="music-notes"></span></p>
            </div>
          </details>
          </div>
          </div>
        </GlassSurface>
      </div>
      <div className="moment-details">
        <p id="confidence" className="status-note" role="status" hidden></p>
        <div id="edit-fields"><EditMoment /></div>
      </div>
    </section>
    <section id="collection" aria-labelledby="collection-title" hidden>
      <h1 id="collection-title" tabIndex="-1">Your collection</h1>
      <p>Your saved moments stay in this browser. Export the ones you want to keep.</p>
      <ul id="moments" className="collection-grid"></ul>
      <GlassSurface id="empty" hidden><p>Add your own moments to this collection.</p><GlassButton variant="contained" href="#capture">Listen</GlassButton></GlassSurface>
    </section>
    <input id="import" type="file" accept="image/*" hidden />
    <input id="camera" type="file" accept="image/*" capture="environment" hidden />
  </main>
  <ManagementDialog />
  <ShareDialog />
  <DeleteDialog />
  </Fragment>;
}

function Lab() {
  return (
<main className="lab"><GlassSurface className="lab-panel">
<h1>Signal Lab</h1>
<p>Compare three mappings of known geometric contours. Wavetable repeats one cycle. Frequency and amplitude scan the contour once.</p>
<label>Contour <GlassSelect id="fixture"><option>sine</option><option>triangle</option><option>step</option><option>flat</option></GlassSelect></label>
<label>Mapping <GlassSelect id="mapping"><option>frequency</option><option>wavetable</option><option>amplitude</option></GlassSelect></label>
<h2>Geometry</h2><canvas id="geometry" width="600" height="100" role="img" aria-label="Synthetic test contour"></canvas>
<h2>Audio waveform</h2><canvas id="waveform" width="600" height="100" role="img" aria-label="Rendered audio waveform"></canvas>
<div className="actions"><GlassButton type="button" id="play">Play</GlassButton><GlassButton type="button" id="stop">Stop</GlassButton><label><input id="loop" type="checkbox" /> Loop</label><ToneDial /></div>
<PlaybackProgress id="progress" max="1" value="0" aria-label="Playback progress" />
<p id="status" role="status"></p>
</GlassSurface></main>
  );
}

export function renderScreen(name) {
  const cache = createCache({ key: 'soundscape' });
  const emotion = createEmotionServer(cache);
  const markup = renderToString(
    <CacheProvider value={cache}>
      <ThemeProvider theme={theme}>
        <GlobalStyles styles={{ ':root': variables }} />
        {name === 'lab.html' ? <Lab /> : <App />}
      </ThemeProvider>
    </CacheProvider>
  );
  return {
    markup,
    styles: emotion.constructStyleTagsFromChunks(emotion.extractCriticalToChunks(markup))
  };
}
