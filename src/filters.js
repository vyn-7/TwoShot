import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';

export const FILTERS = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'sunglasses', label: 'Sunglasses' },
  { id: 'heart', label: 'Heart' },
  { id: 'tophat', label: 'Top Hat' },
  { id: 'crown', label: 'Crown' },
  { id: 'mustache', label: 'Mustache' }
];

let landmarkerInstance = null;
let loadingPromise = null;

export async function createFaceLandmarker() {
  if (landmarkerInstance) return landmarkerInstance;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
    landmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false
    });
    return landmarkerInstance;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    landmarkerInstance = null;
    loadingPromise = null;
    throw err;
  }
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

// Landmark indices
const NOSE_BRIDGE = 168;
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;
const FOREHEAD = 10;
const NOSE_TIP = 2;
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

// Exponential smoothing to reduce landmark jitter
const smoothHistory = new Map();

function smoothLandmarks(landmarks, slotKey) {
  const key = slotKey || 'default';
  const prev = smoothHistory.get(key);
  if (!prev || prev.length !== landmarks.length) {
    smoothHistory.set(key, landmarks.map((l) => ({ ...l })));
    return landmarks;
  }
  const alpha = 0.5;
  const result = landmarks.map((l, i) => ({
    x: lerp(prev[i].x, l.x, alpha),
    y: lerp(prev[i].y, l.y, alpha),
    z: lerp(prev[i].z, l.z, alpha)
  }));
  smoothHistory.set(key, result);
  return result;
}

// SVG filter images as data URIs — no external files needed
const GLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">
  <g fill="none" stroke="#222" stroke-width="4" stroke-linecap="round">
    <rect x="15" y="15" width="70" height="50" rx="12" fill="rgba(180,220,255,0.3)"/>
    <rect x="115" y="15" width="70" height="50" rx="12" fill="rgba(180,220,255,0.3)"/>
    <path d="M85 40 Q100 30 115 40"/>
    <path d="M15 40 Q0 38 -5 35"/>
    <path d="M185 40 Q200 38 205 35"/>
  </g>
</svg>`;

const SUNGLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">
  <g fill="none" stroke="#111" stroke-width="4" stroke-linecap="round">
    <rect x="10" y="12" width="75" height="52" rx="14" fill="rgba(20,20,30,0.85)"/>
    <rect x="115" y="12" width="75" height="52" rx="14" fill="rgba(20,20,30,0.85)"/>
    <path d="M85 38 Q100 28 115 38"/>
    <path d="M10 38 Q-2 36 -6 32"/>
    <path d="M190 38 Q202 36 206 32"/>
  </g>
  <line x1="20" y1="18" x2="75" y2="18" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
</svg>`;

const HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <g fill="none" stroke="#c2185b" stroke-width="3.5" stroke-linecap="round">
    <path d="M100 85 C60 60 10 45 10 25 C10 10 30 2 50 10 C70 18 90 35 100 50 C110 35 130 18 150 10 C170 2 190 10 190 25 C190 45 140 60 100 85Z" fill="rgba(236,64,122,0.35)"/>
    <path d="M85 50 Q100 38 115 50"/>
  </g>
</svg>`;

const TOPHAT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120">
  <g>
    <ellipse cx="80" cy="100" rx="75" ry="15" fill="#111"/>
    <rect x="25" y="15" width="110" height="88" rx="8" fill="#1a1a1a"/>
    <rect x="25" y="80" width="110" height="12" rx="2" fill="#8b1a1a"/>
    <rect x="30" y="82" width="100" height="8" rx="2" fill="#c62828" opacity="0.6"/>
    <ellipse cx="80" cy="18" rx="55" ry="10" fill="#222"/>
  </g>
</svg>`;

const CROWN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="100" viewBox="0 0 180 100">
  <g>
    <polygon points="10,85 25,25 55,55 90,10 125,55 155,25 170,85" fill="#ffc107" stroke="#f57f17" stroke-width="3"/>
    <rect x="10" y="80" width="160" height="18" rx="3" fill="#ffc107" stroke="#f57f17" stroke-width="2"/>
    <circle cx="25" cy="28" r="5" fill="#e53935"/>
    <circle cx="90" cy="13" r="5" fill="#1e88e5"/>
    <circle cx="155" cy="28" r="5" fill="#43a047"/>
  </g>
</svg>`;

const MUSTACHE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="60" viewBox="0 0 140 60">
  <g fill="#3e2723" stroke="#2e1a0e" stroke-width="1">
    <path d="M70 10 C50 10 30 15 15 30 C5 40 0 45 5 48 C10 52 25 45 35 35 C45 25 60 18 70 18 C80 18 95 25 105 35 C115 45 130 52 135 48 C140 45 135 40 125 30 C110 15 90 10 70 10Z"/>
  </g>
</svg>`;

const FILTER_SVGS = {
  glasses: GLASSES_SVG,
  sunglasses: SUNGLASSES_SVG,
  heart: HEART_SVG,
  tophat: TOPHAT_SVG,
  crown: CROWN_SVG,
  mustache: MUSTACHE_SVG
};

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

  // Map normalized landmarks (0..1 relative to video) through the fitCover
  // transform so they land on the correct spot on the slot canvas.
  // cover = { x, y, w, h } from fitCover(videoW, videoH, canvasW, canvasH)
  const c = cover || { x: 0, y: 0, w: canvasW, h: canvasH };

  ctx.save();

  if (filterId === 'glasses' || filterId === 'sunglasses' || filterId === 'heart') {
    const bridge = lm[NOSE_BRIDGE];
    const leftEye = lm[LEFT_EYE_OUTER];
    const rightEye = lm[RIGHT_EYE_OUTER];

    // Distances between landmarks are in normalized video space; scale by
    // the fitCover dimensions to get slot-canvas pixels.
    const eyeWidth = dist(leftEye, rightEye) * Math.max(c.w, c.h);
    const imgW = eyeWidth * 2.8;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(leftEye, rightEye);
    const cx = c.x + bridge.x * c.w;
    const cy = c.y + bridge.y * c.h - imgH * 0.1;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'tophat' || filterId === 'crown') {
    const forehead = lm[FOREHEAD];
    const leftEar = lm[LEFT_EAR];
    const rightEar = lm[RIGHT_EAR];

    const faceWidth = dist(leftEar, rightEar) * Math.max(c.w, c.h);
    const imgW = faceWidth * 1.4;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const cx = c.x + forehead.x * c.w;
    const cy = c.y + forehead.y * c.h - imgH * 0.35;

    const ang = angle(leftEar, rightEar);
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'mustache') {
    const noseTip = lm[NOSE_TIP];
    const leftMouth = lm[LEFT_MOUTH];
    const rightMouth = lm[RIGHT_MOUTH];

    const mouthWidth = dist(leftMouth, rightMouth) * Math.max(c.w, c.h);
    const imgW = mouthWidth * 1.6;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(leftMouth, rightMouth);
    const cx = c.x + noseTip.x * c.w + imgH * 0.15;
    const cy = c.y + noseTip.y * c.h + imgH * 0.2;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);
  }

  ctx.restore();
}
