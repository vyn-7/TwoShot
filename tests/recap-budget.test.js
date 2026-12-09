import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStripGeometry } from '../src/photostrip.js';
import {
  RECAP_FPS,
  RECAP_MAX_PX_PER_SEC,
  RECAP_SCALE,
  RECAP_VIDEO_BPS
} from '../src/recap.js';
import { SLOT_FPS, SLOT_VIDEO_BPS } from '../src/slotrecorder.js';

// Guards the recap smoothness goal (PROJECT_PLAN.md Phase 8): the encoder
// load is pixels/sec, so resolution AND fps are both pinned. Anyone
// restoring full-res 60fps breaks this test before users see choppiness.
test('recap encoder load stays under the software-encoder ceiling', () => {
  assert.ok(RECAP_FPS <= 30, 'recap fps above budget');
  assert.ok(RECAP_SCALE <= 0.5, 'recap scale above budget');
  // Worst case is the tallest strip: 4-photo vertical layout.
  for (const layout of ['vertical', 'grid']) {
    const g = computeStripGeometry(4, layout);
    const pxPerSec = g.canvasW * RECAP_SCALE * g.canvasH * RECAP_SCALE * RECAP_FPS;
    assert.ok(
      pxPerSec <= RECAP_MAX_PX_PER_SEC,
      `${layout} feeds ${Math.round(pxPerSec)} px/s, over the ${RECAP_MAX_PX_PER_SEC} ceiling`
    );
  }
  assert.ok(RECAP_VIDEO_BPS >= 4_000_000, 'bitrate too low for a clean strip');
});

test('slot recorders stay at keepsake rate, not display rate', () => {
  assert.ok(SLOT_FPS <= 30, 'slot fps above budget');
  // 720p30 per slot must also decode cheaply in the recap builder.
  assert.ok(1280 * 720 * SLOT_FPS <= RECAP_MAX_PX_PER_SEC, 'slot clip too heavy to decode');
  assert.ok(SLOT_VIDEO_BPS >= 4_000_000, 'slot bitrate too low for clean clips');
});
