import { ImageSegmenter, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
// Selfie Multiclass labels body-skin, face-skin and clothes as their own
// classes, so a raised arm is part of the person by definition instead of
// being guessed from a single person/background channel. Categories:
// 0 background, 1 hair, 2 body-skin, 3 face-skin, 4 clothes, 5 other.
const MULTICLASS_MODEL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
// Fallback only: the binary selfie model segments person vs background in a
// single confidence channel. Kept for resilience if the multiclass asset
// cannot be fetched; it is not the primary model.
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
  const options = (modelPath, delegate) => ({
    baseOptions: { modelAssetPath: modelPath, delegate },
    runningMode: 'VIDEO',
    outputCategoryMask: true,
    outputConfidenceMasks: true
  });
  async function createModel(delegate) {
    try {
      return await ImageSegmenter.createFromOptions(vision, options(MULTICLASS_MODEL, delegate));
    } catch (err) {
      console.warn('Multiclass segmenter unavailable, falling back to selfie model:', err?.message);
      return ImageSegmenter.createFromOptions(vision, options(SELFIE_MODEL, delegate));
    }
  }
  if (preferGpu && !gpuBroken && hasUsableWebGL()) {
    try {
      const gpuSeg = await createModel('GPU');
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
  return createModel('CPU');
}

// Person alpha from the segmenter's confidence masks.
//   - Multiclass (6 masks): category 0 is background, so person = 1 - bg.
//     Summing 1-bg is exactly the union of hair, body-skin, face-skin,
//     clothes and accessories — the arm is not inferred, it is classified.
//     The category (argmax) mask gates the result: a pixel whose winning
//     class is background becomes 0 even when its soft probability is
//     uncertain. Without the gate, out-of-focus background around the
//     subject left a translucent rectangular haze.
//   - Binary selfie fallback (1 mask): the single channel is the person
//     confidence, used as-is.
// No "sparser mask" heuristic: that inverted the cutout whenever the
// subject filled more of the frame than the background did.
export function extractPersonMask(result) {
  const masks = result.confidenceMasks;
  if (!masks || masks.length === 0) return null;

  const base = masks[0];
  const width = base.width;
  const height = base.height;

  if (masks.length === 1) {
    return { data: base.getAsFloat32Array(), width, height };
  }

  const bg = base.getAsFloat32Array();
  let category = null;
  try {
    const raw = result.categoryMask?.getAsUint8Array?.();
    if (raw && raw.length === bg.length) category = raw;
  } catch { category = null; }

  const data = new Float32Array(bg.length);
  for (let i = 0; i < bg.length; i++) {
    if (category && category[i] === 0) { data[i] = 0; continue; }
    const v = 1 - bg[i];
    data[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return { data, width, height };
}

// Contrast curve for model confidences. Selfie-segmenter edges are soft;
// compositing that softness verbatim leaves a translucent background halo.
// This S-curve kills only the deepest fringe, keeps the uncertain band
// visible, and solidifies the core, so hair/shoulders stay while room bleed
// goes. The lower knee is deliberately low: a thin wrist or raised arm
// often sits around 0.3–0.5 confidence, and a high cut-off used to delete
// exactly that limb.
export function sharpenConfidenceMask(data, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(1, data[i] ?? 0));
    if (v <= 0.02) out[i] = 0;
    else if (v >= 0.6) out[i] = 1;
    else {
      const t = (v - 0.02) / 0.58; // 0..1 across the uncertain band
      out[i] = t * t * (3 - 2 * t); // smoothstep: 0.3 -> ~0.47, 0.5 -> ~0.85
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

// Stateful temporal stabilizer (the ONLY temporal step).
// The model flip-flops soft pixels frame to frame; compositing that
// verbatim is the flicker. Rules, per pixel:
//   decisive (cur >= 0.6 or cur <= 0.02): pass through untouched. Solid
//     body appears and disappears on the same frame as the model says so —
//     this is what removes the old trailing "delay" ghost when an arm moves.
//   uncertain: blend quickly toward the new value (0.7 rising, 0.55
//     falling). A one-frame background pop stays faint, but a real limb
//     edge settles in two or three mask updates instead of five.
// Steady pixels pass through untouched. No neighbour logic, no blur.
export function stabilizeMask(prev, cur, width, height) {
  const n = width * height;
  const out = new Float32Array(n);
  if (!prev || prev.length !== n) { out.set(cur); return out; }
  for (let i = 0; i < n; i++) {
    const c = cur[i] ?? 0;
    const p = prev[i] ?? 0;
    if (c >= 0.6 || c <= 0.02) { out[i] = c; continue; }
    out[i] = c > p ? p + (c - p) * 0.7 : p + (c - p) * 0.55;
    if (out[i] < 0.02) out[i] = 0;
  }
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
  // De-speckle ONLY: a lone strong pixel with zero strong neighbours is
  // model noise. Everything else - thin arms, holes, tendrils - is the
  // model's call and stays. Destructive geometry steps used to live
  // here (largest-component delete, endpoint peel, edge trim); each one
  // amputated real body parts, so they are gone for good.
  const src = Float32Array.from(out);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (src[i] <= 0.4) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          if (src[yy * width + xx] > 0.4) { nb++; break; }
        }
      }
      if (nb === 0) out[i] = 0;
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
