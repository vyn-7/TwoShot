import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ICE_CONFIG,
  createCandidateQueue,
  createConnectionMonitor,
  probeRelayUsage
} from '../src/webrtc.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakePc() {
  return {
    applied: [],
    addIceCandidate(candidate) {
      this.applied.push(candidate);
      return Promise.resolve();
    }
  };
}

test('ICE config includes STUN and TURN entries', () => {
  const urls = ICE_CONFIG.iceServers.flatMap((s) =>
    Array.isArray(s.urls) ? s.urls : [s.urls]
  );
  assert.ok(urls.some((u) => u.startsWith('stun:')), 'missing STUN');
  assert.ok(urls.some((u) => u.startsWith('turn:')), 'missing TURN');
  assert.ok(
    urls.some((u) => u.includes('transport=tcp')),
    'missing TCP TURN fallback'
  );
  for (const server of ICE_CONFIG.iceServers) {
    if (server.urls.startsWith('turn:')) {
      assert.equal(server.username, 'openrelayproject');
      assert.equal(server.credential, 'openrelayproject');
    }
  }
});

test('candidate queue holds candidates until remote description is set', () => {
  const queue = createCandidateQueue();
  const pc = fakePc();
  queue.attach(pc);

  assert.equal(queue.add({ candidate: 'a' }), false);
  assert.equal(queue.add({ candidate: 'b' }), false);
  assert.equal(pc.applied.length, 0);
  assert.equal(queue.size, 2);

  queue.markRemoteDescriptionSet();
  assert.equal(pc.applied.length, 2);
  assert.deepEqual(pc.applied.map((c) => c.candidate), ['a', 'b']);
  assert.equal(queue.size, 0);
});

test('candidate queue applies candidates immediately after flush', () => {
  const queue = createCandidateQueue();
  const pc = fakePc();
  queue.attach(pc);

  queue.add({ candidate: 'early' });
  queue.markRemoteDescriptionSet();
  assert.equal(queue.add({ candidate: 'late' }), true);
  assert.deepEqual(pc.applied.map((c) => c.candidate), ['early', 'late']);
});

test('candidate queue without a peer connection never applies', () => {
  const queue = createCandidateQueue();
  assert.equal(queue.add({ candidate: 'x' }), false);
  queue.markRemoteDescriptionSet(); // no pc attached yet
  assert.equal(queue.add({ candidate: 'y' }), false);
});

test('connection monitor fires onConnected and clears the disconnect timer', async () => {
  const events = [];
  const monitor = createConnectionMonitor({
    onConnected: () => events.push('connected'),
    onLost: () => events.push('lost'),
    onFailed: () => events.push('failed')
  }, 20);

  monitor.handle('disconnected');
  monitor.handle('connected');
  await sleep(50);
  assert.deepEqual(events, ['connected']);

  monitor.dispose();
});

test('connection monitor escalates to onLost after the grace period', async () => {
  const events = [];
  const monitor = createConnectionMonitor({
    onLost: () => events.push('lost')
  }, 20);

  monitor.handle('disconnected');
  await sleep(60);
  assert.deepEqual(events, ['lost']);

  monitor.dispose();
});

test('connection monitor does not double-schedule during repeated disconnects', async () => {
  const events = [];
  const monitor = createConnectionMonitor({
    onLost: () => events.push('lost')
  }, 20);

  monitor.handle('disconnected');
  monitor.handle('disconnected');
  monitor.handle('disconnected');
  await sleep(60);
  assert.deepEqual(events, ['lost']);

  monitor.dispose();
});

test('connection monitor goes straight to onFailed with no grace period', () => {
  const events = [];
  const monitor = createConnectionMonitor({
    onFailed: () => events.push('failed'),
    onLost: () => events.push('lost')
  }, 5000);

  monitor.handle('failed');
  assert.deepEqual(events, ['failed']);

  monitor.dispose();
});

function fakeStatsPc(pairs) {
  return {
    getStats() {
      // Mimic the real RTCStatsReport: a Map keyed by report id.
      const map = new Map();
      pairs.forEach((pair, i) => map.set(`pair-${i}`, { type: 'candidate-pair', ...pair }));
      return Promise.resolve(map);
    }
  };
}

test('probeRelayUsage is true when a relay pair succeeded', async () => {
  const pc = fakeStatsPc([
    { state: 'failed', localCandidateType: 'host' },
    { state: 'succeeded', localCandidateType: 'relay' }
  ]);
  assert.equal(await probeRelayUsage(pc), true);
});

test('probeRelayUsage is false when only non-relay pairs succeeded', async () => {
  const pc = fakeStatsPc([
    { state: 'succeeded', localCandidateType: 'host' },
    { state: 'succeeded', localCandidateType: 'srflx' }
  ]);
  assert.equal(await probeRelayUsage(pc), false);
});

test('probeRelayUsage is false when no pair succeeded', async () => {
  const pc = fakeStatsPc([
    { state: 'failed', localCandidateType: 'relay' }
  ]);
  assert.equal(await probeRelayUsage(pc), false);
});

test('probeRelayUsage is null when stats are unreadable', async () => {
  const pc = { getStats() { return Promise.reject(new Error('gone')); } };
  assert.equal(await probeRelayUsage(pc), null);
});

test('connection monitor passes relay detail to onFailed when a pc is attached', async () => {
  const details = [];
  const monitor = createConnectionMonitor({
    onFailed: (detail) => details.push(detail)
  }, 5000);
  monitor.setPeerConnection(fakeStatsPc([
    { state: 'succeeded', localCandidateType: 'host' }
  ]));

  monitor.handle('failed');
  await sleep(20);
  assert.deepEqual(details, [{ hasRelay: false }]);

  monitor.dispose();
});

test('connection monitor passes null detail to onFailed with no pc attached', () => {
  const details = [];
  const monitor = createConnectionMonitor({
    onFailed: (detail) => details.push(detail)
  }, 5000);

  monitor.handle('failed');
  assert.deepEqual(details, [{ hasRelay: null }]);

  monitor.dispose();
});
