import { getFilmOverlay } from './films.js';

// Scales src to fully cover dst, centered (like CSS object-fit: cover).
export function fitCover(srcW, srcH, dstW, dstH) {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

// Converts a person-confidence mask (Float32Array, 0..1 per pixel) into
// RGBA bytes: white pixels whose alpha equals the confidence. A small blur
// baked into the alpha channel feathers the edge so cutouts don't look
// jagged — done here, once per mask update, so the render loop never pays
// for canvas filters.
// Confidence below the noise floor is dropped. Kept deliberately low: the
// shaping curve already removes true background, and a high floor used to
// erase the low-confidence edge of thin limbs (wrists, raised arms).
export const MASK_NOISE_FLOOR = 0.03125; // 1/32, exactly representable in Float32

// Scratch temporaries reused across mask updates. Only the INTERNAL
// feather buffers are shared here (alpha/tmp/feathered are fully rewritten
// on every call, so sharing is safe); the OUTPUT buffer stays caller-owned
// because per-slot pixel arrays must survive until each slot's own upload —
// sharing those would let one slot's update overwrite the other's pixels
// before compositing reads them.
const scratchCache = new Map(); // "w,h" -> { alpha, tmp, feathered }

function scratchFor(w, h) {
  const key = `${w},${h}`;
  let s = scratchCache.get(key);
  if (!s) {
    const n = w * h;
    s = {
      alpha: new Float32Array(n),
      tmp: new Float32Array(n),
      feathered: new Float32Array(n)
    };
    // Masks only ever come in a handful of sizes; cap the cache anyway.
    if (scratchCache.size > 8) scratchCache.clear();
    scratchCache.set(key, s);
  }
  return s;
}

export function personMaskToImageData(data, width, height, dest) {
  const n = width * height;
  const out = dest ?? new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    let conf = data[i];
    if (conf < MASK_NOISE_FLOOR) conf = 0;
    else if (conf > 1) conf = 1;
    out[i * 4] = 255;
    out[i * 4 + 1] = 255;
    out[i * 4 + 2] = 255;
    out[i * 4 + 3] = Math.round(conf * 255);
  }
  featherAlpha(out, width, height);
  return out;
}

// Separable [1,2,1]/4 pass over the alpha channel only.
function featherAlpha(rgba, w, h) {
  const { alpha, tmp, feathered: out } = scratchFor(w, h);
  for (let i = 0; i < w * h; i++) alpha[i] = rgba[i * 4 + 3];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const l = alpha[row + Math.max(0, x - 1)];
      const c = alpha[row + x];
      const r = alpha[row + Math.min(w - 1, x + 1)];
      tmp[row + x] = (l + 2 * c + r) / 4;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = tmp[Math.max(0, y - 1) * w + x];
      const c = tmp[y * w + x];
      const d = tmp[Math.min(h - 1, y + 1) * w + x];
      out[y * w + x] = (u + 2 * c + d) / 4;
    }
  }
  for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = out[i];
}

// Final mask pixel production for the current pipeline. Kept as a named
// hook so heavier per-frame processing can slot in later without touching
// the render path.
// NOTE: personMaskToImageData already feathers once. The second pass here
// only widened the blur while doubling main-thread cost per mask update,
// so it was removed; fastMode is kept for API compatibility.
export function buildMaskPixels(confidence, width, height, fastMode = false, dest) {
  return personMaskToImageData(confidence, width, height, dest);
}

function makeCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function resizeIfNeeded(canvas, w, h) {
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

// Canvas backdrops report their size through width/height, while decoded
// images use naturalWidth/naturalHeight. Reading only naturalWidth gave
// NaN geometry for painted scenes, so the backdrop draw threw and the
// render loop stopped — the cutout appeared to stop updating.
export function drawableSize(source) {
  return {
    width: source.naturalWidth || source.width || 0,
    height: source.naturalHeight || source.height || 0
  };
}


// Map a face pose from source-frame pixels into a slot rect drawn with
// cover-fit. The compositor draws sources with fitCover, so a prop tracked
// in source space must ride the same transform or it drifts off the face.
export function mapPoseToRect(pose, srcW, srcH, dstW, dstH) {
  if (!pose || !(srcW > 0) || !(srcH > 0)) return null;
  const r = fitCover(srcW, srcH, dstW, dstH);
  const sx = r.w / srcW;
  const sy = r.h / srcH;
  const scale = (sx + sy) / 2;
  return {
    x: r.x + pose.x * sx,
    y: r.y + pose.y * sy,
    width: pose.width * scale,
    rotation: pose.rotation || 0
  };
}

function drawProp(ctx, img, pose) {
  const w = pose.width;
  const h = (w * (img.naturalHeight || img.height || 1)) / (img.naturalWidth || img.width || 1);
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.rotation || 0);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = Math.max(2, w * 0.02);
  ctx.shadowOffsetY = Math.max(1, w * 0.012);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawBackground(ctx, background, w, h) {
  ctx.globalCompositeOperation = 'source-over';
  if (background.kind === 'image' && background.img) {
    const { width: srcW, height: srcH } = drawableSize(background.img);
    const r = fitCover(srcW, srcH, w, h);
    ctx.drawImage(background.img, r.x, r.y, r.w, r.h);
  } else {
    ctx.fillStyle = background.value;
    ctx.fillRect(0, 0, w, h);
  }
}

export function createCompositor(canvas, width = 1280, height = 720, fastMode = false) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  let background = { kind: 'color', value: '#12121a' };
  let bgStamp = 0;
  // Mask scratch canvases, one per slot. A single shared scratch with a
  // per-key "already uploaded" cache is WRONG here: the cache skips the
  // upload for whichever slot didn't just update, leaving the OTHER slot's
  // mask in the shared canvas — so each frame one person wears the other
  // person's silhouette. Per-slot canvases make the cache sound: nobody
  // else ever overwrites a slot's scratch.
  const scratchCanvases = new Map(); // key -> canvas holding that key's mask
  const slotCanvases = new Map();
  const wrapCanvases = new Map();
  const ringCanvases = new Map();
  const wrapCache = new Map(); // key -> { maskObj, stamp }
  const uploaded = new Map(); // key -> mask object already in that key's scratch
  // One ImageData per slot, reused across uploads: putImageData copies out
  // of it synchronously, so sharing across frames is safe (unlike pixel
  // arrays, which must survive until upload).
  const uploadImages = new Map(); // key -> { w, h, img }

  function uploadImageFor(key, rgba, w, h) {
    let slot = uploadImages.get(key);
    if (!slot || slot.w !== w || slot.h !== h) {
      slot = { w, h, img: new ImageData(w, h) };
      uploadImages.set(key, slot);
    }
    slot.img.data.set(rgba);
    return slot.img;
  }

  // Subtle "light wrapping": a soft, blurred copy of the background bleeds
  // onto the person's silhouette edge, mimicking real light spill and
  // hiding any residual cutout hardness. Built once per mask/background
  // change, not per frame.
  // Skipped in fastMode for a significant perf boost on low-end devices.
  // Light wrap bleeds backdrop colour into edge pixels; on hi-res masks
  // that reads as halo, so it is off. Kept at 0, not removed, to avoid
  // touching the cached-ring path other code still references.
  const LIGHT_WRAP_ALPHA = 0;

  function sizedCanvas(map, key, w, h) {
    let c = map.get(key);
    if (!c) {
      c = makeCanvas(w, h);
      map.set(key, c);
    }
    resizeIfNeeded(c, w, h);
    return c;
  }

  function drawBackgroundInto(cctx, w, h) {
    if (background.kind === 'image' && background.img) {
      const { width: srcW, height: srcH } = drawableSize(background.img);
      const r = fitCover(srcW, srcH, w, h);
      if (!fastMode) {
        cctx.filter = 'blur(14px)';
      }
      cctx.drawImage(background.img, r.x, r.y, r.w, r.h);
      cctx.filter = 'none';
    } else {
      cctx.fillStyle = background.value;
      cctx.fillRect(0, 0, w, h);
    }
  }

  // The ring depends on the mask; recomputing it on every segmentation
  // update means four blurred full-slot passes at ~28Hz per person. The eye
  // cannot resolve a wrap refresh faster than ~11Hz, so the ring is cached
  // for a short interval and only rebuilt when the backdrop actually changes.
  const LIGHT_WRAP_INTERVAL_MS = 90;

  function lightWrapRing(key, maskObj, scratch, w, h) {
    const now = performance.now();
    const cached = wrapCache.get(key);
    if (cached && cached.stamp === bgStamp && cached.at && now - cached.at < LIGHT_WRAP_INTERVAL_MS) {
      return cached.ring;
    }
    wrapCache.set(key, { stamp: bgStamp, at: now });

    const wrap = sizedCanvas(wrapCanvases, key, w, h);
    const wc = wrap.getContext('2d');
    wc.globalCompositeOperation = 'source-over';
    wc.clearRect(0, 0, w, h);
    drawBackgroundInto(wc, w, h);

    const ring = sizedCanvas(ringCanvases, key, w, h);
    const rc = ring.getContext('2d');
    rc.globalCompositeOperation = 'source-over';
    rc.clearRect(0, 0, w, h);
    // Skip expensive blur passes in fastMode
    if (!fastMode) {
      rc.filter = 'blur(10px)';
    }
    rc.drawImage(scratch, 0, 0, w, h);
    if (!fastMode) {
      rc.filter = 'blur(1px)';
    } else {
      rc.filter = 'none';
    }
    rc.globalCompositeOperation = 'destination-out';
    rc.drawImage(scratch, 0, 0, w, h);
    rc.filter = 'none';
    rc.globalCompositeOperation = 'source-in';
    rc.drawImage(wrap, 0, 0);
    wrapCache.set(key, { stamp: bgStamp, at: now, ring });
    return ring;
  }

  // 'together' — both cutouts share one full-bleed background, scaled to a
  // common height and anchored to the bottom edge. Host sticks to the left
  // edge, guest to the right edge, and the pair is centered as a unit so
  // they sit close together (touching for typical webcams, never a wide
  // gap in the middle). 'split' — classic side-by-side halves.
  let layoutMode = 'together';

  const TOGETHER_HEIGHT = 0.85; // person height as fraction of canvas

  function computeRects(activeEntries) {
    if (layoutMode !== 'together') {
      const keys = activeEntries.map((e) => e.key);
      if (keys.length <= 1) {
        return { [keys[0] ?? 'host']: { x: 0, y: 0, w: width, h: height } };
      }
      const half = Math.floor(width / 2);
      return {
        host: { x: 0, y: 0, w: half, h: height },
        guest: { x: half, y: 0, w: width - half, h: height }
      };
    }

    let targetH = Math.round(height * TOGETHER_HEIGHT);
    const sized = [];
    for (const entry of activeEntries) {
      if (!entry.sourceH) continue;
      const scale = targetH / entry.sourceH;
      const w = Math.max(2, Math.round(entry.sourceW * scale));
      sized.push({ key: entry.key, w, aspect: entry.sourceW / entry.sourceH });
    }
    // Two people at full height overflow a 16:9 canvas with 16:9 webcams.
    // Shrink the pair to fit side-by-side, touching, centered as a unit.
    if (sized.length === 2) {
      const totalW = sized[0].w + sized[1].w;
      if (totalW > width) {
        const fitH = Math.floor((width / (sized[0].aspect + sized[1].aspect)));
        targetH = Math.min(targetH, fitH);
        for (const e of sized) e.w = Math.max(2, Math.round(targetH * e.aspect));
      }
    }
    // Order host left -> guest right; solo takes the full frame centered.
    sized.sort((a, b) => sideRank(a.key) - sideRank(b.key));
    const totalW = sized.reduce((sum, e) => sum + e.w, 0);
    const rects = {};
    if (sized.length === 1) {
      const e = sized[0];
      rects[e.key] = {
        x: Math.max(0, Math.round((width - e.w) / 2)),
        y: height - targetH,
        w: e.w,
        h: targetH
      };
      return rects;
    }
    // Pair anchored to opposite edges when it fits; otherwise centered
    // with overlap clamped so neither person is pushed off-canvas.
    let leftX;
    if (totalW <= width) {
      leftX = Math.max(0, Math.round((width - totalW) / 2));
    } else {
      leftX = 0;
    }
    let cursor = leftX;
    for (const e of sized) {
      const x = Math.max(0, Math.min(width - e.w, cursor));
      rects[e.key] = { x, y: height - targetH, w: e.w, h: targetH };
      cursor += e.w;
    }
    return rects;
  }

  function sideRank(key) {
    if (key === 'host') return 0;
    if (key === 'guest') return 1;
    return 2;
  }

  // entries: [{ key, source, sourceW, sourceH, mask?, filmId?, cssFilter? }]
  // where source is any drawable and mask is { data?, pixels?, width, height }
  // — pixels wins when present and is only re-uploaded to the GPU when the
  // mask changes. `cssFilter` grades the slot before it is cut out; `filmId`
  // adds the cached grain/tint/vignette layer afterwards with source-atop so
  // the treatment never touches the shared backdrop.
  function render(entries) {
    drawBackground(ctx, background, width, height);

    const active = entries.filter((e) => e.source && e.sourceW > 0);
    if (active.length === 0) return;

    const rects = computeRects(active);

    for (const entry of active) {
      const rect = rects[entry.key];
      const sc = sizedCanvas(slotCanvases, entry.key, Math.max(1, rect.w), Math.max(1, rect.h));
      const sctx = sc.getContext('2d');

      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(0, 0, sc.width, sc.height);
      const cover = fitCover(entry.sourceW, entry.sourceH, sc.width, sc.height);
      const baseFilter = fastMode ? '' : 'brightness(1.10) contrast(1.04) saturate(1.06)';
      const lookFilter = entry.cssFilter && entry.cssFilter !== 'none' ? entry.cssFilter : '';
      sctx.filter = [baseFilter, lookFilter].filter(Boolean).join(' ') || 'none';
      sctx.drawImage(entry.source, cover.x, cover.y, cover.w, cover.h);
      sctx.filter = 'none';

      const mask = entry.mask;
      if (mask && (mask.pixels || mask.data)) {
        const scratch = sizedCanvas(scratchCanvases, entry.key, mask.width, mask.height);
        if (uploaded.get(entry.key) !== mask) {
          const rgba =
            mask.pixels ?? personMaskToImageData(mask.data, mask.width, mask.height);
          scratch
            .getContext('2d')
            .putImageData(uploadImageFor(entry.key, rgba, mask.width, mask.height), 0, 0);
          uploaded.set(entry.key, mask);
        }

        sctx.globalCompositeOperation = 'destination-in';
        // The alpha is pre-feathered at update time; plain scaling keeps
        // this hot path free of canvas filters.
        sctx.drawImage(scratch, 0, 0, sc.width, sc.height);
        sctx.globalCompositeOperation = 'source-over';
        // Edge decontamination (still path feeds pre-decontaminated pixels
        // via entry.sourcePixels; live path skips for speed).
        if (entry.sourcePixels) {
          try {
            const cur = sctx.getImageData(0, 0, sc.width, sc.height);
            sctx.putImageData(entry.sourcePixels, 0, 0);
            // Re-apply matte so decontaminated RGB gets the same alpha.
            sctx.globalCompositeOperation = 'destination-in';
            sctx.drawImage(scratch, 0, 0, sc.width, sc.height);
            sctx.globalCompositeOperation = 'source-over';
          } catch { /* cross-origin taint: keep matte-only result */ }
        }

        if (mask.pixels && LIGHT_WRAP_ALPHA > 0) {
          const ring = lightWrapRing(entry.key, mask, scratch, sc.width, sc.height);
          if (ring) {
            sctx.save();
            sctx.globalAlpha = LIGHT_WRAP_ALPHA;
            sctx.drawImage(ring, 0, 0);
            sctx.restore();
          }
        }
      }

      // Face prop rides the cutout in slot space. Drawn after the matte
      // so hats/glasses never get clipped by the silhouette, and before
      // the film overlay so grain sits on the prop like camera light.
      if (entry.propImage && entry.propPose) {
        const mapped = mapPoseToRect(entry.propPose, entry.sourceW, entry.sourceH, sc.width, sc.height);
        if (mapped) drawProp(sctx, entry.propImage, mapped);
      }

      // Film grain, tint and vignette ride on the cutout, not the backdrop.
      // Without a mask there is no honest way to keep the effect on the
      // person, so the CSS grade alone carries the look.
      if (mask && entry.filmId) {
        const overlay = getFilmOverlay(entry.filmId, sc.width, sc.height);
        if (overlay) {
          sctx.globalCompositeOperation = 'source-atop';
          sctx.drawImage(overlay, 0, 0);
          sctx.globalCompositeOperation = 'source-over';
        }
      }

      ctx.drawImage(sc, rect.x, rect.y);
    }
  }

  return {
    render,
    setBackground(next) {
      background = next;
      bgStamp++;
    },
    setLayout(mode) {
      if (mode === 'together' || mode === 'split') {
        layoutMode = mode;
      }
    },
    getLayout() {
      return layoutMode;
    }
  };
}
