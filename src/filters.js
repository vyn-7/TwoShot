import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';

export const FILTERS = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'sunglasses', label: 'Sunglasses' },
  { id: 'tophat', label: 'Top Hat' },
  { id: 'crown', label: 'Crown' },
  { id: 'bearhood', label: 'Bear Hood' },
  { id: 'partyhat', label: 'Party Hat' },
  { id: 'halo', label: 'Halo' },
  { id: 'catears', label: 'Cat Ears' },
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
  const alpha = 0.5;
  const result = landmarks.map((l, i) => ({
    x: lerp(prev[i].x, l.x, alpha),
    y: lerp(prev[i].y, l.y, alpha),
    z: lerp(prev[i].z, l.z, alpha)
  }));
  smoothHistory.set(key, result);
  return result;
}

const GLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">
  <g fill="none" stroke="#333" stroke-width="3.5" stroke-linecap="round">
    <rect x="18" y="14" width="64" height="48" rx="10" fill="rgba(200,220,255,0.25)" stroke="#444"/>
    <rect x="118" y="14" width="64" height="48" rx="10" fill="rgba(200,220,255,0.25)" stroke="#444"/>
    <path d="M82 38 Q100 30 118 38" stroke="#444"/>
    <path d="M18 38 Q4 36 0 34" stroke="#555"/>
    <path d="M182 38 Q196 36 200 34" stroke="#555"/>
  </g>
</svg>`;

const SUNGLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">
  <defs>
    <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="rgba(40,40,50,0.9)"/>
      <stop offset="100%" stop-color="rgba(20,20,30,0.95)"/>
    </linearGradient>
  </defs>
  <g fill="none" stroke="#222" stroke-width="3" stroke-linecap="round">
    <rect x="14" y="12" width="70" height="48" rx="12" fill="url(#sg)"/>
    <rect x="116" y="12" width="70" height="48" rx="12" fill="url(#sg)"/>
    <path d="M84 36 Q100 28 116 36" stroke="#333"/>
    <path d="M14 36 Q2 34 -2 30" stroke="#444"/>
    <path d="M186 36 Q198 34 202 30" stroke="#444"/>
    <line x1="22" y1="18" x2="72" y2="18" stroke="rgba(255,255,255,0.1)" stroke-width="1.5"/>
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

// A hood that frames the head: round bear ears on top, one continuous
// hood band arching over the skull, open at the chin. No face covering.
const BEARHOOD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="175" viewBox="0 0 220 175">
  <g stroke-linejoin="round">
    <circle cx="52" cy="32" r="27" fill="#7a5c12" stroke="#5d460c" stroke-width="3"/>
    <circle cx="52" cy="32" r="13" fill="#d9b36a"/>
    <circle cx="168" cy="32" r="27" fill="#7a5c12" stroke="#5d460c" stroke-width="3"/>
    <circle cx="168" cy="32" r="13" fill="#d9b36a"/>
    <path d="M22 172 C22 62 58 28 110 28 C162 28 198 62 198 172 L166 172 C166 84 148 58 110 58 C72 58 54 84 54 172 Z"
      fill="#a67c1a" stroke="#7a5c12" stroke-width="3"/>
    <path d="M54 172 C54 84 72 58 110 58 C148 58 166 84 166 172"
      fill="none" stroke="#c49a2a" stroke-width="4" opacity="0.7"/>
  </g>
</svg>`;

const PARTYHAT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="120" viewBox="0 0 140 120">
  <g>
    <polygon points="70,5 120,100 20,100" fill="#e53935" stroke="#c62828" stroke-width="2"/>
    <polygon points="70,5 95,60 45,60" fill="#ef5350" opacity="0.5"/>
    <circle cx="70" cy="5" r="8" fill="#ffc107"/>
    <line x1="35" y1="80" x2="105" y2="80" stroke="#ffc107" stroke-width="3"/>
    <line x1="45" y1="60" x2="95" y2="60" stroke="#43a047" stroke-width="3"/>
    <circle cx="55" cy="90" r="3" fill="#43a047"/>
    <circle cx="85" cy="90" r="3" fill="#1e88e5"/>
  </g>
</svg>`;

const HALO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40" viewBox="0 0 160 40">
  <defs>
    <filter id="hg" x="-20%" y="-50%" width="140%" height="200%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <ellipse cx="80" cy="22" rx="65" ry="14" fill="none" stroke="#ffd54f" stroke-width="5" filter="url(#hg)" opacity="0.9"/>
  <ellipse cx="80" cy="22" rx="65" ry="14" fill="none" stroke="#fff9c4" stroke-width="2" opacity="0.6"/>
</svg>`;

// Wide-based triangles with rounded joins and a visible pink inner ear.
const CATEARS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="110" viewBox="0 0 200 110">
  <g stroke-linejoin="round">
    <path d="M26 106 L46 14 L94 80 Z" fill="#3f3a35" stroke="#241f1b" stroke-width="3"/>
    <path d="M42 88 L50 33 L78 71 Z" fill="#f48fb1"/>
    <path d="M174 106 L154 14 L106 80 Z" fill="#3f3a35" stroke="#241f1b" stroke-width="3"/>
    <path d="M158 88 L150 33 L122 71 Z" fill="#f48fb1"/>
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
  tophat: TOPHAT_SVG,
  crown: CROWN_SVG,
  bearhood: BEARHOOD_SVG,
  partyhat: PARTYHAT_SVG,
  halo: HALO_SVG,
  catears: CATEARS_SVG,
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

  const c = cover || { x: 0, y: 0, w: canvasW, h: canvasH };

  ctx.save();

  if (filterId === 'glasses' || filterId === 'sunglasses') {
    const leftEye = lm[LEFT_EYE_OUTER];
    const rightEye = lm[RIGHT_EYE_OUTER];
    const bridge = lm[NOSE_BRIDGE];

    const eyeWidth = dist(leftEye, rightEye) * Math.max(c.w, c.h);
    // The artwork spans well past the lenses (arms included), so a modest
    // multiple of the outer-eye distance already covers the eyes.
    const imgW = eyeWidth * 1.6;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const ang = angle(leftEye, rightEye);
    const cx = c.x + bridge.x * c.w;
    const cy = c.y + bridge.y * c.h - imgH * 0.05;

    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'tophat' || filterId === 'crown' || filterId === 'partyhat') {
    const forehead = lm[FOREHEAD];
    const leftEar = lm[LEFT_EAR];
    const rightEar = lm[RIGHT_EAR];

    const faceWidth = dist(leftEar, rightEar) * Math.max(c.w, c.h);
    const imgW = faceWidth * 1.3;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const cx = c.x + forehead.x * c.w;
    const cy = c.y + forehead.y * c.h - imgH * 0.35;

    const ang = angle(leftEar, rightEar);
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'bearhood') {
    const forehead = lm[FOREHEAD];
    const leftEar = lm[LEFT_EAR];
    const rightEar = lm[RIGHT_EAR];

    const faceWidth = dist(leftEar, rightEar) * Math.max(c.w, c.h);
    const imgW = faceWidth * 1.8;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const cx = c.x + forehead.x * c.w;
    const cy = c.y + forehead.y * c.h - imgH * 0.25;

    const ang = angle(leftEar, rightEar);
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'halo') {
    const forehead = lm[FOREHEAD];
    const leftEar = lm[LEFT_EAR];
    const rightEar = lm[RIGHT_EAR];

    const faceWidth = dist(leftEar, rightEar) * Math.max(c.w, c.h);
    const imgW = faceWidth * 1.2;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const cx = c.x + forehead.x * c.w;
    // A halo floats clearly above the head, not grazing the forehead.
    const cy = c.y + forehead.y * c.h - imgH * 1.15;

    ctx.translate(cx, cy);
    ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  } else if (filterId === 'catears') {
    const forehead = lm[FOREHEAD];
    const leftEar = lm[LEFT_EAR];
    const rightEar = lm[RIGHT_EAR];

    const faceWidth = dist(leftEar, rightEar) * Math.max(c.w, c.h);
    const imgW = faceWidth * 1.5;
    const imgH = imgW * (img.naturalHeight / img.naturalWidth);

    const cx = c.x + forehead.x * c.w;
    const cy = c.y + forehead.y * c.h - imgH * 0.3;

    const ang = angle(leftEar, rightEar);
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
