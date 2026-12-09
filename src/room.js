import { supabase, isSupabaseConfigured } from './supabase.js';
import {
  getLocalStream,
  hasLiveMic,
  hostConnect,
  guestConnect
} from './webrtc.js';
import {
  computeBlendAlpha,
  createSegmenter,
  extractPersonMask
} from './segmentation.js';
import { createCompositor, buildMaskPixels } from './compositor.js';
import { computeProximity } from './proximity.js';
import {
  DEFAULT_BACKGROUND,
  getBackgroundById,
  getBackgroundLabel,
  loadBackground,
  markBackgroundPicker,
  renderBackgroundPicker
} from './backgrounds.js';
import { fetchServerOffset, startCountdown, getServerNow } from './countdown.js';
import {
  STRIP_THEMES,
  STRIP_ORIENTATIONS,
  renderPhotoStrip,
  downloadBlob
} from './photostrip.js';
import { generateRecapVideo, isRecapSupported, recapExtensionForMimeType } from './recap.js';
import { startSlotRecorder, isSlotRecordingSupported } from './slotrecorder.js';
import {
  createFaceLandmarker,
  detectFace,
  drawFilter,
  FILTERS,
  FILTER_ART,
  FILTER_CATEGORIES
} from './filters.js';
import { LOOKS, getLookById } from './looks.js';
import { buildAfterglowHtml } from './afterglow.js';
import { mountAfterglowPreview } from './afterglow-preview.js';
import { deriveSignalKey } from './signal-crypto.js';
import { ICONS } from './icons.js';
import { VoiceMeter } from './voice.js';
import './style.css';

const params = new URLSearchParams(window.location.search);
const roomId = (params.get('room') || '').toUpperCase();
const role = params.get('role') === 'guest' ? 'guest' : 'host';
const otherRole = role === 'host' ? 'guest' : 'host';
const passcode = sessionStorage.getItem('photobooth:passcode') || '';

const $ = (id) => document.getElementById(id);

const statusEl = $('peer-status');
const participantsEl = $('participants');
const sessionMetaEl = $('session-meta');
const errorBox = $('error-box');
const errorMessageEl = $('error-message');
const retryBtn = $('retry-btn');
const stageArea = $('stage-area');
const canvas = $('stage-canvas');
const bgPickerEl = $('bg-picker');
const proximityEl = $('proximity-warning');
const layoutPickerEl = $('layout-picker');
const lookPickerEl = $('look-picker');
const filterPickerEl = $('filter-picker');
const readyStatusEl = $('ready-status');
const readyBtn = $('ready-btn');
const startBtn = $('start-btn');
const shutterHintEl = $('shutter-hint');
const micBtn = $('mic-btn');
const countdownOverlay = $('countdown-overlay');
const countdownTitle = $('countdown-title');
const countdownNumber = $('countdown-number');
const flashOverlay = $('flash-overlay');
const captureProgressEl = $('capture-progress');
const captureBarEl = $('capture-bar');
const captureLabelEl = $('capture-label');
const sceneOpenBtn = $('scene-open');
const sceneCloseBtn = $('scene-close');
const sceneScrim = $('scene-scrim');
const sceneDrawer = $('scene-drawer');
const sceneLabelEl = $('scene-label');
const connectionChip = $('connection-chip');

const reviewArea = $('review-area');
const selectionPhaseEl = $('selection-phase');
const roomShellEl = document.querySelector('.room-shell');
const burstGridEl = $('burst-grid');
const burstWaitingEl = $('burst-waiting');
const selectionCounterEl = $('selection-counter');
const confirmSelectionBtn = $('confirm-selection-btn');
const stripCustomizationEl = $('strip-customization');
const stripThemePickerEl = $('strip-theme-picker');
const stripOrientationPickerEl = $('strip-orientation-picker');
const stripCaptionInput = $('strip-caption-input');
const stripCanvas = $('strip-canvas');
const downloadStripBtn = $('download-strip-btn');
const afterglowBtn = $('afterglow-btn');
const downloadRecapBtn = $('download-recap-btn');
const retakeBtn = $('retake-btn');
const recapProgressContainer = $('recap-progress-container');
const recapBar = $('recap-bar');
const recapLabel = $('recap-label');
const recapNoteEl = $('recap-note');
const afterglowModal = $('afterglow-modal');
const afterglowPreview = $('afterglow-preview');
const afterglowNote = $('afterglow-note');
const afterglowCloseBtn = $('afterglow-close');
const afterglowDownloadBtn = $('afterglow-download');

startBtn.innerHTML = ICONS.camera;

if (roomId) $('room-id').textContent = roomId;
$('role-label').textContent = role === 'host'
  ? 'You are hosting. Send the invite, set the scene, and take your seat.'
  : 'You are the guest. The host sets the scene and starts the countdown.';

const roleBadge = $('role-badge');
roleBadge.textContent = role === 'host' ? 'Host' : 'Guest';
roleBadge.classList.toggle('guest', role === 'guest');

// ---- Theme ---------------------------------------------------------------
const themeToggle = $('theme-toggle');
function renderThemeToggle() {
  if (!themeToggle) return;
  const light = document.documentElement.dataset.theme === 'light';
  themeToggle.innerHTML = light ? ICONS.moon : ICONS.sun;
  themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
}
themeToggle?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  if (next === 'light') document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('photobooth:theme', next); } catch { /* private mode */ }
  renderThemeToggle();
});
renderThemeToggle();

// ---- Invite --------------------------------------------------------------
function inviteText() {
  const url = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
  if (!passcode) return `Join me on Two Shot: ${url}`;
  return `Join me on Two Shot\n${url}\nPasscode: ${passcode}`;
}

async function copyInvite() {
  const text = inviteText();
  const btn = $('invite-btn');
  const original = btn?.textContent || 'Copy invite';
  const succeed = () => {
    if (!btn) return;
    btn.textContent = 'Invite copied';
    setTimeout(() => { btn.textContent = original; }, 1600);
  };

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Two Shot', text });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    succeed();
  } catch {
    window.prompt('Send this to your guest:', text);
  }
}

$('invite-btn')?.addEventListener('click', copyInvite);
$('room-chip')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(roomId);
    const chip = $('room-chip');
    const original = chip.innerHTML;
    chip.innerHTML = `${ICONS.check}<span>Copied</span>`;
    setTimeout(() => { chip.innerHTML = original; }, 1200);
  } catch {
    // The code stays visible for manual copying.
  }
});

// ---- Scene drawer --------------------------------------------------------
function setDrawer(open) {
  if (!sceneDrawer || !sceneScrim) return;
  sceneDrawer.classList.toggle('is-open', open);
  sceneDrawer.setAttribute('aria-hidden', String(!open));
  sceneScrim.classList.toggle('hidden', !open);
  sceneOpenBtn?.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('drawer-open', open);
  if (open) sceneCloseBtn?.focus();
}
sceneOpenBtn?.addEventListener('click', () => setDrawer(!sceneDrawer.classList.contains('is-open')));
sceneCloseBtn?.addEventListener('click', () => setDrawer(false));
sceneScrim?.addEventListener('click', () => setDrawer(false));
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sceneDrawer?.classList.contains('is-open')) setDrawer(false);
});

function setConnection(label, live = false) {
  if (!connectionChip) return;
  connectionChip.textContent = label;
  connectionChip.classList.toggle('live', live);
}

// ---- Error surface -------------------------------------------------------
function showError(message) {
  errorBox?.classList.remove('hidden');
  stageArea?.classList.add('hidden');
  reviewArea?.classList.add('hidden');
  roomShellEl?.classList.add('hidden');
  setDrawer(false);
  if (errorMessageEl) errorMessageEl.textContent = message;
  setConnection('Disconnected');
}

function hideError() {
  errorBox?.classList.add('hidden');
}

retryBtn?.addEventListener('click', () => window.location.reload());

if (!isSupabaseConfigured()) {
  showError('Supabase is not configured. Fill in the VITE_SUPABASE_* values in .env and reload.');
} else if (!/^[A-Z2-9]{4,12}$/.test(roomId)) {
  showError('That room code does not look right. Go back to the lobby and create or join a room.');
} else if (!passcode) {
  showError('This booth is locked to its passcode. Open the room from the lobby so this browser can key it.');
} else {
  const token = sessionStorage.getItem(
    role === 'host' ? 'photobooth:hostToken' : 'photobooth:guestToken'
  );
  if (!token) {
    showError('This invite was opened without its room key. Go back to the lobby and create or join the booth again.');
  } else {
    // The URL's ?role= is only a claim. The create/join API minted an
    // opaque token for this browser; the server must confirm it before the
    // camera opens or any signaling traffic starts.
    authorizeRoom(token)
      .then(() => {
        hideError();
        const roomWatcher = watchRoomRow();
        startSession(roomWatcher);
      })
      .catch((err) => {
        showError(err?.message || 'This booth is unavailable or the invite has expired.');
      });
  }
}

async function authorizeRoom(token) {
  let res;
  try {
    res = await fetch('/api/room/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, role, token })
    });
  } catch {
    throw new Error('Could not reach the booth. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'This booth is unavailable or the invite has expired.');
  }
  if (data.role !== role) {
    throw new Error('This invite does not match this browser.');
  }
}

// One row subscription drives presence, shared scene state, readiness and the
// capture start signal. Realtime delivers the full row for any UPDATE; every
// consumer compares the field it cares about before doing work.
function watchRoomRow() {
  let onRoomUpdate = null;
  let lastRoom = null;
  let disposed = false;
  const refreshTimers = [];

  function applyRoom(room) {
    if (!room || disposed) return;
    lastRoom = room;
    const minsLeft = Math.max(0, Math.round((new Date(room.expires_at) - Date.now()) / 60000));
    if (sessionMetaEl) {
      sessionMetaEl.innerHTML = `${ICONS.clock}<span>Room closes in about ${minsLeft} min</span>`;
    }
    onRoomUpdate?.(room);
  }

  async function refresh() {
    if (disposed) return;
    const { data, error } = await supabase
      .from('rooms')
      .select('expires_at, host_joined, guest_joined, background, ready_host, ready_guest, layout, capture_starts_at')
      .eq('id', roomId)
      .maybeSingle();
    if (error && error.code !== 'PGRST116') {
      console.warn('Room state unavailable:', error.message);
      return;
    }
    applyRoom(data);
  }

  const channel = supabase
    .channel(`two-shot:room:${roomId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
      (payload) => applyRoom(payload.new)
    )
    .subscribe();

  refresh();
  // Reconcile once more after the channel's join handshake and after the
  // initial camera work, in case the first read raced a write.
  for (const delay of [1200, 5000]) {
    refreshTimers.push(setTimeout(refresh, delay));
  }

  return {
    setOnRoomUpdate(fn) {
      onRoomUpdate = fn;
      if (lastRoom) fn(lastRoom);
    },
    dispose() {
      disposed = true;
      for (const timer of refreshTimers) clearTimeout(timer);
      supabase.removeChannel(channel);
    }
  };
}

// Hidden analysis videos stay in the render tree (offscreen, not
// display:none) so mobile browsers keep decoding frames.
function makeVideoElement(stream) {
  const video = document.createElement('video');
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.disablePictureInPicture = true;
  video.classList.add('analysis-video');
  video.srcObject = stream;
  document.body.appendChild(video);
  video.play().catch((err) => {
    console.warn('Analysis video playback blocked:', err?.message);
  });
  return video;
}

let remoteAudioEl = null;
function ensureRemoteAudio(stream) {
  if (!remoteAudioEl) {
    remoteAudioEl = new Audio();
    remoteAudioEl.autoplay = true;
    document.body.appendChild(remoteAudioEl);
  }
  if (remoteAudioEl.srcObject !== stream) remoteAudioEl.srcObject = stream;
  remoteAudioEl.play().catch(() => {
    const resume = () => {
      remoteAudioEl?.play().catch(() => {});
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
  });
}

// 2x2 is the default: four frames, one tight strip. The rest trade frame count
// for shape.
const LAYOUTS = [
  { id: '2x2', label: '2×2', cols: 2, rows: 2, shots: 4 },
  { id: '3x2', label: '3×2', cols: 3, rows: 2, shots: 6 },
  { id: '4x2', label: '4×2', cols: 4, rows: 2, shots: 8 },
  { id: '4x1', label: '4×1', cols: 4, rows: 1, shots: 4 }
];

const FIRST_COUNTDOWN_MS = 3000;
const SHOT_COUNTDOWN_MS = 4000;
const FLASH_HOLD_MS = 900;
let sessionStarting = false;

async function startSession(roomWatcher) {
  if (sessionStarting) return;
  sessionStarting = true;

  let localStream;
  try {
    localStream = await getLocalStream();
  } catch (err) {
    sessionStarting = false;
    if (err.name === 'NotAllowedError') {
      showError('Camera access was denied. Allow camera and microphone for this site, then try again.');
    } else if (err.name === 'NotFoundError') {
      showError('No camera was found on this device.');
    } else {
      showError(`Could not start the camera: ${err.message}`);
    }
    return;
  }

  let serverOffset = 0;
  try {
    serverOffset = await fetchServerOffset(supabase);
  } catch (err) {
    console.warn('Could not sync the booth clock; using local time:', err);
  }

  let signalKey;
  try {
    signalKey = await deriveSignalKey(passcode, roomId);
  } catch (err) {
    sessionStarting = false;
    showError('This browser could not unlock private room signaling. Try a current Chrome, Edge, Firefox or Safari.');
    return;
  }

  // Presence is announced only after the camera works.
  const joinedField = role === 'host' ? 'host_joined' : 'guest_joined';
  supabase
    .from('rooms')
    .update({ [joinedField]: true })
    .eq('id', roomId)
    .then(({ error }) => {
      if (error) console.warn('Could not mark presence:', error.message);
    });

  statusEl.textContent = 'Opening the booth…';
  let segmenter;
  try {
    segmenter = await createSegmenter();
  } catch (err) {
    console.warn('Segmentation unavailable, showing raw camera:', err);
    segmenter = null;
    statusEl.textContent = 'Background removal unavailable. Using the raw camera.';
  }

  hideError();
  sessionStarting = false;
  roomShellEl?.classList.remove('hidden');
  stageArea.classList.remove('hidden');

  const isLowEnd = (() => {
    if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) return true;
    if (navigator.deviceMemory && navigator.deviceMemory <= 4) return true;
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const gpu = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        if (/SwiftShader|llvmpipe|Mesa/i.test(gpu)) return true;
      }
    }
    return false;
  })();

  const compositor = createCompositor(canvas, 1280, 720, isLowEnd);
  compositor.setLayout('together');
  const voice = new VoiceMeter();
  const slots = {
    host: { key: 'host', video: null, lastMask: null, lastLandmarks: null, lastSegAt: 0, lastFaceAt: 0, isClose: false },
    guest: { key: 'guest', video: null, lastMask: null, lastLandmarks: null, lastSegAt: 0, lastFaceAt: 0, isClose: false }
  };
  slots[role].video = makeVideoElement(localStream);
  voice.resume();
  voice.attach(role, localStream);

  // ---- State -------------------------------------------------------------
  let iAmReady = false;
  let selectedLayout = LAYOUTS[0];
  let lastRoom = null;
  let selectedIndices = [];
  let selectionTouched = false;
  let selectionConfirmed = false;
  let framesReady = false;
  let expectedFrameCount = 0;
  let currentThemeId = STRIP_THEMES[0].id;
  let currentOrientationId = STRIP_ORIENTATIONS[0].id;
  let currentCaption = '';
  let currentFilterId = 'none';
  let remoteFilterId = 'none';
  let currentLookId = 'none';
  let remoteLookId = 'none';
  let sessionActive = false;
  let previewActive = true;
  let dataChannelManager = null;
  let connectionDispose = null;
  let capturedFrames = [];
  let countdownClips = [];
  let clipDurations = [];
  let totalShots = 0;
  let captureRunId = 0;
  let lastBgId = null;
  let lastLayoutId = null;
  let lastCaptureStampMs = null;
  let transferTimeout = null;
  let micEnabled = hasLiveMic(localStream);
  let remoteMicOn = null;

  // Lazy landmarkers: most sessions never touch a prop, so neither GPU model
  // is created until a non-"none" prop is actually selected. One instance per
  // slot because VIDEO-mode tracking keeps temporal state.
  const landmarkers = { host: null, guest: null };
  const landmarkerLoading = { host: false, guest: false };

  async function ensureLandmarker(key) {
    if (landmarkers[key] || landmarkerLoading[key]) return;
    landmarkerLoading[key] = true;
    try {
      landmarkers[key] = await createFaceLandmarker();
    } catch (err) {
      console.warn(`Face landmarker unavailable for ${key}:`, err);
    } finally {
      landmarkerLoading[key] = false;
    }
  }

  const thumbUrlCache = new Map();
  function getThumbUrl(blob) {
    if (!blob) return '';
    if (thumbUrlCache.has(blob)) return thumbUrlCache.get(blob);
    const url = URL.createObjectURL(blob);
    thumbUrlCache.set(blob, url);
    return url;
  }

  const stripBitmapCache = new Map(); // blob -> Promise<ImageBitmap>
  function stripFrame(blob) {
    if (typeof createImageBitmap !== 'function') return Promise.resolve(blob);
    if (!stripBitmapCache.has(blob)) {
      stripBitmapCache.set(
        blob,
        createImageBitmap(blob).then((bitmap) => ({ bitmap })).catch(() => blob)
      );
    }
    return stripBitmapCache.get(blob);
  }
  function clearStripBitmaps() {
    for (const promise of stripBitmapCache.values()) {
      promise.then((entry) => entry?.bitmap?.close?.()).catch(() => {});
    }
    stripBitmapCache.clear();
  }

  // ---- Participants ------------------------------------------------------
  let lastRenderedRoom = null;
  const partRows = {};
  function ensureParticipantRows() {
    if (partRows.host) return;
    for (const key of ['host', 'guest']) {
      const own = key === role;
      const li = document.createElement('li');
      li.className = 'participant';
      li.id = `part-${key}`;
      li.innerHTML =
        `<span class="p-dot" aria-hidden="true"></span>` +
        ICONS.user +
        `<span class="p-name">${own ? `You · ${key === 'host' ? 'Host' : 'Guest'}` : (key === 'host' ? 'Host' : 'Guest')}</span>` +
        `<span class="p-ready" aria-hidden="true"></span>` +
        `<span class="p-mic" aria-hidden="true"></span>`;
      participantsEl.appendChild(li);
      partRows[key] = { li, mic: li.querySelector('.p-mic'), ready: li.querySelector('.p-ready') };
    }
  }

  function micStateIcon(enabled) {
    return enabled ? ICONS.mic : ICONS.micOff;
  }

  function renderMicButton() {
    if (!hasLiveMic(localStream)) {
      micBtn.disabled = true;
      micBtn.innerHTML = `${ICONS.micOff}<span>No microphone</span>`;
      micBtn.title = 'No microphone was found or access was denied. Your camera still works.';
      micBtn.setAttribute('aria-label', 'No microphone available');
      micBtn.setAttribute('aria-pressed', 'false');
      return;
    }
    micBtn.disabled = false;
    micBtn.innerHTML = `${micStateIcon(micEnabled)}<span>${micEnabled ? 'Mute' : 'Unmute'}</span>`;
    micBtn.title = micEnabled ? 'Turn your microphone off' : 'Turn your microphone on';
    micBtn.setAttribute('aria-label', micEnabled ? 'Mute microphone' : 'Unmute microphone');
    micBtn.setAttribute('aria-pressed', String(micEnabled));
    micBtn.classList.toggle('muted', !micEnabled);
  }

  function renderParticipants(room = lastRenderedRoom) {
    ensureParticipantRows();
    if (room) lastRenderedRoom = room;
    const presence = room
      ? { host: Boolean(room.host_joined), guest: Boolean(room.guest_joined) }
      : { host: role === 'host', guest: role === 'guest' };
    const readiness = room
      ? { host: Boolean(room.ready_host), guest: Boolean(room.ready_guest) }
      : { host: false, guest: false };
    for (const key of ['host', 'guest']) {
      const row = partRows[key];
      if (!row) continue;
      row.li.classList.toggle('present', presence[key]);
      const isReady = readiness[key];
      row.li.classList.toggle('ready', isReady);
      row.ready.innerHTML = isReady ? ICONS.check : '';
      const own = key === role;
      let micHtml = '';
      let muted = false;
      if (own) {
        muted = !micEnabled || !hasLiveMic(localStream);
        micHtml = hasLiveMic(localStream) ? micStateIcon(micEnabled) : ICONS.micOff;
      } else if (remoteMicOn !== null) {
        muted = !remoteMicOn;
        micHtml = remoteMicOn ? ICONS.mic : ICONS.micOff;
      }
      row.mic.innerHTML = micHtml;
      row.mic.classList.toggle('muted', muted);
      row.mic.classList.toggle('hidden', micHtml === '');
    }
  }

  micBtn.addEventListener('click', () => {
    voice.resume();
    if (!hasLiveMic(localStream)) return;
    micEnabled = !micEnabled;
    for (const track of localStream.getAudioTracks()) track.enabled = micEnabled;
    renderMicButton();
    renderParticipants();
    dataChannelManager?.sendJson({ type: 'mic', on: micEnabled });
  });
  renderMicButton();
  renderParticipants();

  // ---- Shared scene ------------------------------------------------------
  function selectBackground(id) {
    const spec = getBackgroundById(id);
    if (!spec) return;
    lastBgId = id;
    markBackgroundPicker(bgPickerEl, id);
    sceneLabelEl.textContent = getBackgroundLabel(id);
    syncBackground(id);
    supabase
      .from('rooms')
      .update({ background: id })
      .eq('id', roomId)
      .then(({ error }) => {
        if (error) console.warn('Could not set the backdrop:', error.message);
      });
  }

  let bgRequest = 0;
  async function syncBackground(id) {
    const request = ++bgRequest;
    sceneLabelEl.textContent = getBackgroundLabel(id);
    try {
      const spec = getBackgroundById(id);
      const loaded = await loadBackground(spec);
      if (request !== bgRequest) return;
      compositor.setBackground(loaded);
      markBackgroundPicker(bgPickerEl, id);
    } catch {
      if (request !== bgRequest) return;
      compositor.setBackground({ kind: 'color', value: '#12121a' });
    }
  }

  renderBackgroundPicker(bgPickerEl, lastBgId || DEFAULT_BACKGROUND, selectBackground);
  markBackgroundPicker(bgPickerEl, lastBgId || DEFAULT_BACKGROUND);
  sceneLabelEl.textContent = getBackgroundLabel(DEFAULT_BACKGROUND);

  function renderLayoutPicker(activeId) {
    layoutPickerEl.innerHTML = '';
    for (const layout of LAYOUTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layout-tile' + (layout.id === activeId ? ' is-active' : '');
      btn.setAttribute('aria-pressed', String(layout.id === activeId));
      btn.innerHTML =
        `<span class="layout-diagram" style="grid-template-columns:repeat(${layout.cols},1fr)" aria-hidden="true">` +
        '<span></span>'.repeat(layout.cols) +
        `</span><span class="layout-copy"><span class="layout-name">${layout.label}</span>` +
        `<span class="layout-shots">${layout.shots} frames</span></span>`;
      btn.addEventListener('click', () => {
        if (sessionActive || layout.id === selectedLayout.id) return;
        lastLayoutId = layout.id;
        applyLayoutFromRoom(layout.id);
        supabase
          .from('rooms')
          .update({ layout: layout.id })
          .eq('id', roomId)
          .then(({ error }) => {
            if (error) console.warn('Could not set the layout:', error.message);
          });
      });
      layoutPickerEl.appendChild(btn);
    }
  }

  function applyLayoutFromRoom(layoutId) {
    const found = LAYOUTS.find((l) => l.id === layoutId) || LAYOUTS[0];
    selectedLayout = found;
    renderLayoutPicker(found.id);
  }

  renderLayoutPicker(selectedLayout.id);

  // ---- Looks & props -----------------------------------------------------
  function renderLookPicker(activeId) {
    lookPickerEl.innerHTML = '';
    for (const look of LOOKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-tile' + (look.id === activeId ? ' is-active' : '');
      btn.dataset.lookId = look.id;
      btn.setAttribute('aria-pressed', String(look.id === activeId));
      btn.title = look.label;
      const preview = document.createElement('span');
      preview.className = 'filter-preview look-preview';
      preview.style.setProperty('--look-preview', look.preview);
      const swatch = document.createElement('span');
      swatch.className = 'look-swatch';
      swatch.style.setProperty('--look-preview', look.preview);
      if (look.filter !== 'none') swatch.style.setProperty('--look-filter', look.filter);
      preview.appendChild(swatch);
      const label = document.createElement('span');
      label.className = 'filter-label';
      label.textContent = look.label;
      btn.append(preview, label);
      btn.addEventListener('click', () => selectLook(look.id));
      lookPickerEl.appendChild(btn);
    }
  }

  function selectLook(id) {
    const look = getLookById(id);
    currentLookId = look.id;
    for (const tile of lookPickerEl.querySelectorAll('.filter-tile')) {
      const active = tile.dataset.lookId === currentLookId;
      tile.classList.toggle('is-active', active);
      tile.setAttribute('aria-pressed', String(active));
    }
    dataChannelManager?.sendJson({ type: 'look', lookId: currentLookId });
  }

  const NONE_ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><circle cx="100" cy="60" r="32" fill="none" stroke="#8a7d6f" stroke-width="3"/><path d="M78 82L122 38" stroke="#8a7d6f" stroke-width="3" stroke-linecap="round"/></svg>`;

  function renderFilterPicker(activeId) {
    filterPickerEl.innerHTML = '';

    const noneGroup = document.createElement('div');
    noneGroup.className = 'filter-group';
    const noneLabel = document.createElement('h4');
    noneLabel.className = 'filter-group-label';
    noneLabel.textContent = 'No prop';
    const noneGrid = document.createElement('div');
    noneGrid.className = 'filter-grid';
    noneGrid.appendChild(makeFilterTile('none', 'None', NONE_ART, activeId));
    noneGroup.append(noneLabel, noneGrid);
    filterPickerEl.appendChild(noneGroup);

    for (const category of FILTER_CATEGORIES) {
      const group = document.createElement('div');
      group.className = 'filter-group';
      const label = document.createElement('h4');
      label.className = 'filter-group-label';
      label.textContent = category.label;
      const grid = document.createElement('div');
      grid.className = 'filter-grid';
      for (const id of category.ids) {
        const filter = FILTERS.find((f) => f.id === id);
        const art = FILTER_ART[id];
        if (!filter || !art) continue;
        grid.appendChild(makeFilterTile(id, filter.label, art, activeId));
      }
      group.append(label, grid);
      filterPickerEl.appendChild(group);
    }
  }

  function makeFilterTile(id, label, art, activeId) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-tile' + (id === activeId ? ' is-active' : '');
    btn.dataset.filterId = id;
    btn.setAttribute('aria-pressed', String(id === activeId));
    btn.title = label;
    btn.innerHTML = `<span class="filter-preview" aria-hidden="true">${art}</span><span class="filter-label"></span>`;
    btn.querySelector('.filter-label').textContent = label;
    btn.addEventListener('click', () => selectFilter(id));
    return btn;
  }

  function selectFilter(id) {
    currentFilterId = knownFilterId(id);
    for (const tile of filterPickerEl.querySelectorAll('.filter-tile')) {
      const active = tile.dataset.filterId === currentFilterId;
      tile.classList.toggle('is-active', active);
      tile.setAttribute('aria-pressed', String(active));
    }
    dataChannelManager?.sendJson({ type: 'filter', filterId: currentFilterId });
    if (currentFilterId !== 'none') ensureLandmarker(role);
  }

  function knownFilterId(id) {
    return FILTERS.some((f) => f.id === id) ? id : 'none';
  }

  renderLookPicker(currentLookId);
  renderFilterPicker(currentFilterId);

  // ---- Ready state -------------------------------------------------------
  function updateReadyUI(hostReady, guestReady) {
    const isHostReady = Boolean(hostReady);
    const isGuestReady = Boolean(guestReady);
    const bothReady = isHostReady && isGuestReady;
    iAmReady = role === 'host' ? isHostReady : isGuestReady;
    readyBtn.textContent = iAmReady ? 'Un-ready' : 'Ready';
    readyBtn.classList.toggle('ready-active', iAmReady);
    readyBtn.disabled = sessionActive || slots[role].isClose;

    if (role === 'host') {
      startBtn.classList.remove('hidden');
      startBtn.disabled = !bothReady || sessionActive;
      startBtn.title = bothReady ? 'Start the countdown' : 'Both sides must be ready first';
      shutterHintEl.textContent = bothReady
        ? 'Press the shutter when you are ready'
        : 'The host starts once both are ready';
      if (bothReady) {
        readyStatusEl.textContent = 'Both ready. Press the shutter.';
      } else if (isGuestReady && !isHostReady) {
        readyStatusEl.textContent = 'Guest is ready. Tap Ready to join in.';
      } else if (isHostReady && !isGuestReady) {
        readyStatusEl.textContent = 'You are ready. Waiting for the guest.';
      } else {
        readyStatusEl.textContent = 'Tap Ready when you are set.';
      }
    } else {
      startBtn.classList.add('hidden');
      if (bothReady) {
        readyStatusEl.textContent = 'Both ready. The host starts the countdown.';
      } else if (isHostReady && !isGuestReady) {
        readyStatusEl.textContent = 'Host is ready. Tap Ready to join in.';
      } else if (isGuestReady && !isHostReady) {
        readyStatusEl.textContent = 'You are ready. Waiting for the host.';
      } else {
        readyStatusEl.textContent = 'Tap Ready when you are set.';
      }
      shutterHintEl.textContent = 'The host starts the countdown';
    }
  }

  readyBtn.addEventListener('click', async () => {
    voice.resume();
    if (sessionActive || slots[role].isClose) return;
    const field = role === 'host' ? 'ready_host' : 'ready_guest';
    await supabase
      .from('rooms')
      .update({ [field]: !iAmReady })
      .eq('id', roomId);
  });

  // ---- Room state --------------------------------------------------------
  roomWatcher.setOnRoomUpdate((room) => {
    if (!room) return;
    lastRoom = room;

    const bgId = room.background || DEFAULT_BACKGROUND;
    if (bgId !== lastBgId) {
      lastBgId = bgId;
      syncBackground(bgId);
      markBackgroundPicker(bgPickerEl, bgId);
    }

    const layoutId = room.layout || selectedLayout.id;
    if (layoutId !== lastLayoutId) {
      lastLayoutId = layoutId;
      applyLayoutFromRoom(layoutId);
    }

    updateReadyUI(room.ready_host, room.ready_guest);
    renderParticipants(room);

    if (room.capture_starts_at) {
      const startAtMs = new Date(room.capture_starts_at).getTime();
      if (Number.isFinite(startAtMs) && startAtMs !== lastCaptureStampMs) {
        lastCaptureStampMs = startAtMs;
        if (startAtMs > getServerNow(serverOffset) - 1000) {
          beginPhotoboothSession(startAtMs);
        }
      }
    }
  });

  // ---- Data channel ------------------------------------------------------
  function sendPeerState() {
    dataChannelManager?.sendJson({
      type: 'state-sync',
      filterId: currentFilterId,
      lookId: currentLookId,
      micOn: hasLiveMic(localStream) ? micEnabled : false
    });
  }

  function sanitizeIndices(indices, fallback = []) {
    if (!Array.isArray(indices)) return fallback;
    const maxPick = selectedLayout ? selectedLayout.shots : 4;
    return indices
      .filter((i) => Number.isInteger(i) && i >= 0 && i < 1024)
      .slice(0, maxPick);
  }

  const remoteCallbacks = {
    onRemoteStream(stream) {
      if (!slots[otherRole].video) slots[otherRole].video = makeVideoElement(stream);
      ensureRemoteAudio(stream);
      voice.attach(otherRole, stream);
      statusEl.textContent = 'Linking live preview…';
    },
    onDataChannel(dcm) {
      dataChannelManager = dcm;
      dataChannelManager.sendJson({ type: 'mic', on: hasLiveMic(localStream) ? micEnabled : false });
    },
    onDataReady() {
      dataChannelManager?.sendJson({ type: 'hello' });
      sendPeerState();
    },
    onDataMessage(msg) {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'hello') {
        sendPeerState();
      } else if (msg.type === 'state-sync') {
        remoteFilterId = knownFilterId(msg.filterId);
        remoteLookId = getLookById(msg.lookId).id;
        remoteMicOn = msg.micOn !== false;
        renderParticipants();
        if (remoteFilterId !== 'none') ensureLandmarker(otherRole);
      } else if (msg.type === 'selection') {
        if (!selectionConfirmed) {
          selectedIndices = sanitizeIndices(msg.indices);
          updateBurstSelection();
        }
      } else if (msg.type === 'confirm') {
        if (selectionConfirmed) return;
        selectedIndices = sanitizeIndices(msg.indices, selectedIndices);
        updateBurstSelection();
        confirmSelection();
      } else if (msg.type === 'theme') {
        if (STRIP_THEMES.some((t) => t.id === msg.themeId)) {
          currentThemeId = msg.themeId;
          updateThemeActive();
          if (selectionConfirmed) scheduleStripPreview();
        }
      } else if (msg.type === 'caption') {
        currentCaption = String(msg.caption || '').slice(0, 40);
        stripCaptionInput.value = currentCaption;
        invalidateAfterglow();
        if (selectionConfirmed) scheduleStripPreview();
      } else if (msg.type === 'orientation') {
        if (STRIP_ORIENTATIONS.some((o) => o.id === msg.orientationId)) {
          currentOrientationId = msg.orientationId;
          renderOrientationPicker();
          if (selectionConfirmed) scheduleStripPreview();
        }
      } else if (msg.type === 'frames-ready') {
        if (Number.isFinite(msg.count)) expectedFrameCount = Math.min(16, Math.max(0, Math.floor(msg.count)));
        if (Number.isFinite(msg.totalShots)) totalShots = Math.min(16, Math.max(1, Math.floor(msg.totalShots)));
        if (!selectionConfirmed) updateBurstSelection();
      } else if (msg.type === 'filter') {
        remoteFilterId = knownFilterId(msg.filterId);
        if (remoteFilterId !== 'none') ensureLandmarker(otherRole);
      } else if (msg.type === 'look') {
        remoteLookId = getLookById(msg.lookId).id;
      } else if (msg.type === 'mic') {
        remoteMicOn = msg.on !== false;
        renderParticipants();
      } else if (msg.type === 'retake') {
        returnToStage();
      }
    },
    onDataFrame(blob, index, total) {
      if (!Number.isInteger(index) || index < 0 || index >= 16) return;
      capturedFrames[index] = blob;
      expectedFrameCount = Math.max(expectedFrameCount, total);
      selectionCounterEl.classList.remove('hidden');

      const received = capturedFrames.filter(Boolean).length;
      const complete = received >= expectedFrameCount && expectedFrameCount > 0;

      // Show frames as they land rather than holding the guest at a spinner
      // until the last chunk arrives. Selection stays stable once the guest
      // has touched it.
      if (!selectionConfirmed) {
        buildBurstGrid();
        if (!selectionTouched) maybeAutoSelect();
        updateBurstSelection();
      }

      if (complete) {
        framesReady = true;
        clearTimeout(transferTimeout);
        burstWaitingEl?.classList.add('hidden');
        if (selectionConfirmed) scheduleStripPreview();
        return;
      }

      if (burstWaitingEl) {
        burstWaitingEl.textContent = `Receiving the host’s frames… ${received} of ${expectedFrameCount}`;
        burstWaitingEl.classList.remove('hidden');
      }
    },
    onStateChange(state, detail) {
      switch (state) {
        case 'connected':
          statusEl.textContent = 'Connected.';
          statusEl.classList.add('live');
          setConnection('Booth live', true);
          break;
        case 'reconnecting':
          statusEl.textContent = 'Connection lost. Trying to recover…';
          statusEl.classList.remove('live');
          setConnection('Reconnecting', false);
          break;
        case 'failed':
          statusEl.classList.remove('live');
          setConnection('Disconnected', false);
          showError(
            detail?.hasRelay === false
              ? 'Could not connect. Your network may block the relay servers for this call. Try a different network or disable your VPN.'
              : 'Could not connect to the other person. This can happen on restrictive networks.'
          );
          break;
      }
    },
    onError(err) {
      console.error('WebRTC error:', err);
      showError('Connection error. Check your network and rejoin the room.');
    }
  };

  setConnection('Keying room', false);
  statusEl.textContent = role === 'host'
    ? 'Waiting for the guest to join…'
    : 'Connecting to the host…';

  if (role === 'host') {
    hostConnect(supabase, roomId, localStream, remoteCallbacks, { signalKey })
      .then((dispose) => {
        connectionDispose = dispose;
      })
      .catch((err) => {
        console.error('Host connect failed:', err);
        showError(`Connection failed: ${err.message}`);
      });
  } else {
    guestConnect(supabase, roomId, localStream, remoteCallbacks, { signalKey })
      .then((dispose) => {
        connectionDispose = dispose;
      })
      .catch((err) => {
        console.error('Guest connect failed:', err);
        showError(`Connection failed: ${err.message}`);
      });
  }

  window.addEventListener('pagehide', () => {
    previewActive = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    connectionDispose?.();
    roomWatcher.dispose();
  });

  // ---- Capture -----------------------------------------------------------
  startBtn.addEventListener('click', async () => {
    voice.resume();
    if (role !== 'host' || sessionActive) return;
    startBtn.disabled = true;
    const hostToken = sessionStorage.getItem('photobooth:hostToken');
    try {
      const res = await fetch('/api/room/start-capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, hostToken })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start capture');
      lastCaptureStampMs = data.startAt;
      beginPhotoboothSession(data.startAt);
    } catch (err) {
      console.error('Failed to start capture:', err);
      startBtn.disabled = false;
      readyStatusEl.textContent = 'The countdown could not start. Try again.';
    }
  });

  function shotCountdownMs(index) {
    return index === 0 ? FIRST_COUNTDOWN_MS : SHOT_COUNTDOWN_MS;
  }

  function shotIntervalMs() {
    return SHOT_COUNTDOWN_MS + FLASH_HOLD_MS;
  }

  function shotTargetMs(sessionStartAtMs, index) {
    return sessionStartAtMs + FIRST_COUNTDOWN_MS + index * shotIntervalMs();
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function beginPhotoboothSession(sessionStartAtMs) {
    if (sessionActive) return;
    const runId = ++captureRunId;
    sessionActive = true;
    setDrawer(false);
    countdownOverlay.classList.remove('hidden');
    captureProgressEl.classList.remove('hidden');
    readyBtn.disabled = true;
    startBtn.disabled = true;

    capturedFrames = [];
    countdownClips = [];
    clipDurations = [];
    totalShots = selectedLayout.shots + 1;

    try {
      for (let shotIndex = 0; shotIndex < totalShots; shotIndex++) {
        if (runId !== captureRunId) break;
        const countdownMs = shotCountdownMs(shotIndex);
        const countdownSeconds = countdownMs / 1000;
        const targetMs = shotTargetMs(sessionStartAtMs, shotIndex);

        countdownTitle.textContent = 'Get ready';
        countdownNumber.textContent = '';
        captureBarEl.style.width = `${Math.round((shotIndex / totalShots) * 100)}%`;
        captureLabelEl.textContent = `${shotIndex + 1} / ${totalShots}`;
        captureProgressEl.setAttribute('aria-valuenow', String(Math.round((shotIndex / totalShots) * 100)));

        let slotRecorder = null;
        let recorderArmed = false;

        await new Promise((resolve) => {
          const handle = startCountdown(
            targetMs,
            (remaining) => {
              if (remaining > countdownSeconds) {
                countdownTitle.textContent = 'Get ready';
                countdownNumber.textContent = '';
                return;
              }
              countdownTitle.textContent = totalShots > 1
                ? `Shot ${shotIndex + 1} of ${totalShots}`
                : 'One shot';
              if (!recorderArmed) {
                recorderArmed = true;
                if (isSlotRecordingSupported()) {
                  try {
                    slotRecorder = startSlotRecorder(canvas);
                  } catch {
                    slotRecorder = null;
                  }
                }
              }
              if (remaining > 0) {
                countdownNumber.textContent = String(remaining);
                countdownNumber.style.animation = 'none';
                countdownNumber.offsetHeight; // reflow
                countdownNumber.style.animation = '';
              } else {
                handle.cancel();
                resolve();
              }
            },
            serverOffset
          );
        });

        const clipPromise = slotRecorder ? slotRecorder.stop() : Promise.resolve(null);
        const blobPromise = new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));

        flashOverlay.classList.remove('hidden');
        flashOverlay.classList.add('flash-active');
        countdownNumber.textContent = '';
        countdownTitle.textContent = 'Hold it';

        shutterBusy = true;
        let blob = null;
        let clip = null;
        let clipMs = 0;
        try {
          const rec = await clipPromise;
          clip = rec?.blob ?? null;
          clipMs = rec?.durationMs ?? 0;
          blob = await blobPromise;
        } finally {
          shutterBusy = false;
        }
        capturedFrames.push(blob);
        countdownClips.push(clip);
        clipDurations.push(clipMs);

        setTimeout(() => {
          flashOverlay.classList.remove('flash-active');
          flashOverlay.classList.add('hidden');
        }, 160);

        if (shotIndex < totalShots - 1) await wait(FLASH_HOLD_MS);
      }
    } catch (err) {
      console.error('Capture failed:', err);
    } finally {
      if (runId === captureRunId) {
        sessionActive = false;
        countdownOverlay.classList.add('hidden');
        captureProgressEl.classList.add('hidden');
        countdownTitle.textContent = '';
        countdownNumber.textContent = '';
        captureBarEl.style.width = '0%';
        flashOverlay.classList.add('hidden');
        flashOverlay.classList.remove('flash-active');
        readyBtn.disabled = false;
        startBtn.disabled = true;
      }
    }

    if (runId !== captureRunId) return;

    framesReady = true;
    showReviewScreen();
    maybeAutoSelect();
    if (role === 'host') sendCanonicalFrames();
  }

  async function sendCanonicalFrames() {
    const frames = capturedFrames.filter(Boolean);
    if (frames.length === 0) return;
    if (!dataChannelManager?.isOpen()) {
      if (burstWaitingEl) burstWaitingEl.textContent = 'The live link closed before the frames could transfer. Retake to try again.';
      return;
    }
    await dataChannelManager.sendJson({ type: 'frames-ready', count: frames.length, totalShots });
    for (let i = 0; i < frames.length; i++) {
      const ok = await dataChannelManager.sendFrame(frames[i], i, frames.length);
      if (!ok) break;
      await wait(0);
    }
  }

  // ---- Review ------------------------------------------------------------
  function showReviewScreen() {
    previewActive = false;
    stageArea.classList.add('hidden');
    roomShellEl?.classList.add('hidden');
    setDrawer(false);
    reviewArea.classList.remove('hidden');

    selectionPhaseEl.classList.remove('hidden');
    stripCustomizationEl.classList.add('hidden');
    confirmSelectionBtn.classList.remove('hidden');
    confirmSelectionBtn.disabled = false;
    selectedIndices = [];
    selectionTouched = false;
    selectionConfirmed = false;

    const waiting = capturedFrames.filter(Boolean).length === 0;
    burstWaitingEl?.classList.toggle('hidden', !waiting);
    clearTimeout(transferTimeout);
    if (waiting) {
      burstWaitingEl.textContent = 'Waiting for the host’s frames to arrive…';
      transferTimeout = setTimeout(() => {
        if (!framesReady && !selectionConfirmed) {
          burstWaitingEl.textContent = 'Still waiting on the host. If this hangs, ask them to retake.';
        }
      }, 20_000);
    }
    selectionCounterEl.classList.toggle('hidden', waiting);
    buildBurstGrid();
  }

  let burstThumbEls = [];

  function buildBurstGrid() {
    if (selectionConfirmed) return;
    burstGridEl.innerHTML = '';
    burstThumbEls = [];
    capturedFrames.forEach((blob, idx) => {
      if (!blob) return;
      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'burst-thumb';
      thumb.setAttribute('aria-pressed', 'false');

      const img = document.createElement('img');
      img.src = getThumbUrl(blob);
      img.alt = `Frame ${idx + 1}`;
      img.draggable = false;

      const badge = document.createElement('span');
      badge.className = 'thumb-badge';

      const no = document.createElement('span');
      no.className = 'thumb-no';
      no.textContent = String(idx + 1).padStart(2, '0');

      thumb.append(img, badge, no);
      thumb.addEventListener('click', () => toggleFrame(idx));
      burstGridEl.appendChild(thumb);
      burstThumbEls.push({ el: thumb, badge, index: idx });
    });
    updateBurstSelection();
  }

  function toggleFrame(idx) {
    if (selectionConfirmed) return;
    selectionTouched = true;
    const at = selectedIndices.indexOf(idx);
    if (at !== -1) {
      selectedIndices = selectedIndices.filter((i) => i !== idx);
    } else {
      const maxPick = selectedLayout.shots;
      if (selectedIndices.length >= maxPick) selectedIndices.shift();
      selectedIndices.push(idx);
    }
    dataChannelManager?.sendJson({ type: 'selection', indices: selectedIndices });
    updateBurstSelection();
  }

  function updateBurstSelection() {
    const maxPick = selectedLayout.shots;
    const available = capturedFrames.filter(Boolean).length;
    const count = selectedIndices.length;
    if (selectionCounterEl) {
      selectionCounterEl.textContent = available > 0
        ? `${count} of up to ${Math.min(maxPick, available)} chosen · Your strip will hold ${count || '—'} frame${count === 1 ? '' : 's'}`
        : 'Select the frames that make the strip.';
    }
    const meterFill = $('selection-meter-fill');
    if (meterFill) {
      const pct = maxPick > 0 ? Math.min(100, (count / maxPick) * 100) : 0;
      meterFill.style.width = `${pct}%`;
    }
    confirmSelectionBtn.classList.toggle('hidden', count === 0);
    confirmSelectionBtn.disabled = count === 0;
    for (const { el, badge, index } of burstThumbEls) {
      const pos = selectedIndices.indexOf(index);
      const selected = pos !== -1;
      el.classList.toggle('selected', selected);
      el.setAttribute('aria-pressed', String(selected));
      badge.textContent = selected ? String(pos + 1) : '';
    }
  }

  function maybeAutoSelect() {
    if (selectionConfirmed || selectionTouched) return;
    const available = capturedFrames
      .map((blob, idx) => (blob ? idx : -1))
      .filter((idx) => idx !== -1);
    if (available.length === 0) return;
    selectedIndices = available.slice(0, selectedLayout.shots);
    updateBurstSelection();
  }

  function confirmSelection() {
    if (selectionConfirmed) return;
    if (selectedIndices.length === 0) return;
    selectionConfirmed = true;
    framesReady = framesReady || capturedFrames.filter(Boolean).length > 0;
    confirmSelectionBtn.classList.add('hidden');
    selectionPhaseEl.classList.add('hidden');
    stripCustomizationEl.classList.remove('hidden');
    renderThemePicker();
    renderOrientationPicker();
    stripCaptionInput.value = currentCaption;
    scheduleStripPreview();
  }

  confirmSelectionBtn.addEventListener('click', () => {
    dataChannelManager?.sendJson({ type: 'confirm', indices: selectedIndices });
    confirmSelection();
  });

  $('back-to-selection-btn')?.addEventListener('click', () => {
    selectionConfirmed = false;
    stripCustomizationEl.classList.add('hidden');
    selectionPhaseEl.classList.remove('hidden');
    confirmSelectionBtn.disabled = false;
    buildBurstGrid();
    updateBurstSelection();
  });

  function renderThemePicker() {
    stripThemePickerEl.innerHTML = '';
    for (const theme of STRIP_THEMES) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'theme-tile' + (theme.id === currentThemeId ? ' is-active' : '');
      tile.dataset.themeId = theme.id;
      tile.setAttribute('aria-pressed', String(theme.id === currentThemeId));
      const chip = document.createElement('span');
      chip.className = 'theme-chip';
      chip.style.background = theme.bg;
      chip.style.borderColor = theme.border;
      const name = document.createElement('span');
      name.className = 'theme-name';
      name.textContent = theme.label;
      tile.append(chip, name);
      tile.addEventListener('click', () => {
        currentThemeId = theme.id;
        dataChannelManager?.sendJson({ type: 'theme', themeId: currentThemeId });
        updateThemeActive();
        scheduleStripPreview();
      });
      stripThemePickerEl.appendChild(tile);
    }
  }

  function updateThemeActive() {
    for (const tile of stripThemePickerEl.querySelectorAll('.theme-tile')) {
      const active = tile.dataset.themeId === currentThemeId;
      tile.classList.toggle('is-active', active);
      tile.setAttribute('aria-pressed', String(active));
    }
  }

  function renderOrientationPicker() {
    stripOrientationPickerEl.innerHTML = '';
    for (const orientation of STRIP_ORIENTATIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-btn' + (orientation.id === currentOrientationId ? ' filter-btn-active' : '');
      btn.textContent = `${orientation.icon} ${orientation.label}`;
      btn.title = orientation.label;
      btn.addEventListener('click', () => {
        currentOrientationId = orientation.id;
        dataChannelManager?.sendJson({ type: 'orientation', orientationId: currentOrientationId });
        renderOrientationPicker();
        scheduleStripPreview();
      });
      stripOrientationPickerEl.appendChild(btn);
    }
  }

  let captionDebounceTimer = null;
  stripCaptionInput.addEventListener('input', () => {
    currentCaption = stripCaptionInput.value;
    dataChannelManager?.sendJson({ type: 'caption', caption: currentCaption });
    invalidateAfterglow();
    clearTimeout(captionDebounceTimer);
    captionDebounceTimer = setTimeout(scheduleStripPreview, 260);
  });

  let stripPreviewTimer = null;
  let stripRenderInFlight = false;
  let stripPreviewDirty = true;

  function scheduleStripPreview() {
    stripPreviewDirty = true;
    clearTimeout(stripPreviewTimer);
    stripPreviewTimer = setTimeout(runStripPreview, 100);
  }

  async function runStripPreview() {
    if (stripRenderInFlight) {
      scheduleStripPreview();
      return;
    }
    const selectedBlobs = selectedIndices.map((idx) => capturedFrames[idx]).filter(Boolean);
    if (selectedBlobs.length === 0) return;

    stripRenderInFlight = true;
    try {
      const drawables = await Promise.all(selectedBlobs.map(stripFrame));
      const rendered = await renderPhotoStrip({
        frames: drawables,
        themeId: currentThemeId,
        caption: currentCaption,
        layoutType: selectedLayout.id,
        orientation: currentOrientationId
      });
      stripCanvas.width = rendered.width;
      stripCanvas.height = rendered.height;
      const ctx = stripCanvas.getContext('2d');
      ctx.drawImage(rendered, 0, 0);
      stripCanvas.setAttribute('aria-label', `Photo strip with ${selectedBlobs.length} frames`);
      stripPreviewDirty = false;
    } catch (err) {
      console.warn('Failed to render the strip preview:', err);
    } finally {
      stripRenderInFlight = false;
    }
  }

  async function ensureStripRendered() {
    if (!stripPreviewDirty && stripCanvas.width > 0) return;
    await runStripPreview();
  }

  downloadStripBtn.addEventListener('click', async () => {
    if (selectedFrameBlobs().length === 0) return;
    downloadStripBtn.disabled = true;
    try {
      await ensureStripRendered();
      if (stripCanvas.width === 0 || stripCanvas.height === 0) return;
      stripCanvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, `two-shot-strip-${roomId}-${Date.now()}.png`);
      }, 'image/png');
    } finally {
      downloadStripBtn.disabled = false;
    }
  });

  // ---- Afterglow ---------------------------------------------------------
  let afterglowHtml = '';
  let afterglowKey = '';
  let afterglowBuilding = null;

  function currentAfterglowKey() {
    return `${selectedIndices.join(',')}|${currentCaption}|${roomId}`;
  }

  function invalidateAfterglow() {
    afterglowHtml = '';
    afterglowKey = '';
  }

  function selectedFrameBlobs() {
    return selectedIndices.map((idx) => capturedFrames[idx]).filter(Boolean);
  }

  async function ensureAfterglow() {
    const frames = selectedFrameBlobs();
    if (frames.length === 0) throw new Error('No frames selected.');
    const key = currentAfterglowKey();
    if (afterglowHtml && afterglowKey === key) return afterglowHtml;
    if (afterglowBuilding) return afterglowBuilding;
    afterglowBuilding = buildAfterglowHtml({
      frames,
      caption: currentCaption,
      roomCode: roomId
    })
      .then((html) => {
        afterglowHtml = html;
        afterglowKey = key;
        return html;
      })
      .finally(() => {
        afterglowBuilding = null;
      });
    return afterglowBuilding;
  }

  let previewCleanup = null;
  let modalReturnFocus = null;

  function openAfterglow() {
    if (!afterglowModal) return;
    const frames = selectedFrameBlobs();
    if (frames.length === 0) {
      if (afterglowNote) afterglowNote.textContent = 'Choose at least one frame first.';
      return;
    }

    modalReturnFocus = document.activeElement;
    afterglowModal.classList.remove('hidden');
    afterglowPreview.innerHTML = '';
    afterglowDownloadBtn.disabled = false;
    if (afterglowNote) afterglowNote.textContent = 'One file · works offline · nothing uploaded';
    document.body.style.overflow = 'hidden';
    afterglowCloseBtn?.focus();

    try {
      previewCleanup?.();
      previewCleanup = mountAfterglowPreview(afterglowPreview, {
        frames,
        caption: currentCaption,
        roomCode: roomId
      });
    } catch (err) {
      console.warn('Afterglow preview failed:', err);
      previewCleanup = null;
      afterglowPreview.textContent = 'Afterglow could not be developed on this device.';
      afterglowDownloadBtn.disabled = true;
    }
  }

  function closeAfterglow() {
    if (!afterglowModal || afterglowModal.classList.contains('hidden')) return;
    previewCleanup?.();
    previewCleanup = null;
    afterglowModal.classList.add('hidden');
    afterglowPreview.innerHTML = '';
    document.body.style.overflow = '';
    modalReturnFocus?.focus?.();
  }

  afterglowBtn?.addEventListener('click', openAfterglow);
  afterglowCloseBtn?.addEventListener('click', closeAfterglow);
  afterglowModal?.addEventListener('click', (event) => {
    if (event.target === afterglowModal) closeAfterglow();
  });
  afterglowModal?.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      afterglowModal.querySelectorAll('button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAfterglow();
  });
  afterglowDownloadBtn?.addEventListener('click', async () => {
    afterglowDownloadBtn.disabled = true;
    if (afterglowNote) afterglowNote.textContent = 'Developing the file…';
    try {
      const html = await ensureAfterglow();
      downloadBlob(new Blob([html], { type: 'text/html' }), `two-shot-afterglow-${roomId}-${Date.now()}.html`);
      if (afterglowNote) afterglowNote.textContent = 'Saved. Open it offline, any time.';
    } catch (err) {
      console.warn('Afterglow download failed:', err);
      if (afterglowNote) afterglowNote.textContent = 'Could not develop the file. Try again.';
    } finally {
      afterglowDownloadBtn.disabled = false;
    }
  });

  // ---- Recap -------------------------------------------------------------
  downloadRecapBtn.addEventListener('click', async () => {
    if (!isRecapSupported()) {
      recapNoteEl.textContent = 'Video recording is not supported on this browser. The strip and Afterglow still work.';
      return;
    }
    if (capturedFrames.length === 0) return;

    downloadRecapBtn.disabled = true;
    recapNoteEl.textContent = '';
    recapProgressContainer.classList.remove('hidden');
    recapProgressContainer.setAttribute('aria-valuenow', '0');

    try {
      const { blob: videoBlob, staticSlots, mimeType: recapMime } = await generateRecapVideo({
        frames: capturedFrames,
        clips: countdownClips,
        clipDurations,
        selectedIndices,
        themeId: currentThemeId,
        caption: currentCaption,
        layoutType: selectedLayout.id,
        orientation: currentOrientationId
      }, (pct) => {
        recapBar.style.width = `${pct}%`;
        recapProgressContainer.setAttribute('aria-valuenow', String(pct));
        recapLabel.textContent = `Generating video… ${pct}%`;
      });
      const recapExt = recapExtensionForMimeType(recapMime || videoBlob.type);
      downloadBlob(videoBlob, `two-shot-recap-${roomId}-${Date.now()}.${recapExt}`);
      if (staticSlots.length > 0) {
        recapNoteEl.textContent = staticSlots.length === selectedIndices.length
          ? 'No countdown recordings were captured. This recap uses your still photos.'
          : `Frame${staticSlots.length > 1 ? 's' : ''} ${staticSlots.map((s) => s + 1).join(', ')} had no recording, so stills were used there.`;
      }
    } catch (err) {
      console.error('Recap video generation failed:', err);
      recapNoteEl.textContent = 'Could not make the recap on this device. The strip and Afterglow are unaffected.';
    } finally {
      downloadRecapBtn.disabled = false;
      recapProgressContainer.classList.add('hidden');
      recapBar.style.width = '0%';
    }
  });

  // ---- Leaving review ----------------------------------------------------
  function returnToStage() {
    captureRunId += 1;
    selectionConfirmed = false;
    selectionTouched = false;
    selectedIndices = [];
    countdownClips = [];
    clipDurations = [];
    capturedFrames = [];
    reviewArea.classList.add('hidden');
    roomShellEl?.classList.remove('hidden');
    selectionPhaseEl.classList.remove('hidden');
    stageArea.classList.remove('hidden');
    stripCustomizationEl.classList.add('hidden');
    previewActive = true;
    startRenderLoop();
    sessionActive = false;
    framesReady = false;
    expectedFrameCount = 0;
    totalShots = 0;
    iAmReady = false;
    readyBtn.textContent = 'Ready';
    readyBtn.classList.remove('ready-active');
    readyBtn.disabled = false;
    startBtn.disabled = true;
    confirmSelectionBtn.disabled = false;
    clearTimeout(transferTimeout);
    stripPreviewDirty = true;
    stripCanvas.width = 0;
    stripCanvas.height = 0;
    countdownOverlay.classList.add('hidden');
    captureProgressEl.classList.add('hidden');
    countdownTitle.textContent = '';
    countdownNumber.textContent = '';
    captureBarEl.style.width = '0%';
    flashOverlay.classList.add('hidden');
    flashOverlay.classList.remove('flash-active');

    for (const url of thumbUrlCache.values()) URL.revokeObjectURL(url);
    thumbUrlCache.clear();
    clearStripBitmaps();
    invalidateAfterglow();
    closeAfterglow();
    recapNoteEl.textContent = '';
    slots.host.lastLandmarks = null;
    slots.guest.lastLandmarks = null;
    updateReadyUI(lastRoom?.ready_host, lastRoom?.ready_guest);
  }

  async function requestRetake() {
    dataChannelManager?.sendJson({ type: 'retake' });
    const field = role === 'host' ? 'ready_host' : 'ready_guest';
    await supabase
      .from('rooms')
      .update({ [field]: false })
      .eq('id', roomId)
      .then(({ error }) => {
        if (error) console.warn('Could not clear ready state:', error.message);
      });
    returnToStage();
  }

  retakeBtn.addEventListener('click', requestRetake);
  $('review-stage-btn')?.addEventListener('click', requestRetake);

  // ---- Vision & render loop ---------------------------------------------
  let segBusy = false;
  let segClock = 1;
  let shutterBusy = false;

  const segCanvas = document.createElement('canvas');
  segCanvas.width = isLowEnd ? 256 : 384;
  segCanvas.height = isLowEnd ? 144 : 216;
  const segCtx = segCanvas.getContext('2d', { willReadFrequently: true });

  const SEG_INTERVAL = isLowEnd ? 55 : 35;
  const FACE_INTERVAL = isLowEnd ? 120 : 70;

  function smoothMask(slot, extracted) {
    const prev = slot.lastMask?.data;
    const cur = extracted.data;
    const alpha = computeBlendAlpha(prev, cur);
    if (alpha < 1) {
      if (!slot.blendBuf || slot.blendBuf.length !== cur.length) {
        slot.blendBuf = new Float32Array(cur.length);
      }
      const blended = slot.blendBuf;
      for (let i = 0; i < blended.length; i++) {
        blended[i] = cur[i] * alpha + prev[i] * (1 - alpha);
      }
      extracted.data = blended;
    }
    return extracted;
  }

  let proximityShown = false;
  function updateProximityWarning(slot) {
    if (slot.key !== role) return;
    if (slot.isClose !== proximityShown) {
      proximityShown = slot.isClose;
      proximityEl.classList.toggle('hidden', !slot.isClose);
    }
    if (!sessionActive) {
      readyBtn.disabled = slot.isClose;
      readyBtn.title = slot.isClose ? 'Step back from the camera before readying.' : '';
    }
  }

  function trySegment() {
    if (!previewActive || document.hidden || segBusy || shutterBusy || !segmenter) return;
    const now = performance.now();
    const candidates = [slots.host, slots.guest].filter(
      (s) => s.video && s.video.readyState >= 2 && s.video.videoWidth > 0 && (now - s.lastSegAt >= SEG_INTERVAL)
    );
    if (candidates.length === 0) return;
    const slot = candidates.reduce((a, b) => (a.lastSegAt <= b.lastSegAt ? a : b));

    segBusy = true;
    try {
      segCtx.drawImage(slot.video, 0, 0, segCanvas.width, segCanvas.height);
      segmenter.segmentForVideo(segCanvas, segClock++, (result) => {
        try {
          const extracted = extractPersonMask(result);
          if (extracted) {
            const smoothed = smoothMask(slot, extracted);
            const pxLen = smoothed.width * smoothed.height * 4;
            if (!slot.pixelsBuf || slot.pixelsBuf.length !== pxLen) {
              slot.pixelsBuf = new Uint8ClampedArray(pxLen);
            }
            slot.lastMask = {
              data: smoothed.data,
              width: smoothed.width,
              height: smoothed.height,
              pixels: buildMaskPixels(smoothed.data, smoothed.width, smoothed.height, isLowEnd, slot.pixelsBuf)
            };
            const proximity = computeProximity(smoothed.data, smoothed.height);
            slot.isClose = proximity.isClose;
            updateProximityWarning(slot);
            slot.lastSegAt = performance.now();
          }
        } finally {
          result.close();
          segBusy = false;
        }
      });
    } catch (err) {
      segBusy = false;
      console.warn('Segmentation frame failed:', err);
    }
  }

  function activeFilterFor(key) {
    return key === role ? currentFilterId : remoteFilterId;
  }

  function tryDetectFaces() {
    if (!previewActive || document.hidden || shutterBusy) return;
    const now = performance.now();
    const candidates = [slots.host, slots.guest].filter((s) => {
      if (!s.video || s.video.readyState < 2 || s.video.videoWidth === 0) return false;
      if (activeFilterFor(s.key) === 'none') return false;
      if (!landmarkers[s.key]) return false;
      return now - s.lastFaceAt >= FACE_INTERVAL;
    });
    if (candidates.length === 0) return;
    const slot = candidates.reduce((a, b) => (a.lastFaceAt <= b.lastFaceAt ? a : b));
    try {
      const vw = slot.video.videoWidth;
      const vh = slot.video.videoHeight;
      const dw = 320;
      const dh = Math.max(2, Math.round((320 * vh) / vw));
      if (!slot.faceCv || slot.faceCv.width !== dw || slot.faceCv.height !== dh) {
        slot.faceCv = document.createElement('canvas');
        slot.faceCv.width = dw;
        slot.faceCv.height = dh;
      }
      const fctx = slot.faceCv.getContext('2d');
      fctx.drawImage(slot.video, 0, 0, dw, dh);
      const landmarks = detectFace(landmarkers[slot.key], slot.faceCv, performance.now());
      if (landmarks) {
        slot.lastLandmarks = landmarks;
        slot.lastLandmarksAt = performance.now();
      }
      slot.lastFaceAt = performance.now();
    } catch {
      // A transient detection failure must not stop the loop.
    }
  }

  function buildEntries() {
    const entries = [];
    for (const slot of [slots.host, slots.guest]) {
      const video = slot.video;
      if (!video || video.readyState < 2 || video.videoWidth === 0) continue;
      const lookId = slot.key === role ? currentLookId : remoteLookId;
      entries.push({
        key: slot.key,
        source: video,
        sourceW: video.videoWidth,
        sourceH: video.videoHeight,
        mask: segmenter ? slot.lastMask : null,
        landmarks: slot.lastLandmarks,
        cssFilter: getLookById(lookId).filter
      });
    }
    return entries;
  }

  let lastVoiceTick = 0;
  function voiceTick(now) {
    if (now - lastVoiceTick < 150) return;
    lastVoiceTick = now;
    voice.resume();
    for (const key of ['host', 'guest']) {
      const row = partRows[key];
      if (row) row.li.classList.toggle('speaking', voice.speaking(key, now));
    }
  }

  let rafId = null;
  function frame(now) {
    if (!previewActive || document.hidden) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(frame);
    const t = now || performance.now();
    trySegment();
    tryDetectFaces();
    voiceTick(t);
    try {
      compositor.render(buildEntries(), (entry, sctx, w, h, cover) => {
        drawFilter(sctx, entry.landmarks, activeFilterFor(entry.key), w, h, cover, entry.key);
      });
    } catch (err) {
      console.warn('Compositor frame failed:', err?.message);
    }
  }

  function startRenderLoop() {
    if (rafId === null && previewActive) rafId = requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else {
      startRenderLoop();
    }
  });

  startRenderLoop();
}
