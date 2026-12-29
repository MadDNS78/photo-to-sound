import { wav } from './engine.js';
import { imageBlob } from './pictures.js';
import { recordVideo, videoType } from './video.js';

const get = id => document.getElementById(id);

export function wireShare(activeSource) {
  let player, title, audio, photo, video;
  const shareDialog = get('share-dialog');
  let exportFile, exportTicket = 0, recording;

  function setExportBusy(busy) {
    for (const id of ['export-audio', 'export-photo', 'export-video']) get(id).disabled = busy;
  }

  get('share').onclick = () => {
    ({ player, title, audio, photo, video } = activeSource());
    player.stop();
    get('export-video').hidden = !videoType();
    get('share-note').textContent = videoType()
      ? 'Create a video with the photo, contour and sound, or export the audio or visual separately.'
      : 'Video export is unavailable in this browser. You can export the audio and visual separately.';
    get('export-ready').hidden = true;
    get('export-status').textContent = '';
    setExportBusy(false);
    shareDialog.showModal();
  };

  shareDialog.onclose = () => {
    ++exportTicket;
    recording?.abort();
    recording = null;
    exportFile = null;
  };

  async function prepareExport(kind) {
    const ticket = ++exportTicket;
    const filename = title().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'soundscape';
    get('export-ready').hidden = true;
    setExportBusy(true);
    get('export-status').textContent = kind === 'video' ? 'Recording the photo and sound…' : 'Preparing file…';
    try {
      recording = new AbortController();
      let blob, extension;
      if (kind === 'audio') {
        blob = wav(await audio(recording.signal));
        extension = 'wav';
      } else if (kind === 'photo') {
        blob = await imageBlob(photo(2048));
        extension = 'png';
      } else {
        const mime = videoType();
        const channels = await audio(recording.signal);
        if (ticket !== exportTicket || recording.signal.aborted) return;
        const clip = video ? video() : { frame: photo(960) };
        blob = await recordVideo(clip.frame, channels, mime, recording.signal, clip.draw);
        extension = mime.includes('mp4') ? 'mp4' : 'webm';
      }
      if (ticket !== exportTicket || !shareDialog.open) return;
      exportFile = new File([blob], filename + '.' + extension, { type: blob.type });
      get('native-share').hidden = !(navigator.share && navigator.canShare?.({ files: [exportFile] }));
      get('export-ready').hidden = false;
      get('export-status').textContent = exportFile.name + ' is ready.';
    } catch {
      if (ticket === exportTicket) get('export-status').textContent = 'The file could not be created. Try another format.';
    } finally {
      if (ticket === exportTicket) {
        recording = null;
        setExportBusy(false);
      }
    }
  }

  get('export-audio').onclick = () => prepareExport('audio');
  get('export-photo').onclick = () => prepareExport('photo');
  get('export-video').onclick = () => prepareExport('video');
  get('native-share').onclick = async () => {
    try {
      await navigator.share({ files: [exportFile], title: title() });
    } catch (error) {
      if (error.name !== 'AbortError' && shareDialog.open) get('export-status').textContent = 'Sharing is unavailable. Use Download to keep the file.';
    }
  };
  get('download').onclick = () => {
    const url = URL.createObjectURL(exportFile);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exportFile.name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
}
