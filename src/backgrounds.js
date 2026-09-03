export const BACKGROUNDS = [
  { id: 'studio', label: 'Warm Studio Loft', type: 'image', src: '/backgrounds/studio-warm.svg' },
  { id: 'sunset', label: 'Golden Hour Sunset', type: 'image', src: '/backgrounds/sunset-golden.svg' },
  { id: 'botanical', label: 'Botanical Greenhouse', type: 'image', src: '/backgrounds/botanical-luxe.svg' },
  { id: 'velvet', label: 'Classic Velvet Curtain', type: 'image', src: '/backgrounds/velvet-curtain.svg' },
  { id: 'cafe', label: 'Cozy Bistro Lights', type: 'image', src: '/backgrounds/cafe-lights.svg' },
  { id: 'city', label: 'Twilight City Bokeh', type: 'image', src: '/backgrounds/neon-twilight.svg' },
  { id: 'dark', label: 'Minimal Dark Studio', type: 'color', value: '#12121a' },
  { id: 'white', label: 'Clean White Studio', type: 'color', value: '#f8fafc' }
];

export const DEFAULT_BACKGROUND = BACKGROUNDS[0].id;

export function getBackgroundById(id) {
  return BACKGROUNDS.find((bg) => bg.id === id) || null;
}

// Resolves a background spec into something drawImage can consume:
// colors become fill specs, image URLs are preloaded into HTMLImageElements.
export function loadBackground(spec) {
  if (!spec) return Promise.resolve({ kind: 'color', value: BACKGROUNDS[0].value });
  if (spec.type === 'color') {
    return Promise.resolve({ kind: 'color', value: spec.value });
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ kind: 'image', img });
    img.onerror = () => reject(new Error(`Could not load background "${spec.id}"`));
    img.src = spec.src;
  });
}

export function renderBackgroundPicker(container, activeId, onSelect) {
  container.innerHTML = '';
  for (const bg of BACKGROUNDS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'swatch' + (bg.id === activeId ? ' swatch-active' : '');
    btn.dataset.bgId = bg.id;
    btn.title = bg.label;
    btn.setAttribute('aria-label', `Background: ${bg.label}`);
    if (bg.type === 'color') {
      btn.style.background = bg.value;
    } else {
      btn.style.backgroundImage = `url(${bg.src})`;
      btn.style.backgroundSize = 'cover';
    }
    btn.addEventListener('click', () => onSelect(bg.id));
    container.appendChild(btn);
  }
}
