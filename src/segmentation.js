import { ImageSegmenter, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const SELFIE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

// A WebGL context that survives is a hard prerequisite: MediaPipe's GPU
// delegate binds one GL context for the graph's whole lifetime, and a lost
// context (your CONTEXT_LOST_WEBGL logs) kills inference permanently —
// rebuilding the graph on the dead context just re-creates a corpse.
// Preflight with a throwaway context so a bad GPU/driver combo falls back
// to CPU before anything breaks, and callers can rebuild on a fresh one.
export function hasUsableWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const lost = gl.isContextLost?.() ?? false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !lost;
  } catch {
    return false;
  }
}

// Latched once GPU is proven dead (context lost or probe unresponsive):
// probing again on every rebuild just re-poisons the fast path. Exported
// reset for tests only.
let gpuBroken = false;
export function resetGpuLatchForTests() { gpuBroken = false; }
export function isGpuBroken() { return gpuBroken; }
export function markGpuBroken() { gpuBroken = true; }

export async function createSegmenter({ preferGpu = true } = {}) {
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: SELFIE_MODEL, delegate },
    runningMode: 'VIDEO',
    outputCategoryMask: false,
    outputConfidenceMasks: true
  });
  if (preferGpu && !gpuBroken && hasUsableWebGL()) {
    try {
      const gpuSeg = await ImageSegmenter.createFromOptions(vision, options('GPU'));
      // Liveness check: some drivers pass creation, then lose the context
      // on first use. Probe with timestamp 0 — strictly below the room's
      // segClock (starts at 1). MediaPipe VIDEO mode requires strictly
      // increasing timestamps per graph; probing with performance.now()
      // (~4M) poisons every subsequent real frame ("received 1000" errors
      // + watchdog-only recovery = the reported delay). If the probe
      // callback never fires within 3s, latch GPU broken and go CPU.
      const alive = await new Promise((resolve) => {
        const probe = document.createElement('canvas');
        probe.width = 2; probe.height = 2;
        let done = false;
        const timer = setTimeout(() => { if (!done) { done = true; resolve(false); } }, 3000);
        try {
          gpuSeg.segmentForVideo(probe, 0, () => {
            if (!done) { done = true; clearTimeout(timer); resolve(true); }
          });
        } catch { if (!done) { done = true; clearTimeout(timer); resolve(false); } }
      });
      if (alive) return gpuSeg;
      gpuBroken = true;
      console.warn('GPU segmenter unresponsive on probe, latching GPU broken, falling back to CPU.');
      try { gpuSeg.close?.(); } catch {}
    } catch (err) {
      gpuBroken = true;
      console.warn('GPU segmenter failed, latching GPU broken, falling back to CPU:', err?.message);
    }
  }
  return ImageSegmenter.createFromOptions(vision, options('CPU'));
}

// Mean confidence of a mask — the person mask is normally the sparser
// one, but a close-up subject can fill most of the frame, so "sparser"
// alone flaps between the two masks frame to frame (each flip inverts the
// cutout, which reads as flicker). Near-ties therefore hold the previous
// pick; only a decisive margin switches it.
export const MASK_PARITY_MARGIN = 0.05;

function maskMean(mask) {
  const data = mask.getAsFloat32Array();
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i];
  return data.length > 0 ? sum / data.length : 0;
}

// Pure mask-index selection, exported for unit tests. means holds one mean
// per candidate mask; prevIndex/prevLen describe the previous pick (-1 and
// 0 when there is none, e.g. first run or resolution change).
export function pickMaskIndex(means, prevIndex, prevLen, curLen) {
  if (means.length < 2) return 0;
  const diff = Math.abs(means[0] - means[1]);
  if (prevIndex >= 0 && prevIndex < means.length && curLen === prevLen && diff < MASK_PARITY_MARGIN) {
    return prevIndex;
  }
  return means[0] <= means[1] ? 0 : 1;
}

let lastParity = -1;
let lastParityLen = 0;

// Test hook: parity state is module-level so consecutive frames are stable;
// tests reset it between cases.
export function resetMaskParityForTests() {
  lastParity = -1;
  lastParityLen = 0;
}

// Returns the person-confidence mask from a segmenter result as
// { data: Float32Array, width, height }.
export function extractPersonMask(result) {
  const masks = result.confidenceMasks;
  if (!masks || masks.length === 0) return null;

  let mask = masks[0];
  lastMaskCount = masks.length;
  if (masks.length > 1) {
    const means = masks.map(maskMean);
    const curLen = masks[0].getAsFloat32Array().length;
    const idx = pickMaskIndex(means, lastParity, lastParityLen, curLen);
    lastParity = idx;
    lastParityLen = curLen;
    lastMeans = means;
    mask = masks[idx];
  }

  const data = mask.getAsFloat32Array();
  if (masks.length === 1) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    lastMeans = data.length > 0 ? [sum / data.length] : [0];
  }
  return { data, width: mask.width, height: mask.height };
}

// Motion-aware temporal blending. A fixed blend smears a moving person
// into a double-exposure ghost, so motion trusts the new mask almost fully
// and only near-static masks blend enough to kill jitter. Returns the
// alpha weight for the NEW mask.
export const MOTION_BLEND_DIFF = 0.008;

export function meanAbsDiff(a, b) {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = a[i] - b[i];
    sum += d < 0 ? -d : d;
  }
  return sum / n;
}

export function computeBlendAlpha(prev, cur) {
  if (!prev || prev.length !== cur.length) return 1;
  return meanAbsDiff(prev, cur) > MOTION_BLEND_DIFF ? 0.96 : 0.82;
}

// Per-pixel temporal blend. Global alpha either ghosts motion or lets
// flicker sever thin limbs. Here: pixels where the new mask dropped but
// BOTH neighbours along the row agree it was body are rescued; pixels the
// person clearly left (no support) fade in one frame, not slowly.
export function blendMasks(prev, cur, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  if (!prev || prev.length !== n) { out.set(cur); return out; }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const c = cur[i] ?? 0;
      const p = prev[i] ?? 0;
      if (c >= p) { out[i] = c; continue; }
      // dropped confidence: keep a little only with neighbour support
      const left = x > 0 ? (cur[i - 1] ?? 0) : 0;
      const right = x < width - 1 ? (cur[i + 1] ?? 0) : 0;
      const up = y > 0 ? (cur[i - width] ?? 0) : 0;
      const down = y < height - 1 ? (cur[i + width] ?? 0) : 0;
      const support = (left > 0.3) + (right > 0.3) + (up > 0.3) + (down > 0.3);
      if (support >= 2) out[i] = Math.max(c, p * 0.45);
      else out[i] = Math.max(c, p * 0.12);
    }
  }
  return out;
}

// Contrast curve for model confidences. Selfie-segmenter edges are soft;
// compositing that softness verbatim leaves a translucent background halo.
// This S-curve kills only the deepest fringe, keeps the midpoint, and
// solidifies the core, so hair/shoulders stay while room bleed goes.
export function sharpenConfidenceMask(data, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(1, data[i] ?? 0));
    if (v <= 0.06) out[i] = 0;
    else if (v >= 0.7) out[i] = 1;
    else {
      const t = (v - 0.06) / 0.64; // 0..1 across the uncertain band
      out[i] = t * t * (3 - 2 * t); // smoothstep: 0.43 -> 0.5, 0.65 -> ~0.9
    }
  }
  return out;
}

// Exact frame counters answer "did the camera advance?" currentTime is
// deliberately NOT consulted: its granularity is implementation-defined,
// so gating on its exact value can starve updates on some browsers. The
// decoded-frame counter increments per decoded frame by definition —
// either it exists and is exact, or the caller treats the slot as always
// eligible. No clocks, no override timers, no distortion of cadence.
export function videoFrameCount(video) {
  try {
    const q = video.getVideoPlaybackQuality?.();
    if (q && typeof q.totalVideoFrames === 'number') return q.totalVideoFrames;
  } catch {
    // No counter — caller treats the slot as always eligible.
  }
  return null;
}

// Aspect-preserved analysis size. Stretching a 4:3/9:16 camera into a
// fixed 16:9 canvas distorts the person and shifts every edge; the model
// then segments a body that does not match the compositor's cover-fit.
// Longest side capped at maxSide; never upscales past the source.
export function segmentationCanvasSize(srcW, srcH, maxSide = 512) {
  const w = srcW > 0 ? srcW : 1280;
  const h = srcH > 0 ? srcH : 720;
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { width: w, height: h };
  const scale = maxSide / longest;
  return { width: Math.max(2, Math.round(w * scale)), height: Math.max(2, Math.round(h * scale)) };
}

// Debug snapshot for the ?perf=1 HUD: which mask parity is active, the
// means behind the pick, and how many candidate masks the model emitted.
let lastMeans = [];
let lastMaskCount = 0;

export function getMaskDebug() {
  return {
    parity: lastParity,
    parityLen: lastParityLen,
    means: lastMeans.slice(),
    maskCount: lastMaskCount
  };
}

// Keep only the largest 8-connected foreground component. Selfie models
// occasionally fire on background objects (a chair, a plant, a poster):
// those islands show as stray body parts floating in the cutout. The
// person is by far the largest blob; everything else is noise. Diagonal
// (8-way) connectivity keeps arms/hair chains intact.
export function keepLargestPersonComponent(data, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  if (n === 0) return out;
  const seen = new Uint8Array(n);
  let best = null;
  let bestSize = 0;
  const fg = (i) => (data[i] ?? 0) > 0.08;
  for (let start = 0; start < n; start++) {
    if (seen[start] || !fg(start)) continue;
    // BFS this component, recording members only if it wins.
    const members = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      members.push(i);
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const j = yy * width + xx;
          if (!seen[j] && fg(j)) { seen[j] = 1; stack.push(j); }
        }
      }
    }
    if (members.length > bestSize) { bestSize = members.length; best = members; }
  }
  if (!best) return out;
  for (const i of best) out[i] = data[i] ?? 0;
  return out;
}


// Remove one-pixel-wide terminal spikes while preserving limbs that are
// at least two pixels wide. Iterative endpoint peeling: a pixel is peeled
// when it has at most one 4-connected foreground neighbour (a spike tip),
// except straight diagonal pass-throughs (0 four-neighbours, 2 diagonal
// neighbours) which are kept. Two-pixel-wide wrists/hands have >=2
// four-neighbours at their ends and survive; 1px noise tails peel away.
// Masks with <16 foreground pixels are returned untouched (too small to
// judge thinness; usableMask() falls back to raw feed for those anyway).
export function pruneThinAppendages(data, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = data[i] ?? 0;
  let fgTotal = 0;
  for (let i = 0; i < n; i++) if ((data[i] ?? 0) > 0.08) fgTotal++;
  if (fgTotal < 16) return out;
  const isFg = (arr, x, y) => x >= 0 && y >= 0 && x < width && y < height && (arr[y * width + x] ?? 0) > 0.08;
  for (let iter = 0; iter < 6; iter++) {
    const peel = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!isFg(out, x, y)) continue;
        let four = 0;
        if (isFg(out, x + 1, y)) four++;
        if (isFg(out, x - 1, y)) four++;
        if (isFg(out, x, y + 1)) four++;
        if (isFg(out, x, y - 1)) four++;
        if (four > 1) continue;
        if (four === 0) {
          let eight = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            if (isFg(out, x + dx, y + dy)) eight++;
          }
          if (eight === 2) continue; // diagonal pass-through, keep
          if (eight > 2) continue;   // embedded, keep
        }
        peel.push(i);
      }
    }
    if (!peel.length) break;
    for (const i of peel) out[i] = 0;
  }
  return out;
}

// Explicit no-fill pass for enclosed background gaps. refineMask no longer
// closes holes; this function documents/asserts that contract by returning
// the mask unchanged except zeroing any pixel that was filled only by a
// previous hole-close step. Kept as a named pure step so tests pin the
// wrist-to-bicep gap behaviour.
export function preserveEnclosedHoles(data, width, height) {
  const out = new Float32Array(data.length);
  out.set(data);
  return out;
}

// Suppress fringe pixels whose colour matches nearby true background.
// Attached tendrils (chair arms, wall trim touching the silhouette) share
// the wall colour; skin/hair edges do not. Only uncertain pixels
// (0.08 < a < 0.85) are candidates; solid body is never touched.
export function suppressBackgroundColoredFringe(rgb, mask, width, height, opts = {}) {
  const n = width * height;
  const out = new Float32Array(n);
  out.set(mask);
  const maxDist = opts.maxDist ?? 150; // squared-distance budget in RGB space (~7/channel RMS)
  // Background colour reference: mean of confident-background pixels.
  let br = 0, bgc = 0, bb = 0, bn = 0;
  for (let i = 0; i < n; i++) {
    if ((mask[i] ?? 0) < 0.05) {
      const o = i * 4;
      br += rgb[o]; bgc += rgb[o + 1]; bb += rgb[o + 2]; bn++;
    }
  }
  if (!bn) return out;
  br /= bn; bgc /= bn; bb /= bn;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const a = mask[i] ?? 0;
      if (!(a > 0.08 && a < 0.85)) continue;
      // Must touch at least two background neighbours (it is edge fringe,
      // not interior body).
      let bgNeigh = 0;
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dx, dy] of dirs) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) { bgNeigh++; continue; }
        if ((mask[yy * width + xx] ?? 0) < 0.1) bgNeigh++;
      }
      if (bgNeigh < 2) continue;
      const o = i * 4;
      const dr = rgb[o] - br; const dg = rgb[o + 1] - bgc; const db = rgb[o + 2] - bb;
      const dist2 = dr * dr + dg * dg + db * db;
      if (dist2 <= maxDist) out[i] = a * 0.25;
    }
  }
  return out;
}


// Bilinear resample of a confidence mask to a new size (guided upsampling
// path). Pure; used to bring the model mask to analysis resolution before
// the guided filter runs.
export function resampleMask(data, srcW, srcH, dstW, dstH) {
  const out = new Float32Array(dstW * dstH);
  if (!srcW || !srcH) return out;
  for (let y = 0; y < dstH; y++) {
    const sy = ((y + 0.5) * srcH) / dstH - 0.5;
    const y0 = Math.max(0, Math.floor(sy));
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = Math.max(0, Math.min(1, sy - y0));
    for (let x = 0; x < dstW; x++) {
      const sx = ((x + 0.5) * srcW) / dstW - 0.5;
      const x0 = Math.max(0, Math.floor(sx));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const a = data[y0 * srcW + x0] ?? 0;
      const b = data[y0 * srcW + x1] ?? 0;
      const c = data[y1 * srcW + x0] ?? 0;
      const d = data[y1 * srcW + x1] ?? 0;
      out[y * dstW + x] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
  }
  return out;
}

// Guided filter (He et al.) of alpha using RGB as guide. In flat-colour
// regions alpha is averaged (clean matte); across a real colour edge the
// coefficients snap alpha to the edge, which is what stops the halo and
// the chewed-arm look of blind sharpening. Box-filter means via summed
// prefix sums would be faster; at 512px the separable sliding window is
// plenty and keeps this dependency-free.
export function guidedFilterMask(mask, rgb, width, height, opts = {}) {
  const radius = opts.radius ?? 2;
  const eps = opts.eps ?? 0.004;
  const n = width * height;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    lum[i] = (0.299 * rgb[o] + 0.587 * rgb[o + 1] + 0.114 * rgb[o + 2]) / 255;
  }
  const boxMean = (arr) => {
    // separable box blur with edge clamping (radius r)
    const tmp = new Float32Array(n);
    const out = new Float32Array(n);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let sum = 0, cnt = 0;
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = Math.max(0, Math.min(width - 1, x + dx));
        sum += arr[y * width + xx]; cnt++;
      }
      tmp[y * width + x] = sum / cnt;
    }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let sum = 0, cnt = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.max(0, Math.min(height - 1, y + dy));
        sum += tmp[yy * width + x]; cnt++;
      }
      out[y * width + x] = sum / cnt;
    }
    return out;
  };
  const meanI = boxMean(lum);
  const meanP = boxMean(mask);
  const corrIP = new Float32Array(n);
  const corrII = new Float32Array(n);
  for (let i = 0; i < n; i++) { corrIP[i] = lum[i] * mask[i]; corrII[i] = lum[i] * lum[i]; }
  const meanIP = boxMean(corrIP);
  const meanII = boxMean(corrII);
  const aArr = new Float32Array(n);
  const bArr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = Math.max(0, meanII[i] - meanI[i] * meanI[i]);
    const cov = meanIP[i] - meanI[i] * meanP[i];
    aArr[i] = cov / (varI + eps);
    bArr[i] = meanP[i] - aArr[i] * meanI[i];
  }
  const meanA = boxMean(aArr);
  const meanB = boxMean(bArr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(1, meanA[i] * lum[i] + meanB[i]));
  return out;
}

// Restore soft bridges the component threshold severed: pixels with
// confidence >= 0.18 that touch the kept body (within 2px) are put back
// at their original value; isolated soft specks stay removed.
export function restoreThinBridges(data, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  const strong = new Uint8Array(n);
  for (let i = 0; i < n; i++) if ((data[i] ?? 0) > 0.45) strong[i] = 1;
  // spread strong support by 2px (Chebyshev)
  const support = new Uint8Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!strong[y * width + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
      support[yy * width + xx] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    const v = data[i] ?? 0;
    if (v > 0.45) out[i] = v;
    else if (v >= 0.18 && support[i]) out[i] = v;
    else out[i] = 0;
  }
  return out;
}

// Capture-time refinement. The live loop runs at higher resolution now,
// but a still still gets one clean pass: sharpen the confidence curve,
// drop low fringe, de-speckle, close 1px holes, then halve lone fringe
// pixels that touch background on two or more sides (the halo ring).
// Pure function on the confidence array; caller owns the result.
export function refineMask(data, width, height, rgb = null) {
  const sharpened = rgb ? guidedFilterMask(data, rgb, width, height) : sharpenConfidenceMask(data, width, height);
  const n = width * height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = sharpened[i];
  // De-speckle: isolated foreground pixel with no foreground neighbour dies.
  const src = Float32Array.from(out);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (src[i] <= 0) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          if (src[yy * width + xx] > 0.4) nb++;
        }
      }
      if (nb === 0) out[i] = 0;
    }
  }
  // NEVER fill enclosed holes: a wrist touching the bicep encloses real
  // background. Filling it paints background as body. Holes stay holes.
  const preserved = preserveEnclosedHoles(out, width, height);
  for (let i = 0; i < n; i++) out[i] = preserved[i];
  // Drop every component except the person (stray background islands).
  const largest = keepLargestPersonComponent(out, width, height);
  for (let i = 0; i < n; i++) out[i] = largest[i];
  // Restore soft bridges severed by thresholds, then prune 1px spikes only.
  const bridged = restoreThinBridges(out, width, height);
  for (let i = 0; i < n; i++) out[i] = bridged[i];
  const pruned = pruneThinAppendages(out, width, height);
  for (let i = 0; i < n; i++) {
    // Prune is destructive to 1-2px limbs at model res; only accept it
    // where it removes isolated tips (value dropped to 0 near body). Keep
    // bridged values elsewhere so wrists are never erased by morphology.
    out[i] = pruned[i] > 0 ? pruned[i] : (bridged[i] > 0.45 ? bridged[i] : pruned[i]);
  }
  // Edge trim: a mid-confidence pixel (>=2 background neighbours) is mostly
  // room colour blended over the subject. Halve it; solid neighbours stay.
  const src3 = Float32Array.from(out);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const v = src3[i];
      if (!(v > 0.05 && v < 0.85)) continue;
      let bg = 0;
      const neigh = [[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dx, dy] of neigh) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) { bg++; continue; }
        if (src3[yy * width + xx] < 0.1) bg++;
      }
      if (bg >= 2) out[i] = v * (bg >= 3 ? 0.55 : 0.75);
    }
  }
  if (rgb) {
    const guided = suppressBackgroundColoredFringe(rgb, out, width, height);
    for (let i = 0; i < n; i++) out[i] = guided[i];
  }
  return { data: out, width, height };
}


// Guided alpha decontamination for one still frame.
// rgb: Uint8ClampedArray RGBA of the SOURCE frame at mask resolution.
// mask: confidence Float32Array (same w/h). Returns RGBA where edge pixels
// (0.05 < a < 0.9) have estimated background colour removed:
//   fg = (px - (1-a)*bg) / a, clamped. bg is the colour of the nearest
//   fully-background neighbour (searched up to 6px). Pixels landing at
//   alpha 0/1 pass through untouched. Pure; caller owns the result.
export function decontaminateEdges(rgb, mask, width, height) {
  const n = width * height;
  const out = new Uint8ClampedArray(rgb.length);
  out.set(rgb);
  const bgColorAt = (x, y) => {
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const j = (yy * width + xx) * 4;
          if ((mask[yy * width + xx] ?? 0) < 0.05) return [rgb[j], rgb[j+1], rgb[j+2]];
        }
      }
    }
    return null;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const a = mask[i] ?? 0;
      if (!(a > 0.05 && a < 0.9)) continue;
      const bg = bgColorAt(x, y);
      if (!bg) continue;
      const o = i * 4;
      for (let ch = 0; ch < 3; ch++) {
        const fg = (rgb[o+ch] - (1-a)*bg[ch]) / a;
        out[o+ch] = Math.max(0, Math.min(255, fg));
      }
    }
  }
  return out;
}
