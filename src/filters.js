import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';

export const FILTERS = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'sunglasses', label: 'Sunglasses' },
  { id: 'monocle', label: 'Monocle' },
  { id: 'tophat', label: 'Top Hat' },
  { id: 'fedora', label: 'Fedora' },
  { id: 'crown', label: 'Crown' },
  { id: 'flowercrown', label: 'Flower Crown' },
  { id: 'bowtie', label: 'Bow Tie' },
  { id: 'mustache', label: 'Mustache' }
];

let filesetPromise = null;

export async function createFaceLandmarker() {
  // One instance PER SLOT (callers create two): VIDEO mode keeps temporal
  // tracking state between calls, so alternating two different faces
  // through a single instance corrupts the track — the last-served stream
  // wins and the other stops updating. The WASM/fileset setup is shared;
  // only the GPU model instance is duplicated.
  if (!filesetPromise) {
    filesetPromise = FilesetResolver.forVisionTasks(WASM_CDN);
  }
  const vision = await filesetPromise;
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    // Hold the face lock through turns and partial occlusion instead of
    // dropping it at the first weak frame: detection may acquire below
    // full confidence, and an established track persists below it.
    // Presence stays strict so posters/background faces don't stick.
    minFaceDetectionConfidence: 0.4,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.4,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false
  });
}

export function detectFace(landmarker, video, timestamp) {
  if (!landmarker || !video || video.readyState < 2) return null;
  try {
    const result = landmarker.detectForVideo(video, timestamp);
    if (!result || !result.faceLandmarks || result.faceLandmarks.length === 0) return null;
    return result.faceLandmarks[0];
  } catch {
    return null;
  }
}

const LEFT_EYE_OUTER = 33;
const LEFT_EYE_INNER = 133;
const RIGHT_EYE_OUTER = 263;
const FOREHEAD = 10;
const NOSE_TIP = 2;
const CHIN = 152;
const LEFT_MOUTH = 61;
const RIGHT_MOUTH = 291;
const LEFT_EAR = 234;
const RIGHT_EAR = 454;

function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function angle(a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const smoothHistory = new Map();

// How long a lost face lock keeps drawing before the filter hides.
// Covers ~4 missed detections at the 70-120ms face cadence (blinks,
// quick turns) without freezing a stale pose on screen indefinitely.
export const LANDMARK_HOLD_MS = 500;

export function isLandmarksFresh(lastAt, now = performance.now(), holdMs = LANDMARK_HOLD_MS) {
  return typeof lastAt === 'number' && Number.isFinite(lastAt) && now - lastAt <= holdMs;
}

export function resetSmoothing(slotKey) {
  smoothHistory.delete(slotKey || 'default');
}

export function smoothLandmarks(landmarks, slotKey) {
  const key = slotKey || 'default';
  const prev = smoothHistory.get(key);
  if (!prev || prev.length !== landmarks.length) {
    smoothHistory.set(key, landmarks.map((l) => ({ ...l })));
    return landmarks;
  }
  // Smooth in place into the stored history: identical values to building
  // a fresh array, without ~500 short-lived objects per detection.
  const alpha = 0.5;
  for (let i = 0; i < prev.length; i++) {
    prev[i].x = lerp(prev[i].x, landmarks[i].x, alpha);
    prev[i].y = lerp(prev[i].y, landmarks[i].y, alpha);
    prev[i].z = lerp(prev[i].z, landmarks[i].z, alpha);
  }
  return prev;
}

// Thin metal frames, faint lens tint, small catchlights: reading glasses,
// not a cartoon disguise. Lens optical centers sit exactly at the image
// center so the anchor math lands them on the eyes.
const GLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">
  <g fill="none" stroke-linecap="round">
    <rect x="24" y="18" width="64" height="44" rx="14" fill="rgba(170,190,215,0.10)" stroke="#26262b" stroke-width="3"/>
    <rect x="112" y="18" width="64" height="44" rx="14" fill="rgba(170,190,215,0.10)" stroke="#26262b" stroke-width="3"/>
    <path d="M88 36 Q100 29 112 36" stroke="#26262b" stroke-width="3"/>
    <path d="M24 36 L8 31" stroke="#26262b" stroke-width="3"/>
    <path d="M176 36 L192 31" stroke="#26262b" stroke-width="3"/>
    <line x1="36" y1="54" x2="58" y2="26" stroke="rgba(255,255,255,0.20)" stroke-width="5"/>
    <line x1="124" y1="54" x2="146" y2="26" stroke="rgba(255,255,255,0.20)" stroke-width="5"/>
    <ellipse cx="90" cy="50" rx="3" ry="5" fill="rgba(210,210,210,0.4)" stroke="none"/>
    <ellipse cx="110" cy="50" rx="3" ry="5" fill="rgba(210,210,210,0.4)" stroke="none"/>
  </g>
</svg>`;

// Wayfarer silhouette: dark gradient lenses with a single diagonal sheen.
const SUNGLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">
  <defs>
    <linearGradient id="pblens" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0%" stop-color="#333945"/>
      <stop offset="55%" stop-color="#1d2129"/>
      <stop offset="100%" stop-color="#121419"/>
    </linearGradient>
  </defs>
  <g fill="none" stroke-linecap="round">
    <rect x="22" y="16" width="66" height="46" rx="10" fill="url(#pblens)" stroke="#0f1013" stroke-width="3.5"/>
    <rect x="112" y="16" width="66" height="46" rx="10" fill="url(#pblens)" stroke="#0f1013" stroke-width="3.5"/>
    <polygon points="32,60 60,18 72,18 44,60" fill="rgba(255,255,255,0.10)" stroke="none"/>
    <polygon points="122,60 150,18 162,18 134,60" fill="rgba(255,255,255,0.10)" stroke="none"/>
    <path d="M88 34 Q100 27 112 34" stroke="#0f1013" stroke-width="3.5"/>
    <path d="M22 34 L6 29" stroke="#0f1013" stroke-width="3.5"/>
    <path d="M178 34 L194 29" stroke="#0f1013" stroke-width="3.5"/>
  </g>
</svg>`;

const TOPHAT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="110" viewBox="0 0 160 110">
  <g>
    <ellipse cx="80" cy="95" rx="72" ry="12" fill="#1a1a1a"/>
    <rect x="30" y="18" width="100" height="78" rx="6" fill="#222"/>
    <rect x="30" y="75" width="100" height="10" rx="2" fill="#7b1a1a"/>
    <rect x="34" y="77" width="92" height="6" rx="1" fill="#a02020" opacity="0.5"/>
    <ellipse cx="80" cy="20" rx="50" ry="8" fill="#2a2a2a"/>
  </g>
</svg>`;

const CROWN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90" viewBox="0 0 180 90">
  <g>
    <polygon points="12,80 28,22 55,50 90,8 125,50 152,22 168,80" fill="#e8b30e" stroke="#c4960a" stroke-width="2.5"/>
    <rect x="12" y="75" width="156" height="14" rx="3" fill="#e8b30e" stroke="#c4960a" stroke-width="2"/>
    <circle cx="28" cy="26" r="4.5" fill="#c62828"/>
    <circle cx="90" cy="12" r="4.5" fill="#1565c0"/>
    <circle cx="152" cy="26" r="4.5" fill="#2e7d32"/>
  </g>
</svg>`;

// Charcoal felt fedora: pinched crown, dark band, wide brim.
const FEDORA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120">
  <g>
    <ellipse cx="100" cy="98" rx="88" ry="15" fill="#201c18" stroke="#131009" stroke-width="2"/>
    <ellipse cx="100" cy="94" rx="70" ry="10" fill="#2e2924" opacity="0.85"/>
    <path d="M58 94 L64 36 Q65 27 74 27 L126 27 Q135 27 136 36 L142 94 Z" fill="#26221e" stroke="#171310" stroke-width="2"/>
    <path d="M88 27 Q100 42 112 27 Q106 31 100 31 Q94 31 88 27Z" fill="#1b1815"/>
    <ellipse cx="100" cy="28" rx="37" ry="7" fill="#332d27"/>
    <rect x="60" y="74" width="80" height="14" fill="#100d0a"/>
    <rect x="94" y="75" width="12" height="12" fill="none" stroke="#8a6d2a" stroke-width="2"/>
    <path d="M70 40 L66 88" stroke="rgba(255,255,255,0.10)" stroke-width="4" stroke-linecap="round"/>
  </g>
</svg>`;

// A worn circlet of small blossoms and leaves in dusty, muted tones.
const FLOWERCROWN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="90" viewBox="0 0 220 90">
  <g>
    <path d="M15 78 Q110 18 205 78" fill="none" stroke="#4a5a3c" stroke-width="6" stroke-linecap="round"/>
    <g>
      <circle cx="42" cy="62" r="6" fill="#c98a8a"/><circle cx="42" cy="62" r="2.2" fill="#7a4a2a"/>
      <circle cx="70" cy="46" r="7" fill="#e3d3bd"/><circle cx="70" cy="46" r="2.4" fill="#8a6d2a"/>
      <circle cx="100" cy="37" r="7.5" fill="#a87b9a"/><circle cx="100" cy="37" r="2.6" fill="#5c3a4a"/>
      <circle cx="130" cy="38" r="7" fill="#d9b36a"/><circle cx="130" cy="38" r="2.4" fill="#7a5c2a"/>
      <circle cx="158" cy="48" r="6.5" fill="#c98a8a"/><circle cx="158" cy="48" r="2.2" fill="#7a4a2a"/>
      <circle cx="183" cy="63" r="6" fill="#e3d3bd"/><circle cx="183" cy="63" r="2.2" fill="#8a6d2a"/>
      <ellipse cx="56" cy="56" rx="7" ry="3.5" fill="#5a6b44" transform="rotate(-30 56 56)"/>
      <ellipse cx="85" cy="42" rx="7" ry="3.5" fill="#4a5a3c" transform="rotate(20 85 42)"/>
      <ellipse cx="115" cy="36" rx="7" ry="3.5" fill="#5a6b44" transform="rotate(-15 115 36)"/>
      <ellipse cx="144" cy="43" rx="7" ry="3.5" fill="#4a5a3c" transform="rotate(25 144 43)"/>
      <ellipse cx="170" cy="56" rx="7" ry="3.5" fill="#5a6b44" transform="rotate(-25 170 56)"/>
    </g>
  </g>
</svg>`;

// Silk bow tie in deep navy with folded wings and a center knot.
const BOWTIE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="70" viewBox="0 0 160 70">
  <defs>
    <linearGradient id="bowg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2c3d55"/>
      <stop offset="100%" stop-color="#141d2b"/>
    </linearGradient>
  </defs>
  <g stroke="#0c1219" stroke-width="2" stroke-linejoin="round">
    <path d="M78 35 L20 12 Q11 9 13 20 L15 50 Q16 60 25 58 L78 35Z" fill="url(#bowg)"/>
    <path d="M82 35 L140 12 Q149 9 147 20 L145 50 Q144 60 135 58 L82 35Z" fill="url(#bowg)"/>
    <path d="M70 30 L28 20 M70 40 L28 50 M90 30 L132 20 M90 40 L132 50" stroke="rgba(255,255,255,0.12)" stroke-width="2"/>
    <rect x="68" y="24" width="24" height="22" rx="5" fill="#1a2433"/>
    <line x1="74" y1="26" x2="74" y2="44" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
  </g>
</svg>`;

// A single gold-rimmed lens with a faint tint and crescent catchlight.
const MONOCLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <g>
    <circle cx="50" cy="50" r="32" fill="rgba(200,215,230,0.08)" stroke="#8a6d2a" stroke-width="4"/>
    <circle cx="50" cy="50" r="32" fill="none" stroke="rgba(255,240,200,0.35)" stroke-width="1.5" stroke-dasharray="40 162" transform="rotate(-50 50 50)"/>
    <path d="M30 38 Q38 28 50 26" stroke="rgba(255,255,255,0.30)" stroke-width="4" fill="none" stroke-linecap="round"/>
    <rect x="46" y="8" width="8" height="12" fill="#8a6d2a"/>
    <circle cx="50" cy="7" r="4" fill="none" stroke="#8a6d2a" stroke-width="2.5"/>
  </g>
</svg>`;

const MUSTACHE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="50" viewBox="0 0 120 50">
  <g fill="#3e2723" stroke="#2a1a10" stroke-width="1.5">
    <path d="M60 8 C48 8 36 14 24 24 C16 31 8 38 12 42 C16 46 28 38 38 28 C48 18 56 14 60 14 C64 14 72 18 82 28 C92 38 104 46 108 42 C112 38 104 31 96 24 C84 14 72 8 60 8Z"/>
  </g>
</svg>`;

const FILTER_SVGS = {
  glasses: GLASSES_SVG,
  sunglasses: SUNGLASSES_SVG,
  monocle: MONOCLE_SVG,
  tophat: TOPHAT_SVG,
  fedora: FEDORA_SVG,
  crown: CROWN_SVG,
  flowercrown: FLOWERCROWN_SVG,
  bowtie: BOWTIE_SVG,
  mustache: MUSTACHE_SVG
};

// Every filter id offered in the picker must resolve to artwork. Exported
// for tests and the asset preview page.
export const FILTER_ART = FILTER_SVGS;

const imageCache = new Map();

function getFilterImage(filterId) {
  if (imageCache.has(filterId)) return imageCache.get(filterId);
  const svg = FILTER_SVGS[filterId];
  if (!svg) return null;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  imageCache.set(filterId, img);
  return img;
}

export function drawFilter(ctx, landmarks, filterId, canvasW, canvasH, cover, slotKey) {
  if (!landmarks || filterId === 'none' || !FILTER_SVGS[filterId]) return;

  const lm = smoothLandmarks(landmarks, slotKey);
  const img = getFilterImage(filterId);
  if (!img || !img.complete) return;

  const c = cover || { x: 0, y: 0, w: canvasW, h: canvasH };

  ctx.save();

  // Eyewear anchors on the eye line itself (outer eye corners), not the
  // nose bridge: lens optical centers are drawn at the artwork center, so
  // they land on the eyes instead of floating above them.
  const EYEWEAR = { glasses: 1.5, sunglasses: 1.6 };
  // Headwear sits at different heights: crowns float high, fedoras sit on
  // the head, flower circlets ride the hairline.
  const HEADWEAR = {
    tophat: { scale: 1.3, lift: 0.35 },
    crown: { scale: 1.3, lift: 0.35 },
    fedora: { scale: 1.25, lift: 0.2 },
    flowercrown: { scale: 1.1, lift: 0.45 }
  };

  if (filterId in EYEWEAR) {
    const leftEye = lm[LEFT_EYE_OUTER];
    const rightEye = lm[RIGHT_EYE_OUTER];

    const eyeWidth = dist(leftEye, rightEye) * Math.max(c.w, c.h);
    const imgW = eyeWidth * EYEWEAR[filterId];
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(leftEye, rightEye);
    const cx = c.x + ((leftEye.x + rightEye.x) / 2) * c.w;
    const cy = c.y + ((leftEye.y + rightEye.y) / 2) * c.h + imgH * 0.03;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId in HEADWEAR) {
    const { scale, lift } = HEADWEAR[filterId];
    const forehead = lm[FOREHEAD];
    const leftEar = lm[LEFT_EAR];
    const rightEar = lm[RIGHT_EAR];

    const faceWidth = dist(leftEar, rightEar) * Math.max(c.w, c.h);
    const imgW = faceWidth * scale;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const cx = c.x + forehead.x * c.w;
    const cy = c.y + forehead.y * c.h - imgH * lift;

    const ang = angle(leftEar, rightEar);
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'monocle') {
    // One gold-rimmed lens over a single eye.
    const outer = lm[LEFT_EYE_OUTER];
    const inner = lm[LEFT_EYE_INNER];

    const eyeSize = dist(outer, inner) * Math.max(c.w, c.h);
    const imgW = eyeSize * 2.6;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(outer, inner);
    const cx = c.x + ((outer.x + inner.x) / 2) * c.w;
    const cy = c.y + ((outer.y + inner.y) / 2) * c.h;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'bowtie') {
    // Below the chin, scaled to the mouth.
    const chin = lm[CHIN];
    const leftMouth = lm[LEFT_MOUTH];
    const rightMouth = lm[RIGHT_MOUTH];

    const mouthWidth = dist(leftMouth, rightMouth) * Math.max(c.w, c.h);
    const imgW = mouthWidth * 2.4;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(leftMouth, rightMouth);
    const cx = c.x + chin.x * c.w;
    const cy = c.y + chin.y * c.h + imgH * 0.75;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'mustache') {
    const noseTip = lm[NOSE_TIP];
    const leftMouth = lm[LEFT_MOUTH];
    const rightMouth = lm[RIGHT_MOUTH];

    const mouthWidth = dist(leftMouth, rightMouth) * Math.max(c.w, c.h);
    const imgW = mouthWidth * 1.4;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(leftMouth, rightMouth);
    const cx = c.x + noseTip.x * c.w + imgH * 0.1;
    const cy = c.y + noseTip.y * c.h + imgH * 0.15;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);
  }

  ctx.restore();
}
