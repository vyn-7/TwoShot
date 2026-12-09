const CHUNK_SIZE = 16384; // 16KB WebRTC chunk size for safe SCTP delivery
// Inbound guards: frame assembly buffers whole photos in memory, so every
// peer-controlled dimension is capped before a single byte is stored. A
// ~400KB JPEG arrives in ~25 chunks; 2048 chunks is far beyond any legitimate
// frame while still cheap to reject.
const MAX_CHUNKS_PER_FRAME = 2048;
const MAX_FRAMES_PER_BATCH = 16;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const FRAME_IDLE_TIMEOUT_MS = 30_000;
const FRAME_MIME_ALLOW = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isIndex(value, max) {
  return Number.isInteger(value) && value >= 0 && value < max;
}

export function createDataChannelManager(dc, handlers = {}) {
  let pendingFrames = new Map(); // frameIndex -> { chunks, received, total, mime, totalFrames, bytes, timer }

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
          const totalChunks = msg.totalChunks | 0;
          const totalFrames = msg.totalFrames | 0;
          const valid =
            isIndex(msg.index, MAX_FRAMES_PER_BATCH) &&
            msg.index < totalFrames &&
            totalChunks >= 1 &&
            totalChunks <= MAX_CHUNKS_PER_FRAME &&
            totalFrames >= 1 &&
            totalFrames <= MAX_FRAMES_PER_BATCH &&
            (!msg.mimeType || FRAME_MIME_ALLOW.has(msg.mimeType));
          if (!valid) {
            console.warn('Dropping malformed frame-meta from peer.');
            return;
          }
          // A repeated meta must not reset an in-flight assembly: that
          // would let a peer force unbounded re-allocation for one frame.
          if (pendingFrames.has(msg.index) || pendingFrames.size >= MAX_FRAMES_PER_BATCH) {
            return;
          }
          const frame = {
            totalChunks,
            receivedChunks: 0,
            chunks: new Array(totalChunks),
            mimeType: msg.mimeType || 'image/jpeg',
            totalFrames,
            bytes: 0,
            timer: null
          };
          frame.timer = setTimeout(() => {
            pendingFrames.delete(msg.index);
          }, FRAME_IDLE_TIMEOUT_MS);
          frame.timer?.unref?.();
          pendingFrames.set(msg.index, frame);
        } else {
          handlers.onMessage?.(msg);
        }
      } catch (err) {
        console.warn('Failed to parse data channel message:', err);
      }
    } else if (event.data instanceof ArrayBuffer) {
      // Chunk format: [4 bytes frameIndex, 4 bytes chunkIndex, ...data]
      if (event.data.byteLength < 8 || event.data.byteLength > 8 + CHUNK_SIZE) return;
      const view = new DataView(event.data);
      const frameIndex = view.getUint32(0);
      const chunkIndex = view.getUint32(4);
      const chunkBytes = event.data.slice(8);

      const frame = pendingFrames.get(frameIndex);
      if (frame) {
        // Out-of-range or duplicate chunks are discarded, never counted:
        // otherwise a hostile peer can stretch the array or finish a frame
        // with holes in it.
        if (chunkIndex >= frame.totalChunks) return;
        if (frame.chunks[chunkIndex] !== undefined) return;
        if (frame.bytes + chunkBytes.byteLength > MAX_FRAME_BYTES) {
          clearTimeout(frame.timer);
          pendingFrames.delete(frameIndex);
          return;
        }
        frame.chunks[chunkIndex] = chunkBytes;
        frame.bytes += chunkBytes.byteLength;
        frame.receivedChunks++;
        if (frame.receivedChunks === frame.totalChunks) {
          clearTimeout(frame.timer);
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
    if (!isIndex(frameIndex, MAX_FRAMES_PER_BATCH)) return false;
    if (!Number.isInteger(totalFrames) || totalFrames < 1 || totalFrames > MAX_FRAMES_PER_BATCH) return false;
    if (frameIndex >= totalFrames) return false;

    const buffer = await blob.arrayBuffer();
    const totalBytes = buffer.byteLength;
    if (totalBytes > MAX_FRAME_BYTES) return false;
    const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE);
    if (totalChunks > MAX_CHUNKS_PER_FRAME) return false;

    // Send metadata header first
    await sendJson({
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
      for (const frame of pendingFrames.values()) clearTimeout(frame.timer);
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
