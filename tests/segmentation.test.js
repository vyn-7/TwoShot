import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MASK_PARITY_MARGIN,
  MOTION_BLEND_DIFF,
  computeBlendAlpha,
  extractPersonMask,
  getMaskDebug,
  meanAbsDiff,
  pickMaskIndex,
  keepLargestPersonComponent,
  refineMask,
  resetMaskParityForTests,
  sharpenConfidenceMask,
  videoFrameCount
} from '../src/segmentation.js';

function fakeMask(fill, n = 100, w = 10, h = 10) {
  return {
    getAsFloat32Array() {
      return new Float32Array(n).fill(fill);
    },
    width: w,
    height: h
  };
}

test('pickMaskIndex returns 0 for a single mask', () => {
  assert.equal(pickMaskIndex([0.3], -1, 0, 100), 0);
});

test('pickMaskIndex picks the sparser mask on a decisive margin', () => {
  assert.equal(pickMaskIndex([0.2, 0.6], -1, 0, 100), 0);
  assert.equal(pickMaskIndex([0.6, 0.2], -1, 0, 100), 1);
});

test('pickMaskIndex holds previous parity through a near-tie', () => {
  const tie = [0.5, 0.5 + MASK_PARITY_MARGIN / 2];
  assert.equal(pickMaskIndex(tie, 1, 100, 100), 1);
  assert.equal(pickMaskIndex(tie, 0, 100, 100), 0);
});

test('pickMaskIndex re-evaluates on resolution change even in a tie', () => {
  const tie = [0.5, 0.5 + MASK_PARITY_MARGIN / 2];
  assert.equal(pickMaskIndex(tie, 1, 64, 100), 0);
});

test('pickMaskIndex ignores an out-of-range previous pick', () => {
  assert.equal(pickMaskIndex([0.2, 0.6], 7, 100, 100), 0);
});

test('extractPersonMask passes a single mask through', () => {
  resetMaskParityForTests();
  const out = extractPersonMask({ confidenceMasks: [fakeMask(0.75)] });
  assert.equal(out.width, 10);
  assert.equal(out.height, 10);
  assert.ok(out.data.every((v) => v === 0.75));
});

test('extractPersonMask returns null with no masks', () => {
  assert.equal(extractPersonMask({ confidenceMasks: [] }), null);
  assert.equal(extractPersonMask({}), null);
});

test('extractPersonMask holds parity through ties across consecutive frames', () => {
  resetMaskParityForTests();
  // First frame is decisive: person (0.25) vs background (0.75).
  const first = extractPersonMask({ confidenceMasks: [fakeMask(0.25), fakeMask(0.75)] });
  assert.ok(first.data.every((v) => v === 0.25));
  // Next frames are near-ties (diff 1/64 < margin) — the pick must not
  // flap to index 1 even though the background mean wobbles.
  for (const bg of [0.515625, 0.484375, 0.53125, 0.5]) {
    const out = extractPersonMask({ confidenceMasks: [fakeMask(0.5), fakeMask(bg)] });
    assert.ok(out.data.every((v) => v === 0.5), `flapped on bg=${bg}`);
  }
});

test('meanAbsDiff is 0 for identical masks', () => {
  const a = new Float32Array([0.1, 0.5, 0.9]);
  assert.equal(meanAbsDiff(a, a.slice()), 0);
});

test('meanAbsDiff measures average change', () => {
  const a = new Float32Array([0, 0, 0, 0]);
  const b = new Float32Array([1, 1, 0, 0]);
  assert.equal(meanAbsDiff(a, b), 0.5);
});

test('meanAbsDiff on empty masks is 0', () => {
  assert.equal(meanAbsDiff(new Float32Array(0), new Float32Array(0)), 0);
});

test('computeBlendAlpha trusts the new mask in motion, smooths when static', () => {
  const n = 100;
  const prev = new Float32Array(n).fill(0);
  const moved = new Float32Array(n).fill(0);
  for (let i = 0; i < 20; i++) moved[i] = 1; // 20% of pixels flipped
  assert.ok(meanAbsDiff(prev, moved) > MOTION_BLEND_DIFF);
  assert.equal(computeBlendAlpha(prev, moved), 0.96);

  const jitter = new Float32Array(n).fill(0);
  jitter[0] = 0.05; // sub-threshold noise on one pixel
  assert.ok(meanAbsDiff(prev, jitter) < MOTION_BLEND_DIFF);
  assert.equal(computeBlendAlpha(prev, jitter), 0.82);
});

test('computeBlendAlpha is 1 with no usable history', () => {
  const cur = new Float32Array([0.5]);
  assert.equal(computeBlendAlpha(null, cur), 1);
  assert.equal(computeBlendAlpha(undefined, cur), 1);
  assert.equal(computeBlendAlpha(new Float32Array([0.1, 0.2]), cur), 1);
});

test('videoFrameCount prefers the decoded-frame counter', () => {
  const video = {
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 42 }),
    currentTime: 1.5
  };
  assert.equal(videoFrameCount(video), 42);
});

test('videoFrameCount is null without a decoded-frame counter', () => {
  // currentTime is deliberately NOT consulted (implementation-defined
  // granularity) — a missing counter means "always eligible".
  assert.equal(videoFrameCount({ currentTime: 2.25 }), null);
  assert.equal(videoFrameCount({ getVideoPlaybackQuality: () => ({}), currentTime: 3 }), null);
  assert.equal(videoFrameCount({}), null);
});

test('videoFrameCount survives a throwing quality getter', () => {
  const video = {
    getVideoPlaybackQuality: () => { throw new Error('gone'); },
    currentTime: 4.5
  };
  assert.equal(videoFrameCount(video), null);
});

test('getMaskDebug reflects the latest extraction', () => {
  resetMaskParityForTests();
  extractPersonMask({ confidenceMasks: [fakeMask(0.75)] });
  let dbg = getMaskDebug();
  assert.equal(dbg.maskCount, 1);
  assert.equal(dbg.means.length, 1);
  assert.ok(Math.abs(dbg.means[0] - 0.75) < 1e-6);

  extractPersonMask({ confidenceMasks: [fakeMask(0.25), fakeMask(0.75)] });
  dbg = getMaskDebug();
  assert.equal(dbg.maskCount, 2);
  assert.equal(dbg.parity, 0);
  assert.equal(dbg.means.length, 2);
});


test('GPU latch: markGpuBroken persists until test reset', async () => {
  const seg = await import('../src/segmentation.js');
  seg.resetGpuLatchForTests();
  const { isGpuBroken, markGpuBroken } = seg;
  assert.equal(isGpuBroken(), false);
  markGpuBroken();
  assert.equal(isGpuBroken(), true);
  seg.resetGpuLatchForTests();
  assert.equal(isGpuBroken(), false);
});

test('probe timestamp invariant: room clock starts at 1, probe uses 0 (regression)', async () => {
  // MediaPipe VIDEO timestamps must strictly increase PER GRAPH.
  // Old probe used performance.now() (~4.18M per user log), poisoning
  // every real frame (segClock 1..N) until watchdog recovery.
  const room = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/room.js', import.meta.url), 'utf8'));
  assert.match(room, /let segClock = 1/);
  const segSrc = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/segmentation.js', import.meta.url), 'utf8'));
  assert.ok(!segSrc.includes('segmentForVideo(probe, performance.now()'), 'probe must not use performance.now()');
  assert.ok(segSrc.includes('segmentForVideo(probe, 0,'), 'probe must use timestamp 0');
});


test('sharpenConfidenceMask suppresses fringe and solidifies core', () => {
  const src = new Float32Array([0, 0.03, 0.08, 0.25, 0.43, 0.65, 0.8, 1]);
  const out = sharpenConfidenceMask(src, 8, 1);
  assert.equal(out[0], 0);
  assert.equal(out[1], 0);
  assert.ok(out[2] >= 0 && out[2] < 0.02, `deep fringe should be ~0, got ${out[2]}`);
  assert.ok(out[4] > 0.55 && out[4] < 0.68, `0.43 should map into the upper-middle band, got ${out[4]}`);
  assert.ok(out[5] > 0.82, `core should solidify, got ${out[5]}`);
  assert.equal(out[6], 1);
  assert.equal(out[7], 1);
  for (let i = 1; i < out.length; i++) assert.ok(out[i] >= out[i - 1], 'must be monotonic');
});

test('refineMask trims edge fringe next to background', () => {
  const w = 5;
  const h = 5;
  const d = new Float32Array(w * h);
  d[2 * w + 2] = 1; // solid core
  d[2 * w + 1] = 0.5; // edge fringe touching background above/below
  const out = refineMask(d, w, h);
  assert.equal(out.data[2 * w + 2], 1);
  assert.ok(out.data[2 * w + 1] > 0, 'fringe should survive faintly, not vanish');
  assert.ok(out.data[2 * w + 1] > 0.3 && out.data[2 * w + 1] < 0.45, `fringe should be trimmed from ~0.77, got ${out.data[2 * w + 1]}`);
});


test('keepLargestPersonComponent removes stray background islands', () => {
  const w = 9; const h = 5;
  const d = new Float32Array(w * h);
  const set = (x, y, v) => { d[y * w + x] = v; };
  // main person block x=1..3, y=1..3
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) set(x, y, 1);
  // stray island x=7, y=1..2 (background object misclassified)
  set(7, 1, 0.9); set(7, 2, 0.9); set(8, 2, 0.8);
  // tiny speck tied weakly near person must also die (smaller component)
  set(5, 3, 0.6);
  const out = keepLargestPersonComponent(d, w, h);
  assert.equal(out[1 * w + 1], 1, 'person core kept');
  assert.equal(out[1 * w + 7], 0, 'stray island removed');
  assert.equal(out[2 * w + 8], 0, 'stray island removed');
  assert.equal(out[3 * w + 5], 0, 'small speck removed');
  assert.equal(out[0], 0);
});

test('keepLargestPersonComponent keeps diagonal body parts connected', () => {
  const w = 5; const h = 5;
  const d = new Float32Array(w * h);
  d[1 * w + 1] = 1; d[2 * w + 2] = 1; d[3 * w + 3] = 1; // diagonal chain (8-connected)
  const out = keepLargestPersonComponent(d, w, h);
  assert.equal(out[1 * w + 1], 1);
  assert.equal(out[2 * w + 2], 1);
  assert.equal(out[3 * w + 3], 1);
});

test('keepLargestPersonComponent is identity when mask is already one blob', () => {
  const d = new Float32Array(16).fill(0.9);
  const out = keepLargestPersonComponent(d, 4, 4);
  assert.ok(out.every((v) => Math.abs(v - 0.9) < 1e-6));
});
