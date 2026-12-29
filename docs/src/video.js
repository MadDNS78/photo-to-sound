import { SAMPLE_RATE } from './engine.js';

export function videoType() {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream || !globalThis.AudioContext) return '';
  return ['video/webm;codecs=vp8,opus', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type)) || '';
}

export async function recordVideo(canvas, pcm, mimeType, signal, draw) {
  const context = new AudioContext();
  let stream, recorder, source, animation;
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
    const channels = Array.isArray(pcm) ? pcm : [pcm];
    const buffer = context.createBuffer(channels.length, channels[0].length, SAMPLE_RATE);
    channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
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
      const start = context.currentTime + .12;
      if (draw) {
        const paint = () => {
          try {
            draw(Math.min(1, Math.max(0, (context.currentTime - start) / buffer.duration)));
          } catch (error) {
            clearInterval(animation);
            reject(error);
          }
        };
        animation = setInterval(paint, 1000 / 12);
        paint();
      } else {
        canvas.getContext('2d').drawImage(canvas, 0, 0);
      }
      source.start(start);
    });
  } finally {
    clearInterval(animation);
    signal.removeEventListener('abort', abort);
    abort();
    stream?.getTracks().forEach(track => track.stop());
    await context.close();
  }
}
