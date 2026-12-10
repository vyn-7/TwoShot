// Photographic film treatments, applied to each person's segmented cutout
// before compositing. There is deliberately no face landmarker here: the
// segmenter already knows where the person is, and a second MediaPipe GPU
// model while segmentation runs can stall the render loop on constrained
// machines. These are grades, not props drawn on top of a face.
//
// `filter` is a canvas/CSS filter string. `overlay` values describe a cached
// layer composited with source-atop, so grain, vignette and light leaks only
// touch the person, never the shared backdrop.

export const FILMS = [
  {
    id: 'natural',
    label: 'Natural',
    filter: 'none',
    tint: null,
    grain: 0,
    vignette: 0,
    leak: null
  },
  {
    id: 'lagoon',
    label: 'Lagoon',
    filter: 'brightness(1.04) contrast(0.96) saturate(1.08) sepia(0.12)',
    tint: 'rgba(255, 188, 110, 0.05)',
    grain: 0.055,
    vignette: 0.18,
    leak: { color: 'rgba(255, 148, 48, 0.13)', x: 0.12, y: 0.08, r: 0.85 }
  },
  {
    id: 'tungsten',
    label: 'Tungsten',
    filter: 'brightness(1.02) contrast(1.09) saturate(1.14) hue-rotate(-9deg)',
    tint: 'rgba(255, 166, 92, 0.045)',
    grain: 0.06,
    vignette: 0.22,
    leak: null
  },
  {
    id: 'noir',
    label: 'Noir',
    filter: 'grayscale(1) contrast(1.34) brightness(0.94)',
    tint: 'rgba(18, 20, 26, 0.06)',
    grain: 0.12,
    vignette: 0.34,
    leak: null
  },
  {
    id: 'sepia',
    label: 'Sepia',
    filter: 'sepia(0.72) contrast(1.06) saturate(0.94) brightness(1.04)',
    tint: 'rgba(120, 72, 28, 0.05)',
    grain: 0.09,
    vignette: 0.24,
    leak: null
  },
  {
    id: 'chrome',
    label: 'Chrome',
    filter: 'saturate(1.26) contrast(1.18) hue-rotate(-10deg) brightness(1.02)',
    tint: 'rgba(86, 136, 170, 0.035)',
    grain: 0.035,
    vignette: 0.16,
    leak: { color: 'rgba(150, 214, 255, 0.09)', x: 0.86, y: 0.14, r: 0.75 }
  },
  {
    id: 'faded',
    label: 'Faded',
    filter: 'contrast(0.84) saturate(0.74) brightness(1.1) sepia(0.1)',
    tint: 'rgba(255, 236, 204, 0.07)',
    grain: 0.07,
    vignette: 0.12,
    leak: { color: 'rgba(255, 214, 160, 0.16)', x: 0.2, y: 0.82, r: 0.95 }
  },
  {
    id: 'moonlight',
    label: 'Moonlight',
    filter: 'saturate(0.78) hue-rotate(12deg) contrast(1.06) brightness(1.03)',
    tint: 'rgba(76, 106, 160, 0.07)',
    grain: 0.065,
    vignette: 0.28,
    leak: null
  },
  {
    id: 'rose',
    label: 'Rose',
    filter: 'sepia(0.18) saturate(1.28) hue-rotate(-16deg) brightness(1.04)',
    tint: 'rgba(210, 108, 118, 0.055)',
    grain: 0.055,
    vignette: 0.2,
    leak: { color: 'rgba(255, 150, 160, 0.09)', x: 0.84, y: 0.78, r: 0.8 }
  },
  {
    id: 'flash',
    label: 'Flash',
    filter: 'brightness(1.11) contrast(1.14) saturate(0.96)',
    tint: 'rgba(255, 250, 238, 0.08)',
    grain: 0.045,
    vignette: 0.1,
    leak: null
  }
];

const FILM_BY_ID = new Map(FILMS.map((film) => [film.id, film]));

// Older peer state used a separate "look" id. Map the old names onto the
// closest film so two tabs opened across a deploy still converge.
const ALIASES = {
  none: 'natural',
  gold: 'lagoon',
  amber: 'lagoon',
  moon: 'moonlight'
};

export function getFilmById(id) {
  if (typeof id !== 'string') return FILMS[0];
  const key = ALIASES[id] || id;
  return FILM_BY_ID.get(key) || FILMS[0];
}

export function isKnownFilmId(id) {
  return typeof id === 'string' && (FILM_BY_ID.has(id) || Boolean(ALIASES[id]));
}

// A stable label for the stage dock and thumbnails.
export function filmLabel(id) {
  return getFilmById(id).label;
}

// The overlay is built once per film and slot size, then reused on every
// frame. It is intentionally cheap: one tint fill, one radial vignette, one
// light leak, and a repeated grain tile. The compositor draws the finished
// canvas in a single source-atop pass.
const overlayCache = new Map();

function makeNoiseTile() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = 128 + Math.random() * 127;
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

let noiseTile = null;

export function getFilmOverlay(film, width, height) {
  const treatment = typeof film === 'string' ? getFilmById(film) : film;
  if (!treatment || treatment.id === 'natural' || width < 1 || height < 1) return null;
  const key = `${treatment.id}:${width}x${height}`;
  const cached = overlayCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (treatment.tint) {
    ctx.fillStyle = treatment.tint;
    ctx.fillRect(0, 0, width, height);
  }

  if (treatment.leak) {
    const { color, x, y, r } = treatment.leak;
    const cx = width * x;
    const cy = height * y;
    const radius = Math.max(width, height) * r;
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.55, color.replace(/[\d.]+\)$/, '0.03)'));
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  if (treatment.vignette > 0) {
    const gradient = ctx.createRadialGradient(
      width / 2, height / 2, Math.min(width, height) * 0.28,
      width / 2, height / 2, Math.max(width, height) * 0.72
    );
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, `rgba(0, 0, 0, ${treatment.vignette})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  if (treatment.grain > 0) {
    if (!noiseTile) noiseTile = makeNoiseTile();
    const pattern = ctx.createPattern(noiseTile, 'repeat');
    ctx.globalAlpha = treatment.grain;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  // Masks only ever come in a handful of sizes; cap the cache so a window
  // resize does not keep every intermediate canvas alive.
  if (overlayCache.size > 10) overlayCache.clear();
  overlayCache.set(key, canvas);
  return canvas;
}
