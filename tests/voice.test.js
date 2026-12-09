import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeRms, SPEAK_THRESHOLD } from '../src/voice.js';

function tone(length, amplitude) {
  const buf = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    buf[i] = Math.round(128 + amplitude * Math.sin((i / length) * Math.PI * 2));
  }
  return buf;
}

test('computeRms is ~0 for digital silence', () => {
  assert.equal(computeRms(new Uint8Array(512).fill(128)), 0);
});

test('computeRms is 0 for empty input', () => {
  assert.equal(computeRms(new Uint8Array(0)), 0);
  assert.equal(computeRms(null), 0);
});

test('computeRms scales with amplitude', () => {
  const quiet = computeRms(tone(512, 2));
  const loud = computeRms(tone(512, 60));
  assert.ok(quiet < loud);
  assert.ok(quiet < SPEAK_THRESHOLD, `quiet tone (${quiet}) should read as silence`);
  assert.ok(loud > SPEAK_THRESHOLD, `loud tone (${loud}) should read as speech`);
});

test('computeRms approaches full-scale for a maxed signal', () => {
  const buf = new Uint8Array(512);
  for (let i = 0; i < buf.length; i++) buf[i] = i % 2 === 0 ? 255 : 0;
  assert.ok(computeRms(buf) > 0.9);
});
