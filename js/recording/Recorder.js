// Records the simulation canvas + Web Audio output with MediaRecorder.
// Only the canvas is captured, so creator UI, cursor and browser chrome never
// appear in the video.

import { fixWebmDuration } from './WebmDuration.js';

export const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
];

export function recordingSupport(env = globalThis) {
  const canvasCapture = !!(env.HTMLCanvasElement && env.HTMLCanvasElement.prototype && env.HTMLCanvasElement.prototype.captureStream);
  const mediaRecorder = typeof env.MediaRecorder !== 'undefined';
  const audio = !!(env.AudioContext || env.webkitAudioContext);
  const mimes = [];
  if (mediaRecorder && typeof env.MediaRecorder.isTypeSupported === 'function') {
    for (const m of MIME_CANDIDATES) {
      try { if (env.MediaRecorder.isTypeSupported(m)) mimes.push(m); } catch { /* ignore */ }
    }
  }
  const ok = canvasCapture && mediaRecorder && mimes.length > 0;
  let reason = '';
  if (!canvasCapture) reason = 'This browser cannot capture a canvas as video (canvas.captureStream missing).';
  else if (!mediaRecorder) reason = 'MediaRecorder is not available in this browser.';
  else if (!mimes.length) reason = 'MediaRecorder supports none of the WebM/MP4 formats this app can export.';
  return { ok, canvasCapture, mediaRecorder, audio, mimes, reason };
}

export function containerOf(mime) { return mime.startsWith('video/mp4') ? 'mp4' : 'webm'; }

export class Recorder {
  constructor(canvas, audioEngine) {
    this.canvas = canvas;
    this.audio = audioEngine;
    this.rec = null;
  }

  get active() { return !!this.rec && this.rec.state === 'recording'; }

  start({ fps = 60, mime = null, videoBitsPerSecond = 12_000_000 } = {}) {
    if (this.rec) throw new Error('A recording is already in progress');
    const support = recordingSupport();
    if (!support.ok) throw new Error(support.reason);
    const chosen = support.mimes.includes(mime) ? mime : support.mimes[0];
    const videoTracks = this.canvas.captureStream(fps).getVideoTracks();
    let rec, hasAudio;
    try {
      const audioTracks = this.audio?.stream?.getAudioTracks() ?? [];
      hasAudio = audioTracks.length > 0;
      const stream = new MediaStream([...videoTracks, ...audioTracks]);
      rec = new MediaRecorder(stream, { mimeType: chosen, videoBitsPerSecond, audioBitsPerSecond: 160_000 });
      rec.start(250);
    } catch (err) {
      for (const track of videoTracks) track.stop();
      throw err;
    }

    const startedAt = performance.now();
    const chunks = [];
    const cleanup = () => {
      if (this.rec !== rec) return;
      for (const track of videoTracks) track.stop();
      this.rec = null;
    };
    this.rec = rec;
    this.finished = new Promise((resolve, reject) => {
      rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      rec.onstop = async () => {
        try {
          const duration = (performance.now() - startedAt) / 1000;
          const container = containerOf(chosen);
          let blob = new Blob(chunks, { type: chosen.split(';')[0] });
          if (!blob.size) throw new Error('The recording contains no video data');
          if (container === 'webm') blob = await fixWebmDuration(blob, duration * 1000);
          resolve({ blob, mime: chosen, duration, hasAudio, container });
        } catch (err) {
          reject(err);
        } finally {
          cleanup();
        }
      };
      rec.onerror = (e) => {
        rec.onstop = null;
        cleanup();
        reject(e.error || new Error('Recording failed'));
      };
    });
    return { mime: chosen, hasAudio, finished: this.finished };
  }

  async stop() {
    if (!this.rec) throw new Error('Not recording');
    if (this.rec.state !== 'inactive') this.rec.stop();
    return this.finished;
  }
}
