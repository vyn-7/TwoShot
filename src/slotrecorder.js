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

const RECORDER_MIME_TYPES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
];

export function isSlotRecordingSupported() {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  );
}

export function pickSlotMimeType() {
  for (const type of RECORDER_MIME_TYPES) {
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
    // 60fps capture with an explicit bitrate: the encoder default for a
    // 720p canvas is far too low and silently drops frames, which is why
    // clips used to play back choppy. 8 Mbps holds 720p60 cleanly.
    const recorder = new MediaRecorder(
      canvas.captureStream(60),
      mimeType
        ? { mimeType, videoBitsPerSecond: 8_000_000 }
        : { videoBitsPerSecond: 8_000_000 }
    );
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    const done = new Promise((resolve) => {
      recorder.onstop = () => {
        resolve(
          chunks.length > 0
            ? new Blob(chunks, { type: recorder.mimeType || 'video/webm' })
            : null
        );
      };
      recorder.onerror = () => resolve(null);
    });
    recorder.start(250);
    return {
      // Resolves with the clip Blob, or null when the recording failed or
      // produced no data. Event-driven; the watchdog only guards against a
      // recorder that never fires onstop at all.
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
