import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startSlotRecorder } from '../src/slotrecorder.js';

// Minimal MediaRecorder stand-in: records handler assignment and emits one
// data chunk on stop(), the way a real recorder delivers timeslice data.
class FakeMediaRecorder {
  static isTypeSupported() { return true; }
  constructor(stream, options) {
    this.stream = stream;
    this.options = options;
    this.mimeType = options?.mimeType || 'video/webm';
    this.state = 'inactive';
  }
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['fake-video-bytes']) });
    this.onstop?.();
  }
}

globalThis.MediaRecorder = FakeMediaRecorder;
globalThis.HTMLCanvasElement = class {};
globalThis.HTMLCanvasElement.prototype.captureStream = function () { return {}; };

// Regression test: the slot recorder must collect the recorder's data into
// the clip blob. Without the ondataavailable handler every clip resolves to
// { blob: null }, and the recap silently renders stills for every slot.
test('slot recorder collects media data into the clip blob', async () => {
  const canvas = new HTMLCanvasElement();
  const handle = startSlotRecorder(canvas);
  assert.ok(handle, 'expected a recorder handle');
  const rec = await handle.stop();
  assert.ok(rec, 'expected stop() to resolve a recording');
  assert.ok(rec.blob, 'clip blob must not be null — data was recorded');
  assert.ok(rec.blob.size > 0, 'clip blob must contain media bytes');
  assert.ok(Number.isFinite(rec.durationMs), 'clip must carry a measured duration');
});
