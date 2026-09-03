import { renderPhotoStrip, resolveDrawable } from './photostrip.js';

export function isRecapSupported() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

/**
 * Generates a recap video showing each selected strip's burst frames
 * followed by the final composited photo.
 *
 * @param {Object} options
 * @param {Blob[]} options.frames - All captured frames (flat array)
 * @param {number[]} options.selectedIndices - Indices of selected frames
 * @param {number} options.totalShots - Total number of shots (shots + 2)
 * @param {string} [options.themeId='white'] - Strip theme
 * @param {string} [options.caption=''] - Strip caption
 * @param {string} [options.layoutType='vertical'] - 'vertical' | 'grid'
 * @param {Function} [onProgress]
 * @returns {Promise<Blob>}
 */
export async function generateRecapVideo({
  frames = [],
  selectedIndices = [],
  totalShots = 4,
  themeId = 'white',
  caption = '',
  layoutType = 'vertical'
}, onProgress) {
  if (!isRecapSupported()) {
    throw new Error('Video recording is not supported in this browser.');
  }

  const images = await Promise.all(frames.map(resolveDrawable));
  if (images.length === 0) throw new Error('No frames for recap video');

  // Group frames by shot index
  const framesPerShot = Math.ceil(images.length / totalShots);
  const shots = [];
  for (let s = 0; s < totalShots; s++) {
    const shotFrames = [];
    for (let f = 0; f < framesPerShot; f++) {
      const idx = s * framesPerShot + f;
      if (idx < images.length && images[idx]) {
        shotFrames.push(images[idx]);
      }
    }
    if (shotFrames.length > 0) {
      shots.push({ frames: shotFrames, selected: selectedIndices.includes(s * framesPerShot) });
    }
  }

  // Filter to selected shots only
  const selectedShots = shots.filter((s) => s.selected);
  if (selectedShots.length === 0) {
    // Fallback: use first shot
    selectedShots.push(shots[0]);
  }

  // Generate final strip photo from selected frames
  const selectedBlobs = selectedIndices.map((idx) => frames[idx]).filter(Boolean);
  let finalStripImg = null;
  if (selectedBlobs.length > 0) {
    try {
      const stripCanvas = await renderPhotoStrip({
        frames: selectedBlobs,
        themeId,
        caption,
        layoutType
      });
      finalStripImg = await resolveDrawable(stripCanvas);
    } catch (err) {
      console.warn('Could not render final strip for recap:', err);
    }
  }

  // Canvas setup
  const WIDTH = 1280;
  const HEIGHT = 720;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(30);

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

  // Timing constants (in ms)
  const BURST_FRAME_DURATION = 200;   // ms per burst frame
  const BURST_FADE_DURATION = 80;     // ms crossfade between burst frames
  const FINAL_HOLD_DURATION = 2000;   // ms to show final strip
  const TRANSITION_DURATION = 400;    // ms crossfade between shots
  const FPS = 30;
  const interval = 1000 / FPS;

  // Calculate total duration
  let totalDuration = 0;
  for (let i = 0; i < selectedShots.length; i++) {
    const shot = selectedShots[i];
    totalDuration += shot.frames.length * BURST_FRAME_DURATION;
    totalDuration += FINAL_HOLD_DURATION;
    if (i < selectedShots.length - 1) {
      totalDuration += TRANSITION_DURATION;
    }
  }

  let elapsed = 0;

  // Helper: draw image centered and scaled to fit (cover) the canvas
  function drawCover(img) {
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const canvasAspect = WIDTH / HEIGHT;
    let sx, sy, sw, sh;

    if (imgAspect > canvasAspect) {
      sh = img.naturalHeight;
      sw = sh * canvasAspect;
      sx = (img.naturalWidth - sw) / 2;
      sy = 0;
    } else {
      sw = img.naturalWidth;
      sh = sw / canvasAspect;
      sx = 0;
      sy = (img.naturalHeight - sh) / 2;
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, WIDTH, HEIGHT);
  }

  // Helper: draw final strip centered on dark background
  function drawFinalStrip(img, alpha = 1) {
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.globalAlpha = alpha;

    // Fit strip into canvas with padding
    const padding = 40;
    const maxW = WIDTH - padding * 2;
    const maxH = HEIGHT - padding * 2;
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const canvasAspect = maxW / maxH;

    let drawW, drawH;
    if (imgAspect > canvasAspect) {
      drawW = maxW;
      drawH = drawW / imgAspect;
    } else {
      drawH = maxH;
      drawW = drawH * imgAspect;
    }

    const x = (WIDTH - drawW) / 2;
    const y = (HEIGHT - drawH) / 2;
    ctx.drawImage(img, x, y, drawW, drawH);

    ctx.globalAlpha = 1;
  }

  // Render loop
  for (let shotIdx = 0; shotIdx < selectedShots.length; shotIdx++) {
    const shot = selectedShots[shotIdx];
    const shotDuration = shot.frames.length * BURST_FRAME_DURATION;

    // Phase 1: Burst animation
    let shotElapsed = 0;
    while (shotElapsed <= shotDuration) {
      const frameIndex = Math.min(
        Math.floor(shotElapsed / BURST_FRAME_DURATION),
        shot.frames.length - 1
      );
      const currentFrame = shot.frames[frameIndex];
      const frameElapsed = shotElapsed % BURST_FRAME_DURATION;

      ctx.clearRect(0, 0, WIDTH, HEIGHT);

      if (frameElapsed < BURST_FADE_DURATION && frameIndex > 0) {
        const prevFrame = shot.frames[frameIndex - 1];
        const progress = frameElapsed / BURST_FADE_DURATION;

        drawCover(prevFrame);
        ctx.globalAlpha = progress;
        drawCover(currentFrame);
        ctx.globalAlpha = 1;
      } else {
        drawCover(currentFrame);
      }

      // Progress bar overlay
      const progress = Math.min(100, Math.round((elapsed / totalDuration) * 100));
      onProgress?.(progress);

      await new Promise((r) => setTimeout(r, interval));
      elapsed += interval;
      shotElapsed += interval;
    }

    // Phase 2: Final strip photo
    let finalElapsed = 0;
    while (finalElapsed <= FINAL_HOLD_DURATION) {
      ctx.clearRect(0, 0, WIDTH, HEIGHT);

      if (finalStripImg) {
        // Zoom-in effect on final strip
        const progress = Math.min(1, finalElapsed / FINAL_HOLD_DURATION);
        const scale = 1 + progress * 0.03; // subtle 3% zoom
        const zoomProgress = easeOutCubic(progress);

        ctx.save();
        ctx.translate(WIDTH / 2, HEIGHT / 2);
        ctx.scale(scale, scale);
        ctx.translate(-WIDTH / 2, -HEIGHT / 2);
        drawFinalStrip(finalStripImg);
        ctx.restore();
      } else {
        ctx.fillStyle = '#111';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      }

      const progress = Math.min(100, Math.round((elapsed / totalDuration) * 100));
      onProgress?.(progress);

      await new Promise((r) => setTimeout(r, interval));
      elapsed += interval;
      finalElapsed += interval;
    }

    // Phase 3: Transition to next shot (crossfade)
    if (shotIdx < selectedShots.length - 1) {
      let transElapsed = 0;
      while (transElapsed <= TRANSITION_DURATION) {
        const progress = transElapsed / TRANSITION_DURATION;
        const eased = easeInOutCubic(progress);

        // Fade to black then fade in next shot
        ctx.fillStyle = `rgba(0, 0, 0, ${eased < 0.5 ? eased * 2 : 1})`;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        if (eased >= 0.5) {
          // Start showing next shot's first frame
          const nextShot = selectedShots[shotIdx + 1];
          if (nextShot && nextShot.frames[0]) {
            ctx.globalAlpha = (eased - 0.5) * 2;
            drawCover(nextShot.frames[0]);
            ctx.globalAlpha = 1;
          }
        }

        const progress2 = Math.min(100, Math.round((elapsed / totalDuration) * 100));
        onProgress?.(progress2);

        await new Promise((r) => setTimeout(r, interval));
        elapsed += interval;
        transElapsed += interval;
      }
    }
  }

  // Final fade out
  for (let f = 0; f < 10; f++) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(f + 1) / 10})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    await new Promise((r) => setTimeout(r, interval));
  }

  await new Promise((r) => setTimeout(r, 200));
  recorder.stop();

  return recordingFinished;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
