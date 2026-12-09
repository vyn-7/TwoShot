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
  { id: 'mustache', label: 'Mustache' },
  { id: 'starglasses', label: 'Star Glasses' },
  { id: 'heartglasses', label: 'Heart Glasses' },
  { id: 'catears', label: 'Cat Ears' },
  { id: 'bunnyears', label: 'Bunny Ears' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'piratehat', label: 'Pirate Hat' },
  { id: 'wizardhat', label: 'Wizard Hat' },
  { id: 'partyhat', label: 'Party Hat' },
  { id: 'beard', label: 'Beard' },
  { id: 'goatee', label: 'Goatee' },
  { id: 'eyepatch', label: 'Eye Patch' },
  { id: 'clownglasses', label: 'Clown Glasses' },
  { id: 'roundglasses', label: 'Round Glasses' },
  { id: 'aviators', label: 'Aviators' },
  { id: 'nerdglasses', label: 'Nerd Glasses' },
  { id: 'horns', label: 'Horns' },
  { id: 'halo', label: 'Halo' },
  { id: 'devilhorns', label: 'Devil Horns' },
  { id: 'antennae', label: 'Antennae' },
  { id: 'mouseears', label: 'Mouse Ears' },
  { id: 'bearears', label: 'Bear Ears' },
  { id: 'foxeears', label: 'Fox Ears' },
  { id: 'piratebandana', label: 'Pirate Bandana' },
  { id: 'ninjamask', label: 'Ninja Mask' },
  { id: 'zorromask', label: 'Zorro Mask' },
  { id: 'banditmask', label: 'Bandit Mask' },
  { id: 'fancymustache', label: 'Fancy Mustache' },
  { id: 'muttonchops', label: 'Mutton Chops' },
  { id: 'sideburns', label: 'Sideburns' },
  { id: 'freckles', label: 'Freckles' },
  { id: 'beautymark', label: 'Beauty Mark' },
  { id: 'blush', label: 'Blush' },
  { id: 'eyebrows', label: 'Bold Brows' },
  { id: 'lashes', label: 'Long Lashes' },
  { id: 'snowflakes', label: 'Snowflakes' },
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'hearts', label: 'Hearts' },
  { id: 'stars', label: 'Stars' },
  { id: 'confetti', label: 'Confetti' },
  { id: 'vampire', label: 'Vampire Fangs' },
  { id: 'zombie', label: 'Zombie' },
  { id: 'robot', label: 'Robot Visor' },
  { id: 'cybereye', label: 'Cyber Eye' },
  { id: 'third_eye', label: 'Third Eye' },
  { id: 'eyemask', label: 'Sleep Mask' },
  { id: 'bandana', label: 'Bandana' },
  { id: 'cowboyhat', label: 'Cowboy Hat' },
  { id: 'beret', label: 'Beret' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'santa', label: 'Santa Hat' },
  { id: 'reindeer', label: 'Reindeer Antlers' },
  { id: 'elfears', label: 'Elf Ears' },
  { id: 'witchhat', label: 'Witch Hat' },
  { id: 'pumpkin', label: 'Pumpkin' },
  { id: 'ghost', label: 'Ghost' },
  { id: 'angelwings', label: 'Angel Wings' },
  { id: 'demonwings', label: 'Demon Wings' },
  { id: 'fairywings', label: 'Fairy Wings' }
];

// The picker groups props the way people look for them. Every id in FILTERS
// (except "none") must appear in exactly one category — covered by a test.
export const FILTER_CATEGORIES = [
  {
    id: 'eyewear',
    label: 'Eyes',
    ids: [
      'glasses', 'sunglasses', 'monocle', 'starglasses', 'heartglasses',
      'clownglasses', 'roundglasses', 'aviators', 'nerdglasses', 'eyepatch',
      'eyemask', 'cybereye', 'third_eye'
    ]
  },
  {
    id: 'headwear',
    label: 'Headwear',
    ids: [
      'tophat', 'fedora', 'crown', 'flowercrown', 'catears', 'bunnyears',
      'headphones', 'piratehat', 'wizardhat', 'partyhat', 'horns', 'halo',
      'devilhorns', 'antennae', 'mouseears', 'bearears', 'foxeears',
      'piratebandana', 'ninjamask', 'zorromask', 'banditmask', 'bandana',
      'cowboyhat', 'beret', 'beanie', 'santa', 'reindeer', 'elfears', 'witchhat'
    ]
  },
  {
    id: 'face',
    label: 'Face',
    ids: [
      'bowtie', 'mustache', 'beard', 'goatee', 'fancymustache', 'muttonchops',
      'sideburns', 'freckles', 'beautymark', 'blush', 'eyebrows', 'lashes',
      'vampire', 'zombie'
    ]
  },
  {
    id: 'effects',
    label: 'Effects',
    ids: [
      'snowflakes', 'sparkles', 'hearts', 'stars', 'confetti', 'robot',
      'pumpkin', 'ghost', 'angelwings', 'demonwings', 'fairywings'
    ]
  }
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

// Star-shaped party glasses: gold frames, star lenses.
const STAR_GLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="90" viewBox="0 0 200 90">
  <g fill="none" stroke-linecap="round">
    <polygon points="50,20 55,35 70,35 58,45 62,60 50,52 38,60 42,45 30,35 45,35" fill="#ffd700" stroke="#b8860b" stroke-width="2.5"/>
    <polygon points="150,20 155,35 170,35 158,45 162,60 150,52 138,60 142,45 130,35 145,35" fill="#ffd700" stroke="#b8860b" stroke-width="2.5"/>
    <path d="M90 42 Q100 36 110 42" stroke="#b8860b" stroke-width="3"/>
    <path d="M30 42 L10 36" stroke="#b8860b" stroke-width="3"/>
    <path d="M170 42 L190 36" stroke="#b8860b" stroke-width="3"/>
  </g>
</svg>`;

// Heart-shaped party glasses: rose-gold frames, translucent heart lenses.
const HEART_GLASSES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="90" viewBox="0 0 200 90">
  <g stroke-linecap="round" stroke-linejoin="round">
    <path d="M50 20 C39 7 22 12 22 28 C22 42 36 48 50 60 C64 48 78 42 78 28 C78 12 61 7 50 20Z" fill="rgba(210,113,137,.22)" stroke="#9b5364" stroke-width="2.5"/>
    <path d="M150 20 C139 7 122 12 122 28 C122 42 136 48 150 60 C164 48 178 42 178 28 C178 12 161 7 150 20Z" fill="rgba(210,113,137,.22)" stroke="#9b5364" stroke-width="2.5"/>
    <path d="M78 36 Q100 27 122 36" fill="none" stroke="#9b5364" stroke-width="3"/>
    <path d="M22 34 L8 28M178 34l14-6" fill="none" stroke="#9b5364" stroke-width="3"/>
    <path d="M30 22 Q40 15 48 20M130 22q10-7 18-2" fill="none" stroke="#f7d6dc" stroke-width="2.5" opacity=".7"/>
  </g>
</svg>`;

// Pointed cat-ear headband: sleek black ears with pink inner.
const CAT_EARS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100">
  <g>
    <path d="M30 70 L20 20 L50 40 Z" fill="#1a1a1a" stroke="#333" stroke-width="1.5"/>
    <path d="M35 60 L28 30 L42 45 Z" fill="#e8a0a0" stroke="none"/>
    <path d="M130 70 L140 20 L110 40 Z" fill="#1a1a1a" stroke="#333" stroke-width="1.5"/>
    <path d="M125 60 L132 30 L118 45 Z" fill="#e8a0a0" stroke="none"/>
    <rect x="40" y="72" width="80" height="8" rx="3" fill="#222"/>
  </g>
</svg>`;

// Playful bunny-ear headband: white ears with pink inner, bow.
const BUNNY_EARS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="110" viewBox="0 0 160 110">
  <g>
    <ellipse cx="40" cy="35" rx="14" ry="35" fill="#f8f4f0" stroke="#ccc8c0" stroke-width="2" transform="rotate(-10 40 35)"/>
    <ellipse cx="120" cy="35" rx="14" ry="35" fill="#f8f4f0" stroke="#ccc8c0" stroke-width="2" transform="rotate(10 120 35)"/>
    <ellipse cx="42" cy="40" rx="7" ry="18" fill="#f8c8d8" transform="rotate(-10 42 40)"/>
    <ellipse cx="118" cy="40" rx="7" ry="18" fill="#f8c8d8" transform="rotate(10 118 40)"/>
    <rect x="55" y="75" width="50" height="14" rx="3" fill="#f0e6e6"/>
    <circle cx="80" cy="82" r="5" fill="#f8c8d8"/>
  </g>
</svg>`;

const MUSTACHE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="50" viewBox="0 0 120 50">
  <g fill="#3e2723" stroke="#2a1a10" stroke-width="1.5">
    <path d="M60 8 C48 8 36 14 24 24 C16 31 8 38 12 42 C16 46 28 38 38 28 C48 18 56 14 60 14 C64 14 72 18 82 28 C92 38 104 46 108 42 C112 38 104 31 96 24 C84 14 72 8 60 8Z"/>
  </g>
</svg>`;

const makeGeneratedSvg = (kind, color = '#555b66') => {
  const wrap = (w, h, body) => `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`;
  if (kind === 'headphones') return wrap(220, 150, `<path d='M35 112V78a75 75 0 0 1 150 0v34' fill='none' stroke='${color}' stroke-width='12'/><rect x='24' y='82' width='34' height='58' rx='14' fill='${color}'/><rect x='162' y='82' width='34' height='58' rx='14' fill='${color}'/><path d='M42 98h22M156 98h22' stroke='#d8dde8' stroke-width='4' opacity='.45'/>`);
  if (kind === 'hat') return wrap(220, 160, `<ellipse cx='110' cy='132' rx='92' ry='18' fill='${color}' opacity='.95'/><path d='M55 125L72 34Q110 18 148 34l17 91Z' fill='${color}'/><path d='M61 101h98v18H61z' fill='#202028' opacity='.7'/><path d='M79 45l22 18M132 45l-20 18' stroke='#f2d58a' stroke-width='3' opacity='.55'/>`);
  if (kind === 'beard') return wrap(180, 170, `<path d='M48 62Q58 42 90 52q32-10 42 10l-4 42q-8 38-38 52-30-14-38-52Z' fill='${color}' opacity='.9'/><path d='M69 91q21 14 42 0' fill='none' stroke='#ffffff' stroke-width='3' opacity='.18'/>`);
  if (kind === 'goatee') return wrap(140, 130, `<path d='M48 42Q70 28 92 42v22q-2 31-22 45-20-14-22-45Z' fill='${color}'/><path d='M51 61h38' stroke='#ffffff' stroke-width='3' opacity='.15'/>`);
  if (kind === 'glasses') return wrap(200, 90, `<g fill='rgba(120,160,190,.12)' stroke='${color}' stroke-width='4' stroke-linecap='round'><rect x='24' y='22' width='64' height='42' rx='${'round'}'/><rect x='112' y='22' width='64' height='42' rx='${'round'}'/><path d='M88 40Q100 32 112 40M24 38L8 32M176 38l16-6'/></g>`);
  if (kind === 'eyepatch') return wrap(200, 100, `<path d='M18 48Q100 24 182 48' fill='none' stroke='${color}' stroke-width='6'/><path d='M48 28h52v38H48z' rx='8' fill='${color}'/><circle cx='74' cy='46' r='4' fill='#17191f'/>`);
  if (kind === 'horns') return wrap(190, 140, `<path d='M30 116Q12 48 44 16q-5 48 18 82M160 116q18-68-14-100 5 48-18 82' fill='${color}'/><path d='M42 98Q95 82 148 98' fill='none' stroke='#2c2b31' stroke-width='7'/>`);
  if (kind === 'halo') return wrap(190, 110, `<ellipse cx='95' cy='54' rx='70' ry='18' fill='none' stroke='${color}' stroke-width='9'/><ellipse cx='95' cy='54' rx='52' ry='10' fill='none' stroke='#fff3bd' stroke-width='3' opacity='.65'/>`);
  if (kind === 'antennae') return wrap(190, 140, `<path d='M66 112L48 28M124 112l18-84' stroke='${color}' stroke-width='6' stroke-linecap='round'/><circle cx='48' cy='24' r='10' fill='#f6c84c'/><circle cx='142' cy='24' r='10' fill='#f6c84c'/>`);
  if (kind === 'ears') return wrap(190, 130, `<path d='M20 102Q18 30 54 18q20 8 16 42L58 104M170 102q2-72-34-84-20 8-16 42l12 42' fill='${color}'/><path d='M40 42q14-10 20 10M150 42q-14-10-20 10' fill='none' stroke='#e6a3a5' stroke-width='8' stroke-linecap='round'/>`);
  if (kind === 'mask') return wrap(220, 130, `<path d='M30 58Q110 28 190 58v26q-12 28-80 30-68-2-80-30Z' fill='${color}' opacity='.88'/><path d='M44 62q22-12 42 0M134 62q22-12 42 0' fill='none' stroke='#202028' stroke-width='5'/>`);
  if (kind === 'facial') return wrap(180, 150, `<g fill='${color}'><circle cx='48' cy='58' r='4'/><circle cx='70' cy='68' r='3'/><circle cx='120' cy='68' r='3'/><circle cx='142' cy='58' r='4'/><path d='M62 105q28 14 56 0' fill='none' stroke='${color}' stroke-width='5' stroke-linecap='round'/></g>`);
  if (kind === 'particles') return wrap(240, 190, `<g fill='${color}' opacity='.9'><path d='M32 40l5 12 12 5-12 5-5 12-5-12-12-5 12-5Z'/><path d='M196 58l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z'/><path d='M120 132l6 14 14 6-14 6-6 14-6-14-14-6 14-6Z'/></g>`);
  if (kind === 'fangs') return wrap(150, 90, `<path d='M48 22h54l-8 48-19-34-19 34Z' fill='${color}'/><path d='M48 22L34 12M102 22l14-10' stroke='#ffffff' stroke-width='3' opacity='.6'/>`);
  if (kind === 'robot') return wrap(220, 110, `<path d='M28 40h164v42H28z' fill='${color}' opacity='.82'/><path d='M52 52h116v18H52z' fill='#b7f4ff' opacity='.65'/><circle cx='70' cy='61' r='7' fill='#fff'/><circle cx='150' cy='61' r='7' fill='#fff'/>`);
  if (kind === 'eye') return wrap(160, 110, `<path d='M18 56Q80 18 142 56 80 94 18 56Z' fill='#f7f4ea' stroke='${color}' stroke-width='6'/><circle cx='80' cy='56' r='22' fill='${color}'/><circle cx='80' cy='56' r='8' fill='#111827'/>`);
  if (kind === 'wings') return wrap(300, 170, `<path d='M145 86Q78 18 10 46q42 10 70 48-44-4-62 26 50 5 84 20-40 8-48 30h102Z' fill='${color}' opacity='.78'/><path d='M155 86q67-68 135-40-42 10-70 48 44-4 62 26-50 5-84 20 40 8 48 30H155Z' fill='${color}' opacity='.78'/>`);
  if (kind === 'head') return wrap(190, 150, `<ellipse cx='95' cy='82' rx='58' ry='54' fill='${color}' opacity='.82'/><path d='M55 72q40-28 80 0M68 92q27 18 54 0' fill='none' stroke='#202028' stroke-width='5' opacity='.7'/>`);
  return wrap(200, 120, `<circle cx='100' cy='60' r='34' fill='${color}' opacity='.55'/>`);
};
const EXTRA_FILTER_SVGS = {
  HEADPHONES_SVG: makeGeneratedSvg('headphones', '#20232b'),
  PIRATE_HAT_SVG: makeGeneratedSvg('hat', '#22232b'),
  WIZARD_HAT_SVG: makeGeneratedSvg('hat', '#3d2b68'),
  PARTY_HAT_SVG: makeGeneratedSvg('hat', '#d85d78'),
  BEARD_SVG: makeGeneratedSvg('beard', '#4a3028'),
  GOATEE_SVG: makeGeneratedSvg('goatee', '#4a3028'),
  EYE_PATCH_SVG: makeGeneratedSvg('eyepatch', '#17191f'),
  CLOWN_GLASSES_SVG: makeGeneratedSvg('glasses', '#d14c68'),
  ROUND_GLASSES_SVG: makeGeneratedSvg('glasses', '#92733d'),
  AVIATORS_SVG: makeGeneratedSvg('glasses', '#68727d'),
  NERD_GLASSES_SVG: makeGeneratedSvg('glasses', '#303743'),
  HORNS_SVG: makeGeneratedSvg('horns', '#b8834e'),
  HALO_SVG: makeGeneratedSvg('halo', '#e2b84b'),
  DEVIL_HORNS_SVG: makeGeneratedSvg('horns', '#7c2837'),
  ANTENNAE_SVG: makeGeneratedSvg('antennae', '#2b6e85'),
  MOUSE_EARS_SVG: makeGeneratedSvg('ears', '#24252c'),
  BEAR_EARS_SVG: makeGeneratedSvg('ears', '#6d4b38'),
  FOX_EARS_SVG: makeGeneratedSvg('ears', '#bd5d32'),
  PIRATE_BANDANA_SVG: makeGeneratedSvg('mask', '#8e2732'),
  NINJA_MASK_SVG: makeGeneratedSvg('mask', '#1c2028'),
  ZORRO_MASK_SVG: makeGeneratedSvg('mask', '#171923'),
  BANDIT_MASK_SVG: makeGeneratedSvg('mask', '#252833'),
  FANCY_MUSTACHE_SVG: makeGeneratedSvg('facial', '#35241f'),
  MUTTON_CHOPS_SVG: makeGeneratedSvg('facial', '#3b2a25'),
  SIDEBURNS_SVG: makeGeneratedSvg('facial', '#3b2a25'),
  FRECKLES_SVG: makeGeneratedSvg('facial', '#a45b43'),
  BEAUTY_MARK_SVG: makeGeneratedSvg('facial', '#2c2020'),
  BLUSH_SVG: makeGeneratedSvg('facial', '#d78282'),
  EYEBROWS_SVG: makeGeneratedSvg('facial', '#2b2325'),
  LASHES_SVG: makeGeneratedSvg('facial', '#16151a'),
  SNOWFLAKES_SVG: makeGeneratedSvg('particles', '#d9f2ff'),
  SPARKLES_SVG: makeGeneratedSvg('particles', '#f7d56a'),
  HEARTS_SVG: makeGeneratedSvg('particles', '#d96c83'),
  STARS_SVG: makeGeneratedSvg('particles', '#f3c969'),
  CONFETTI_SVG: makeGeneratedSvg('particles', '#8bd0c5'),
  VAMPIRE_SVG: makeGeneratedSvg('fangs', '#f2e9dc'),
  ZOMBIE_SVG: makeGeneratedSvg('facial', '#719b75'),
  ROBOT_SVG: makeGeneratedSvg('robot', '#3c6e80'),
  CYBER_EYE_SVG: makeGeneratedSvg('eye', '#3ed5d0'),
  THIRD_EYE_SVG: makeGeneratedSvg('eye', '#8c63c7'),
  EYE_MASK_SVG: makeGeneratedSvg('mask', '#303a55'),
  BANDANA_SVG: makeGeneratedSvg('mask', '#3e7090'),
  COWBOY_HAT_SVG: makeGeneratedSvg('hat', '#9b6b3f'),
  BERET_SVG: makeGeneratedSvg('hat', '#9b3548'),
  BEANIE_SVG: makeGeneratedSvg('hat', '#3d6680'),
  SANTA_SVG: makeGeneratedSvg('hat', '#a92e3a'),
  REINDEER_SVG: makeGeneratedSvg('antennae', '#9a5e3b'),
  ELF_EARS_SVG: makeGeneratedSvg('ears', '#4e8b72'),
  WITCH_HAT_SVG: makeGeneratedSvg('hat', '#27243b'),
  PUMPKIN_SVG: makeGeneratedSvg('head', '#d87932'),
  GHOST_SVG: makeGeneratedSvg('head', '#d8e3e9'),
  ANGEL_WINGS_SVG: makeGeneratedSvg('wings', '#f2eee4'),
  DEMON_WINGS_SVG: makeGeneratedSvg('wings', '#5c283a'),
  FAIRY_WINGS_SVG: makeGeneratedSvg('wings', '#9ed7d5')
};
const {
  HEADPHONES_SVG, PIRATE_HAT_SVG, WIZARD_HAT_SVG, PARTY_HAT_SVG,
  BEARD_SVG, GOATEE_SVG, EYE_PATCH_SVG, CLOWN_GLASSES_SVG,
  ROUND_GLASSES_SVG, AVIATORS_SVG, NERD_GLASSES_SVG, HORNS_SVG,
  HALO_SVG, DEVIL_HORNS_SVG, ANTENNAE_SVG, MOUSE_EARS_SVG,
  BEAR_EARS_SVG, FOX_EARS_SVG, PIRATE_BANDANA_SVG, NINJA_MASK_SVG,
  ZORRO_MASK_SVG, BANDIT_MASK_SVG, FANCY_MUSTACHE_SVG,
  MUTTON_CHOPS_SVG, SIDEBURNS_SVG, FRECKLES_SVG, BEAUTY_MARK_SVG,
  BLUSH_SVG, EYEBROWS_SVG, LASHES_SVG, SNOWFLAKES_SVG, SPARKLES_SVG,
  HEARTS_SVG, STARS_SVG, CONFETTI_SVG, VAMPIRE_SVG, ZOMBIE_SVG,
  ROBOT_SVG, CYBER_EYE_SVG, THIRD_EYE_SVG, EYE_MASK_SVG, BANDANA_SVG,
  COWBOY_HAT_SVG, BERET_SVG, BEANIE_SVG, SANTA_SVG, REINDEER_SVG,
  ELF_EARS_SVG, WITCH_HAT_SVG, PUMPKIN_SVG, GHOST_SVG, ANGEL_WINGS_SVG,
  DEMON_WINGS_SVG, FAIRY_WINGS_SVG
} = EXTRA_FILTER_SVGS;

const FILTER_SVGS = {
  glasses: GLASSES_SVG,
  sunglasses: SUNGLASSES_SVG,
  monocle: MONOCLE_SVG,
  tophat: TOPHAT_SVG,
  fedora: FEDORA_SVG,
  crown: CROWN_SVG,
  flowercrown: FLOWERCROWN_SVG,
  bowtie: BOWTIE_SVG,
  mustache: MUSTACHE_SVG,
  starglasses: STAR_GLASSES_SVG,
  heartglasses: HEART_GLASSES_SVG,
  catears: CAT_EARS_SVG,
  bunnyears: BUNNY_EARS_SVG,
  headphones: HEADPHONES_SVG,
  piratehat: PIRATE_HAT_SVG,
  wizardhat: WIZARD_HAT_SVG,
  partyhat: PARTY_HAT_SVG,
  beard: BEARD_SVG,
  goatee: GOATEE_SVG,
  eyepatch: EYE_PATCH_SVG,
  clownglasses: CLOWN_GLASSES_SVG,
  roundglasses: ROUND_GLASSES_SVG,
  aviators: AVIATORS_SVG,
  nerdglasses: NERD_GLASSES_SVG,
  horns: HORNS_SVG,
  halo: HALO_SVG,
  devilhorns: DEVIL_HORNS_SVG,
  antennae: ANTENNAE_SVG,
  mouseears: MOUSE_EARS_SVG,
  bearears: BEAR_EARS_SVG,
  foxeears: FOX_EARS_SVG,
  piratebandana: PIRATE_BANDANA_SVG,
  ninjamask: NINJA_MASK_SVG,
  zorromask: ZORRO_MASK_SVG,
  banditmask: BANDIT_MASK_SVG,
  fancymustache: FANCY_MUSTACHE_SVG,
  muttonchops: MUTTON_CHOPS_SVG,
  sideburns: SIDEBURNS_SVG,
  freckles: FRECKLES_SVG,
  beautymark: BEAUTY_MARK_SVG,
  blush: BLUSH_SVG,
  eyebrows: EYEBROWS_SVG,
  lashes: LASHES_SVG,
  snowflakes: SNOWFLAKES_SVG,
  sparkles: SPARKLES_SVG,
  hearts: HEARTS_SVG,
  stars: STARS_SVG,
  confetti: CONFETTI_SVG,
  vampire: VAMPIRE_SVG,
  zombie: ZOMBIE_SVG,
  robot: ROBOT_SVG,
  cybereye: CYBER_EYE_SVG,
  third_eye: THIRD_EYE_SVG,
  eyemask: EYE_MASK_SVG,
  bandana: BANDANA_SVG,
  cowboyhat: COWBOY_HAT_SVG,
  beret: BERET_SVG,
  beanie: BEANIE_SVG,
  santa: SANTA_SVG,
  reindeer: REINDEER_SVG,
  elfears: ELF_EARS_SVG,
  witchhat: WITCH_HAT_SVG,
  pumpkin: PUMPKIN_SVG,
  ghost: GHOST_SVG,
  angelwings: ANGEL_WINGS_SVG,
  demonwings: DEMON_WINGS_SVG,
  fairywings: FAIRY_WINGS_SVG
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

const EYEWEAR_FILTERS = new Set(['glasses', 'sunglasses', 'starglasses', 'heartglasses', 'clownglasses', 'roundglasses', 'aviators', 'nerdglasses']);
const HEADWEAR_FILTERS = new Set([
  'tophat', 'fedora', 'crown', 'flowercrown', 'catears', 'bunnyears', 'headphones',
  'piratehat', 'wizardhat', 'partyhat', 'horns', 'halo', 'devilhorns', 'antennae',
  'mouseears', 'bearears', 'foxears', 'cowboyhat', 'beret', 'beanie', 'santa',
  'reindeer', 'elfears', 'witchhat'
]);
const MOUTH_FILTERS = new Set(['bowtie', 'mustache', 'fancymustache']);
const PARTICLE_FILTERS = new Set(['snowflakes', 'sparkles', 'hearts', 'stars', 'confetti']);
const WING_FILTERS = new Set(['angelwings', 'demonwings', 'fairywings']);
const MASK_FILTERS = new Set(['piratebandana', 'ninjamask', 'zorromask', 'banditmask', 'eyemask', 'bandana']);
const FACIAL_FILTERS = new Set([
  'beard', 'goatee', 'muttonchops', 'sideburns', 'freckles', 'beautymark',
  'blush', 'eyebrows', 'lashes', 'zombie'
]);
const SPECIAL_FACE_FILTERS = new Set(['pumpkin', 'ghost', 'robot', 'vampire', 'cybereye', 'third_eye']);

export function drawFilter(ctx, landmarks, filterId, canvasW, canvasH, cover, slotKey) {
  if (!landmarks || landmarks.length < 455 || filterId === 'none' || !FILTER_SVGS[filterId]) return;

  const lm = smoothLandmarks(landmarks, slotKey);
  const img = getFilterImage(filterId);
  if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return;

  const c = cover || { x: 0, y: 0, w: canvasW, h: canvasH };
  const point = (index) => ({ x: c.x + lm[index].x * c.w, y: c.y + lm[index].y * c.h });
  const pixelDistance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const pixelAngle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const ratio = img.naturalHeight / img.naturalWidth;

  const leftEye = point(LEFT_EYE_OUTER);
  const rightEye = point(RIGHT_EYE_OUTER);
  const leftEyeInner = point(LEFT_EYE_INNER);
  const forehead = point(FOREHEAD);
  const nose = point(NOSE_TIP);
  const chin = point(CHIN);
  const leftEar = point(LEFT_EAR);
  const rightEar = point(RIGHT_EAR);
  const leftMouth = point(LEFT_MOUTH);
  const rightMouth = point(RIGHT_MOUTH);
  const eyeWidth = pixelDistance(leftEye, rightEye);
  const faceWidth = pixelDistance(leftEar, rightEar);
  const faceHeight = pixelDistance(forehead, chin);
  const faceCenter = midpoint(forehead, chin);
  const mouthCenter = midpoint(leftMouth, rightMouth);
  const faceAngle = pixelAngle(leftEar, rightEar);

  const drawAsset = ({ center, width, rotation = 0, alpha = 1 }) => {
    const height = width * ratio;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(center.x, center.y);
    ctx.rotate(rotation);
    ctx.drawImage(img, -width / 2, -height / 2, width, height);
    ctx.restore();
  };

  ctx.save();
  try {
    if (EYEWEAR_FILTERS.has(filterId)) {
      const scale = filterId === 'sunglasses' ? 1.6 : 1.5;
      const center = midpoint(leftEye, rightEye);
      drawAsset({ center: { x: center.x, y: center.y + eyeWidth * ratio * 0.02 }, width: eyeWidth * scale, rotation: pixelAngle(leftEye, rightEye) });
      return;
    }

    if (filterId === 'monocle') {
      const center = midpoint(leftEye, leftEyeInner);
      drawAsset({ center, width: eyeWidth * 1.35, rotation: pixelAngle(leftEye, leftEyeInner) });
      return;
    }

    if (filterId === 'eyepatch') {
      drawAsset({ center: leftEye, width: eyeWidth * 1.7, rotation: pixelAngle(leftEye, rightEye), alpha: 0.95 });
      return;
    }

    if (MOUTH_FILTERS.has(filterId)) {
      const width = filterId === 'bowtie' ? pixelDistance(leftMouth, rightMouth) * 2.2 : pixelDistance(leftMouth, rightMouth) * 1.45;
      const center = filterId === 'bowtie'
        ? { x: chin.x, y: chin.y + faceHeight * 0.08 }
        : { x: nose.x, y: nose.y + faceHeight * 0.08 };
      drawAsset({ center, width, rotation: pixelAngle(leftMouth, rightMouth) });
      return;
    }

    if (HEADWEAR_FILTERS.has(filterId)) {
      const headwear = {
        tophat: { scale: 1.35, lift: 0.72 },
        crown: { scale: 1.25, lift: 0.62 },
        fedora: { scale: 1.3, lift: 0.48 },
        flowercrown: { scale: 1.1, lift: 0.38 },
        catears: { scale: 1.2, lift: 0.36 },
        bunnyears: { scale: 1.2, lift: 0.42 },
        halo: { scale: 1.05, lift: 0.9 },
        horns: { scale: 1.15, lift: 0.42 },
        devilhorns: { scale: 1.15, lift: 0.42 },
        antennae: { scale: 1.2, lift: 0.38 },
        reindeer: { scale: 1.35, lift: 0.42 }
      }[filterId] || { scale: 1.2, lift: 0.38 };
      drawAsset({ center: { x: forehead.x, y: forehead.y - faceHeight * headwear.lift }, width: faceWidth * headwear.scale, rotation: faceAngle });
      return;
    }

    if (MASK_FILTERS.has(filterId)) {
      drawAsset({ center: { x: faceCenter.x, y: faceCenter.y + faceHeight * 0.04 }, width: faceWidth * 1.32, rotation: faceAngle, alpha: 0.94 });
      return;
    }

    if (FACIAL_FILTERS.has(filterId)) {
      drawAsset({ center: { x: faceCenter.x, y: faceCenter.y + faceHeight * 0.05 }, width: faceWidth * 1.08, rotation: faceAngle, alpha: 0.9 });
      return;
    }

    if (filterId === 'vampire') {
      drawAsset({ center: mouthCenter, width: faceWidth * 0.8, rotation: faceAngle, alpha: 0.95 });
      return;
    }

    if (filterId === 'robot') {
      drawAsset({ center: { x: faceCenter.x, y: faceCenter.y - faceHeight * 0.05 }, width: faceWidth * 1.12, rotation: faceAngle, alpha: 0.78 });
      return;
    }

    if (filterId === 'cybereye' || filterId === 'third_eye') {
      const center = filterId === 'third_eye'
        ? { x: forehead.x, y: forehead.y + faceHeight * 0.12 }
        : midpoint(leftEye, rightEye);
      drawAsset({ center, width: faceWidth * (filterId === 'third_eye' ? 0.55 : 0.42), rotation: faceAngle, alpha: 0.92 });
      return;
    }

    if (PARTICLE_FILTERS.has(filterId)) {
      drawAsset({ center: { x: faceCenter.x, y: faceCenter.y - faceHeight * 0.08 }, width: faceWidth * 1.5, rotation: faceAngle, alpha: 0.7 });
      return;
    }

    if (WING_FILTERS.has(filterId)) {
      drawAsset({ center: { x: faceCenter.x, y: faceCenter.y + faceHeight * 0.2 }, width: faceWidth * 2.25, rotation: faceAngle, alpha: 0.62 });
      return;
    }

    if (SPECIAL_FACE_FILTERS.has(filterId)) {
      drawAsset({ center: faceCenter, width: faceWidth * 1.18, rotation: faceAngle, alpha: 0.9 });
      return;
    }

    // Unknown future filter IDs still receive a stable, face-relative anchor.
    drawAsset({ center: faceCenter, width: faceWidth * 1.1, rotation: faceAngle, alpha: 0.85 });
  } finally {
    ctx.restore();
  }
}
