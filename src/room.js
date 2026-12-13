import { supabase, isSupabaseConfigured } from './supabase.js';
import {
  getLocalStream,
  hasLiveMic,
  hostConnect,
  guestConnect
} from './webrtc.js';
import {
  stabilizeMask,
  createSegmenter,
  decontaminateEdges,
  extractPersonMask,
  isMaskUsable,
  markGpuBroken,
  refineMask,
  segmentationCanvasSize,
  sharpenConfidenceMask
} from './segmentation.js';
import { createCompositor, buildMaskPixels } from './compositor.js';
import {
  FACE_FILTERS,
  getFaceFilter,
  isFaceFilterId,
  faceFilterPlacement,
  blendFacePose,
  preloadFilterImage,
  getDecodedFilterImage
} from './facefilters.js';
import { createFaceTracker, firstFaceLandmarks } from './facetracking.js';
import { FILTER_ART as FILTER_ART_SVG } from './filter-art.js';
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
  renderPhotoStrip,
  paintThemeSwatch,
  downloadBlob
} from './photostrip.js';
import { generateRecapVideo, isRecapSupported, recapExtensionForMimeType } from './recap.js';
import { startSlotRecorder, isSlotRecordingSupported } from './slotrecorder.js';
import { FILMS, getFilmById } from './films.js';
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

// One layout list for welcome, capture, and finish in BOTH modes.
// 4x1 is the default. Duo syncs the choice through rooms.layout; solo
// keeps it local. Same ids drive strip geometry in photostrip.js.
const LAYOUTS = [
  { id: '4x1', label: '4×1', cols: 4, rows: 1, shots: 4 },
  { id: '2x2', label: '2×2', cols: 2, rows: 2, shots: 4 },
  { id: '1x4', label: '1×4', cols: 1, rows: 4, shots: 4 },
  { id: '3x2', label: '3×2', cols: 3, rows: 2, shots: 6 },
  { id: '4x2', label: '4×2', cols: 4, rows: 2, shots: 8 },
  { id: '3x3', label: '3×3', cols: 3, rows: 3, shots: 9 },
  { id: '2x3', label: '2×3', cols: 2, rows: 3, shots: 6 },
  { id: '2x4', label: '2×4', cols: 2, rows: 4, shots: 8 }
];
const SOLO_LAYOUTS = LAYOUTS; // alias: identical choices in both modes
const DEFAULT_LAYOUT_ID = '4x1';
const isSoloMode = new URLSearchParams(window.location.search).get('mode') === 'solo';


const statusEl = $('peer-status');
const participantsEl = $('participants');
const sessionTimerEl = $('session-timer');
const sessionTimerText = $('session-timer-text');
const sessionTimerFill = $('session-timer-fill');
const bootScreen = $('boot-screen');
const errorBox = $('error-box');
const errorMessageEl = $('error-message');
const retryBtn = $('retry-btn');
const stageArea = $('stage-area');
const canvas = $('stage-canvas');
const bgPickerEl = $('bg-picker');
const layoutPickerEl = $('layout-picker'); // scene Frame tab removed; null-safe below
const finishLayoutPickerEl = $('finish-layout-picker');
const filterPickerEl = $('filter-picker');
const filterStatusEl = $('filter-status');
const filterTargetHostBtn = $('filter-target-host');
const filterTargetGuestBtn = $('filter-target-guest');
const filmPickerEl = $('film-picker');
const readyStatusEl = { textContent: '' }; // ready state shown by button + dots, not text
const readyBtn = $('ready-btn');
const startBtn = $('start-btn');
const shutterHintEl = { textContent: '' };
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
const connectionChip = null; // status is shown by dots/controls, not text

const reviewArea = $('review-area');
const reviewStageArea = $('review-stage-area');
const reviewCanvas = $('review-canvas');
const reviewParticipantsEl = $('review-participants');
const reviewMicBtn = $('review-mic-btn');
let reviewCompositor = null;
const selectionPhaseEl = $('selection-phase');
const roomShellEl = document.querySelector('.room-shell');
const burstGridEl = $('burst-grid');
const burstWaitingEl = $('burst-waiting');
const selectionCounterEl = $('selection-counter');
const confirmSelectionBtn = $('confirm-selection-btn');
const stripCustomizationEl = $('strip-customization');
const stripThemePickerEl = $('strip-theme-picker');
const finishLayoutRailEl = $('finish-layout-rail');
const stripThemeRailEl = $('strip-theme-rail');
const stripCaptionRailInput = $('strip-caption-rail-input');
const stripCaptionInput = $('strip-caption-input');
const stripCanvas = $('strip-canvas');
const downloadStripBtn = $('download-strip-btn');
const downloadRecapBtn = $('download-recap-btn');
const recapProgressContainer = $('recap-progress-container');
const recapBar = $('recap-bar');
const recapLabel = $('recap-label');
const recapNoteEl = $('recap-note');

startBtn.innerHTML = ICONS.camera;

if (roomId) $('room-id').textContent = roomId;

const roleBadge = $('role-badge');
if (roleBadge) {
  roleBadge.textContent = role === 'host' ? 'Host' : 'Guest';
  roleBadge.classList.toggle('guest', role === 'guest');
}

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
  if (!passcode) return `Join my Two Shot room: ${url}`;
  return `Join my Two Shot room:\n${url}\nPasscode: ${passcode}`;
}

// One-time invite dialog for the host. Shown on first room entry only
// (sessionStorage flag survives refresh within the tab; new tab = new
// entry). Guest never sees it. Sized by CSS in vw/dvh units.
const inviteDialog = $('invite-dialog');
const inviteDialogClose = $('invite-dialog-close');
const inviteDialogCopy = $('invite-dialog-copy');
let inviteDialogShownFor = null;

function maybeShowInviteDialog() {
  if (isSoloMode || role !== 'host' || !inviteDialog) return;
  const key = `photobooth:invite-shown:${roomId}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { /* private mode: show once per load */ }
  inviteDialogShownFor = roomId;
  inviteDialog.classList.remove('hidden');
  inviteDialogClose?.focus();
}

function hideInviteDialog() {
  inviteDialog?.classList.add('hidden');
}

inviteDialogClose?.addEventListener('click', hideInviteDialog);
inviteDialogCopy?.addEventListener('click', async () => {
  await copyInvite();
  hideInviteDialog();
});
inviteDialog?.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hideInviteDialog();
});
inviteDialog?.addEventListener('click', (e) => {
  if (e.target === inviteDialog) hideInviteDialog();
});


// ---- Welcome gate ---------------------------------------------------------
// Landing shows the same chooser after Continue-on-landing OR on direct
// room.html entry. Duo stays authoritative (room row); solo is local-only.
// No camera, no authorization, no room watcher runs until confirmed.
const welcomeDialog = $('welcome-dialog');
let welcomeLayoutId = null; // defaults to 4x1 in render
let welcomeMode = isSoloMode ? 'solo' : 'duo';
let welcomeBgRemove = true;
let welcomeResolve = null;

function layoutDiagramHtml(layout) {
  const cells = Array.from({ length: layout.cols * layout.rows }, () => '<span></span>').join('');
  return `<span class="welcome-diagram" style="grid-template-columns:repeat(${layout.cols},1fr)" aria-hidden="true">${cells}</span>`;
}

function renderWelcomeLayouts(containerId, pickerId) {
  const container = $(containerId);
  if (!container) return;
  const list = LAYOUTS; // same choices for duo and solo
  container.innerHTML = '';
  for (const layout of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'welcome-tile' + (layout.id === welcomeLayoutId ? ' is-active' : '');
    btn.setAttribute('aria-pressed', String(layout.id === welcomeLayoutId));
    btn.dataset.layoutId = layout.id;
    btn.innerHTML = `${layoutDiagramHtml(layout)}<span class="welcome-tile-label">${layout.label}</span><span class="welcome-tile-sub">${layout.shots} frames</span>`;
    btn.addEventListener('click', () => {
      welcomeLayoutId = layout.id;
      for (const t of container.querySelectorAll('.welcome-tile')) {
        const active = t.dataset.layoutId === layout.id;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-pressed', String(active));
      }
    });
    container.appendChild(btn);
  }
  if (!welcomeLayoutId || !list.some((l) => l.id === welcomeLayoutId)) {
    welcomeLayoutId = DEFAULT_LAYOUT_ID;
    for (const t of container.querySelectorAll('.welcome-tile')) {
      const active = t.dataset.layoutId === welcomeLayoutId;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-pressed', String(active));
    }
  }
  // No summary line: each tile already shows its label + frame count.
}

function syncWelcomeModeUi() {
  try { syncWelcomeModeUiInner(); } catch (err) { console.warn('Welcome render failed:', err?.message); }
}

function syncWelcomeModeUiInner() {
  const solo = welcomeMode === 'solo';
  $('welcome-mode-solo')?.classList.toggle('is-active', solo);
  $('welcome-mode-duo')?.classList.toggle('is-active', !solo);
  $('welcome-mode-solo')?.setAttribute('aria-pressed', String(solo));
  $('welcome-mode-duo')?.setAttribute('aria-pressed', String(!solo));
  // Background removal row is ALWAYS visible. Duo: locked ON. Solo: free.
  // Returning to duo slides it back ON and re-locks.
  if (!solo) welcomeBgRemove = true;
  const bw = $('welcome-bg-toggle');
  if (bw) {
    bw.setAttribute('aria-pressed', String(welcomeBgRemove));
    bw.setAttribute('aria-checked', String(welcomeBgRemove));
    bw.disabled = !solo;
    bw.setAttribute('aria-disabled', String(!solo));
  }
  const lock = $('welcome-bg-lock');
  if (lock) lock.textContent = solo ? '' : 'Locked for two';
  $('welcome-instructions').textContent = solo
    ? 'Pick a layout, turn background removal on or off, then continue. The camera starts after you continue.'
    : 'Pick a layout, then continue. You will create or join the room next.';
  renderWelcomeLayouts('welcome-layouts', 'welcome-layout-note');
}

function showWelcomeGate() {
  return new Promise((resolve) => {
    welcomeResolve = resolve;
    if (!welcomeDialog) { resolve({ mode: welcomeMode, layoutId: welcomeLayoutId || DEFAULT_LAYOUT_ID, bgRemove: welcomeBgRemove }); return; }
    // Preselect from session (landing) or room default.
    try {
      const savedLayout = sessionStorage.getItem('photobooth:layout');
      welcomeLayoutId = LAYOUTS.some((l) => l.id === savedLayout) ? savedLayout : null;
      const savedMode = sessionStorage.getItem('photobooth:mode');
      const urlMode = new URLSearchParams(window.location.search).get('mode');
      const hasRoom = /^[A-Z2-9]{4,12}$/.test(roomId);
      // Explicit URL mode wins. A room link is always duo. Saved solo only
      // applies to bare room.html entries (no room code, no duo token flow).
      if (urlMode === 'solo') welcomeMode = 'solo';
      else if (urlMode === 'duo' || hasRoom) welcomeMode = 'duo';
      else if (savedMode === 'solo' || savedMode === 'duo') welcomeMode = savedMode;
      welcomeBgRemove = sessionStorage.getItem('photobooth:bgRemove') !== 'off';
    } catch { /* private mode */ }
    syncWelcomeModeUi();
    welcomeDialog.classList.remove('hidden');
    $('welcome-mode-duo')?.focus();
  });
}

function confirmWelcome() {
  welcomeDialog?.classList.add('hidden');
  document.body.classList.remove('welcome-pending');
  const bw = $('welcome-bg-toggle');
  if (bw && welcomeMode === 'solo') welcomeBgRemove = bw.getAttribute('aria-pressed') !== 'false';
  if (welcomeMode === 'duo') welcomeBgRemove = true;
  try {
    sessionStorage.setItem('photobooth:mode', welcomeMode);
    sessionStorage.setItem('photobooth:layout', welcomeLayoutId);
    sessionStorage.setItem('photobooth:bgRemove', welcomeBgRemove ? 'on' : 'off');
  } catch { /* private mode */ }
  welcomeResolve?.({ mode: welcomeMode, layoutId: welcomeLayoutId, bgRemove: welcomeBgRemove });
  welcomeResolve = null;
}

$('welcome-mode-solo')?.addEventListener('click', () => { welcomeMode = 'solo'; syncWelcomeModeUi(); });
$('welcome-mode-duo')?.addEventListener('click', () => { welcomeMode = 'duo'; syncWelcomeModeUi(); });
$('welcome-bg-toggle')?.addEventListener('click', (e) => {
  if (welcomeMode !== 'solo') return; // locked ON for duo
  const btn = e.currentTarget;
  const on = btn.getAttribute('aria-pressed') !== 'true';
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-checked', String(on));
});
$('welcome-continue')?.addEventListener('click', confirmWelcome);

const stripEditorBtn = $('strip-editor-fab');
const stripEditorPop = $('strip-editor');
const stripEditorClose = $('strip-editor-close');
let stripEditorOpen = false;
let stripEditorHideTimer = null;
const stripEditorSheetQuery = window.matchMedia('(max-width: 640px)');

function positionStripEditor() {
  if (!stripEditorPop || !stripEditorBtn || !stripEditorOpen) return;
  // Phones: a bottom sheet owns the width and the thumb zone; CSS places
  // it, so inline coordinates must be cleared.
  const sheet = stripEditorSheetQuery.matches;
  stripEditorPop.classList.toggle('is-sheet', sheet);
  if (sheet) {
    stripEditorPop.style.left = '';
    stripEditorPop.style.top = '';
    return;
  }
  const btn = stripEditorBtn.getBoundingClientRect();
  // offsetWidth/Height ignore the opening scale transform, so clamping
  // stays correct when a resize lands mid-animation.
  const popW = stripEditorPop.offsetWidth;
  const popH = stripEditorPop.offsetHeight;
  const margin = 12;
  // The launcher is a bottom-right pill: open above it, right-aligned,
  // then clamp both axes so the popover never leaves the viewport.
  let left = btn.right - popW;
  let top = btn.top - popH - 8;
  left = Math.max(margin, Math.min(left, window.innerWidth - popW - margin));
  top = Math.max(margin, Math.min(top, window.innerHeight - popH - margin));
  stripEditorPop.style.left = `${Math.round(left)}px`;
  stripEditorPop.style.top = `${Math.round(top)}px`;
}

function setStripEditorOpen(open) {
  if (!stripEditorPop || !stripEditorBtn) return;
  clearTimeout(stripEditorHideTimer);
  if (open) {
    stripEditorOpen = true;
    stripEditorPop.classList.remove('hidden', 'is-closing');
    stripEditorBtn.setAttribute('aria-expanded', 'true');
    positionStripEditor();
    // Position first, then animate. Re-triggering the class restarts the
    // slide-and-expand even if the popover was closed mid-animation.
    requestAnimationFrame(() => {
      if (!stripEditorOpen) return;
      positionStripEditor();
      stripEditorPop.classList.remove('is-opening');
      void stripEditorPop.offsetWidth;
      stripEditorPop.classList.add('is-opening');
    });
    stripEditorClose?.focus();
    return;
  }

  stripEditorOpen = false;
  stripEditorBtn.setAttribute('aria-expanded', 'false');
  stripEditorPop.classList.remove('is-opening');
  stripEditorPop.classList.add('is-closing');
  stripEditorHideTimer = setTimeout(() => {
    if (stripEditorOpen) return;
    stripEditorPop.classList.add('hidden');
    stripEditorPop.classList.remove('is-closing');
  }, 180);
}

stripEditorBtn?.addEventListener('click', () => setStripEditorOpen(!stripEditorOpen));
stripEditorClose?.addEventListener('click', () => {
  setStripEditorOpen(false);
  stripEditorBtn?.focus();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stripEditorOpen) {
    setStripEditorOpen(false);
    stripEditorBtn?.focus();
  }
});
document.addEventListener('pointerdown', (e) => {
  if (!stripEditorOpen) return;
  if (stripEditorPop?.contains(e.target)) return;
  if (stripEditorBtn?.contains(e.target)) return;
  setStripEditorOpen(false);
});
window.addEventListener('resize', positionStripEditor);
window.addEventListener('scroll', positionStripEditor, { passive: true });
stripEditorSheetQuery.addEventListener?.('change', positionStripEditor);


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
    window.prompt('Send this link to your guest:', text);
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
const sceneDesktop = window.matchMedia('(min-width: 1100px)');

function setDrawer(open) {
  if (!sceneDrawer || !sceneScrim) return;
  if (sceneDesktop.matches) {
    sceneScrim.classList.add('hidden');
    sceneDrawer.setAttribute('aria-hidden', 'false');
    document.body.classList.remove('drawer-open');
    return;
  }
  sceneDrawer.classList.toggle('is-open', open);
  sceneDrawer.setAttribute('aria-hidden', String(!open));
  sceneScrim.classList.toggle('hidden', !open);
  sceneOpenBtn?.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('drawer-open', open);
  if (open) sceneCloseBtn?.focus();
}

function syncDrawerMode() {
  if (!sceneDrawer || !sceneScrim) return;
  if (sceneDesktop.matches) {
    sceneDrawer.classList.remove('is-open');
    sceneDrawer.setAttribute('aria-hidden', 'false');
    sceneScrim.classList.add('hidden');
    sceneOpenBtn?.setAttribute('aria-expanded', 'true');
    document.body.classList.remove('drawer-open');
  } else {
    const open = sceneDrawer.classList.contains('is-open');
    sceneDrawer.setAttribute('aria-hidden', String(!open));
    sceneOpenBtn?.setAttribute('aria-expanded', String(open));
  }
}

syncDrawerMode();
sceneDesktop.addEventListener?.('change', syncDrawerMode);

const sceneTabs = Array.from(document.querySelectorAll('[data-scene-tab]'));
const scenePanels = Array.from(document.querySelectorAll('[data-scene-panel]'));

function showScenePanel(id) {
  for (const tab of sceneTabs) {
    const active = tab.dataset.sceneTab === id;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  for (const panel of scenePanels) {
    panel.hidden = panel.dataset.scenePanel !== id;
  }
}

for (const tab of sceneTabs) {
  tab.addEventListener('click', () => showScenePanel(tab.dataset.sceneTab));
  tab.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const dir = event.key === 'ArrowRight' ? 1 : -1;
    const index = sceneTabs.indexOf(tab);
    const next = sceneTabs[(index + dir + sceneTabs.length) % sceneTabs.length];
    showScenePanel(next.dataset.sceneTab);
    next.focus();
  });
}

sceneOpenBtn?.addEventListener('click', () => setDrawer(!sceneDrawer.classList.contains('is-open')));
sceneCloseBtn?.addEventListener('click', () => setDrawer(false));
sceneScrim?.addEventListener('click', () => setDrawer(false));
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !sceneDesktop.matches && sceneDrawer?.classList.contains('is-open')) setDrawer(false);
});

function setConnection(label, live = false) {
  if (!connectionChip) return;
  connectionChip.textContent = label;
  connectionChip.classList.toggle('live', live);
}

// ---- Error surface -------------------------------------------------------
function showError(message) {
  bootScreen?.classList.add('hidden');
  stageArea?.removeAttribute('aria-busy');
  errorBox?.classList.remove('hidden');
  stageArea?.classList.add('hidden');
  reviewArea?.classList.add('hidden');
  roomShellEl?.classList.add('hidden');
  setDrawer(false);
  if (errorMessageEl) errorMessageEl.textContent = message;
  setConnection('Not connected');
}

function hideError() {
  errorBox?.classList.add('hidden');
}

retryBtn?.addEventListener('click', () => window.location.reload());

// Welcome first. Nothing privileged runs before the user picks mode +
// layout (and, for solo, the background-removal choice).
showWelcomeGate().then((choice) => {
  if (choice.mode === 'solo') {
    // Solo needs no room, token, passcode, or Supabase. Local session only.
    if (!soloRoomId) soloRoomId = randomSoloRoomId();
    startSession(null, { solo: true, layoutId: choice.layoutId, bgRemove: choice.bgRemove !== false, soloCode: soloRoomId });
    return;
  }
  if (!isSupabaseConfigured()) {
    showError('Not configured.');
    return;
  }
  if (!/^[A-Z2-9]{4,12}$/.test(roomId)) {
    showError('Bad room code. Back to lobby.');
    return;
  }
  // Passcode is optional: open rooms join by room code alone. Their
  // signaling key is room-bound (see signal-crypto deriveSignalKey).
  const token = sessionStorage.getItem(
    role === 'host' ? 'photobooth:hostToken' : 'photobooth:guestToken'
  );
  if (!token) {
    showError('Missing room key. Back to lobby.');
    return;
  }
  // The URL's ?role= is only a claim. The create/join API minted an
  // opaque token for this browser; the server must confirm it before the
  // camera opens or any signaling traffic starts.
  authorizeRoom(token)
    .then(() => {
      hideError();
      const roomWatcher = watchRoomRow();
      startSession(roomWatcher, { layoutId: choice.layoutId });
    })
    .catch((err) => {
      showError(err?.message || 'This booth is unavailable or the invite has expired.');
    });
});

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
    const totalMs = 2 * 60 * 60 * 1000;
    const leftMs = Math.max(0, new Date(room.expires_at).getTime() - Date.now());
    const frac = Math.max(0, Math.min(1, leftMs / totalMs));
    if (sessionTimerFill) sessionTimerFill.style.width = `${Math.round(frac * 100)}%`;
    const mins = Math.round(leftMs / 60000);
    if (sessionTimerText) sessionTimerText.textContent = `${mins} min left`;
    if (sessionTimerEl) {
      sessionTimerEl.setAttribute('aria-label', `About ${mins} minutes left`);
    }
    onRoomUpdate?.(room);
  }

  async function refresh() {
    if (disposed) return;
    const { data, error } = await supabase
      .from('rooms')
      .select('expires_at, host_joined, guest_joined, background, ready_host, ready_guest, layout, film, capture_starts_at')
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

function randomSoloRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}
// Effective solo room id: URL ?room= (landing mints one) wins; else session.
let soloRoomId = roomId || (() => { try { return sessionStorage.getItem('photobooth:soloRoom') || ''; } catch { return ''; } })();
if (!soloRoomId && isSoloMode) {
  soloRoomId = randomSoloRoomId();
  try { sessionStorage.setItem('photobooth:soloRoom', soloRoomId); } catch { /* private mode */ }
}

const FIRST_COUNTDOWN_MS = 3000;
const SHOT_COUNTDOWN_MS = 4000;
const FLASH_HOLD_MS = 900;
let sessionStarting = false;

// Segmentation watchdog. WebGL context loss (tab switch, GPU reset, popup
// stall) silently kills MediaPipe GPU inference: segmentForVideo stops
// calling back and the last mask freezes. This MUST stay declared before
// startSession runs: arming it inside the try block while the lets below
// were still in TDZ threw ReferenceError and killed background removal.
let segBusy = false;
let segClock = 1;
let shutterBusy = false;
let segWatchdogTimer = null;
let segStuckSince = 0;
let segRecoveries = 0;
let segState = null; // { slots, isPreviewActive(), getSegmenter(), setSegmenter(), forceRebuild() }
let segContextLost = false;
let segContextProbe = null;

function watchSegmentationContext() {
  // MediaPipe owns its GL context (no handle exposed), so we cannot listen
  // on it directly. A probe canvas shares the same GPU process: when the
  // browser reports context loss on the page, the graph's context is dead
  // too. Listen on document-level capture for webglcontextlost and rebuild
  // on CPU immediately rather than waiting out the watchdog.
  document.addEventListener('webglcontextlost', () => {
    segContextLost = true;
    segStuckSince = 0;
    segState?.forceRebuild?.();
  }, true);
  try {
    segContextProbe = document.createElement('canvas');
    segContextProbe.getContext('webgl2');
  } catch { /* probe is best-effort */ }
}

function armSegWatchdog() {
  if (segWatchdogTimer || !segState) return;
  segWatchdogTimer = setInterval(() => {
    if (!segState.isPreviewActive() || !segState.getSegmenter() || document.hidden) {
      segStuckSince = 0;
      return;
    }
    const now = performance.now();
    const live = [segState.slots.host, segState.slots.guest].filter(
      (sl) => sl.video && sl.video.readyState >= 2
    );
    const stale = live.some((sl) => now - (sl.lastSegAt || 0) > 3000);
    if (!stale) { segStuckSince = 0; return; }
    if (!segStuckSince) { segStuckSince = now; return; }
    if (now - segStuckSince < 2000) return;
    segStuckSince = 0;
    if (segRecoveries >= 3) {
      console.warn('Segmentation watchdog: giving up after recoveries.');
      return;
    }
    segRecoveries += 1;
    markGpuBroken();
    console.warn('Segmentation watchdog: rebuilding segmenter after stall.');
    segBusy = false;
    const old = segState.getSegmenter();
    segState.setSegmenter(null);
    try { old?.close?.(); } catch {}
    // A lost WebGL context stays lost. Rebuilding the graph on it (what the
    // first watchdog did) recreates a dead segmenter that never calls back.
    // Force CPU on rebuilds: slower masks beat no masks, forever.
    createSegmenter({ preferGpu: false })
      .then((fresh) => { if (segState.isPreviewActive()) segState.setSegmenter(fresh); })
      .catch((err) => console.warn('Segmenter rebuild failed:', err?.message));
  }, 1000);
}

async function startSession(roomWatcher, opts = {}) {
  const solo = Boolean(opts.solo);
  if (solo) document.body.classList.add('solo-mode');
  const soloBgRemove = solo ? opts.bgRemove !== false : true; // duo always removes
  if (solo) {
    // No Ready step in solo: hide it before camera work even starts.
    document.body.classList.add('solo-mode');
    $('ready-btn')?.classList.add('hidden');
    const sb = $('start-btn');
    sb?.classList.remove('hidden');
    if (sb) sb.disabled = false;
  }
  const effectiveRoomId = solo ? (opts.soloCode || soloRoomId || roomId) : roomId;
  if (sessionStarting) return;
  sessionStarting = true;

  let localStream;
  try {
    localStream = await getLocalStream({ audio: !solo });
  } catch (err) {
    sessionStarting = false;
    if (err.name === 'NotAllowedError') {
      showError('Camera blocked. Allow access, then retry.');
    } else if (err.name === 'NotFoundError') {
      showError('No camera found.');
    } else {
      showError(`Could not start the camera: ${err.message}`);
    }
    return;
  }

  let serverOffset = 0;
  let signalKey = null;
  if (!solo) {
    try {
      serverOffset = await fetchServerOffset(supabase);
    } catch (err) {
      console.warn('Could not sync the booth clock; using local time:', err);
    }
    try {
      signalKey = await deriveSignalKey(passcode, roomId);
    } catch (err) {
      sessionStarting = false;
      showError('Browser too old for secure signaling.');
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
  }

  statusEl.textContent = 'Starting camera…';
  let segmenter = null;
  let segDisabledByChoice = solo && !soloBgRemove;
  if (!segDisabledByChoice) {
    try {
      segmenter = await createSegmenter();
    } catch (err) {
      console.warn('Segmentation unavailable, showing raw camera:', err);
      segmenter = null;
      statusEl.textContent = 'No background removal. Raw camera.';
    }
  }

  hideError();
  bootScreen?.classList.add('hidden');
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
  const voice = solo ? null : new VoiceMeter();
  const slots = {
    host: { key: 'host', video: null, lastMask: null, lastSegAt: 0, facePose: null, faceFilter: 'none' },
    guest: { key: 'guest', video: null, lastMask: null, lastSegAt: 0, facePose: null, faceFilter: 'none' }
  };
  segState = {
    slots,
    isPreviewActive: () => previewActive,
    getSegmenter: () => segmenter,
    setSegmenter: (v) => { segmenter = v; },
    forceRebuild() {
      // CSP/probe noise lossEvents (other canvases) shouldn't thrash us;
      // only rebuild if we actually have a segmenter and it stalled.
      if (!segmenter || segBusy) return;
      const now = performance.now();
      const live = [slots.host, slots.guest].filter((sl) => sl.video && sl.video.readyState >= 2);
      const stale = live.some((sl) => now - (sl.lastSegAt || 0) > 1500);
      if (!stale) return;
      segBusy = false;
      markGpuBroken();
      const old = segmenter;
      segmenter = null;
      try { old?.close?.(); } catch {}
      segClock = 1;
      createSegmenter({ preferGpu: false })
        .then((fresh) => { if (previewActive) segmenter = fresh; })
        .catch((err) => console.warn('Context-loss rebuild failed:', err?.message));
    }
  };
  watchSegmentationContext();
  if (segmenter) armSegWatchdog();
  slots[role].video = makeVideoElement(localStream);
  if (!solo) { voice.resume(); voice.attach(role, localStream); }

  // ---- State -------------------------------------------------------------
  let iAmReady = false;
  const initialLayoutPool = solo ? SOLO_LAYOUTS : LAYOUTS;
  let selectedLayout =
    initialLayoutPool.find((l) => l.id === opts.layoutId) || initialLayoutPool[0];
  let lastRoom = null;
  let selectedIndices = [];
  let selectionTouched = false;
  let selectionConfirmed = false;
  let framesReady = false;
  let expectedFrameCount = 0;
  let currentThemeId = STRIP_THEMES[0].id;
  // Finish starts on the capture layout; the strip editor may re-flow
  // the selected frames into another shape before download.
  let currentFrameLayoutId = selectedLayout.id;
  let currentCaption = '';
  // One film for the whole room (stored in rooms.film). Both browsers
  // render the same grade on both people; the picker just writes it.
  let sharedFilmId = 'natural';
  // Per-person face filters. Each slot carries its own prop; duo syncs
  // only the REMOTE person's choice (validated, allowlisted ids only).
  const slotFilters = { host: 'none', guest: 'none' };
  let filterTarget = role; // whose tile the tray edits
  let faceTracker = null;
  let faceClock = 1;
  let lastFaceTrackAt = 0;
  let faceTrackingFailed = false;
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
  const reviewPartRows = {};
  function ensureParticipantRows() {
    if (partRows.host) return;
    for (const key of ['host', 'guest']) {
      const own = key === role;
      const makeRow = (listEl, suffix) => {
        if (!listEl) return null;
        const li = document.createElement('li');
        li.className = 'participant';
        li.id = `part-${key}${suffix}`;
        li.innerHTML =
          `<span class="p-dot" aria-hidden="true"></span>` +
          ICONS.user +
          `<span class="p-name">${own ? `You · ${key === 'host' ? 'Host' : 'Guest'}` : (key === 'host' ? 'Host' : 'Guest')}</span>` +
          `<span class="p-ready" aria-hidden="true"></span>` +
          `<span class="p-mic" aria-hidden="true"></span>`;
        listEl.appendChild(li);
        return { li, mic: li.querySelector('.p-mic'), ready: li.querySelector('.p-ready') };
      };
      partRows[key] = makeRow(participantsEl, '');
      reviewPartRows[key] = makeRow(reviewParticipantsEl, '-review');
    }
  }

  function micStateIcon(enabled) {
    return enabled ? ICONS.mic : ICONS.micOff;
  }

  function renderMicButton() {
    const buttons = [micBtn, reviewMicBtn].filter(Boolean);
    if (!hasLiveMic(localStream)) {
      for (const btn of buttons) {
        btn.disabled = true;
        btn.innerHTML = `${ICONS.micOff}<span>No microphone</span>`;
        btn.title = 'No mic. Camera still works.';
        btn.setAttribute('aria-label', 'No microphone available');
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('muted');
      }
      return;
    }
    for (const btn of buttons) {
      btn.disabled = false;
      btn.innerHTML = `${micStateIcon(micEnabled)}<span>${micEnabled ? 'Mute' : 'Unmute'}</span>`;
      btn.title = micEnabled ? 'Turn your microphone off' : 'Turn your microphone on';
      btn.setAttribute('aria-label', micEnabled ? 'Mute microphone' : 'Unmute microphone');
      btn.setAttribute('aria-pressed', String(micEnabled));
      btn.classList.toggle('muted', !micEnabled);
    }
  }

  function renderParticipants(room = lastRenderedRoom) {
    ensureParticipantRows();
    if (solo) {
      const mine = partRows[role];
      const theirs = partRows[otherRole];
      if (mine && theirs) {
        mine.li.classList.toggle('present', true);
        mine.li.classList.toggle('ready', iAmReady);
        mine.ready.innerHTML = iAmReady ? ICONS.check : '';
        const muted = !micEnabled || !hasLiveMic(localStream);
        mine.mic.innerHTML = hasLiveMic(localStream) ? micStateIcon(micEnabled) : ICONS.micOff;
        mine.mic.classList.toggle('muted', muted);
        mine.mic.classList.toggle('hidden', mine.mic.innerHTML === '');
        theirs.li.classList.add('hidden');
      }
      const rMine = reviewPartRows[role];
      const rTheirs = reviewPartRows[otherRole];
      if (rMine && rTheirs) {
        rMine.li.classList.toggle('present', true);
        rTheirs.li.classList.add('hidden');
      }
      return;
    }
    if (room) lastRenderedRoom = room;
    const presence = room
      ? { host: Boolean(room.host_joined), guest: Boolean(room.guest_joined) }
      : { host: role === 'host', guest: role === 'guest' };
    const readiness = room
      ? { host: Boolean(room.ready_host), guest: Boolean(room.ready_guest) }
      : { host: false, guest: false };
    for (const key of ['host', 'guest']) {
      for (const rows of [partRows, reviewPartRows]) {
        const row = rows[key];
        if (!row) continue;
        applyParticipantRow(row, key, presence, readiness);
      }
    }
  }

  function applyParticipantRow(row, key, presence, readiness) {
      row.li.classList.toggle('present', presence[key]);
      const isReady = readiness[key];
      row.li.classList.toggle('ready', isReady);
      row.ready.innerHTML = isReady ? ICONS.check : '';
      // Review dock: no ready state. Mic/presence only, so people can talk
      // while choosing photos without stale ready badges.
      const inReview = row.li.closest('#review-participants') !== null;
      row.ready.classList.toggle('hidden', inReview);
      if (inReview) row.li.classList.remove('ready');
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

  micBtn.addEventListener('click', () => {
    if (!solo) voice.resume();
    if (!hasLiveMic(localStream)) return;
    micEnabled = !micEnabled;
    for (const track of localStream.getAudioTracks()) track.enabled = micEnabled;
    renderMicButton();
    renderParticipants();
    dataChannelManager?.sendJson({ type: 'mic', on: micEnabled });
  });
  renderMicButton();
  renderParticipants();
  // Solo background-removal toggle (duo never shows it: removal is mandatory).
  const bgToggleBtn = $('bg-toggle-btn');
  function syncBgToggle() {
    if (!bgToggleBtn) return;
    const on = !segDisabledByChoice && Boolean(segmenter);
    bgToggleBtn.classList.toggle('hidden', !solo);
    bgToggleBtn.setAttribute('aria-pressed', String(on));
    bgToggleBtn.setAttribute('aria-checked', String(on));
    const label = bgToggleBtn.querySelector('.switch-label');
    if (label) label.textContent = on ? 'Removal on' : 'Removal off';
  }
  bgToggleBtn?.addEventListener('click', async () => {
    if (!solo) return;
    if (segDisabledByChoice) {
      try {
        segmenter = await createSegmenter();
      } catch (err) {
        console.warn('Segmentation unavailable:', err);
        segmenter = null;
      }
      segDisabledByChoice = false;
      if (segmenter) { segState.setSegmenter(segmenter); armSegWatchdog(); }
    } else {
      segDisabledByChoice = true;
      const old = segmenter;
      segmenter = null;
      segState.setSegmenter(null);
      try { old?.close?.(); } catch {}
      for (const slot of [slots.host, slots.guest]) { slot.lastMask = null; slot.lastSegAt = 0; }
    }
    syncBgToggle();
  });
  syncBgToggle();
  // review mic mirrors main mic (same stream/track toggle)
  reviewMicBtn?.addEventListener('click', () => micBtn?.click());

  // ---- Shared scene ------------------------------------------------------
  function selectBackground(id) {
    const spec = getBackgroundById(id);
    if (!spec) return;
    lastBgId = id;
    markBackgroundPicker(bgPickerEl, id);
    sceneLabelEl.textContent = getBackgroundLabel(id);
    syncBackground(id);
    if (!solo) {
      supabase
        .from('rooms')
        .update({ background: id })
        .eq('id', roomId)
        .then(({ error }) => {
          if (error) console.warn('Could not set the backdrop:', error.message);
        });
    }
  }

  let bgRequest = 0;
  let currentBackground = { kind: 'color', value: '#12121a' };

  function backgroundTone(bg) {
    // Sample the backdrop's average luminance so countdown text contrasts
    // with the actual background, not the page theme.
    try {
      const c = document.createElement('canvas');
      c.width = 24; c.height = 14;
      const cx = c.getContext('2d', { willReadFrequently: true });
      if (bg.kind === 'image' && bg.img) cx.drawImage(bg.img, 0, 0, 24, 14);
      else { cx.fillStyle = bg.value || '#12121a'; cx.fillRect(0, 0, 24, 14); }
      const d = cx.getImageData(0, 0, 24, 14).data;
      let lum = 0; let n = 0;
      for (let i = 0; i < d.length; i += 4) { lum += (0.2126 * d[i] + 0.7152 * d[i+1] + 0.0722 * d[i+2]) / 255; n++; }
      return n && lum / n > 0.55 ? 'light' : 'dark';
    } catch { return 'dark'; }
  }

  function syncCountdownTone() {
    countdownOverlay.dataset.tone = backgroundTone(currentBackground);
  }
  async function syncBackground(id) {
    const request = ++bgRequest;
    sceneLabelEl.textContent = getBackgroundLabel(id);
    try {
      const spec = getBackgroundById(id);
      const loaded = await loadBackground(spec);
      if (request !== bgRequest) return;
      currentBackground = loaded;
      compositor.setBackground(loaded);
      syncCountdownTone();
      reviewCompositor?.setBackground(loaded);
      markBackgroundPicker(bgPickerEl, id);
    } catch {
      if (request !== bgRequest) return;
      currentBackground = { kind: 'color', value: '#12121a' };
      compositor.setBackground(currentBackground);
    }
  }

  renderBackgroundPicker(bgPickerEl, lastBgId || DEFAULT_BACKGROUND, selectBackground);
  markBackgroundPicker(bgPickerEl, lastBgId || DEFAULT_BACKGROUND);
  sceneLabelEl.textContent = getBackgroundLabel(DEFAULT_BACKGROUND);

  function renderLayoutPicker(activeId) {
    const hosts = [finishLayoutPickerEl, finishLayoutRailEl].filter(Boolean);
    if (!hosts.length) { if (layoutPickerEl) layoutPickerEl.innerHTML = ''; return; }
    for (const host of hosts) host.innerHTML = '';
    const pool = solo ? SOLO_LAYOUTS : LAYOUTS;
    for (const layout of pool) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layout-tile' + (layout.id === activeId ? ' is-active' : '');
      btn.setAttribute('aria-pressed', String(layout.id === activeId));
      btn.innerHTML =
        `<span class="layout-diagram" style="grid-template-columns:repeat(${layout.cols},1fr)" aria-hidden="true">` +
        '<span></span>'.repeat(layout.cols * layout.rows) +
        `</span><span class="layout-copy"><span class="layout-name">${layout.label}</span>` +
        `<span class="layout-shots">${layout.shots} frames</span></span>`;
      btn.addEventListener('click', () => {
        if (layout.id === currentFrameLayoutId && selectionConfirmed) return;
        if (!selectionConfirmed && sessionActive) return;
        lastLayoutId = layout.id;
        selectedLayout = layout;
        currentFrameLayoutId = layout.id;
            renderLayoutPicker(layout.id);
        if (selectionConfirmed) scheduleStripPreview();
        if (!solo) {
          supabase
            .from('rooms')
            .update({ layout: layout.id })
            .eq('id', roomId)
            .then(({ error }) => {
              if (error) console.warn('Could not set the layout:', error.message);
            });
        }
      });
      hosts.forEach((host, i) => {
        if (i === 0) { host.appendChild(btn); return; }
        const tile = btn.cloneNode(true);
        tile.addEventListener('click', () => btn.click());
        host.appendChild(tile);
      });
    }
  }

  function applyLayoutFromRoom(layoutId) {
    if (solo) return; // solo layout is local-only, set at welcome/picker
    const found = LAYOUTS.find((l) => l.id === layoutId) || selectedLayout;
    selectedLayout = found;
    renderLayoutPicker(found.id);
  }

  renderLayoutPicker(selectedLayout.id);

  // ---- Film picker -------------------------------------------------------
  // A film is a grade applied to the person's cutout, not a prop drawn on a
  // tracked face. The thumbnails use a real frame so the colour treatment is
  // shown honestly instead of as an abstract swatch.
  function renderFilmPicker(activeId) {
    filmPickerEl.innerHTML = '';
    for (const film of FILMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'film-tile' + (film.id === activeId ? ' is-active' : '');
      btn.dataset.filmId = film.id;
      btn.setAttribute('aria-pressed', String(film.id === activeId));
      btn.title = film.label;
      const preview = document.createElement('span');
      preview.className = 'film-preview';
      preview.style.setProperty('--film-filter', film.filter);
      preview.style.setProperty('--film-vignette', String(film.vignette));
      if (film.tint) preview.style.setProperty('--film-tint', film.tint);
      const img = document.createElement('img');
      img.src = '/photos/film-preview.webp';
      img.alt = '';
      img.width = 320;
      img.height = 320;
      img.loading = 'lazy';
      img.decoding = 'async';
      preview.appendChild(img);
      const label = document.createElement('span');
      label.className = 'film-label';
      label.textContent = film.label;
      btn.append(preview, label);
      btn.addEventListener('click', () => selectFilm(film.id));
      filmPickerEl.appendChild(btn);
    }
  }

  function markFilmPicker(id) {
    for (const tile of filmPickerEl.querySelectorAll('.film-tile')) {
      const active = tile.dataset.filmId === id;
      tile.classList.toggle('is-active', active);
      tile.setAttribute('aria-pressed', String(active));
    }
  }

  function selectFilm(id) {
    const film = getFilmById(id);
    sharedFilmId = film.id;
    markFilmPicker(film.id);
    if (!solo) {
      supabase
        .from('rooms')
        .update({ film: film.id })
        .eq('id', roomId)
        .then(({ error }) => {
          if (error) console.warn('Could not set the film:', error.message);
        });
    }
    dataChannelManager?.sendJson({ type: 'film', filmId: film.id });
  }


  // ---- Face filters --------------------------------------------------------
  // Props are drawn by the compositor from tracked FaceLandmarker poses.
  // Tracking is best-effort: no face, no model, or a thrown frame simply
  // means no prop this frame. Capture bakes the prop into the still.
  function slotProp(slot) {
    const id = slot.faceFilter;
    if (!id || id === 'none' || !slot.facePose) return null;
    const filter = getFaceFilter(id);
    const img = filter ? getDecodedFilterImage(filter.artId) : null;
    if (!filter || !img) return null;
    return { img, pose: slot.facePose };
  }

  function setSlotFilter(key, id, { announce = true } = {}) {
    if (!slots[key]) return;
    const filter = getFaceFilter(id);
    slotFilters[key] = filter ? filter.id : 'none';
    slots[key].faceFilter = slotFilters[key];
    if (slotFilters[key] !== 'none') {
      preloadFilterImage(getFaceFilter(slotFilters[key]).artId).catch(() => {});
    }
    if (announce && !solo && key === otherRole) {
      dataChannelManager?.sendJson({ type: 'filter', slot: key, filterId: slotFilters[key] });
    }
    if (key === filterTarget) markFilterPicker(slotFilters[key]);
  }

  function markFilterPicker(activeId) {
    for (const tile of filterPickerEl?.querySelectorAll('.filter-tile') || []) {
      const active = tile.dataset.filterId === activeId;
      tile.classList.toggle('is-active', active);
      tile.setAttribute('aria-pressed', String(active));
    }
  }

  function renderFilterPicker() {
    if (!filterPickerEl) return;
    filterPickerEl.innerHTML = '';
    for (const group of ['eyewear', 'headwear', 'mouth']) {
      const head = document.createElement('h3');
      head.className = 'grouplabel filter-group-label';
      head.textContent = group === 'eyewear' ? 'Eyewear' : group === 'headwear' ? 'Headwear' : 'Moustaches';
      filterPickerEl.appendChild(head);
      const noneBtn = document.createElement('button');
      noneBtn.type = 'button';
      noneBtn.className = 'filter-tile filter-tile-none' + (slotFilters[filterTarget] === 'none' ? ' is-active' : '');
      noneBtn.dataset.filterId = 'none';
      noneBtn.setAttribute('aria-pressed', String(slotFilters[filterTarget] === 'none'));
      noneBtn.setAttribute('aria-label', `${group} none`);
      noneBtn.textContent = 'None';
      noneBtn.addEventListener('click', () => setSlotFilter(filterTarget, 'none'));
      filterPickerEl.appendChild(noneBtn);
      for (const f of FACE_FILTERS.filter((x) => x.group === group)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-tile' + (slotFilters[filterTarget] === f.id ? ' is-active' : '');
        btn.dataset.filterId = f.id;
        btn.setAttribute('aria-pressed', String(slotFilters[filterTarget] === f.id));
        btn.title = f.label;
        btn.setAttribute('aria-label', f.label);
        const art = document.createElement('span');
        art.className = 'filter-art';
        art.innerHTML = FILTER_ART_SVG[f.artId] || '';
        art.setAttribute('aria-hidden', 'true');
        btn.appendChild(art);
        btn.addEventListener('click', () => setSlotFilter(filterTarget, f.id));
        filterPickerEl.appendChild(btn);
        preloadFilterImage(f.artId).catch(() => {});
      }
    }
  }

  function setFilterTarget(key) {
    filterTarget = key;
    const hostActive = key === 'host';
    filterTargetHostBtn?.classList.toggle('is-active', hostActive);
    filterTargetGuestBtn?.classList.toggle('is-active', !hostActive);
    filterTargetHostBtn?.setAttribute('aria-pressed', String(hostActive));
    filterTargetGuestBtn?.setAttribute('aria-pressed', String(!hostActive));
    renderFilterPicker();
  }
  filterTargetHostBtn?.addEventListener('click', () => setFilterTarget('host'));
  filterTargetGuestBtn?.addEventListener('click', () => setFilterTarget('guest'));
  if (solo) {
    filterTargetHostBtn?.classList.add('hidden');
    filterTargetGuestBtn?.classList.add('hidden');
    $('filter-target-row')?.classList.add('hidden');
  }
  setFilterTarget(role);

  // Tracker starts after the camera; failures degrade to no props.
  createFaceTracker()
    .then((tracker) => {
      faceTracker = tracker;
      if (filterStatusEl) filterStatusEl.textContent = 'Face tracking on. Pick a prop.';
    })
    .catch((err) => {
      console.warn('Face tracking unavailable:', err?.message);
      faceTrackingFailed = true;
      if (filterStatusEl) filterStatusEl.textContent = 'Face tracking unavailable on this device. Filters are off.';
    });

  const FACE_TRACK_INTERVAL = isLowEnd ? 120 : 66;
  function tryTrackFaces(now) {
    if (!faceTracker || segDisabledByChoice || !previewActive || document.hidden) return;
    if (now - lastFaceTrackAt < FACE_TRACK_INTERVAL) return;
    const edited = slots.host.faceFilter !== 'none' || slots.guest.faceFilter !== 'none';
    if (!edited) return;
    lastFaceTrackAt = now;
    for (const slot of [slots.host, slots.guest]) {
      if (slot.faceFilter === 'none') continue;
      const video = slot.video;
      if (!video || video.readyState < 2 || video.videoWidth === 0) continue;
      try {
        const result = faceTracker.detectForVideo(video, faceClock++);
        const landmarks = firstFaceLandmarks(result);
        const filter = getFaceFilter(slot.faceFilter);
        const rawPose = landmarks && filter
          ? faceFilterPlacement(landmarks, filter, video.videoWidth, video.videoHeight)
          : null;
        slot.facePose = blendFacePose(slot.facePose, rawPose);
      } catch (err) {
        console.warn('Face track frame failed:', err?.message);
        return;
      }
    }
  }

  renderFilmPicker(sharedFilmId);

  // ---- Ready state -------------------------------------------------------
  function updateSoloReadyUI() {
    // Solo has no Ready gate: hide the button, shutter always available.
    readyBtn?.classList.add('hidden');
    startBtn.classList.remove('hidden');
    startBtn.disabled = sessionActive;
    startBtn.title = 'Start the countdown';
  }

  function updateReadyUI(hostReady, guestReady) {
    if (solo) { updateSoloReadyUI(); return; }
    const isHostReady = Boolean(hostReady);
    const isGuestReady = Boolean(guestReady);
    const bothReady = isHostReady && isGuestReady;
    iAmReady = role === 'host' ? isHostReady : isGuestReady;
    readyBtn.textContent = iAmReady ? 'Un-ready' : 'Ready';
    readyBtn.classList.toggle('ready-active', iAmReady);
    readyBtn.disabled = sessionActive;

    if (role === 'host') {
      startBtn.classList.remove('hidden');
      startBtn.disabled = !bothReady || sessionActive;
      startBtn.title = bothReady ? 'Start the countdown' : 'Both sides must be ready first';
      shutterHintEl.textContent = bothReady
        ? 'Press the shutter when you are ready'
        : 'Host starts when both ready';
      if (bothReady) {
        readyStatusEl.textContent = 'Both ready. Host: press the shutter.';
      } else if (isGuestReady && !isHostReady) {
        readyStatusEl.textContent = 'Guest is ready.';
      } else if (isHostReady && !isGuestReady) {
        readyStatusEl.textContent = 'You are ready. Waiting for the guest.';
      } else {
        readyStatusEl.textContent = 'Mark yourself ready when you are in frame.';
      }
    } else {
      startBtn.classList.add('hidden');
      if (bothReady) {
        readyStatusEl.textContent = 'Both ready. Host: press the shutter.';
      } else if (isHostReady && !isGuestReady) {
        readyStatusEl.textContent = 'Host is ready.';
      } else if (isGuestReady && !isHostReady) {
        readyStatusEl.textContent = 'You are ready. Waiting for the host.';
      } else {
        readyStatusEl.textContent = 'Mark yourself ready when you are in frame.';
      }
      shutterHintEl.textContent = 'Host: press to start';
    }
  }

  readyBtn.addEventListener('click', async () => {
    if (!solo) voice.resume();
    if (sessionActive) return;
    if (solo) return; // no Ready in solo
    if (readyBtn.disabled) return;
    readyBtn.disabled = true;
    readyBtn.setAttribute('aria-busy', 'true');
    const field = role === 'host' ? 'ready_host' : 'ready_guest';
    try {
      await supabase
        .from('rooms')
        .update({ [field]: !iAmReady })
        .eq('id', roomId);
    } finally {
      readyBtn.disabled = false;
      readyBtn.removeAttribute('aria-busy');
    }
  });

  // ---- Room state (duo only; solo has no room row) -----------------------
  roomWatcher?.setOnRoomUpdate((room) => {
    if (!room) return;
    lastRoom = room;

    const filmId = room.film ? getFilmById(room.film).id : sharedFilmId;
    if (filmId !== sharedFilmId) {
      sharedFilmId = filmId;
      markFilmPicker(filmId);
    }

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
      filmId: sharedFilmId,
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
      if (!solo) voice.attach(otherRole, stream);
      statusEl.textContent = 'Connecting…';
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
        sharedFilmId = getFilmById(msg.filmId ?? msg.lookId).id;
        markFilmPicker(sharedFilmId);
        remoteMicOn = msg.micOn !== false;
        renderParticipants();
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
        if (stripCaptionRailInput) stripCaptionRailInput.value = currentCaption;
        if (selectionConfirmed) scheduleStripPreview();
      } else if (msg.type === 'frames-ready') {
        if (Number.isFinite(msg.count)) expectedFrameCount = Math.min(16, Math.max(0, Math.floor(msg.count)));
        if (Number.isFinite(msg.totalShots)) totalShots = Math.min(16, Math.max(1, Math.floor(msg.totalShots)));
        if (!selectionConfirmed) updateBurstSelection();
      } else if (msg.type === 'film' || msg.type === 'look') {
        sharedFilmId = getFilmById(msg.filmId ?? msg.lookId).id;
        markFilmPicker(sharedFilmId);
      } else if (msg.type === 'filter') {
        // Peer-controlled: only the remote slot, only catalog ids.
        if ((msg.slot === 'host' || msg.slot === 'guest') && msg.slot === otherRole && isFaceFilterId(msg.filterId)) {
          setSlotFilter(msg.slot, msg.filterId, { announce: false });
        }
      } else if (msg.type === 'mic') {
        remoteMicOn = msg.on !== false;
        renderParticipants();
      }
    },
    onDataFrame(blob, index, total) {
      // Guest review preview: keep render loop + segmentation alive so
      // faces reappear in the mini preview while picking photos.
      if (reviewStageArea && !reviewStageArea.classList.contains('hidden')) {
        previewActive = true;
        startRenderLoop();
      }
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
        burstWaitingEl.textContent = `Receiving frames… ${received} of ${expectedFrameCount}`;
        burstWaitingEl.classList.remove('hidden');
      }
    },
    onStateChange(state, detail) {
      switch (state) {
        case 'connected':
          statusEl.textContent = 'Connected';
          statusEl.classList.add('live');
          setConnection('Connected', true);
          break;
        case 'reconnecting':
          statusEl.textContent = 'Reconnecting…';
          statusEl.classList.remove('live');
          setConnection('Reconnecting', false);
          break;
        case 'failed':
          statusEl.classList.remove('live');
          setConnection('Not connected', false);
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
      showError('Connection failed. Rejoin the room.');
    }
  };

  if (solo) {
    setConnection('Solo', true);
    statusEl.textContent = 'Solo booth.';
    $('invite-btn')?.classList.add('hidden');
    $('room-chip')?.classList.add('hidden');
  } else {
    setConnection('Camera on', false);
    statusEl.textContent = role === 'host'
      ? 'Waiting for guest…'
      : 'Connecting to the host…';
  }

  if (!solo && role === 'host') {
    hostConnect(supabase, roomId, localStream, remoteCallbacks, { signalKey })
      .then((dispose) => {
        connectionDispose = dispose;
      })
      .catch((err) => {
        console.error('Host connect failed:', err);
        showError(`Connection failed: ${err.message}`);
      });
  } else if (!solo) {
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
    roomWatcher?.dispose();
  });

  // ---- Capture -----------------------------------------------------------
  startBtn.addEventListener('click', async () => {
    if (!solo) voice.resume();
    if (solo) {
      if (sessionActive) return;
      beginPhotoboothSession(Date.now() + 400);
      return;
    }
    if (role !== 'host' || sessionActive) return;
    startBtn.disabled = true;
    startBtn.setAttribute('aria-busy', 'true');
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
      startBtn.removeAttribute('aria-busy');
      readyStatusEl.textContent = 'Countdown failed. Retry.';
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
    syncCountdownTone();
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

        countdownTitle.textContent = 'Ready';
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
                countdownTitle.textContent = 'Ready';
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
                // No handle.cancel() here: startCountdown ticks
                // synchronously once, before returning the handle, so
                // `handle` is still in TDZ on that first tick. The
                // countdown self-cancels at zero; just resolve.
                resolve();
              }
            },
            serverOffset
          );
        });

        const clipPromise = slotRecorder ? slotRecorder.stop() : Promise.resolve(null);
        const blobPromise = (async () => {
          try {
            // Fresh mask for THIS instant: after a context loss the live
            // mask can be null/stale, and compositing with it erased faces
            // in the downloaded strip. Wait briefly for a fresh mask;
            // fall back to raw capture (never an empty-face composite).
            await waitForFreshMasks(1200);
            const hi = document.createElement('canvas');
            const hiComp = createCompositor(hi, 1920, 1080, false);
            hiComp.setBackground(currentBackground);
            hiComp.setLayout(compositor.getLayout());
            hiComp.render(await refinedEntries());
            return await new Promise((resolve) => hi.toBlob(resolve, 'image/jpeg', 0.95));
          } catch {
            return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
          }
        })();

        flashOverlay.classList.remove('hidden');
        flashOverlay.classList.add('flash-active');
        countdownNumber.textContent = '';
        countdownTitle.textContent = 'Hold';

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
    updateSoloReadyUI();
    // Drop frozen masks captured during the countdown stall: if a slot's
    // mask is older than the session, force re-acquisition in review
    // instead of compositing an empty mask (invisible face).
    for (const slot of [slots.host, slots.guest]) {
      if (slot.lastMask && performance.now() - (slot.lastSegAt || 0) > 5000) {
        slot.lastMask = null;
        slot.lastSegAt = 0;
      }
    }
    showReviewScreen();
    maybeAutoSelect();
    if (!solo && role === 'host') sendCanonicalFrames();
  }

  async function sendCanonicalFrames() {
    const frames = capturedFrames.filter(Boolean);
    if (frames.length === 0) return;
    if (!dataChannelManager?.isOpen()) {
      if (burstWaitingEl) burstWaitingEl.textContent = 'Transfer cut.';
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
    // Keep a live mini preview during review so both people can talk
    // and judge frames against how they looked. Render loop below
    // draws to reviewCompositor while review is open.
    if (reviewCanvas) {
      if (!reviewCompositor) {
        reviewCompositor = createCompositor(reviewCanvas, 1280, 720, true);
      }
      // Scene may have changed since first review; always re-sync.
      reviewCompositor.setBackground(currentBackground);
      reviewCompositor.setLayout(compositor.getLayout());
    }
    reviewStageArea?.classList.remove('hidden');
    previewActive = true; // render loop continues (draws review stage)
    startRenderLoop();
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
      burstWaitingEl.textContent = 'Receiving frames…';
      transferTimeout = setTimeout(() => {
        if (!framesReady && !selectionConfirmed) {
          burstWaitingEl.textContent = 'Still waiting for photos.';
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
        ? `${count} picked`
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
    stripEditorBtn?.classList.remove('hidden');
    renderThemePicker();
    stripCaptionInput.value = currentCaption;
    if (stripCaptionRailInput) stripCaptionRailInput.value = currentCaption;
    scheduleStripPreview();
  }

  confirmSelectionBtn.addEventListener('click', () => {
    dataChannelManager?.sendJson({ type: 'confirm', indices: selectedIndices });
    confirmSelection();
  });



  function renderThemePicker() {
    const themeHosts = [stripThemePickerEl, stripThemeRailEl].filter(Boolean);
    for (const h of themeHosts) h.innerHTML = '';
    for (const theme of STRIP_THEMES) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'theme-tile' + (theme.id === currentThemeId ? ' is-active' : '');
      tile.dataset.themeId = theme.id;
      tile.setAttribute('aria-pressed', String(theme.id === currentThemeId));
      // The tile previews the material (sprockets, perforations, plate
      // rules), not only its fill colour.
      const chip = document.createElement('canvas');
      chip.className = 'theme-chip';
      chip.width = 64;
      chip.height = 84;
      paintThemeSwatch(chip, theme.id);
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
      for (const h of themeHosts) {
        const t = tile.cloneNode(true);
        t.addEventListener('click', () => tile.click());
        h.appendChild(t);
      }
    }
  }

  function updateThemeActive() {
    const tiles = [
      ...stripThemePickerEl.querySelectorAll('.theme-tile'),
      ...(stripThemeRailEl?.querySelectorAll('.theme-tile') || [])
    ];
    for (const tile of tiles) {
      const active = tile.dataset.themeId === currentThemeId;
      tile.classList.toggle('is-active', active);
      tile.setAttribute('aria-pressed', String(active));
    }
  }

  let captionDebounceTimer = null;
  const onCaptionInput = (el) => () => {
    currentCaption = el.value;
    if (stripCaptionInput !== el) stripCaptionInput.value = currentCaption;
    if (stripCaptionRailInput && stripCaptionRailInput !== el) stripCaptionRailInput.value = currentCaption;
    dataChannelManager?.sendJson({ type: 'caption', caption: currentCaption });
    clearTimeout(captionDebounceTimer);
    captionDebounceTimer = setTimeout(scheduleStripPreview, 260);
  };
  stripCaptionInput.addEventListener('input', onCaptionInput(stripCaptionInput));
  stripCaptionRailInput?.addEventListener('input', onCaptionInput(stripCaptionRailInput));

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
        layoutType: currentFrameLayoutId
      });
      stripCanvas.width = rendered.width;
      stripCanvas.height = rendered.height;
      const ctx = stripCanvas.getContext('2d');
      ctx.drawImage(rendered, 0, 0);
      stripCanvas.setAttribute('aria-label', `Photo strip with ${selectedBlobs.length} frames`);
      stripCanvas.dataset.wide = rendered.width > rendered.height ? 'true' : 'false';
      const isGridLayout = (selectedLayout.cols || 0) > 1 || (selectedLayout.rows || 0) > 1;
      stripCanvas.dataset.grid = isGridLayout ? 'true' : 'false';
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

  // ---- Recap -------------------------------------------------------------
  downloadRecapBtn.addEventListener('click', async () => {
    if (!isRecapSupported()) {
      recapNoteEl.textContent = 'No video here. Strip still works.';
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
        layoutType: currentFrameLayoutId
      }, (pct) => {
        recapBar.style.width = `${pct}%`;
        recapProgressContainer.setAttribute('aria-valuenow', String(pct));
        recapLabel.textContent = `Video… ${pct}%`;
      });
      const recapExt = recapExtensionForMimeType(recapMime || videoBlob.type);
      downloadBlob(videoBlob, `two-shot-recap-${roomId}-${Date.now()}.${recapExt}`);
      if (staticSlots.length > 0) {
        recapNoteEl.textContent = staticSlots.length === selectedIndices.length
          ? 'Stills only.'
          : `Frame${staticSlots.length > 1 ? 's' : ''} ${staticSlots.map((s) => s + 1).join(', ')} still used.'`;
      }
    } catch (err) {
      console.error('Recap video generation failed:', err);
      recapNoteEl.textContent = 'Recap failed. Strip unaffected.';
    } finally {
      downloadRecapBtn.disabled = false;
      recapProgressContainer.classList.add('hidden');
      recapBar.style.width = '0%';
    }
  });

  // ---- Leaving review ----------------------------------------------------





  // ---- Vision & render loop ---------------------------------------------

  const segCanvas = document.createElement('canvas');
  { // sized per-camera on first frames (aspect-preserved); defaults until then
    const d = segmentationCanvasSize(1280, 720, isLowEnd ? 384 : 512);
    segCanvas.width = d.width; segCanvas.height = d.height;
  }
  const segCtx = segCanvas.getContext('2d', { willReadFrequently: true });

  const SEG_INTERVAL = isLowEnd ? 50 : 30;

  function smoothMask(slot, extracted) {
    const prev = slot.lastMask?.data;
    if (prev && prev.length === extracted.data.length) {
      extracted.data = stabilizeMask(prev, extracted.data, extracted.width, extracted.height);
    }
    return extracted;
  }

  function ensureSegCanvasFor(video) {
    if (!video?.videoWidth) return;
    const want = segmentationCanvasSize(video.videoWidth, video.videoHeight, isLowEnd ? 384 : 512);
    if (segCanvas.width !== want.width || segCanvas.height !== want.height) {
      segCanvas.width = want.width;
      segCanvas.height = want.height;
      // mask geometry changed; drop stale masks so blend sizes line up
      for (const sl of [slots.host, slots.guest]) { sl.lastMask = null; sl.lastSegAt = 0; }
    }
  }

  function trySegment() {
    if (segDisabledByChoice) return;
    if (!previewActive || document.hidden || segBusy || shutterBusy || !segmenter) return;
    const now = performance.now();
    const candidates = [slots.host, slots.guest].filter(
      (s) => s.video && s.video.readyState >= 2 && s.video.videoWidth > 0 && (now - s.lastSegAt >= SEG_INTERVAL)
    );
    if (candidates.length === 0) return;
    const slot = candidates.reduce((a, b) => (a.lastSegAt <= b.lastSegAt ? a : b));

    ensureSegCanvasFor(slot.video);
    segBusy = true;
    try {
      segCtx.drawImage(slot.video, 0, 0, segCanvas.width, segCanvas.height);
      segmenter.segmentForVideo(segCanvas, segClock++, (result) => {
        try {
          const extracted = extractPersonMask(result);
          if (extracted) {
            // No component selection: keeping only the largest blob deletes
            // a hand/arm the moment one pixel row drops under threshold.
            extracted.data = sharpenConfidenceMask(
              extracted.data, extracted.width, extracted.height
            );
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
            slot.lastSegAt = performance.now();
          }
        } finally {
          result.close();
          segBusy = false;
        }
      });
    } catch (err) {
      segBusy = false;
      onSegmentFrameError(err);
    }
  }

  // A thrown frame error (timestamp mismatch, dead graph) means this
  // segmenter instance will never accept another frame usefully.
  // Rebuild ONCE on CPU and stay quiet — the old code logged every
  // ~16ms, flooding the console and burning the main thread (the user
  // felt this as the background remover "delaying").
  let segErrorRebuildArmed = true;
  function onSegmentFrameError(err) {
    const msg = String(err?.message || err);
    if (!msg.includes('timestamp') && !msg.includes('Graph has errors')) {
      console.warn('Segmentation frame failed:', err);
      return;
    }
    if (!segErrorRebuildArmed) return; // already rebuilding; stay silent
    segErrorRebuildArmed = false;
    console.warn('Segmentation graph poisoned (timestamp/dead graph); rebuilding on CPU once.');
    markGpuBroken();
    const old = segmenter;
    segmenter = null;
    try { old?.close?.(); } catch {}
    segBusy = false;
    segClock = 1;
    createSegmenter({ preferGpu: false })
      .then((fresh) => {
        if (previewActive) segmenter = fresh;
        segErrorRebuildArmed = true;
      })
      .catch((rebuildErr) => {
        console.warn('CPU segmenter rebuild failed:', rebuildErr?.message);
        segErrorRebuildArmed = true;
      });
  }

  // Wait (bounded) until both live slots have a mask fresher than the
  // shutter moment. Polls the render loop's results; never hangs capture.
  async function waitForFreshMasks(timeoutMs = 1200) {
    const start = performance.now();
    const wanted = [slots.host, slots.guest].filter((sl) => sl.video && sl.video.readyState >= 2);
    while (performance.now() - start < timeoutMs) {
      const fresh = wanted.every((sl) => sl.lastMask && performance.now() - (sl.lastSegAt || 0) < 900);
      if (fresh) return true;
      if (segDisabledByChoice || !segmenter) return false; // off/dead: raw fallback now
      await new Promise((r) => setTimeout(r, 60));
    }
    return wanted.every((sl) => sl.lastMask);
  }

  // One-shot hi-res mask for a still: segment the CURRENT video frame at
  // capture-canvas size through the same graph (monotonic segClock).
  function segmentSlotNow(slot, width, height) {
    return new Promise((resolve) => {
      if (!segmenter || segDisabledByChoice || !slot.video || slot.video.readyState < 2) { resolve(null); return; }
      const c = document.createElement('canvas');
      c.width = width; c.height = height;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(slot.video, 0, 0, width, height);
      let pixels = null;
      try { pixels = cx.getImageData(0, 0, width, height); } catch { pixels = null; }
      let settled = false;
      const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
      const timer = setTimeout(() => finish(null), 1500);
      try {
        segmenter.segmentForVideo(c, segClock++, (result) => {
          try {
            const m = extractPersonMask(result);
            if (!m) { finish(null); return; }
            let px = pixels;
            if (px && (px.width !== m.width || px.height !== m.height)) {
              try {
                const rc = document.createElement('canvas');
                rc.width = m.width; rc.height = m.height;
                const rx = rc.getContext('2d', { willReadFrequently: true });
                rx.putImageData(px, 0, 0);
                const tmp = document.createElement('canvas');
                tmp.width = m.width; tmp.height = m.height;
                tmp.getContext('2d').drawImage(rc, 0, 0, m.width, m.height);
                px = tmp.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, m.width, m.height);
              } catch { px = pixels; }
            }
            finish({ data: m.data, width: m.width, height: m.height, pixels: px });
          } catch { finish(null); }
          finally { clearTimeout(timer); try { result.close(); } catch {} }
        });
      } catch { clearTimeout(timer); finish(null); }
    });
  }

  async function refinedEntries() {
    const base = buildEntries();
    const masks = await Promise.all(base.map((e) => {
        const v = slots[e.key]?.video;
        const sz = segmentationCanvasSize(v?.videoWidth || 0, v?.videoHeight || 0, isLowEnd ? 384 : 512);
        return segmentSlotNow(slots[e.key], sz.width, sz.height);
      }));
    return base.map((entry, i) => {
      const fresh = masks[i];
      const m = fresh && fresh.data.length ? fresh : entry.mask;
      if (!m?.data) return entry;
      const refined = refineMask(m.data, m.width, m.height, fresh?.pixels?.data ?? null);
      let sourcePixels = null;
      // Guided decontamination needs RGB at MASK resolution. The fresh
      // capture canvas is 960x540; masks come back at model size. Resize
      // RGB via offscreen to mask size, decontaminate, then let the
      // compositor matte it (it re-applies destination-in).
      if (fresh?.pixels && refined.data) {
        try {
          const mw = refined.width; const mh = refined.height;
          if (fresh.pixels.width === mw && fresh.pixels.height === mh) {
            const clean = decontaminateEdges(fresh.pixels.data, refined.data, mw, mh);
            sourcePixels = new ImageData(new Uint8ClampedArray(clean), mw, mh);
          }
        } catch { sourcePixels = null; }
      }
      return { ...entry, mask: { ...m, data: refined.data, pixels: null }, sourcePixels };
    });
  }

  function usableMask(slot) {
    if (segDisabledByChoice || !segmenter) return null;
    // Empty is valid: the model reports "no person", so the cutout is
    // empty and the scene shows instead of the raw room. Only a stale
    // mask (the graph stopped calling back) falls back to the raw feed.
    const m = slot.lastMask;
    if (!isMaskUsable(m, performance.now(), slot.lastSegAt)) return null;
    return m;
  }

  function buildEntries() {
    const entries = [];
    for (const slot of [slots.host, slots.guest]) {
      const video = slot.video;
      if (!video || video.readyState < 2 || video.videoWidth === 0) continue;
      const filmId = sharedFilmId;
      const prop = slotProp(slot);
      entries.push({
        key: slot.key,
        source: video,
        sourceW: video.videoWidth,
        sourceH: video.videoHeight,
        mask: usableMask(slot),
        filmId,
        cssFilter: getFilmById(filmId).filter,
        propImage: prop?.img || null,
        propPose: prop?.pose || null
      });
    }
    return entries;
  }

  let lastVoiceTick = 0;
  function voiceTick(now) {
    if (now - lastVoiceTick < 150) return;
    lastVoiceTick = now;
    if (!solo) voice.resume();
    for (const key of ['host', 'guest']) {
      const speaking = voice ? voice.speaking(key, now) : false;
      for (const rows of [partRows, reviewPartRows]) {
        const row = rows[key];
        if (row) row.li.classList.toggle('speaking', speaking);
      }
    }
  }

  let rafId = null;
  function frame(now) {
    if (!previewActive || document.hidden) {
      rafId = null;
      return;
    }
    // Review mini-preview runs on this same loop. If it ever dies
    // (hidden tab, thrown frame), coming back to review must restart
    // it — otherwise faces vanish after capture while stills look fine.
    if (reviewStageArea && !reviewStageArea.classList.contains('hidden') && !reviewCompositor) {
      try {
        reviewCompositor = createCompositor(reviewCanvas, 1280, 720, true);
        reviewCompositor.setBackground(currentBackground);
        reviewCompositor.setLayout(compositor.getLayout());
      } catch (err) {
        console.warn('Review compositor recreate failed:', err?.message);
      }
    }
    rafId = requestAnimationFrame(frame);
    const t = now || performance.now();
    trySegment();
    tryTrackFaces(t);
    voiceTick(t);
    try {
      if (reviewStageArea && !reviewStageArea.classList.contains('hidden') && reviewCompositor) {
        reviewCompositor.render(buildEntries());
      } else {
        compositor.render(buildEntries());
      }
      if (stageArea.getAttribute('aria-busy') === 'true') stageArea.removeAttribute('aria-busy');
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
