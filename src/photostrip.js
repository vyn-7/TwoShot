export const STRIP_THEMES = [
  { id: 'white', label: 'Classic White', bg: '#ffffff', text: '#1e293b', border: '#e2e8f0' },
  { id: 'black', label: 'Dark Mode', bg: '#12121a', text: '#f8fafc', border: '#27272a' },
  { id: 'cream', label: 'Vintage Cream', bg: '#fef3c7', text: '#78350f', border: '#fde68a' },
  { id: 'pink', label: 'Pastel Pink', bg: '#fce7f3', text: '#831843', border: '#fbcfe8' },
  { id: 'lavender', label: 'Lavender', bg: '#ede9fe', text: '#4c1d95', border: '#ddd6fe' }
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

/**
 * Composites an array of image items into a high-res photo strip.
 * @param {Object} options
 * @param {Array<Blob|ImageBitmap|HTMLImageElement|{blob, bitmap}>} options.frames
 * @param {string} [options.themeId='white'] Strip theme
 * @param {string} [options.caption] Custom footer text
 * @param {string} [options.layoutType='vertical'] 'vertical' | 'grid'
 * @returns {Promise<HTMLCanvasElement>}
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

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
  const footerText = caption.trim() || `ONLINE PHOTOBOOTH • ${dateStr}`;

  if (layoutType === 'grid' && count >= 4) {
    const cols = 2;
    const rows = Math.ceil(count / cols);
    const photoW = 600;
    const photoH = 360; // 16:9 or 1280:720 ratio
    const padding = 36;
    const gap = 24;
    const footerH = 100;

    canvas.width = padding * 2 + cols * photoW + (cols - 1) * gap;
    canvas.height = padding * 2 + rows * photoH + (rows - 1) * gap + footerH;

    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padding + col * (photoW + gap);
      const y = padding + row * (photoH + gap);

      // Photo background / border
      ctx.fillStyle = theme.border;
      ctx.fillRect(x - 2, y - 2, photoW + 4, photoH + 4);

      ctx.drawImage(validImages[i], x, y, photoW, photoH);
    }

    // Footer branding
    ctx.fillStyle = theme.text;
    ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(footerText, canvas.width / 2, canvas.height - footerH / 2);

    return canvas;
  }

  // Default: Vertical Photo Strip (Single column)
  const photoW = 800;
  const photoH = 450; // 16:9 ratio matching 1280x720 stage
  const padding = 40;
  const gap = 30;
  const footerH = 120;

  canvas.width = padding * 2 + photoW;
  canvas.height = padding * 2 + count * photoH + (count - 1) * gap + footerH;

  // Background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Photos
  for (let i = 0; i < count; i++) {
    const x = padding;
    const y = padding + i * (photoH + gap);

    // Outline / shadow
    ctx.fillStyle = theme.border;
    ctx.fillRect(x - 2, y - 2, photoW + 4, photoH + 4);

    ctx.drawImage(validImages[i], x, y, photoW, photoH);
  }

  // Footer branding
  ctx.fillStyle = theme.text;
  ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(footerText, canvas.width / 2, canvas.height - footerH / 2);

  return canvas;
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
