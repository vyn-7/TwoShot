// Per-slot countdown recordings.
//
// Each photo slot's countdown is silently recorded from the live stage
// canvas. The recording belongs to its slot by index — clips are stored in
// an array parallel to the captured frames, never matched by timing or by
// whichever recorder happens to finish first.
//
// Everything stays client-side: each participant records their own canvas
// locally (both sides composite the same picture), so clips are never
// uploaded or sent over the data channel.

// Codec preference, cheapest to encode first: hardware H.264 (mp4) where
// the browser offers it, then VP8, then VP9. These clips are recorded
// while segmentation and compositing already own the main thread, so the
// cheapest encoder wins twice — smoother live countdowns and cheaper
// decodes in the recap builder. Must stay playable via <video> src.
export const SLOT_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm'
];

// Encoder budget (see the recap smoothness goal in PROJECT_PLAN.md Phase
// 8): 720p keepsake clips at 30fps stay inside what software encoders
// sustain. Raising these reintroduces dropped-frame choppiness — the
// recap-budget test guards the ceiling.
export const SLOT_FPS = 30;
export const SLOT_VIDEO_BPS = 6_000_000;

export function isSlotRecordingSupported() {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  );
}

export function pickSlotMimeType() {
  for (const type of SLOT_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // Ignore and try the next candidate.
    }
  }
  return '';
}

// Starts recording the given canvas. Returns null when recording is
// unsupported or fails to start — callers treat that as an explicitly
// missing clip for the slot, never as a fatal error.
export function startSlotRecorder(canvas) {
  if (!isSlotRecordingSupported() || !canvas) return null;
  const mimeType = pickSlotMimeType();
  try {
    // 30fps is the keepsake-video rate (phones shoot 30); 60fps doubles the
    // pixels the encoder must chew with no visible gain on a photo strip.
    // 6 Mbps holds 720p30 cleanly without the multi-megabyte clips 60fps
    // produced — smaller clips also decode cheaper in the recap builder.
    const recorder = new MediaRecorder(
      canvas.captureStream(SLOT_FPS),
      mimeType
        ? { mimeType, videoBitsPerSecond: SLOT_VIDEO_BPS }
        : { videoBitsPerSecond: SLOT_VIDEO_BPS }
    );
    const chunks = [];
    const startedAt = performance.now();
    const done = new Promise((resolve) => {
      // Collect every timeslice chunk: without this handler start(250)
      // delivers its data to nowhere and every clip resolves blob:null,
      // which the recap renders as a static still per slot.
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        resolve({
          blob:
            chunks.length > 0
              ? new Blob(chunks, { type: recorder.mimeType || 'video/webm' })
              : null,
          // Wall-clock length of the recording. The recap drives its
          // runtime off measured durations, never off video.ended, which
          // lies (fires early or never) on odd WebM metadata.
          durationMs: Math.max(0, performance.now() - startedAt)
        });
      };
      recorder.onerror = () => resolve(null);
    });
    recorder.start(250);
    return {
      // Resolves with { blob, durationMs }, or null when the recording
      // failed or produced no data. Event-driven; the watchdog only guards
      // against a recorder that never fires onstop at all.
      stop() {
        if (recorder.state === 'inactive') return done;
        const watchdog = new Promise((resolve) => {
          setTimeout(() => resolve(null), 4000);
        });
        try {
          recorder.stop();
        } catch {
          return Promise.resolve(null);
        }
        return Promise.race([done, watchdog]);
      }
    };
  } catch {
    return null;
  }
}
