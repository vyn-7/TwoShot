// `design` groups the paper treatments: film strips get sprockets and
// grain, ticket stock gets perforations and stubs, editorial pages stay
// quiet. Colour alone is not enough to make the strips feel distinct.
export const STRIP_THEMES = [
  { id: 'white', label: 'Classic White', design: 'editorial', bg: '#ffffff', text: '#1e293b', border: '#e2e8f0', accent: '#3b82f6' },
  { id: 'black', label: 'Dark Mode', design: 'film', bg: '#12121a', text: '#f8fafc', border: '#27272a', accent: '#60a5fa' },
  { id: 'cream', label: 'Vintage Cream', design: 'ticket', bg: '#fef3c7', text: '#78350f', border: '#fde68a', accent: '#f59e0b' },
  { id: 'pink', label: 'Pastel Pink', design: 'ticket', bg: '#fce7f3', text: '#831843', border: '#fbcfe8', accent: '#ec4899' },
  { id: 'lavender', label: 'Lavender', design: 'editorial', bg: '#ede9fe', text: '#4c1d95', border: '#ddd6fe', accent: '#8b5cf6' },
  { id: 'film', label: 'Film Strip', design: 'film', bg: '#1a1612', text: '#e8ddd4', border: '#8a7d6f', accent: '#d4a843' },
  { id: 'vintage', label: 'Vintage Sepia', design: 'film', bg: '#f4ecd8', text: '#4a3f2a', border: '#c5a882', accent: '#b45309' },
  { id: 'night', label: 'Midnight Blue', design: 'film', bg: '#0f1525', text: '#c9d1e0', border: '#334155', accent: '#38bdf8' },
  { id: 'rose', label: 'Rose Gold', design: 'ticket', bg: '#f9ebe0', text: '#5c2a2a', border: '#cfae8e', accent: '#f43f5e' },
  { id: 'mono', label: 'Monochrome', design: 'editorial', bg: '#000000', text: '#ffffff', border: '#444444', accent: '#aaaaaa' },
  { id: 'warm', label: 'Warm Film', design: 'film', bg: '#2d1b0e', text: '#f5e6d3', border: '#8b6f47', accent: '#d4a574' },
  { id: 'cool', label: 'Cool Tone', design: 'editorial', bg: '#0d1b2a', text: '#e0e7ff', border: '#1e3a5f', accent: '#60a5fa' },
  // Design-led stocks. These are not recolours: the renderer gives each
  // `design` its own physical treatment (sprockets, perforations, plate
  // rules), so the choice changes the object, not just the ink.
  { id: 'contact', label: 'Contact Sheet', design: 'film', bg: '#f4f2ec', text: '#1b1a17', border: '#c9c4b8', accent: '#9a3412' },
  { id: 'boarding', label: 'Boarding Pass', design: 'ticket', bg: '#f7f0df', text: '#2c2a26', border: '#d8c9a3', accent: '#8a6d2f' },
  { id: 'gallery', label: 'Gallery Print', design: 'editorial', bg: '#fbfbf8', text: '#161616', border: '#d6d3cb', accent: '#555555' }
];

// Frame layouts for the strip editor. Geometry lives in LAYOUT_GEOMETRIES;
// this list is the picker order (same ids as room capture layouts plus
// single-column strips). Picking one re-flows the SAME selected frames.
export const STRIP_FRAME_LAYOUTS = [
  { id: '4x1', label: '4×1' },
  { id: '2x2', label: '2×2' },
  { id: '1x4', label: '1×4' },
  { id: '3x2', label: '3×2' },
  { id: '4x2', label: '4×2' },
  { id: '3x3', label: '3×3' },
  { id: '2x3', label: '2×3' },
  { id: '2x4', label: '2×4' }
];

export async function resolveDrawable(item) {
  if (!item) return null;
  if (typeof ImageBitmap !== 'undefined' && item instanceof ImageBitmap) {
    return item;
  }
  if (typeof HTMLImageElement !== 'undefined' && item instanceof HTMLImageElement) {
    return item;
  }
  if (typeof HTMLCanvasElement !== 'undefined' && item instanceof HTMLCanvasElement) {
    return item;
  }
  if (item.bitmap) {
    return item.bitmap;
  }
  const blob = item.blob || item;
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

// Cover-fit a drawable inside a cell and clip the overflow. Shared by the
// still strip so a 16:9 capture does not stretch in a non-16:9 cell.
export function drawCoverInto(ctx, img, cell) {
  const sw = img.naturalWidth || img.width || cell.w;
  const sh = img.naturalHeight || img.height || cell.h;
  const scale = Math.max(cell.w / sw, cell.h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = cell.x + (cell.w - dw) / 2;
  const dy = cell.y + (cell.h - dh) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(cell.x, cell.y, cell.w, cell.h);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

// Layout descriptor shapes. Each layout defines how the selected frames are
// arranged on the final photostrip. This replaces the binary 'vertical' vs
// 'grid' split with specific shapes matching the user's selected layout.
export const LAYOUT_GEOMETRIES = {
  '3x3': { cols: 3, rows: 3 },
  '2x3': { cols: 2, rows: 3 },
  '2x4': { cols: 2, rows: 4 },
  '4x2': { cols: 4, rows: 2 },
  '3x2': { cols: 3, rows: 2 },
  '2x2': { cols: 2, rows: 2 },
  '4x1': { cols: 4, rows: 1 },
  '1x4': { cols: 1, rows: 4 },
  '1x3': { cols: 1, rows: 3 },
  '3x1': { cols: 3, rows: 1 },
  '1x2': { cols: 1, rows: 2 },
  '2x1': { cols: 2, rows: 1 },
  'vertical': { cols: 1, rows: 0 }, // legacy single column, rows from count
  'horizontal': { cols: 0, rows: 1 } // legacy single row, cols from count
};

// True when a layout id carries explicit frame geometry (all picker layouts).
export function isFrameLayout(id) {
  return Object.prototype.hasOwnProperty.call(LAYOUT_GEOMETRIES, id);
}

export function getLayoutDescriptor(layoutId) {
  if (LAYOUT_GEOMETRIES[layoutId]) {
    return { id: layoutId, ...LAYOUT_GEOMETRIES[layoutId] };
  }
  return { id: 'vertical', cols: 1, rows: 0 };
}

// Cell geometry shared by the still strip and the living-strip recap so
// both render the exact same composition from the same numbers.
export function computeStripGeometry(count, layoutDescriptor) {
  // Accept either a string layout id or a descriptor object
  const descriptor = typeof layoutDescriptor === 'string'
    ? getLayoutDescriptor(layoutDescriptor)
    : (layoutDescriptor || { id: 'vertical', cols: 1, rows: 0 });

  const isGrid = descriptor.cols > 1 || descriptor.rows > 1;
  const isHorizontal = descriptor.cols === 0 && descriptor.rows === 1;
  const cols = descriptor.cols || (isHorizontal ? count : 1);
  const rows = descriptor.rows || (isHorizontal ? 1 : Math.ceil(count / cols));

  // Grid layout: cell dimensions vary by layout to keep photos visually
  // proportional across 4x2, 3x2, 2x2, 4x1. A fixed 600x360 cell works for
  // 2x2 but makes 4x2 strips too wide and 4x1 strips too tall.
  if (isGrid) {
    // Smaller than before: grid canvases previously dominated the finish
    // screen and pushed downloads below the fold. Cap total width ~880px.
    const basePhotoW = Math.min(420, Math.max(180, 880 / (cols + 0.8)));
    const photoW = Math.round(basePhotoW);
    // Keep a 16:9-ish aspect for consistency with the stage preview,
    // but slightly taller (closer to 3:2) for multi-row grids so rows don't
    // feel crushed when stacked.
    const photoH = isGrid ? Math.round(photoW * 0.65) : Math.round(photoW * 0.58);
    const padding = 40;
    const gap = 24;
    const footerH = 100;
    const canvasW = padding * 2 + cols * photoW + (cols - 1) * gap;
    const canvasH = padding * 2 + rows * photoH + (rows - 1) * gap + footerH;
    const cells = [];
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      cells.push({
        x: padding + col * (photoW + gap),
        y: padding + row * (photoH + gap),
        w: photoW,
        h: photoH
      });
    }
    return {
      canvasW,
      canvasH,
      cells,
      padding,
      footerH,
      footerFont: 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      descriptor
    };
  }

  // Horizontal strip (single row, landscape orientation)
  if (isHorizontal) {
    const photoW = 640;
    const photoH = 360; // 16:9 ratio
    const padding = 44;
    const gap = 28;
    const footerH = 100;
    const canvasW = padding * 2 + count * photoW + (count - 1) * gap;
    const canvasH = padding * 2 + photoH + footerH;
    const cells = [];
    for (let i = 0; i < count; i++) {
      cells.push({ x: padding + i * (photoW + gap), y: padding, w: photoW, h: photoH });
    }
    return {
      canvasW,
      canvasH,
      cells,
      padding,
      footerH,
      footerFont: 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      descriptor
    };
  }

  // (Vertical default below; grid branch above already caps width.)
  // Width-driven like a real booth strip: fixed narrow canvas, frames
  // stack by height so the result is unmistakably portrait for any count.
  const photoW = 560;
  const photoH = 350;
  const padding = 32;
  const gap = 24;
  const footerH = 96;
  const canvasW = padding * 2 + photoW;
  const canvasH = padding * 2 + count * photoH + (count - 1) * gap + footerH;
  const cells = [];
  for (let i = 0; i < count; i++) {
    cells.push({ x: padding, y: padding + i * (photoH + gap), w: photoW, h: photoH });
  }
  return {
    canvasW,
    canvasH,
    cells,
    padding,
    footerH,
    footerFont: 'bold 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    descriptor
  };
}

export const STRIP_SITE_URL = 'two-shot-photobooth.vercel.app';

export function stripDateText() {
  return new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

// Back-compat: footer line is always the site URL. A user caption is
// drawn on its own line above it by renderPhotoStrip.
export function stripFooterText() {
  return `${STRIP_SITE_URL} • ${stripDateText()}`;
}

export function stripCaptionText(caption = '') {
  return String(caption || '').trim();
}

/**
 * Composites an array of image items into a high-res photo strip.
 * @param {Object} options
 * @param {Array<Blob|ImageBitmap|HTMLImageElement|{blob, bitmap}>} options.frames
 * @param {string} [options.themeId='white'] Strip theme
 * @param {string} [options.caption] Custom footer text
 * @param {string|Object} [options.layoutType='vertical'] Layout descriptor or id
 * @param {string} [options.orientation='vertical'] Strip orientation: 'vertical' | 'horizontal'
 */
export async function renderPhotoStrip({
  frames = [],
  themeId = 'white',
  caption = '',
  layoutType = 'vertical'
}) {
  const theme = STRIP_THEMES.find((t) => t.id === themeId) || STRIP_THEMES[0];
  const images = await Promise.all(frames.map(resolveDrawable));
  const validImages = images.filter(Boolean);
  const count = validImages.length;
  if (count === 0) throw new Error('No photos to render');

  // The chosen frame layout is the strip shape. No separate orientation.
  const effectiveLayout = layoutType;
  const geometry = computeStripGeometry(count, effectiveLayout);
  const captionText = stripCaptionText(caption);
  // Footer lives INSIDE canvasH: grow the canvas when a caption adds a line.
  const extraFooterH = captionText ? 34 : 0;
  geometry.footerH += extraFooterH;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = geometry.canvasW;
  canvas.height = geometry.canvasH + extraFooterH;

  const footerText = stripFooterText(caption);

  // Background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Stock treatment comes from the theme's DESIGN, not its colours:
  // film gets sprockets and grain, ticket stock gets perforations and a
  // tear line, editorial stock gets plate rules and crop marks.
  drawThemeStock(ctx, theme, geometry, canvas.height);

  // Photos — cover-fit into each cell, the way the recap draws them. A
  // plain stretch would warp 16:9 captures in non-16:9 cells (the 2x2
  // grid), and the strip and recap would disagree with each other.
  for (let i = 0; i < count; i++) {
    const cell = geometry.cells[i];

    // Outline / shadow
    ctx.fillStyle = theme.border;
    ctx.fillRect(cell.x - 2, cell.y - 2, cell.w + 4, cell.h + 4);

    drawCoverInto(ctx, validImages[i], cell);
  }

  // Footer branding: caption line (if any) above the always-present URL line.
  ctx.fillStyle = theme.text;
  ctx.font = geometry.footerFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (captionText) {
    ctx.fillText(captionText, canvas.width / 2, canvas.height - geometry.footerH + 20);
    ctx.fillText(footerText, canvas.width / 2, canvas.height - geometry.footerH / 2 + 15);
  } else {
    ctx.fillText(footerText, canvas.width / 2, canvas.height - geometry.footerH / 2);
  }

  return canvas;
}

// ---- Stock treatments ----------------------------------------------------
// A theme is a material, not a fill colour. `design` decides the physical
// marks printed on the stock: film sprockets and grain, ticket
// perforations and a tear line, or an editorial plate with crop marks.

function colorLuminance(hex) {
  const m = /^#?([\da-f]{6})$/i.exec(String(hex || ''));
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function stockMark(theme, alpha) {
  return colorLuminance(theme.bg) < 0.45
    ? `rgba(255, 255, 255, ${alpha})`
    : `rgba(0, 0, 0, ${alpha})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawFilmStock(ctx, theme, geometry, totalH) {
  const side = Math.max(9, Math.floor(geometry.padding / 2));
  const holeW = Math.max(5, Math.round(side * 0.55));
  const holeH = Math.max(7, Math.round(side * 0.8));
  const bottom = totalH - geometry.footerH - side;
  ctx.fillStyle = stockMark(theme, 0.34);
  for (let y = geometry.padding; y <= bottom - holeH; y += holeH * 2) {
    for (const x of [side - holeW / 2, geometry.canvasW - side - holeW / 2]) {
      roundRectPath(ctx, x, y, holeW, holeH, 2);
      ctx.fill();
    }
  }

  // Film edge rules bounding the sprocket columns.
  ctx.strokeStyle = stockMark(theme, 0.14);
  ctx.lineWidth = 1;
  const railL = side + holeW / 2 + 2;
  const railR = geometry.canvasW - side - holeW / 2 - 2;
  ctx.beginPath();
  ctx.moveTo(railL, geometry.padding - 4);
  ctx.lineTo(railL, bottom + 4);
  ctx.moveTo(railR, geometry.padding - 4);
  ctx.lineTo(railR, bottom + 4);
  ctx.stroke();

  // Deterministic sparse grain: same stock every render, photos stay clean.
  let seed = 1103;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = stockMark(theme, 0.06);
  const dots = Math.min(520, Math.round((geometry.canvasW * totalH) / 2200));
  for (let i = 0; i < dots; i++) {
    ctx.fillRect(Math.floor(rand() * geometry.canvasW), Math.floor(rand() * totalH), 1, 1);
  }
}

function drawTicketStock(ctx, theme, geometry, totalH) {
  const mark = stockMark(theme, 0.3);
  const r = Math.max(1.8, geometry.padding * 0.07);
  const step = Math.max(20, geometry.padding * 0.8);
  ctx.fillStyle = mark;

  // Perforated top and bottom edges.
  for (let x = geometry.padding + 8; x <= geometry.canvasW - geometry.padding - 8; x += step) {
    ctx.beginPath(); ctx.arc(x, 12, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, totalH - 12, r, 0, Math.PI * 2); ctx.fill();
  }
  // Perforated side edges down the photo block.
  for (let y = geometry.padding + 8; y <= totalH - geometry.footerH - 8; y += step) {
    ctx.beginPath(); ctx.arc(10, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(geometry.canvasW - 10, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // Tear line + punched stubs above the footer.
  const tearY = totalH - geometry.footerH + 2;
  ctx.save();
  ctx.strokeStyle = stockMark(theme, 0.24);
  ctx.lineWidth = 1;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(geometry.padding, tearY);
  ctx.lineTo(geometry.canvasW - geometry.padding, tearY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = mark;
  const notchR = Math.max(3, geometry.padding * 0.16);
  for (const x of [geometry.padding / 2, geometry.canvasW - geometry.padding / 2]) {
    ctx.beginPath(); ctx.arc(x, tearY, notchR, 0, Math.PI * 2); ctx.fill();
  }
}

function drawEditorialStock(ctx, theme, geometry, totalH) {
  const inset = Math.max(8, Math.round(geometry.padding * 0.3));
  ctx.strokeStyle = stockMark(theme, 0.18);
  ctx.lineWidth = 1;
  ctx.strokeRect(inset, inset, geometry.canvasW - inset * 2, totalH - inset * 2);
  ctx.strokeStyle = stockMark(theme, 0.09);
  ctx.strokeRect(inset + 4, inset + 4, geometry.canvasW - (inset + 4) * 2, totalH - (inset + 4) * 2);

  // Crop marks at the corners of the photo plate.
  const left = geometry.padding;
  const right = geometry.canvasW - geometry.padding;
  const top = geometry.padding;
  const bottom = totalH - geometry.footerH;
  const tick = Math.max(9, Math.round(geometry.padding * 0.3));
  ctx.strokeStyle = stockMark(theme, 0.45);
  ctx.beginPath();
  ctx.moveTo(left - tick, top); ctx.lineTo(left, top);
  ctx.moveTo(left, top - tick); ctx.lineTo(left, top);
  ctx.moveTo(right + tick, top); ctx.lineTo(right, top);
  ctx.moveTo(right, top - tick); ctx.lineTo(right, top);
  ctx.moveTo(left - tick, bottom); ctx.lineTo(left, bottom);
  ctx.moveTo(left, bottom + tick); ctx.lineTo(left, bottom);
  ctx.moveTo(right + tick, bottom); ctx.lineTo(right, bottom);
  ctx.moveTo(right, bottom + tick); ctx.lineTo(right, bottom);
  ctx.stroke();

  ctx.strokeStyle = stockMark(theme, 0.28);
  ctx.beginPath();
  ctx.moveTo(left, bottom + 4);
  ctx.lineTo(right, bottom + 4);
  ctx.stroke();
}

function drawThemeStock(ctx, theme, geometry, totalH) {
  ctx.save();
  const design = theme.design || 'editorial';
  if (design === 'film') drawFilmStock(ctx, theme, geometry, totalH);
  else if (design === 'ticket') drawTicketStock(ctx, theme, geometry, totalH);
  else drawEditorialStock(ctx, theme, geometry, totalH);
  ctx.restore();
}

// Tiny physical sample of the stock for the theme picker. Drawing the
// design (not just the fill) is what makes the tiles read as materials.
export function paintThemeSwatch(canvasEl, themeId) {
  if (!canvasEl?.getContext) return;
  const theme = STRIP_THEMES.find((t) => t.id === themeId) || STRIP_THEMES[0];
  const w = canvasEl.width;
  const h = canvasEl.height;
  if (!w || !h) return;
  const ctx = canvasEl.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);

  const pad = Math.round(w * 0.24);
  const frameH = Math.round(h * 0.28);
  const gap = Math.round(h * 0.07);
  const frameY = Math.round(h * 0.18);
  ctx.fillStyle = stockMark(theme, 0.26);
  ctx.fillRect(pad, frameY, w - pad * 2, frameH);
  ctx.fillRect(pad, frameY + frameH + gap, w - pad * 2, frameH);

  const design = theme.design || 'editorial';
  if (design === 'film') {
    const sw = Math.max(2, Math.round(w * 0.1));
    const sh = Math.max(3, Math.round(h * 0.055));
    ctx.fillStyle = stockMark(theme, 0.55);
    for (let y = Math.round(h * 0.1); y < h - sh; y += sh * 2.2) {
      ctx.fillRect(1, y, sw, sh);
      ctx.fillRect(w - 1 - sw, y, sw, sh);
    }
  } else if (design === 'ticket') {
    ctx.fillStyle = stockMark(theme, 0.42);
    const r = Math.max(1, Math.round(w * 0.03));
    for (let x = Math.round(w * 0.16); x < w; x += Math.round(w * 0.16)) {
      ctx.beginPath(); ctx.arc(x, r + 1.5, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, h - r - 1.5, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.strokeStyle = stockMark(theme, 0.32);
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(0, h - Math.round(h * 0.14));
    ctx.lineTo(w, h - Math.round(h * 0.14));
    ctx.stroke();
    ctx.restore();
  } else {
    // Editorial plate: outer rule, crop ticks at the photo corners and a
    // caption rule. At tile size the marks still read as a printed sheet.
    ctx.strokeStyle = stockMark(theme, 0.32);
    ctx.strokeRect(2.5, 2.5, w - 5, h - 5);

    const tick = Math.max(2, Math.round(w * 0.06));
    const top = frameY;
    const bottom = frameY + frameH * 2 + gap;
    const left = pad;
    const right = pad + (w - pad * 2);
    ctx.strokeStyle = stockMark(theme, 0.55);
    ctx.beginPath();
    ctx.moveTo(left - tick, top); ctx.lineTo(left, top);
    ctx.moveTo(left, top - tick); ctx.lineTo(left, top);
    ctx.moveTo(right + tick, top); ctx.lineTo(right, top);
    ctx.moveTo(right, top - tick); ctx.lineTo(right, top);
    ctx.moveTo(left - tick, bottom); ctx.lineTo(left, bottom);
    ctx.moveTo(left, bottom + tick); ctx.lineTo(left, bottom);
    ctx.moveTo(right + tick, bottom); ctx.lineTo(right, bottom);
    ctx.moveTo(right, bottom + tick); ctx.lineTo(right, bottom);
    ctx.stroke();

    ctx.strokeStyle = stockMark(theme, 0.28);
    ctx.beginPath();
    ctx.moveTo(pad, bottom + Math.round(h * 0.09));
    ctx.lineTo(w - pad, bottom + Math.round(h * 0.09));
    ctx.stroke();
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}
