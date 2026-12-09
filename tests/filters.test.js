import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FILTER_ART,
  FILTERS,
  isLandmarksFresh,
  LANDMARK_HOLD_MS,
  resetSmoothing,
  smoothLandmarks
} from '../src/filters.js';

test('LANDMARK_HOLD_MS covers several missed detections at face cadence', () => {
  // Face detection runs every 70-120ms; the hold should ride out a few
  // misses (blinks, quick turns) without freezing a pose indefinitely.
  assert.ok(LANDMARK_HOLD_MS >= 300 && LANDMARK_HOLD_MS <= 1000);
});

test('isLandmarksFresh accepts recent detections', () => {
  const now = 10000;
  assert.equal(isLandmarksFresh(now - 100, now), true);
  assert.equal(isLandmarksFresh(now - LANDMARK_HOLD_MS, now), true);
});

test('isLandmarksFresh rejects stale and missing timestamps', () => {
  const now = 10000;
  assert.equal(isLandmarksFresh(now - LANDMARK_HOLD_MS - 1, now), false);
  assert.equal(isLandmarksFresh(undefined, now), false);
  assert.equal(isLandmarksFresh(null, now), false);
  assert.equal(isLandmarksFresh(NaN, now), false);
  assert.equal(isLandmarksFresh('yesterday', now), false);
});

test('isLandmarksFresh honors a custom hold window', () => {
  assert.equal(isLandmarksFresh(0, 1000, 2000), true);
  assert.equal(isLandmarksFresh(0, 1000, 500), false);
});

test('resetSmoothing drops stale history so re-acquire snaps', () => {
  const old = [{ x: 0, y: 0, z: 0 }];
  const moved = [{ x: 1, y: 1, z: 0 }];
  smoothLandmarks(old, 'test-slot');
  const averaged = smoothLandmarks(moved, 'test-slot');
  // Still influenced by history: midpoint of old and new.
  assert.equal(averaged[0].x, 0.5);

  resetSmoothing('test-slot');
  const fresh = smoothLandmarks(moved, 'test-slot');
  // History gone: returns the raw detection, no swoop from the old spot.
  assert.equal(fresh[0].x, 1);
  assert.equal(fresh[0].y, 1);
  resetSmoothing('test-slot');
});

test('every offered filter resolves to artwork', () => {
  const ids = FILTERS.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length, 'filter ids must be unique');
  for (const f of FILTERS) {
    if (f.id === 'none') continue;
    assert.ok(
      typeof FILTER_ART[f.id] === 'string' && FILTER_ART[f.id].includes('<svg'),
      `missing artwork for filter "${f.id}"`
    );
  }
});

