import { SAMPLE_RATE } from './engine.js';

export function videoType() {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream || !globalThis.AudioContext) return '';
  return ['video/webm;codecs=vp8,opus', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type)) || '';
}

export async function recordVideo(canvas, pcm, mimeType, signal) {
  const context = new AudioContext();
  let stream, recorder, source;
  const abort = () => {
    if (recorder?.state === 'recording') recorder.stop();
    try { source?.stop(); } catch { /* The source may have ended. */ }
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    await context.resume();
    signal.throwIfAborted();
    stream = canvas.captureStream(12);
    const destination = context.createMediaStreamDestination();
    stream.addTrack(destination.stream.getAudioTracks()[0]);
    const buffer = context.createBuffer(1, pcm.length, SAMPLE_RATE);
    buffer.copyToChannel(pcm, 0);
    source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    recorder = new MediaRecorder(stream, { mimeType });
    const chunks = [];
    return await new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = event => reject(event.error ?? new Error('Video recording failed.'));
      recorder.onstop = () => {
        if (signal.aborted) { reject(signal.reason); return; }
        if (!chunks.length) { reject(new Error('The video was empty.')); return; }
        resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
      };
      source.onended = () => { if (recorder.state === 'recording') recorder.stop(); };
      recorder.start();
      const ctx = canvas.getContext('2d');
      ctx.drawImage(canvas, 0, 0);
      source.start(context.currentTime + 0.12);
    });
  } finally {
    signal.removeEventListener('abort', abort);
    abort();
    stream?.getTracks().forEach(track => track.stop());
    await context.close();
  }
}
