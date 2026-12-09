// Photographic backdrops, painted procedurally on canvas — no image assets,
// no network, no external services. Each painter fills the full frame with
// soft light falloff, vignette, and film grain so nothing reads as flat
// vector art. Seeded randomness keeps every backdrop identical across
// renders, sessions, and both peers.

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function vignette(ctx, w, h, strength) {
  const g = ctx.createRadialGradient(
    w / 2, h * 0.45, Math.min(w, h) * 0.35,
    w / 2, h * 0.5, Math.max(w, h) * 0.75
  );
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function grain(ctx, w, h, amount, rand) {
  const data = ctx.getImageData(0, 0, w, h);
  const p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    const n = (rand() - 0.5) * 2 * amount;
    p[i] += n;
    p[i + 1] += n;
    p[i + 2] += n;
  }
  ctx.putImageData(data, 0, 0);
}

// Defocused light orb: bright core dissolving to transparent, the way an
// out-of-focus highlight actually photographs.
function orb(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${color},${alpha})`);
  g.addColorStop(0.55, `rgba(${color},${alpha * 0.45})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function bokehField(ctx, w, h, rand, palette, count) {
  for (let i = 0; i < count; i++) {
    const r = 6 + Math.pow(rand(), 1.6) * 42;
    const x = rand() * w;
    // Lights cluster toward the top two-thirds, like a real venue behind
    // the subjects; the bottom stays dark so cutouts stay legible.
    const y = rand() * rand() * h * 0.8;
    const color = palette[(rand() * palette.length) | 0];
    const alpha = 0.06 + rand() * 0.3;
    orb(ctx, x, y, r, color, alpha);
  }
  // A few small hot highlights sell the depth of field.
  for (let i = 0; i < 8; i++) {
    orb(ctx, rand() * w, rand() * h * 0.5, 2 + rand() * 4, '255,235,200', 0.5 + rand() * 0.4);
  }
}

// Vertical fabric folds from layered sines: organic spacing, no repeating
// wallpaper pattern. factor() returns a 0..1 fold value per column.
function folds(ctx, w, h, rand, base, freq) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const p1 = rand() * 6.28;
  const p2 = rand() * 6.28;
  for (let x = 0; x < w; x += 2) {
    const t =
      Math.sin(x * freq + p1) * 0.55 +
      Math.sin(x * freq * 2.3 + p2) * 0.3 +
      Math.sin(x * freq * 5.1 + p1 * 2) * 0.15;
    const v = (t + 1) / 2; // 0..1
    if (v < 0.5) {
      ctx.fillStyle = `rgba(0,0,0,${(0.5 - v) * 0.55})`;
    } else {
      ctx.fillStyle = `rgba(255,244,230,${(v - 0.5) * 0.22})`;
    }
    ctx.fillRect(x, 0, 2, h);
  }
}

const PAINTERS = {
  // Warm gray seamless-paper sweep: soft key light upper-center, gentle
  // falloff toward the edges, no horizon line.
  studio(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#4a443b');
    g.addColorStop(0.55, '#35302a');
    g.addColorStop(1, '#1c1915');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    orb(ctx, w * 0.5, h * 0.32, Math.max(w, h) * 0.45, '255,238,214', 0.16);
    vignette(ctx, w, h, 0.38);
    grain(ctx, w, h, 9, rand);
  },

  // Pale seamless sweep for high-key portraits.
  porcelain(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#efe9dd');
    g.addColorStop(0.6, '#ddd5c5');
    g.addColorStop(1, '#b8ae9c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    orb(ctx, w * 0.5, h * 0.3, Math.max(w, h) * 0.4, '255,255,250', 0.35);
    vignette(ctx, w, h, 0.28);
    grain(ctx, w, h, 7, rand);
  },

  // Low sun glow rather than a drawn sun disc: warm haze band with the
  // brightest point off-center, dark foreground below for legibility.
  sunset(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#241209');
    g.addColorStop(0.35, '#4a2410');
    g.addColorStop(0.55, '#8a4a20');
    g.addColorStop(0.65, '#b06a30');
    g.addColorStop(0.75, '#43200f');
    g.addColorStop(1, '#120906');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    orb(ctx, w * 0.62, h * 0.6, Math.max(w, h) * 0.28, '255,196,120', 0.55);
    orb(ctx, w * 0.62, h * 0.6, Math.max(w, h) * 0.12, '255,232,190', 0.7);
    vignette(ctx, w, h, 0.4);
    grain(ctx, w, h, 11, rand);
  },

  // Dark venue with warm out-of-focus string lights.
  bistro(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#141010');
    g.addColorStop(0.6, '#0d0b09');
    g.addColorStop(1, '#060505');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    bokehField(ctx, w, h, rand, ['255,176,92', '255,200,130', '232,140,70', '255,220,170'], 26);
    vignette(ctx, w, h, 0.5);
    grain(ctx, w, h, 12, rand);
  },

  // Night-city glow: cool defocus with a few warm windows.
  city(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#101826');
    g.addColorStop(0.55, '#0a0f18');
    g.addColorStop(1, '#04060a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    bokehField(ctx, w, h, rand, ['130,175,255', '150,200,255', '255,190,120', '110,150,220'], 30);
    vignette(ctx, w, h, 0.55);
    grain(ctx, w, h, 12, rand);
  },

  // Soft garden foliage: layered greens with warm light spots.
  garden(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2d3a28');
    g.addColorStop(0.4, '#3a4f35');
    g.addColorStop(0.7, '#2d3a28');
    g.addColorStop(1, '#1a2018');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    orb(ctx, w * 0.4, h * 0.25, Math.max(w, h) * 0.35, '255,245,200', 0.2);
    orb(ctx, w * 0.65, h * 0.3, Math.max(w, h) * 0.3, '220,230,190', 0.15);
    bokehField(ctx, w, h, rand, ['200,230,140', '160,190,100', '255,245,200'], 20);
    vignette(ctx, w, h, 0.42);
    grain(ctx, w, h, 11, rand);
  },

  // Retro geometric: soft coral and teal blocks with a film-grain feel.
  retro(ctx, w, h, rand) {
    const base = '#f2ddd8';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    // Large geometric blocks
    ctx.fillStyle = '#e0bfa8';
    ctx.fillRect(0, 0, w * 0.35, h);
    ctx.fillStyle = '#c8a89a';
    ctx.fillRect(w * 0.5, 0, w * 0.5, h * 0.45);
    ctx.fillStyle = '#bfa090';
    ctx.fillRect(w * 0.35, h * 0.55, w * 0.3, h * 0.45);
    // Soft light orbs
    orb(ctx, w * 0.8, h * 0.35, Math.max(w, h) * 0.3, '255,235,210', 0.25);
    vignette(ctx, w, h, 0.3);
    grain(ctx, w, h, 9, rand);
  },

  // Deep neon: vivid purple-to-cyan gradient with bright highlights.
  neon(ctx, w, h, rand) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#2a0a3d');
    g.addColorStop(0.5, '#0a1a3d');
    g.addColorStop(1, '#3d1a5a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    orb(ctx, w * 0.5, h * 0.4, Math.max(w, h) * 0.35, '255,100,220', 0.2);
    orb(ctx, w * 0.3, h * 0.7, Math.max(w, h) * 0.25, '100,255,220', 0.15);
    vignette(ctx, w, h, 0.35);
    grain(ctx, w, h, 10, rand);
  },

  // Heavy stage curtain in deep emerald.
  velvet(ctx, w, h, rand) {
    folds(ctx, w, h, rand, '#0e2a23', 0.021);
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.25);
    top.addColorStop(0, 'rgba(0,0,0,0.55)');
    top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h * 0.25);
    vignette(ctx, w, h, 0.45);
    grain(ctx, w, h, 13, rand);
  }
};

export const BACKGROUNDS = [
  { id: 'studio', label: 'Warm Studio Sweep', type: 'procedural' },
  { id: 'porcelain', label: 'Porcelain Sweep', type: 'procedural' },
  { id: 'sunset', label: 'Golden Hour Glow', type: 'procedural' },
  { id: 'bistro', label: 'Bistro Lights', type: 'procedural' },
  { id: 'city', label: 'Twilight Bokeh', type: 'procedural' },
  { id: 'velvet', label: 'Emerald Curtain', type: 'procedural' },
  { id: 'garden', label: 'Soft Garden', type: 'procedural' },
  { id: 'retro', label: 'Retro Blocks', type: 'procedural' },
  { id: 'neon', label: 'Deep Neon', type: 'procedural' },
  { id: 'dark', label: 'Minimal Dark Studio', type: 'color', value: '#12121a' },
  { id: 'white', label: 'Clean White Studio', type: 'color', value: '#f8fafc' }
];

export const DEFAULT_BACKGROUND = BACKGROUNDS[0].id;

export function getBackgroundById(id) {
  return BACKGROUNDS.find((bg) => bg.id === id) || null;
}

export function getBackgroundLabel(id) {
  return getBackgroundById(id)?.label || 'Studio';
}

const canvasCache = new Map();

function paintBackdrop(id, w, h) {
  const painter = PAINTERS[id];
  if (!painter) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  painter(ctx, w, h, mulberry32(hashSeed(id)));
  return canvas;
}

function fullCanvas(id) {
  if (!canvasCache.has(id)) {
    canvasCache.set(id, paintBackdrop(id, 1280, 720));
  }
  return canvasCache.get(id);
}

const thumbCache = new Map();

function thumbUrl(id) {
  if (!thumbCache.has(id)) {
    const canvas = paintBackdrop(id, 120, 68);
    thumbCache.set(id, canvas ? canvas.toDataURL('image/jpeg', 0.85) : null);
  }
  return thumbCache.get(id);
}

// Resolves a background spec into something drawImage can consume. The
// painted canvas is handed over directly: no JPEG round-trip or second
// decode when the only consumer is the compositor, and the same canvas is
// safe to reuse because painters never mutate it after creation.
const loadedCache = new Map();

export function loadBackground(spec) {
  if (!spec || !spec.type) {
    return Promise.resolve({ kind: 'color', value: '#12121a' });
  }
  if (loadedCache.has(spec.id)) return loadedCache.get(spec.id);

  let resolved;
  if (spec.type === 'color') {
    resolved = Promise.resolve({ kind: 'color', value: spec.value });
  } else if (spec.type === 'procedural') {
    const canvas = fullCanvas(spec.id);
    resolved = Promise.resolve(
      canvas ? { kind: 'image', img: canvas } : { kind: 'color', value: '#12121a' }
    );
  } else {
    resolved = Promise.resolve({ kind: 'color', value: '#12121a' });
  }
  loadedCache.set(spec.id, resolved);
  return resolved;
}

export function renderBackgroundPicker(container, activeId, onSelect) {
  container.innerHTML = '';
  for (const bg of BACKGROUNDS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bg-tile' + (bg.id === activeId ? ' is-active' : '');
    btn.dataset.bgId = bg.id;
    btn.title = bg.label;
    btn.setAttribute('aria-label', `Backdrop: ${bg.label}`);
    btn.setAttribute('aria-pressed', String(bg.id === activeId));

    const media = document.createElement('span');
    media.className = 'bg-tile-media';
    if (bg.type === 'color') {
      media.style.background = bg.value;
    } else if (bg.type === 'procedural') {
      const url = thumbUrl(bg.id);
      if (url) media.style.backgroundImage = `url(${url})`;
    }

    const label = document.createElement('span');
    label.className = 'bg-tile-label';
    label.textContent = bg.label;

    btn.append(media, label);
    btn.addEventListener('click', () => onSelect(bg.id));
    container.appendChild(btn);
  }
}

export function markBackgroundPicker(container, activeId) {
  if (!container) return;
  for (const tile of container.querySelectorAll('.bg-tile')) {
    const active = tile.dataset.bgId === activeId;
    tile.classList.toggle('is-active', active);
    tile.setAttribute('aria-pressed', String(active));
  }
}
