import test from 'node:test';
import assert from 'node:assert/strict';
import { createDataChannelManager } from '../src/datachannel.js';

test('createDataChannelManager dispatches json messages', async () => {
  let sentData = null;
  const mockDc = {
    readyState: 'open',
    binaryType: '',
    send(data) {
      sentData = data;
    },
    close() {}
  };

  let receivedMessage = null;
  const manager = createDataChannelManager(mockDc, {
    onMessage(msg) {
      receivedMessage = msg;
    }
  });

  assert.equal(mockDc.binaryType, 'arraybuffer');

  // Send JSON
  await manager.sendJson({ type: 'selection', indices: [1, 2] });
  assert.equal(sentData, JSON.stringify({ type: 'selection', indices: [1, 2] }));

  // Receive JSON
  mockDc.onmessage({ data: JSON.stringify({ type: 'theme', themeId: 'black' }) });
  assert.deepEqual(receivedMessage, { type: 'theme', themeId: 'black' });
});

test('createDataChannelManager handles chunked frame assembly', async () => {
  const sentPackets = [];
  const mockDc = {
    readyState: 'open',
    binaryType: '',
    bufferedAmount: 0,
    send(data) {
      sentPackets.push(data);
    },
    close() {}
  };

  let reassembledBlob = null;
  let reassembledIndex = null;
  let reassembledTotal = null;

  const receiver = createDataChannelManager(mockDc, {
    onFrame(blob, index, total) {
      reassembledBlob = blob;
      reassembledIndex = index;
      reassembledTotal = total;
    }
  });

  // Create a small mock Blob (32KB to test multi-chunk)
  const testBytes = new Uint8Array(32000);
  for (let i = 0; i < testBytes.length; i++) testBytes[i] = i % 256;
  const mockBlob = new Blob([testBytes], { type: 'image/jpeg' });

  await receiver.sendFrame(mockBlob, 0, 1);

  // The first sent item is metadata JSON string, followed by ArrayBuffer chunks
  assert.ok(sentPackets.length >= 3);
  const meta = JSON.parse(sentPackets[0]);
  assert.equal(meta.type, 'frame-meta');
  assert.equal(meta.index, 0);

  // Simulate receiver receiving the meta followed by the binary packets
  mockDc.onmessage({ data: sentPackets[0] });
  for (let i = 1; i < sentPackets.length; i++) {
    mockDc.onmessage({ data: sentPackets[i] });
  }

  assert.ok(reassembledBlob instanceof Blob);
  assert.equal(reassembledIndex, 0);
  assert.equal(reassembledTotal, 1);
  assert.equal(reassembledBlob.size, 32000);
});

function mockChannel(handlers = {}) {
  const mockDc = {
    readyState: 'open',
    binaryType: '',
    bufferedAmount: 0,
    send() {},
    close() {}
  };
  createDataChannelManager(mockDc, handlers);
  return mockDc;
}

test('frame-meta with absurd sizes is dropped before allocating', () => {
  let framed = 0;
  const mockDc = mockChannel({ onFrame() { framed++; } });
  mockDc.onmessage({ data: JSON.stringify({ type: 'frame-meta', index: 0, totalChunks: 100000000, totalFrames: 6, mimeType: 'image/jpeg' }) });
  mockDc.onmessage({ data: JSON.stringify({ type: 'frame-meta', index: 1, totalChunks: 4, totalFrames: 999, mimeType: 'image/jpeg' }) });
  mockDc.onmessage({ data: JSON.stringify({ type: 'frame-meta', index: 2, totalChunks: 4, totalFrames: 1, mimeType: 'text/html' }) });
  assert.equal(framed, 0);
});

test('out-of-range and duplicate chunks never complete a frame', () => {
  let framed = 0;
  const mockDc = mockChannel({ onFrame() { framed++; } });
  mockDc.onmessage({ data: JSON.stringify({ type: 'frame-meta', index: 0, totalChunks: 2, totalFrames: 1, mimeType: 'image/jpeg' }) });
  const pkt = (frame, chunk, len) => {
    const buf = new Uint8Array(8 + len);
    new DataView(buf.buffer).setUint32(0, frame);
    new DataView(buf.buffer).setUint32(4, chunk);
    return buf.buffer;
  };
  mockDc.onmessage({ data: pkt(0, 0, 10) });
  mockDc.onmessage({ data: pkt(0, 0, 10) }); // duplicate: not counted
  mockDc.onmessage({ data: pkt(0, 99, 10) }); // out of range: discarded
  assert.equal(framed, 0);
  mockDc.onmessage({ data: pkt(0, 1, 10) });
  assert.equal(framed, 1);
});
