// Face filter catalog, placement geometry, and prop image cache.
//
// A filter is one of the hand-drawn SVG props in filter-art.js, placed on
// a tracked face by MediaPipe FaceLandmarker anchors. Placement math is
// pure (landmarks in, pixels out) so it is unit-testable without a camera.
// The compositor draws the loaded SVG image at the placement rect with the
// eye-line rotation; the strip and recap render the same baked stills, so
// what the preview showed is what downloads.

import { FILTER_ART } from './filter-art.js';

// MediaPipe FaceLandmarker (478 landmarks) anchor indices.
export const FACE_ANCHORS = {
  leftEye: 33,
  rightEye: 263,
  nose: 1,
  chin: 152,
  mouthLeft: 61,
  mouthRight: 291,
  forehead: 10
};

const FILTER_DEFS = [
  // Eyewear
  ['wayfarer', 'Wayfarer', 'eyewear'],
  ['aviator', 'Aviator', 'eyewear'],
  ['roundwire', 'Round wire', 'eyewear'],
  ['cateye', 'Cat eye', 'eyewear'],
  ['heart', 'Heart', 'eyewear'],
  ['star', 'Star', 'eyewear'],
  ['goggles', 'Ski goggle', 'eyewear'],
  ['matinee', '3D glasses', 'eyewear'],
  ['monocle', 'Monocle', 'eyewear'],
  // Headwear
  ['catears', 'Cat ears', 'headwear'],
  ['bunnyears', 'Bunny ears', 'headwear'],
  ['bearears', 'Bear ears', 'headwear'],
  ['crown', 'Crown', 'headwear'],
  ['halo', 'Halo', 'headwear'],
  ['tophat', 'Top hat', 'headwear'],
  ['fedora', 'Fedora', 'headwear'],
  ['cowboy', 'Cowboy hat', 'headwear'],
  ['beanie', 'Beanie', 'headwear'],
  ['party', 'Party hat', 'headwear'],
  ['flowercrown', 'Flower crown', 'headwear'],
  ['headphones', 'Headphones', 'headwear'],
  ['santa', 'Santa hat', 'headwear'],
  ['antlers', 'Antlers', 'headwear'],
  // Mouth
  ['handlebar', 'Handlebar', 'mouth'],
  ['chevron', 'Chevron', 'mouth'],
  ['walrus', 'Walrus', 'mouth'],
  ['pencil', 'Pencil', 'mouth'],
  ['bowtie', 'Bow tie', 'mouth']
];

export const FACE_FILTERS = [
  { id: 'none', label: 'None', group: 'none', artId: null },
  ...FILTER_DEFS.map(([id, label, group]) => ({ id, label, group, artId: id }))
];

export function getFaceFilter(id) {
  if (!id || id === 'none') return FACE_FILTERS[0];
  return FACE_FILTERS.find((f) => f.id === id) || null;
}

export function isFaceFilterId(id) {
  return FACE_FILTERS.some((f) => f.id === id);
}

function pt(landmarks, idx) {
  const p = landmarks?.[idx];
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  return p;
}

// Draw rectangle (center x/y, px) for a prop on a face.
// landmarks: normalized 0..1 coords. frameW/frameH: source frame pixels.
// Returns { x, y, width, rotation } in source-frame pixels, or null when
// the landmarks cannot anchor the prop (face lost, degenerate eyes).
export function faceFilterPlacement(landmarks, filter, frameW, frameH) {
  if (!landmarks || !filter || !(frameW > 0) || !(frameH > 0)) return null;
  const L = pt(landmarks, FACE_ANCHORS.leftEye);
  const R = pt(landmarks, FACE_ANCHORS.rightEye);
  const nose = pt(landmarks, FACE_ANCHORS.nose);
  if (!L || !R) return null;

  const lx = L.x * frameW;
  const ly = L.y * frameH;
  const rx = R.x * frameW;
  const ry = R.y * frameH;
  const eyeDist = Math.hypot(rx - lx, ry - ly);
  if (!(eyeDist > 4)) return null;

  const rotation = Math.atan2(ry - ly, rx - lx);
  const mx = (lx + rx) / 2;
  const my = (ly + ry) / 2;

  if (filter.group === 'eyewear') {
    return { x: mx, y: my, width: eyeDist * 1.65, rotation };
  }
  if (filter.group === 'mouth') {
    const ml = pt(landmarks, FACE_ANCHORS.mouthLeft);
    const mr = pt(landmarks, FACE_ANCHORS.mouthRight);
    const mouthW = ml && mr ? Math.hypot((mr.x - ml.x) * frameW, (mr.y - ml.y) * frameH) : 0;
    const base = mouthW > 4 ? mouthW : eyeDist * 0.72;
    const ty = nose ? nose.y * frameH : my + eyeDist * 0.55;
    return { x: mx, y: ty + eyeDist * 0.28, width: base * 1.7, rotation };
  }
  if (filter.group === 'headwear') {
    const fore = pt(landmarks, FACE_ANCHORS.forehead);
    // Crown sits above the eye line by 0.55 eye-distances (or on the
    // forehead vertex when the detector reports it reliably).
    const cy = fore && Number.isFinite(fore.y) ? Math.min(fore.y * frameH, my - eyeDist * 0.35) : my - eyeDist * 0.55;
    return { x: mx, y: cy - eyeDist * 0.18, width: eyeDist * 1.7, rotation };
  }
  return null;
}

// Temporal easing for tracked poses. Small movement is smoothed (no
// jitter); a big teleport (face found elsewhere, new person) snaps so a
// prop never slides across the frame between faces.
export function blendFacePose(prev, next) {
  if (!next) return null;
  if (!prev) return { ...next };
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const dw = Math.abs(next.width - prev.width);
  if (Math.hypot(dx, dy) > 240 || dw > 180) return { ...next };
  const k = 0.55;
  return {
    x: prev.x + dx * k,
    y: prev.y + dy * k,
    width: prev.width + (next.width - prev.width) * k,
    rotation: prev.rotation + (next.rotation - prev.rotation) * k
  };
}

// ---- SVG prop image cache -------------------------------------------------
// Canvas cannot draw SVG strings. Each prop is decoded once into an
// Image (same-origin blob URL, so canvases are never tainted) and reused
// by the compositor every frame.

const propImages = new Map(); // artId -> Promise<HTMLImageElement|null>

export function loadFilterImage(artId) {
  if (!artId || !FILTER_ART[artId]) return Promise.resolve(null);
  if (!propImages.has(artId)) {
    const svgText = FILTER_ART[artId];
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    const promise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    propImages.set(artId, promise);
  }
  return propImages.get(artId);
}

// Synchronous accessor for the render loop: returns the decoded image or
// null while loading (the loop picks it up next frame once decoded).
const decodedProps = new Map();

export async function preloadFilterImage(artId) {
  const img = await loadFilterImage(artId);
  if (img) decodedProps.set(artId, img);
  return img;
}

export function getDecodedFilterImage(artId) {
  return decodedProps.get(artId) || null;
}

export function resetFilterImageCacheForTests() {
  propImages.clear();
  decodedProps.clear();
}
