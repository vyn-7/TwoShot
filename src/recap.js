import { resolveDrawable } from './photostrip.js';

export function isRecapSupported() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

/**
 * Generates a recap video slideshow from an array of image blobs.
 * @param {Blob[]} frames
 * @param {Function} [onProgress]
 * @returns {Promise<Blob>}
 */
export async function generateRecapVideo(frames = [], onProgress) {
  if (!isRecapSupported()) {
    throw new Error('Video recording is not supported in this browser.');
  }

  const images = await Promise.all(frames.map(resolveDrawable));
  if (images.length === 0) throw new Error('No frames for recap video');

  const width = 1280;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(30);

  // Detect supported mime type
  const mimeTypes = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4'
  ];
  const mimeType = mimeTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';

  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  const recordingFinished = new Promise((resolve, reject) => {
    recorder.onstop = () => {
      const resultBlob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
      resolve(resultBlob);
    };
    recorder.onerror = (err) => reject(err);
  });

  recorder.start();

  const FRAME_DURATION = 900; // ms per photo
  const FADE_DURATION = 200; // ms crossfade
  const totalDuration = images.length * FRAME_DURATION;
  let elapsed = 0;
  const interval = 1000 / 30; // 30 fps tick

  while (elapsed <= totalDuration) {
    const frameIndex = Math.min(
      Math.floor(elapsed / FRAME_DURATION),
      images.length - 1
    );
    const currentImg = images[frameIndex];
    const frameElapsed = elapsed % FRAME_DURATION;

    ctx.clearRect(0, 0, width, height);

    if (frameElapsed < FADE_DURATION && frameIndex > 0) {
      // Crossfade from previous image
      const prevImg = images[frameIndex - 1];
      const progress = frameElapsed / FADE_DURATION;

      ctx.globalAlpha = 1;
      ctx.drawImage(prevImg, 0, 0, width, height);

      ctx.globalAlpha = progress;
      ctx.drawImage(currentImg, 0, 0, width, height);
      ctx.globalAlpha = 1;
    } else {
      ctx.drawImage(currentImg, 0, 0, width, height);
    }

    onProgress?.(Math.min(100, Math.round((elapsed / totalDuration) * 100)));

    await new Promise((r) => setTimeout(r, interval));
    elapsed += interval;
  }

  // Brief pause at the end
  await new Promise((r) => setTimeout(r, 300));
  recorder.stop();

  return recordingFinished;
}
