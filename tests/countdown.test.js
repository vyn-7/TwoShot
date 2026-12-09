import test from 'node:test';
import assert from 'node:assert/strict';
import { startCountdown, getServerNow } from '../src/countdown.js';

test('startCountdown calculates remaining time accurately with serverOffset', async () => {
  const serverOffset = 2000; // server is 2s ahead
  const startAtMs = Date.now() + serverOffset + 3000; // 3 seconds in server time
  const ticks = [];

  const handle = startCountdown(startAtMs, (remaining) => {
    ticks.push(remaining);
  }, serverOffset);

  // Wait a bit to collect at least the initial tick
  await new Promise((r) => setTimeout(r, 250));
  handle.cancel();

  assert.ok(ticks.length > 0);
  assert.equal(ticks[0], 3);
});

test('getServerNow reflects serverOffset', () => {
  const localNow = Date.now();
  const offset = 5000;
  const serverNow = getServerNow(offset);
  assert.ok(serverNow >= localNow + offset - 50 && serverNow <= localNow + offset + 50);
});
