import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeProximity, PROXIMITY_THRESHOLD } from '../src/proximity.js';

function mask(height, width, fill) {
  const data = new Float32Array(width * height);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      data[row * width + col] = fill(row, col) ? 0.9 : 0.05;
    }
  }
  return data;
}

test('person spanning most of the frame is too close', () => {
  // rows 2..97 of a 100-row frame = 96% height
  const data = mask(100, 10, (row) => row >= 2 && row <= 97);
  const { ratio, isClose } = computeProximity(data, 100);
  assert.equal(ratio, 0.96);
  assert.ok(isClose);
});

test('person occupying half the frame is fine', () => {
  const data = mask(100, 10, (row) => row >= 50 && row <= 99);
  const { ratio, isClose } = computeProximity(data, 100);
  assert.equal(ratio, 0.5);
  assert.ok(!isClose);
});

test('threshold boundary: exactly at threshold is not close', () => {
  // PROXIMITY_THRESHOLD is exclusive — ratio === threshold passes
  const height = 100;
  const personRows = Math.floor(PROXIMITY_THRESHOLD * height); // 80
  const data = mask(height, 10, (row) => row >= height - personRows);
  const { ratio, isClose } = computeProximity(data, height);
  assert.equal(ratio, 0.8);
  assert.ok(!isClose);
});

test('empty mask returns ratio 0 and not close', () => {
  const data = new Float32Array(100 * 10);
  const { ratio, isClose } = computeProximity(data, 100);
  assert.equal(ratio, 0);
  assert.ok(!isClose);
});

test('tiny confident speck below MIN_PERSON_ROWS is ignored', () => {
  const data = mask(100, 10, (row) => row >= 49 && row <= 51); // 3 rows
  const { ratio, isClose } = computeProximity(data, 100);
  assert.equal(ratio, 0);
  assert.ok(!isClose);
});
