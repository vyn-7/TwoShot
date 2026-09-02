const CHUNK_SIZE = 16384; // 16KB WebRTC chunk size for safe SCTP delivery

export function createDataChannelManager(dc, handlers = {}) {
  let pendingFrames = new Map(); // frameIndex -> { chunks: [], received: 0, total: 0, mime: '' }

  dc.binaryType = 'arraybuffer';

  dc.onopen = () => {
    handlers.onReady?.();
  };

  dc.onclose = () => {
    handlers.onClose?.();
  };

  dc.onerror = (err) => {
    console.warn('Data channel error:', err);
    handlers.onError?.(err);
  };

  dc.onmessage = (event) => {
    if (typeof event.data === 'string') {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'frame-meta') {
          pendingFrames.set(msg.index, {
            totalChunks: msg.totalChunks,
            receivedChunks: 0,
            chunks: new Array(msg.totalChunks),
            mimeType: msg.mimeType || 'image/jpeg',
            totalFrames: msg.totalFrames
          });
        } else {
          handlers.onMessage?.(msg);
        }
      } catch (err) {
        console.warn('Failed to parse data channel message:', err);
      }
    } else if (event.data instanceof ArrayBuffer) {
      // Chunk format: [4 bytes frameIndex, 4 bytes chunkIndex, ...data]
      if (event.data.byteLength < 8) return;
      const view = new DataView(event.data);
      const frameIndex = view.getUint32(0);
      const chunkIndex = view.getUint32(4);
      const chunkBytes = event.data.slice(8);

      const frame = pendingFrames.get(frameIndex);
      if (frame) {
        frame.chunks[chunkIndex] = chunkBytes;
        frame.receivedChunks++;
        if (frame.receivedChunks === frame.totalChunks) {
          const blob = new Blob(frame.chunks, { type: frame.mimeType });
          pendingFrames.delete(frameIndex);
          handlers.onFrame?.(blob, frameIndex, frame.totalFrames);
        }
      }
    }
  };

  async function sendJson(data) {
    if (dc.readyState !== 'open') return false;
    dc.send(JSON.stringify(data));
    return true;
  }

  async function sendFrame(blob, frameIndex, totalFrames) {
    if (dc.readyState !== 'open') return false;
    const buffer = await blob.arrayBuffer();
    const totalBytes = buffer.byteLength;
    const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE);

    // Send metadata header first
    sendJson({
      type: 'frame-meta',
      index: frameIndex,
      totalChunks,
      totalFrames,
      mimeType: blob.type || 'image/jpeg'
    });

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, totalBytes);
      const slice = buffer.slice(start, end);

      const packet = new Uint8Array(8 + slice.byteLength);
      const view = new DataView(packet.buffer);
      view.setUint32(0, frameIndex);
      view.setUint32(4, i);
      packet.set(new Uint8Array(slice), 8);

      // Backpressure check if bufferedAmount is high
      while (dc.bufferedAmount > 1024 * 1024) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }

      dc.send(packet.buffer);
    }

    return true;
  }

  return {
    sendJson,
    sendFrame,
    isOpen() {
      return dc.readyState === 'open';
    },
    dispose() {
      pendingFrames.clear();
      try {
        if (dc.readyState === 'open' || dc.readyState === 'connecting') {
          dc.close();
        }
      } catch {
        // ignore
      }
    }
  };
}
