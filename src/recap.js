import {
  computeStripGeometry,
  stripFooterText,
  STRIP_THEMES,
  resolveDrawable
} from './photostrip.js';

export function isRecapSupported() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function pickRecapMimeType() {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4'
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // Ignore and try the next candidate.
    }
  }
  return '';
}

// Resolves once the clip can render frames, rejects on error/timeout so a
// bad clip becomes an explicit still-photo fallback for its slot.
function clipReady(video, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Clip load timed out'));
    }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onError);
    }
    function onReady() {
      cleanup();
      resolve();
    }
    function onError() {
      cleanup();
      reject(new Error('Clip could not be decoded'));
    }
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onError);
  });
}

function sourceSize(source) {
  const w = source.videoWidth || source.naturalWidth || source.width || 0;
  const h = source.videoHeight || source.naturalHeight || source.height || 0;
  return { w, h };
}

// Cover-fit a video frame or still photo into a strip cell.
function drawCoverInto(ctx, source, cell) {
  const { w: sw, h: sh } = sourceSize(source);
  if (!sw || !sh) return;
  const scale = Math.max(cell.w / sw, cell.h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = cell.x + (cell.w - dw) / 2;
  const dy = cell.y + (cell.h - dh) / 2;
  ctx.drawImage(source, dx, dy, dw, dh);
}

/**
 * Generates the living-strip recap: the exact selected photostrip layout,
 * except each slot plays its own countdown recording instead of the final
 * still photo. The result feels like the original strip, but alive.
 *
 * Slot association is by capture identity, never by timing: clips[i] is the
 * recording for capturedFrames[i], and selectedIndices picks which captures
 * (and therefore which clips) appear, in selection order.
 *
 * @param {Object} options
 * @param {Blob[]} options.frames - All captured stills (flat array)
 * @param {Array<Blob|null>} options.clips - Countdown clip per captured frame
 *   index. Missing/failed recordings are null and fall back to the still.
 * @param {number[]} options.selectedIndices - Capture indices in selection order
 * @param {string} [options.themeId='white'] Strip theme
 * @param {string} [options.caption=''] Strip caption
 * @param {string} [options.layoutType='vertical'] 'vertical' | 'grid'
 * @param {Function} [onProgress]
 * @returns {Promise<{blob: Blob, staticSlots: number[]}>} The video plus the
 *   0-based selection positions that fell back to stills (empty when every
 *   slot plays its real recording).
 */
export async function generateRecapVideo({
  frames = [],
  clips = [],
  selectedIndices = [],
  themeId = 'white',
  caption = '',
  layoutType = 'vertical'
}, onProgress) {
  if (!isRecapSupported()) {
    throw new Error('Video recording is not supported in this browser.');
  }

  // Selection order IS the slot order — capture identity, not timing.
  const order = selectedIndices.filter((idx) => frames[idx]);
  if (order.length === 0) throw new Error('No photos selected for recap video');

  const count = order.length;
  const theme = STRIP_THEMES.find((t) => t.id === themeId) || STRIP_THEMES[0];
  const geometry = computeStripGeometry(count, layoutType);
  const footerText = stripFooterText(caption);

  // Still photos double as explicit fallbacks for missing clips.
  const stills = await Promise.all(
    order.map((idx) => resolveDrawable(frames[idx]).catch(() => null))
  );

  // One video element per slot, aligned to selection order.
  const slotVideos = [];
  const clipUrls = [];
  const staticSlots = [];
  for (let pos = 0; pos < count; pos++) {
    const clip = clips[order[pos]] ?? null;
    if (!clip) {
      slotVideos.push(null);
      staticSlots.push(pos);
      continue;
    }
    try {
      const url = URL.createObjectURL(clip);
      clipUrls.push(url);
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url;
      await clipReady(video);
      slotVideos.push(video);
    } catch {
      slotVideos.push(null);
      staticSlots.push(pos);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = geometry.canvasW;
  canvas.height = geometry.canvasH;
  const ctx = canvas.getContext('2d');

  function drawFrame() {
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let pos = 0; pos < count; pos++) {
      const cell = geometry.cells[pos];
      ctx.fillStyle = theme.border;
      ctx.fillRect(cell.x - 2, cell.y - 2, cell.w + 4, cell.h + 4);
      const video = slotVideos[pos];
      if (video && video.readyState >= 2) {
        drawCoverInto(ctx, video, cell);
      } else if (stills[pos]) {
        drawCoverInto(ctx, stills[pos], cell);
      }
    }
    ctx.fillStyle = theme.text;
    ctx.font = geometry.footerFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(footerText, canvas.width / 2, canvas.height - geometry.footerH / 2);
  }

  // 60fps capture with an explicit bitrate: a tall 880x2090 strip starves
  // the encoder default, which drops frames and reads as low fps. 12 Mbps
  // VP9 holds the full strip at display rate.
  const stream = canvas.captureStream(60);
  const mimeType = pickRecapMimeType();
  const recorder = new MediaRecorder(
    stream,
    mimeType
      ? { mimeType, videoBitsPerSecond: 12_000_000 }
      : { videoBitsPerSecond: 12_000_000 }
  );
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const recordingFinished = new Promise((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
    };
    recorder.onerror = (event) => reject(event?.error || new Error('Recording failed'));
  });

  const allStatic = staticSlots.length === count;
  const finiteDurations = slotVideos
    .map((v) => (v && isFinite(v.duration) && v.duration > 0 ? v.duration : 0))
    .filter((d) => d > 0);
  const expectedMs = allStatic
    ? 3000
    : Math.max(...finiteDurations, 0) * 1000 || 8000;

  recorder.start(250);
  const startAt = performance.now();

  try {
    // Start every slot together so the strip comes alive as one piece.
    await Promise.all(
      slotVideos
        .filter(Boolean)
        .map((video) => {
          try {
            video.currentTime = 0;
          } catch {
            // Setting currentTime can throw before metadata; play anyway.
          }
          return video.play().catch(() => null);
        })
    );

    // Record until every clip has played through (ended videos hold their
    // last frame), plus a short tail so the strip breathes before the cut.
    // Driven by real playback state — never by assumed clip lengths.
    const HARD_CAP_MS = 45000;
    const minHold = allStatic ? expectedMs : 800;
    const tailMs = allStatic ? 0 : 600;
    for (;;) {
      const elapsed = performance.now() - startAt;
      drawFrame();
      onProgress?.(Math.min(99, Math.round((elapsed / expectedMs) * 100)));

      const videosDone = slotVideos.every((video) => !video || video.ended);
      if (elapsed > HARD_CAP_MS) break;
      if (videosDone && elapsed >= minHold + tailMs) break;
      await new Promise((r) => requestAnimationFrame(r));
    }

    onProgress?.(100);
  } finally {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // recordingFinished rejects via onerror; fall through.
      }
    }
  }

  const blob = await recordingFinished;
  for (const url of clipUrls) URL.revokeObjectURL(url);
  return { blob, staticSlots };
}
