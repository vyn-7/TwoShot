import {
  computeStripGeometry,
  stripFooterText,
  STRIP_THEMES,
  resolveDrawable
} from './photostrip.js';

export function isRecapSupported() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

// Encoder budget shared with the recap smoothness goal (PROJECT_PLAN.md
// Phase 8): the strip is recorded at half resolution and 30fps so the
// pixels/sec stay inside what software encoders sustain. The
// recap-budget test fails if these are raised past the ceiling.
export const RECAP_FPS = 30;
export const RECAP_SCALE = 0.5;
export const RECAP_VIDEO_BPS = 8_000_000;
// Hard ceiling, pixels per second into the recap encoder. The old
// full-res 60fps path fed ~110M and visibly dropped frames.
export const RECAP_MAX_PX_PER_SEC = 30_000_000;

// Codec preference, cheapest to encode first: hardware H.264 (mp4) where
// the browser offers it, then VP8, then VP9, then the container default.
// VP9-first used to pin weak machines to the most expensive software
// path — the dropped-frame choppiness. Callers derive the download
// extension from the chosen type via recapExtensionForMimeType.
export const RECAP_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm'
];

export function recapExtensionForMimeType(mimeType) {
  return typeof mimeType === 'string' && mimeType.includes('mp4') ? 'mp4' : 'webm';
}

// Manual frame capture (`captureStream(0)` + `requestFrame()`) is
// Chromium-only in practice. Firefox exposes captureStream but no
// requestFrame — and with a 0-rate stream the recorder then captures
// nothing at all, producing a frozen recap. Detect it up front so those
// browsers get automatic capture instead of a static file.
export function supportsManualFrameCapture() {
  try {
    const proto =
      typeof CanvasCaptureMediaStreamTrack !== 'undefined'
        ? CanvasCaptureMediaStreamTrack.prototype
        : null;
    return typeof proto?.requestFrame === 'function';
  } catch {
    return false;
  }
}

function pickRecapMimeType() {
  for (const type of RECAP_MIME_CANDIDATES) {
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
 * @param {number[]} [options.clipDurations] - Measured wall-clock ms per
 *   clip, parallel to clips. The recap holds each slot for its full
 *   recorded length off these numbers instead of trusting video.ended.
 * @param {number[]} options.selectedIndices - Capture indices in selection order
 * @param {string} [options.themeId='white'] Strip theme
 * @param {string} [options.caption=''] Strip caption
 * @param {string} [options.layoutType='vertical'] 'vertical' | 'grid'
 * @param {number} [options.slotMs=10000] - Fallback slot length when a clip
 *   has no measured duration (the 10s countdown each slot recorded).
 * @param {Function} [onProgress]
 * @returns {Promise<{blob: Blob, staticSlots: number[], mimeType: string}>} The video plus the
 *   0-based selection positions that fell back to stills (empty when every
 *   slot plays its real recording), plus the recorder's mime type so the
 *   caller can pick the right file extension (mp4 vs webm).
 */
export async function generateRecapVideo({
  frames = [],
  clips = [],
  clipDurations = [],
  selectedIndices = [],
  themeId = 'white',
  caption = '',
  layoutType = 'vertical',
  orientation = 'vertical',
  slotMs = 10000
}, onProgress) {
  if (!isRecapSupported()) {
    throw new Error('Video recording is not supported in this browser.');
  }

  // Selection order IS the slot order — capture identity, not timing.
  const order = selectedIndices.filter((idx) => frames[idx]);
  if (order.length === 0) throw new Error('No photos selected for recap video');

  const count = order.length;
  const theme = STRIP_THEMES.find((t) => t.id === themeId) || STRIP_THEMES[0];
  // Override layout for horizontal orientation
  const effectiveLayout = orientation === 'horizontal' ? { id: 'horizontal', cols: 0, rows: 1 } : layoutType;
  const geometry = computeStripGeometry(count, effectiveLayout);
  const footerText = stripFooterText(caption);

  // Still photos double as explicit fallbacks for missing clips.
  const stills = await Promise.all(
    order.map((idx) => resolveDrawable(frames[idx]).catch(() => null))
  );

  // One video element per slot, aligned to selection order. Slot videos
  // live in a hidden on-page container: detached <video> elements are
  // throttled or suspended on some builds (notably Firefox), which shows
  // up as slots frozen on their first frame. The muted attribute (plus
  // defaultMuted) satisfies autoplay policy the property alone sometimes
  // doesn't.
  const slotStage = document.createElement('div');
  slotStage.setAttribute('aria-hidden', 'true');
  slotStage.style.cssText =
    'position:fixed;left:-10000px;top:0;width:2px;height:2px;opacity:0;pointer-events:none;overflow:hidden;';
  document.body.appendChild(slotStage);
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
      video.defaultMuted = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url;
      slotStage.appendChild(video);
      await clipReady(video);
      slotVideos.push(video);
    } catch {
      slotVideos.push(null);
      staticSlots.push(pos);
    }
  }

  const canvas = document.createElement('canvas');
  // Record at half strip resolution: a full 880x2090 canvas at 60fps
  // starves software encoders, which silently drop frames — the choppy
  // recaps. Half-res 30fps is a quarter of the pixels per second and still
  // crisp for a keepsake clip. Dimensions stay even for block codecs.
  const half = (n) => Math.max(2, Math.floor((n * RECAP_SCALE) / 2) * 2);
  const frameW = geometry.canvasW;
  const frameH = geometry.canvasH;
  canvas.width = half(frameW);
  canvas.height = half(frameH);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / frameW, canvas.height / frameH);

  // Static paint state, set once: per-frame work stays fill + drawImage.
  // Setting font/align/baseline every frame is pure overhead in a loop
  // that runs hundreds of times per recap.
  ctx.font = geometry.footerFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  function drawFrame() {
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, frameW, frameH);
    ctx.fillStyle = theme.border;
    for (let pos = 0; pos < count; pos++) {
      const cell = geometry.cells[pos];
      ctx.fillRect(cell.x - 2, cell.y - 2, cell.w + 4, cell.h + 4);
      const video = slotVideos[pos];
      if (video && video.readyState >= 2) {
        drawCoverInto(ctx, video, cell);
      } else if (stills[pos]) {
        drawCoverInto(ctx, stills[pos], cell);
      }
    }
    ctx.fillStyle = theme.text;
    ctx.fillText(footerText, frameW / 2, frameH - geometry.footerH / 2);
  }

  // 30fps capture at a bitrate the encoder can actually sustain: the old
  // full-res 60fps / 12 Mbps setting asked software encoders for ~110M
  // pixels a second, which is exactly the dropped-frame choppiness users
  // saw. 8 Mbps holds the half-res strip with headroom.
  //
  // Manual frame pacing where supported: captureStream(0) takes a frame
  // only when requestFrame() is called, so every encoded frame corresponds
  // to one drawFrame() instead of the encoder sampling a rAF loop on its
  // own clock. Firefox has no requestFrame — a 0-rate stream there
  // captures nothing at all (frozen recap) — so those browsers get
  // automatic captureStream(RECAP_FPS) and the loop below still paces
  // draws to RECAP_FPS.
  const manualCapture = supportsManualFrameCapture();
  const stream = manualCapture ? canvas.captureStream(0) : canvas.captureStream(RECAP_FPS);
  const captureTrack = manualCapture ? (stream.getVideoTracks?.()[0] ?? null) : null;
  function requestCaptureFrame() {
    if (!manualCapture) return;
    try {
      captureTrack?.requestFrame?.();
    } catch {
      // requestFrame vanished mid-run; automatic capture isn't active on
      // this stream, but a missed frame beats a thrown loop.
    }
  }
  const mimeType = pickRecapMimeType();
  let recorder;
  try {
    recorder = new MediaRecorder(
      stream,
      mimeType
        ? { mimeType, videoBitsPerSecond: RECAP_VIDEO_BPS }
        : { videoBitsPerSecond: RECAP_VIDEO_BPS }
    );
  } catch (err) {
    // Constructor throws when the picked type isn't actually recordable.
    // Clean up the stage and clip URLs before surfacing the failure —
    // otherwise a failed generation leaks DOM nodes and object URLs.
    slotStage.remove();
    for (const url of clipUrls) URL.revokeObjectURL(url);
    throw err;
  }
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
  // Runtime is driven by measured recording lengths, not video.ended:
  // headless/odd WebM metadata reports Infinity duration or fires ended
  // early, which used to cut the recap to seconds. Each slot holds for its
  // own clip length (or the countdown length when unmeasured); the strip
  // runs as long as its longest slot plus a breathing tail.
  const slotTargets = order.map((idx) => {
    const measured = clipDurations[idx];
    return Number.isFinite(measured) && measured > 500 ? measured : slotMs;
  });
  const targetMs = Math.max(slotMs, ...slotTargets);
  const expectedMs = targetMs;

  recorder.start(250);
  const startAt = performance.now();

  try {
    // Start every slot together so the strip comes alive as one piece.
    // Playback failures are demoted to static fallbacks, never swallowed
    // silently: a rejected play() (autoplay policy, seek-in-progress,
    // decode pressure) used to leave the slot frozen on frame 0 with no
    // trace. Check again at the end — a video that never advanced a
    // frame is a still too, even if play() resolved.
    await Promise.all(
      slotVideos
        .filter(Boolean)
        .map((video) => {
          try {
            video.currentTime = 0;
          } catch {
            // Setting currentTime can throw before metadata; play anyway.
          }
          return video.play().catch((err) => {
            console.warn('[recap] slot video play() rejected:', err?.name || err);
            return null;
          });
        })
    );

    // Record until the longest slot has played its full measured length,
    // plus a short tail so the strip breathes before the cut. Ended videos
    // simply hold their last frame via drawFrame — the clock decides.
    const FRAME_MS = 1000 / RECAP_FPS;
    const HARD_CAP_MS = targetMs + 15000;
    const tailMs = allStatic ? 0 : 600;
    // Paint one frame up front so the file opens on content, not black.
    drawFrame();
    requestCaptureFrame();
    let nextAt = performance.now();
    for (;;) {
      const elapsed = performance.now() - startAt;
      if (elapsed > HARD_CAP_MS) break;
      if (elapsed >= targetMs + tailMs) break;
      drawFrame();
      requestCaptureFrame();
      onProgress?.(Math.min(99, Math.round((elapsed / expectedMs) * 100)));

      nextAt += FRAME_MS;
      const waitMs = nextAt - performance.now();
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      } else {
        // Slipped behind (slow draw/encode): reset the pace instead of
        // bunching catch-up frames the encoder can't use.
        nextAt = performance.now();
        await new Promise((r) => requestAnimationFrame(r));
      }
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

  // A slot whose video never advanced past its first frames is a frozen
  // slot, not a living one — even if play() resolved. Report it as
  // static so the UI note tells the truth about the file.
  for (let pos = 0; pos < count; pos++) {
    const video = slotVideos[pos];
    if (video && !staticSlots.includes(pos)) {
      let advanced = false;
      try {
        advanced = video.currentTime > 0.1 || video.ended;
      } catch {
        advanced = false;
      }
      if (!advanced) {
        console.warn(`[recap] slot ${pos + 1} never advanced; marking static.`);
        staticSlots.push(pos);
      }
      try {
        video.pause();
      } catch {
        // Already stopped; nothing to do.
      }
    }
  }
  slotStage.remove();
  for (const url of clipUrls) URL.revokeObjectURL(url);
  staticSlots.sort((a, b) => a - b);
  return { blob, staticSlots, mimeType: recorder.mimeType || mimeType || 'video/webm' };
}
