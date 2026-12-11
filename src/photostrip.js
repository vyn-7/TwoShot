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
  { id: 'cool', label: 'Cool Tone', design: 'editorial', bg: '#0d1b2a', text: '#e0e7ff', border: '#1e3a5f', accent: '#60a5fa' }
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

  // Decorative border pattern (subtle dots or lines depending on theme)
  drawDecorativeBorder(ctx, theme, geometry);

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

function drawDecorativeBorder(ctx, theme, geometry) {
  // Subtle decorative corner dots for film-style themes; thin rules for classic.
  const borderColor = theme.border || '#e2e8f0';
  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;

  // Small decorative dots at the four corners
  const corners = [
    { x: geometry.padding - 6, y: geometry.padding - 6 },
    { x: geometry.canvasW - geometry.padding + 6, y: geometry.padding - 6 },
    { x: geometry.padding - 6, y: geometry.canvasH - geometry.padding + 6 },
    { x: geometry.canvasW - geometry.padding + 6, y: geometry.canvasH - geometry.padding + 6 }
  ];

  // Only draw for themes that feel more decorative (film, vintage, night, rose)
  const decorativeThemes = ['film', 'vintage', 'night', 'rose'];
  if (decorativeThemes.includes(theme.id)) {
    for (const c of corners) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = theme.border;
      ctx.fill();
    }
    // Thin decorative line along the top edge between corner dots
    ctx.beginPath();
    ctx.moveTo(geometry.padding + 6, geometry.padding - 4);
    ctx.lineTo(geometry.canvasW - geometry.padding - 6, geometry.padding - 4);
    ctx.stroke();
  }

  // A very subtle decorative line above the footer for all themes
  ctx.beginPath();
  ctx.moveTo(geometry.padding, geometry.canvasH - geometry.footerH - 6);
  ctx.lineTo(geometry.canvasW - geometry.padding, geometry.canvasH - geometry.footerH - 6);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.restore();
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
