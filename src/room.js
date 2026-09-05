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
  loadBackground,
  renderBackgroundPicker
} from './backgrounds.js';
import { fetchServerOffset, startCountdown, getServerNow } from './countdown.js';
import {
  STRIP_THEMES,
  renderPhotoStrip,
  downloadBlob
} from './photostrip.js';
import { generateRecapVideo, isRecapSupported } from './recap.js';
import { startSlotRecorder } from './slotrecorder.js';
import { createFaceLandmarker, detectFace, drawFilter, FILTERS, isLandmarksFresh, resetSmoothing } from './filters.js';
import { getBrowserId } from './browser-id.js';
import { ICONS } from './icons.js';
import { VoiceMeter } from './voice.js';
import './style.css';

const params = new URLSearchParams(window.location.search);
const roomId = (params.get('room') || '').toUpperCase();
const role = params.get('role') === 'guest' ? 'guest' : 'host';

document.getElementById('room-id').textContent = roomId;
document.getElementById('role-label').textContent =
  role === 'host' ? 'You are the host. Share the code above with your guest.' : 'You are the guest. Get comfortable, the host starts the countdown.';

// Theme toggle: persisted, instant, no flash (an inline head script applies
// the stored theme before first paint; this only handles the button).
const themeToggle = document.getElementById('theme-toggle');
function renderThemeToggle() {
  if (!themeToggle) return;
  const light = document.documentElement.dataset.theme === 'light';
  // Icon shows what switching gives you: sun in dark mode, moon in light.
  themeToggle.innerHTML = light ? ICONS.moon : ICONS.sun;
  themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
}
themeToggle?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  if (next === 'light') {
    document.documentElement.dataset.theme = 'light';
  } else {
    delete document.documentElement.dataset.theme;
  }
  try { localStorage.setItem('photobooth:theme', next); } catch { /* private mode */ }
  renderThemeToggle();
});
renderThemeToggle();

// Role badge + click-to-copy room chip (progressive enhancement)
const roleBadge = document.getElementById('role-badge');
if (roleBadge) {
  roleBadge.textContent = role.toUpperCase();
  roleBadge.classList.toggle('guest', role === 'guest');
}
document.getElementById('room-chip')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(roomId);
    const chip = document.getElementById('room-chip');
    const original = chip.innerHTML;
    chip.innerHTML = `${ICONS.check}<span>Copied</span>`;
    setTimeout(() => { chip.innerHTML = original; }, 1200);
  } catch {
    // Clipboard unavailable — code stays visible for manual copy
  }
});

const statusEl = document.getElementById('peer-status');
const participantsEl = document.getElementById('participants');
const sessionMetaEl = document.getElementById('session-meta');
const errorBox = document.getElementById('error-box');
const errorMessageEl = document.getElementById('error-message');
const retryBtn = document.getElementById('retry-btn');
const stageArea = document.getElementById('stage-area');
const canvas = document.getElementById('stage-canvas');
const pickerEl = document.getElementById('bg-picker');
const proximityEl = document.getElementById('proximity-warning');
const layoutPickerEl = document.getElementById('layout-picker');
const filterPickerEl = document.getElementById('filter-picker');
const controlsEl = document.getElementById('controls');
const readyStatusEl = document.getElementById('ready-status');
const readyBtn = document.getElementById('ready-btn');
const startBtn = document.getElementById('start-btn');
const micBtn = document.getElementById('mic-btn');
const countdownOverlay = document.getElementById('countdown-overlay');
const countdownTitle = document.getElementById('countdown-title');
const countdownNumber = document.getElementById('countdown-number');
const flashOverlay = document.getElementById('flash-overlay');


// Review UI elements
const reviewArea = document.getElementById('review-area');
const burstGridEl = document.getElementById('burst-grid');
const selectionCounterEl = document.getElementById('selection-counter');
const confirmSelectionBtn = document.getElementById('confirm-selection-btn');
const stripCustomizationEl = document.getElementById('strip-customization');
const stripThemePickerEl = document.getElementById('strip-theme-picker');
const stripCaptionInput = document.getElementById('strip-caption-input');
const stripCanvas = document.getElementById('strip-canvas');
const downloadStripBtn = document.getElementById('download-strip-btn');
const downloadRecapBtn = document.getElementById('download-recap-btn');
const retakeBtn = document.getElementById('retake-btn');
const recapProgressContainer = document.getElementById('recap-progress-container');
const recapBar = document.getElementById('recap-bar');
const recapLabel = document.getElementById('recap-label');
const recapNoteEl = document.getElementById('recap-note');

function showError(message) {
  errorBox.classList.remove('hidden');
  stageArea.classList.add('hidden');
  reviewArea.classList.add('hidden');
  controlsEl.classList.add('hidden');
  document.getElementById('side-left')?.classList.add('hidden');
  document.getElementById('side-right')?.classList.add('hidden');
  errorMessageEl.textContent = message;
}

function hideError() {
  errorBox.classList.add('hidden');
}

retryBtn.addEventListener('click', () => window.location.reload());

if (!isSupabaseConfigured()) {
  showError(
    'Supabase is not configured. Fill in the VITE_SUPABASE_* values in .env and reload.'
  );
} else if (!roomId) {
  showError('No room code in URL. Go back to the lobby and create or join a room.');
} else {
  const roomWatcher = watchRoomRow();
  startSession(roomWatcher);
}

// One row subscription drives presence and the shared background; the same
// updates arrive for whichever field changed.
function watchRoomRow() {
  let currentBackground = DEFAULT_BACKGROUND;
  let onRoomUpdate = null;

  async function applyRoom(room) {
    if (!room) return;
    const minsLeft = Math.max(0, Math.round((new Date(room.expires_at) - Date.now()) / 60000));
    sessionMetaEl.innerHTML = `${ICONS.clock}<span>Expires in about ${minsLeft} min</span>`;

    const id = room.background || DEFAULT_BACKGROUND;
    if (id !== currentBackground) currentBackground = id;

    onRoomUpdate?.(room);
  }

  async function refresh() {
    const { data, error } = await supabase
      .from('rooms')
      .select('expires_at, host_joined, guest_joined, background, ready_host, ready_guest, layout, capture_starts_at')
      .eq('id', roomId)
      .maybeSingle();
    if (error && error.code !== 'PGRST116') {
      console.warn('Room state unavailable:', error.message);
      // Keep the last rendered rows; wiping them here would detach the
      // participant list with no rebuild until the next successful refresh.
      return;
    }
    await applyRoom(data);
  }

  supabase
    .channel(`photobooth:presence:${roomId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
      (payload) => { applyRoom(payload.new); }
    )
    .subscribe();

  refresh();

  return {
    setOnRoomUpdate(fn) { onRoomUpdate = fn; }
  };
}

// Hidden analysis videos stay in the render tree (offscreen, not
// display:none) so mobile browsers keep decoding frames, and playback is
// started explicitly — the autoplay attribute alone is not reliable.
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

// Remote audio plays through a dedicated audible element. Analysis videos
// stay muted, so you never hear yourself back.
let remoteAudioEl = null;

function ensureRemoteAudio(stream) {
  if (!remoteAudioEl) {
    remoteAudioEl = new Audio();
    remoteAudioEl.autoplay = true;
    document.body.appendChild(remoteAudioEl);
  }
  if (remoteAudioEl.srcObject !== stream) remoteAudioEl.srcObject = stream;
  remoteAudioEl.play().catch(() => {
    // Mobile browsers block audio before the first user gesture — retry on
    // the next interaction instead of failing silently.
    const resume = () => {
      remoteAudioEl?.play().catch(() => {});
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
  });
}

const LAYOUTS = [
  { id: '4x2', label: '4×2', cols: 4, rows: 2, shots: 8 },
  { id: '3x3', label: '3×3', cols: 3, rows: 3, shots: 9 },
  { id: '2x2', label: '2×2', cols: 2, rows: 2, shots: 4 },
  { id: '4x1', label: '4×1', cols: 4, rows: 1, shots: 4 }
];

async function startSession(roomWatcher) {
  let localStream;
  try {
    localStream = await getLocalStream();
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      showError('Camera access was denied. Allow camera and microphone for this site, then try again.');
    } else if (err.name === 'NotFoundError') {
      showError('No camera was found on this device.');
    } else {
      showError(`Could not start the camera: ${err.message}`);
    }
    return;
  }

  // Fetch server clock offset early for synchronized countdown arbitration
  let serverOffset = 0;
  try {
    serverOffset = await fetchServerOffset(supabase);
  } catch (err) {
    console.warn('Could not sync server clock offset, falling back to local time:', err);
  }

  // Announce presence so both sides show "present" once the camera works.
  const joinedField = role === 'host' ? 'host_joined' : 'guest_joined';
  supabase
    .from('rooms')
    .update({ [joinedField]: true })
    .eq('id', roomId)
    .then(({ error }) => {
      if (error) console.warn('Could not mark presence:', error.message);
    });

  statusEl.textContent = 'Starting camera…';
  let segmenter;
  try {
    segmenter = await createSegmenter();
  } catch (err) {
    console.warn('Segmentation unavailable, showing raw camera:', err);
    segmenter = null;
    statusEl.textContent = 'Background removal unavailable. Using raw camera.';
  }

  // Load face landmarker for AR filters (non-blocking)
  let faceLandmarker;
  try {
    faceLandmarker = await createFaceLandmarker();
  } catch (err) {
    console.warn('Face landmarker unavailable, AR filters disabled:', err);
    faceLandmarker = null;
  }

  hideError();
  stageArea.classList.remove('hidden');
  controlsEl.classList.remove('hidden');
  document.getElementById('side-left')?.classList.remove('hidden');
  document.getElementById('side-right')?.classList.remove('hidden');

  // Device capability detection for performance tuning
  const isLowEnd = (() => {
    if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) return true;
    if (navigator.deviceMemory && navigator.deviceMemory <= 4) return true;
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const gpu = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        if (/SwiftShader|Intel|llvmpipe|Mesa/i.test(gpu)) return true;
      }
    }
    return false;
  })();

  const compositor = createCompositor(canvas, 1280, 720, isLowEnd);
  // Speaking meters tap the streams already flowing (no extra capture).
  // Levels only move once a user gesture resumes audio — see voiceTick.
  const voice = new VoiceMeter();
  const slots = {
    host: { key: 'host', video: null, lastMask: null, lastLandmarks: null, lastSegAt: 0, lastFaceAt: 0, isClose: false },
    guest: { key: 'guest', video: null, lastMask: null, lastLandmarks: null, lastSegAt: 0, lastFaceAt: 0, isClose: false }
  };

  // Slot assignment is by role, not viewer, so both clients composite the
  // same layout (Approach A consistency). The shared canvas is the only
  // preview — your own cutout is already in it, background removed.
  slots[role].video = makeVideoElement(localStream);
  voice.resume();
  voice.attach(role, localStream);

  // ---- Microphone ---------------------------------------------------------
  // The peer connection already carries your audio track; this button only
  // toggles whether the microphone captures. No separate audio system.
  // Mute state is broadcast so the other side's participant row shows it.
  let micEnabled = hasLiveMic(localStream);
  let remoteMicOn = null; // unknown until the peer's mic message arrives
  let lastRoom = null;
  const partRows = {};

  function micStateIcon(enabled) {
    return enabled ? ICONS.mic : ICONS.micOff;
  }

  function renderMicButton() {
    if (!hasLiveMic(localStream)) {
      micBtn.disabled = true;
      micBtn.innerHTML = `${ICONS.micOff}<span>No microphone</span>`;
      micBtn.title = 'No microphone was found or access was denied. Your camera still works.';
      micBtn.setAttribute('aria-pressed', 'false');
      return;
    }
    micBtn.disabled = false;
    // Label names the action, icon shows the current state.
    micBtn.innerHTML = `${micStateIcon(micEnabled)}<span>${micEnabled ? 'Mute' : 'Unmute'}</span>`;
    micBtn.title = micEnabled ? 'Turn your microphone off' : 'Turn your microphone on';
    micBtn.setAttribute('aria-pressed', String(micEnabled));
    micBtn.classList.toggle('muted', !micEnabled);
  }

  function broadcastMicState() {
    dataChannelManager?.sendJson({ type: 'mic', on: micEnabled });
  }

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

  function renderParticipants(room = lastRoom) {
    ensureParticipantRows();
    if (room) lastRoom = room;
    const presence = room
      ? { host: Boolean(room.host_joined), guest: Boolean(room.guest_joined) }
      : { host: true, guest: false };
    const readiness = room
      ? { host: Boolean(room.ready_host), guest: Boolean(room.ready_guest) }
      : { host: false, guest: false };
    for (const key of ['host', 'guest']) {
      const row = partRows[key];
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
    broadcastMicState();
  });
  renderMicButton();
  renderParticipants();

  // WebRTC Data Channel manager
  let dataChannelManager = null;
  let capturedFrames = [];
  // Countdown clip per captured frame index — parallel to capturedFrames,
  // recorded locally from each side's own canvas, never uploaded or sent.
  let countdownClips = [];
  let totalShots = 4;

  const remoteCallbacks = {
    onRemoteStream(stream) {
      if (!slots[role === 'host' ? 'guest' : 'host'].video) {
        slots[role === 'host' ? 'guest' : 'host'].video = makeVideoElement(stream);
      }
      ensureRemoteAudio(stream);
      voice.attach(role === 'host' ? 'guest' : 'host', stream);
      // A remote track existing is not a live connection yet — ICE may
      // still be checking. The 'connected' state reports the real thing.
      statusEl.textContent = 'Linking live preview…';
    },
    onDataChannel(dcm) {
      dataChannelManager = dcm;
      broadcastMicState();
    },
    onDataMessage(msg) {
      if (msg.type === 'selection') {
        selectedIndices = msg.indices || [];
        updateBurstSelection();
      } else if (msg.type === 'confirm') {
        selectedIndices = msg.indices || selectedIndices;
        updateBurstSelection();
        confirmSelection();
      } else if (msg.type === 'theme') {
        currentThemeId = msg.themeId;
        renderThemePicker();
        if (selectionConfirmed) scheduleStripPreview();
      } else if (msg.type === 'caption') {
        currentCaption = msg.caption || '';
        stripCaptionInput.value = currentCaption;
        if (selectionConfirmed) scheduleStripPreview();
      } else if (msg.type === 'frames-ready') {
        totalShots = msg.totalShots || 4;
        buildBurstGrid();
      } else if (msg.type === 'filter') {
        remoteFilterId = msg.filterId || 'none';
      } else if (msg.type === 'mic') {
        remoteMicOn = msg.on !== false;
        renderParticipants();
      } else if (msg.type === 'retake') {
        returnToStage();
      }
    },
    onDataFrame(blob, index, total) {
      capturedFrames[index] = blob;
      expectedFrameCount = total;
      // First frame landing dismisses the guest's waiting state.
      burstWaitingEl?.classList.add('hidden');
      selectionCounterEl.classList.remove('hidden');
      if (!reviewArea.classList.contains('hidden') && !selectionConfirmed) {
        updateBurstSelection();
      }
      // Mark frames as ready when we've received all expected frames
      if (capturedFrames.filter(Boolean).length >= expectedFrameCount && expectedFrameCount > 0) {
        framesReady = true;
        if (!selectionConfirmed) {
          buildBurstGrid();
        }
      }
    },
    onStateChange(state, detail) {
      switch (state) {
        case 'connected':
          statusEl.textContent = 'Connected.';
          statusEl.classList.add('live');
          break;
        case 'reconnecting':
          statusEl.textContent = 'Connection lost. Trying to recover…';
          statusEl.classList.remove('live');
          break;
        case 'failed':
          statusEl.classList.remove('live');
          // detail.hasRelay comes from getStats() after ICE failure:
          // false means no TURN relay candidate ever succeeded, so the
          // relay path is the likely culprit; true/null stay generic.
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

  if (!segmenter) {
    statusEl.textContent = role === 'host'
      ? 'Waiting for the guest to join…'
      : 'Connecting to the host…';
  }

  if (role === 'host') {
    hostConnect(supabase, roomId, localStream, remoteCallbacks).catch((err) => {
      console.error('Host connect failed:', err);
      showError(`Connection failed: ${err.message}`);
    });
  } else {
    guestConnect(supabase, roomId, localStream, remoteCallbacks).catch((err) => {
      console.error('Guest connect failed:', err);
      showError(`Connection failed: ${err.message}`);
    });
  }

  // ---- Ready & layout state declarations --------------------------------
  let iAmReady = false;
  let selectedLayout = LAYOUTS[0];
  let lastCaptureStartAt = null;
  let selectedIndices = [];
  let selectionConfirmed = false;
  let framesReady = false;
  let expectedFrameCount = 0;
  let currentThemeId = STRIP_THEMES[0].id;
  let currentCaption = '';
  let currentFilterId = 'none';
  let remoteFilterId = 'none';

  function updateReadyUI(hostReady, guestReady) {
    const isHostReady = Boolean(hostReady);
    const isGuestReady = Boolean(guestReady);
    const bothReady = isHostReady && isGuestReady;

    // Readiness is signaled on the participant rows (presence dot, ready
    // check); this text is the short complement for screen readers.
    iAmReady = role === 'host' ? isHostReady : isGuestReady;
    readyBtn.textContent = iAmReady ? 'Un-ready' : 'Ready';
    readyBtn.classList.toggle('ready-active', iAmReady);

    if (role === 'host') {
      // The shutter stays visible and shows its disabled state until both
      // sides are ready, camera-app style.
      startBtn.classList.remove('hidden');
      startBtn.disabled = !bothReady;
      startBtn.title = bothReady ? 'Start the countdown' : 'Both sides must be ready first';
      if (bothReady) {
        readyStatusEl.textContent = 'Both ready. Press the shutter.';
      } else if (isGuestReady && !isHostReady) {
        readyStatusEl.textContent = 'Guest is ready. Tap Ready to join in.';
      } else if (isHostReady && !isGuestReady) {
        readyStatusEl.textContent = 'You are ready. Waiting for the guest.';
      } else {
        readyStatusEl.textContent = 'Tap Ready when set.';
      }
    } else {
      // Guests never start the countdown, so they get no shutter.
      startBtn.classList.add('hidden');
      if (bothReady) {
        readyStatusEl.textContent = 'Both ready. The host starts the countdown.';
      } else if (isHostReady && !isGuestReady) {
        readyStatusEl.textContent = 'Host is ready. Tap Ready to join in.';
      } else if (isGuestReady && !isHostReady) {
        readyStatusEl.textContent = 'You are ready. Waiting for the host.';
      } else {
        readyStatusEl.textContent = 'Tap Ready when set.';
      }
    }
  }

  // ---- Layout picker ----------------------------------------------------
  function renderLayoutPicker(activeId) {
    layoutPickerEl.innerHTML = '';
    for (const layout of LAYOUTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layout-btn' + (layout.id === activeId ? ' layout-btn-active' : '');
      btn.textContent = layout.label;
      btn.addEventListener('click', () => {
        supabase
          .from('rooms')
          .update({ layout: layout.id })
          .eq('id', roomId)
          .then(({ error }) => {
            if (error) console.warn('Could not set layout:', error.message);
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

  // ---- AR filter picker ---------------------------------------------------
  function renderFilterPicker(activeId) {
    filterPickerEl.innerHTML = '';
    for (const filter of FILTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-btn' + (filter.id === activeId ? ' filter-btn-active' : '');
      btn.textContent = filter.label;
      btn.title = filter.label;
      btn.addEventListener('click', () => {
        currentFilterId = filter.id;
        dataChannelManager?.sendJson({ type: 'filter', filterId: currentFilterId });
        renderFilterPicker(currentFilterId);
      });
      filterPickerEl.appendChild(btn);
    }
  }
  renderFilterPicker(currentFilterId);

  // ---- Shared background and layout state --------------------------------
  function applyLayout(mode) {
    compositor.setLayout(mode === 'split' ? 'split' : 'together');
  }

  async function syncBackground(id) {
    renderBackgroundPicker(pickerEl, id, (pickedId) => {
      supabase
        .from('rooms')
        .update({ background: pickedId })
        .eq('id', roomId)
        .then(({ error }) => {
          if (error) console.warn('Could not set background:', error.message);
        });
    });
    const spec = getBackgroundById(id);
    try {
      compositor.setBackground(await loadBackground(spec));
    } catch {
      compositor.setBackground({ kind: 'color', value: '#12121a' });
    }
  }

  const { data: initialRow } = await supabase
    .from('rooms')
    .select('background, layout, ready_host, ready_guest, capture_starts_at')
    .eq('id', roomId)
    .maybeSingle();
  syncBackground(initialRow?.background || DEFAULT_BACKGROUND);
  applyLayout(initialRow?.layout);
  applyLayoutFromRoom(initialRow?.layout);
  updateReadyUI(initialRow?.ready_host, initialRow?.ready_guest);

  lastCaptureStartAt = initialRow?.capture_starts_at || null;

  supabase
    .channel(`photobooth:bg:${roomId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
      (payload) => {
        syncBackground(payload.new.background || DEFAULT_BACKGROUND);
        applyLayout(payload.new.layout);
        applyLayoutFromRoom(payload.new.layout);
        updateReadyUI(payload.new.ready_host, payload.new.ready_guest);

        const newCaptureStart = payload.new.capture_starts_at;
        if (newCaptureStart && newCaptureStart !== lastCaptureStartAt) {
          lastCaptureStartAt = newCaptureStart;
          const startAtMs = new Date(newCaptureStart).getTime();
          if (startAtMs > getServerNow(serverOffset)) {
            beginPhotoboothSession(startAtMs);
          }
        }
      }
    )
    .subscribe();

  readyBtn.addEventListener('click', async () => {
    voice.resume();
    if (slots[role].isClose) return; // Prevent readying if too close
    const nextState = !iAmReady;
    const field = role === 'host' ? 'ready_host' : 'ready_guest';
    await supabase
      .from('rooms')
      .update({ [field]: nextState })
      .eq('id', roomId);
  });

  // Wire up roomWatcher to also handle ready state
  roomWatcher.setOnRoomUpdate((room) => {
    updateReadyUI(room.ready_host, room.ready_guest);
    renderParticipants(room);
  });

  // ---- Start countdown (host only) --------------------------------------
  startBtn.addEventListener('click', async () => {
    voice.resume();
    if (role !== 'host') return;
    startBtn.disabled = true;
    const passcode = sessionStorage.getItem('photobooth:passcode');
    const hostToken = sessionStorage.getItem('photobooth:hostToken');
    try {
      const res = await fetch('/api/room/start-capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, passcode, hostToken, fp: getBrowserId() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start capture');
      beginPhotoboothSession(data.startAt);
    } catch (err) {
      console.error('Failed to start capture:', err);
      startBtn.disabled = false;
    }
  });

  // ---- Sequential Photobooth Multi-Shot Session -------------------------
  // Every shot counts down the same full run (10..1): the server's sync
  // lead would otherwise make shot 1 display extra seconds on top. While
  // remaining time exceeds one countdown, only the "Get ready" title
  // shows; the numbers always run the identical 10..1 for every shot.
  const COUNTDOWN_PER_SHOT_MS = 10000;
  const COUNTDOWN_SECONDS = COUNTDOWN_PER_SHOT_MS / 1000;
  const FLASH_HOLD_MS = 1200;
  const SHOT_INTERVAL_MS = COUNTDOWN_PER_SHOT_MS + FLASH_HOLD_MS;
  let sessionActive = false;

  async function beginPhotoboothSession(sessionStartAtMs) {
    if (sessionActive) return; // Prevent double-firing from click + Realtime
    sessionActive = true;

    controlsEl.classList.add('hidden');
    countdownOverlay.classList.remove('hidden');
    readyBtn.disabled = true;
    startBtn.disabled = true;

    capturedFrames = [];
    countdownClips = [];
    totalShots = selectedLayout.shots + 2;

    for (let shotIndex = 0; shotIndex < totalShots; shotIndex++) {
      const shotStartAtMs = sessionStartAtMs + (shotIndex * SHOT_INTERVAL_MS);
      const shotTargetTimeMs = shotStartAtMs + COUNTDOWN_PER_SHOT_MS;

      countdownTitle.textContent = `Get ready for Shot ${shotIndex + 1} of ${totalShots}`;

      // Secretly record this slot's countdown. The clip is stored at the
      // same index as its photo — slot identity, never timing. Recording
      // starts with the numbered run, NOT the sync lead-in: otherwise
      // shot 1's clip is seconds longer than the rest and the recap's
      // slots finish ragged instead of together.
      let slotRecorder = null;
      let recorderArmed = false;

      // Synchronized countdown for this shot
      await new Promise((resolve) => {
        const handle = startCountdown(
          shotTargetTimeMs,
          (remaining) => {
            if (remaining > COUNTDOWN_SECONDS) {
              // Sync lead-in: hold the title with no number so shot 1
              // doesn't display a longer run than every other shot —
              // and don't record it, so every clip is the same length.
              countdownNumber.textContent = '';
            } else {
              if (!recorderArmed) {
                recorderArmed = true;
                slotRecorder = startSlotRecorder(canvas);
              }
              if (remaining > 0) {
                countdownNumber.textContent = String(remaining);
                countdownNumber.style.animation = 'none';
                countdownNumber.offsetHeight; // trigger reflow
                countdownNumber.style.animation = '';
              } else {
                handle.cancel();
                resolve();
              }
            }
          },
          serverOffset
        );
      });

      // Stop this slot's countdown recording the moment the countdown
      // ends. The JPEG encode is kicked off first so it runs in parallel
      // with the recorder shutdown instead of serially after it, and the
      // vision loops stand aside (shutterBusy) rather than contend for
      // the main thread mid-shutter — that contention is what used to
      // freeze filter tracking around each capture.
      const clipPromise = slotRecorder ? slotRecorder.stop() : Promise.resolve(null);

      // Flash & Snapshot
      flashOverlay.classList.remove('hidden');
      flashOverlay.classList.add('flash-active');
      countdownNumber.textContent = '';
      countdownTitle.textContent = `Shot ${shotIndex + 1} Captured!`;

      // Capture frame
      shutterBusy = true;
      let blob = null;
      let clip = null;
      try {
        const blobPromise = new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
        clip = await clipPromise;
        blob = await blobPromise;
      } finally {
        shutterBusy = false;
      }
      capturedFrames.push(blob);
      countdownClips.push(clip);

      setTimeout(() => {
        flashOverlay.classList.remove('flash-active');
        flashOverlay.classList.add('hidden');
      }, 150);

      // Hold briefly before next shot countdown if more shots remain
      if (shotIndex < totalShots - 1) {
        await new Promise((res) => setTimeout(res, FLASH_HOLD_MS));
      }
    }

    countdownOverlay.classList.add('hidden');
    countdownTitle.textContent = '';
    countdownNumber.textContent = '';
    sessionActive = false;

    if (role === 'host') {
      // Transfer canonical frames to guest over WebRTC data channel
      if (dataChannelManager && dataChannelManager.isOpen()) {
        for (let i = 0; i < capturedFrames.length; i++) {
          dataChannelManager.sendFrame(capturedFrames[i], i, capturedFrames.length);
        }
      }
    }

    // Sync selection from host to guest via data channel, then show review screen
    if (role === 'host' && dataChannelManager?.isOpen()) {
      dataChannelManager.sendJson({ type: 'frames-ready', count: capturedFrames.length, totalShots });
    }

    selectedIndices = [];
    selectionConfirmed = false;
    showReviewScreen();
  }

  // ---- Review & Export Screen (Phases 7 & 8) ----------------------------
  // Persistent blob URL cache: blob reference -> object URL string.
  // Created once per capture session; revoked in returnToStage.
  const thumbUrlCache = new Map();

  function getThumbUrl(blob) {
    if (thumbUrlCache.has(blob)) return thumbUrlCache.get(blob);
    const url = URL.createObjectURL(blob);
    thumbUrlCache.set(blob, url);
    return url;
  }

  const burstWaitingEl = document.getElementById('burst-waiting');

  function showReviewScreen() {
    stageArea.classList.add('hidden');
    controlsEl.classList.add('hidden');
    reviewArea.classList.remove('hidden');

    // Phase 1: show burst grid for selection. The guest has no frames yet
    // at this point — they arrive over the data channel — so say so
    // instead of showing an empty grid.
    stripCustomizationEl.classList.add('hidden');
    confirmSelectionBtn.classList.remove('hidden');
    const waiting = capturedFrames.filter(Boolean).length === 0;
    burstWaitingEl?.classList.toggle('hidden', !waiting);
    selectionCounterEl.classList.toggle('hidden', waiting);
    buildBurstGrid();
  }

   // Build the grid DOM once; subsequent selection changes only toggle classes.
  let burstThumbEls = [];

  function buildBurstGrid() {
    burstGridEl.innerHTML = '';
    burstThumbEls = [];
    const minSelect = Math.min(4, capturedFrames.length);

    capturedFrames.forEach((blob, idx) => {
      const thumb = document.createElement('div');
      thumb.className = 'burst-thumb';

      const img = document.createElement('img');
      img.src = getThumbUrl(blob);
      img.alt = `Photo ${idx + 1}`;
      img.draggable = false;

      const badge = document.createElement('div');
      badge.className = 'thumb-badge';

      thumb.appendChild(img);
      thumb.appendChild(badge);

      thumb.addEventListener('click', () => {
        if (selectedIndices.includes(idx)) {
          selectedIndices = selectedIndices.filter((i) => i !== idx);
        } else {
          if (selectedIndices.length >= 4) {
            selectedIndices.shift();
          }
          selectedIndices.push(idx);
        }
        dataChannelManager?.sendJson({ type: 'selection', indices: selectedIndices });
        updateBurstSelection();
      });

      burstGridEl.appendChild(thumb);
      burstThumbEls.push({ el: thumb, badge });
    });

    updateBurstSelection();
  }

  // Lightweight selection update — no DOM rebuild, no new blob URLs.
  function updateBurstSelection() {
    const minSelect = Math.min(4, capturedFrames.length);
    selectionCounterEl.textContent = `Select ${minSelect} photos for your strip (${selectedIndices.length}/${minSelect} selected)`;
    const meterFill = document.getElementById('selection-meter-fill');
    if (meterFill) {
      const pct = minSelect > 0 ? Math.min(100, (selectedIndices.length / minSelect) * 100) : 0;
      meterFill.style.width = `${pct}%`;
    }

    confirmSelectionBtn.classList.toggle('hidden', selectedIndices.length < minSelect);

    burstThumbEls.forEach(({ el, badge }, idx) => {
      const selPos = selectedIndices.indexOf(idx);
      const isSelected = selPos !== -1;
      el.classList.toggle('selected', isSelected);
      badge.textContent = isSelected ? String(selPos + 1) : '';
    });
  }

  function confirmSelection() {
    selectionConfirmed = true;
    framesReady = true;
    confirmSelectionBtn.disabled = true;
    stripCustomizationEl.classList.remove('hidden');
    confirmSelectionBtn.classList.add('hidden');
    renderThemePicker();
    scheduleStripPreview();
  }

  confirmSelectionBtn.addEventListener('click', () => {
    if (role === 'host' && dataChannelManager?.isOpen()) {
      dataChannelManager.sendJson({ type: 'confirm', indices: selectedIndices });
    }
    confirmSelection();
  });

  function renderThemePicker() {
    stripThemePickerEl.innerHTML = '';
    for (const theme of STRIP_THEMES) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = `theme-swatch${theme.id === currentThemeId ? ' active' : ''}`;
      swatch.style.background = theme.bg;
      swatch.title = theme.label;
      swatch.setAttribute('aria-label', theme.label);

      swatch.addEventListener('click', () => {
        currentThemeId = theme.id;
        dataChannelManager?.sendJson({ type: 'theme', themeId: currentThemeId });
        // Update active state in-place instead of rebuilding
        stripThemePickerEl.querySelectorAll('.theme-swatch').forEach((s) => {
          s.classList.toggle('active', s.title === theme.label);
        });
        scheduleStripPreview();
      });

      stripThemePickerEl.appendChild(swatch);
    }
  }

  // Debounced caption input — avoids re-rendering the strip on every keystroke
  let captionDebounceTimer = null;
  stripCaptionInput.addEventListener('input', () => {
    currentCaption = stripCaptionInput.value;
    dataChannelManager?.sendJson({ type: 'caption', caption: currentCaption });
    clearTimeout(captionDebounceTimer);
    captionDebounceTimer = setTimeout(scheduleStripPreview, 300);
  });

  // Debounced strip preview — coalesces rapid updates into a single render
  let stripPreviewTimer = null;
  let stripRenderInFlight = false;

  function scheduleStripPreview() {
    clearTimeout(stripPreviewTimer);
    stripPreviewTimer = setTimeout(runStripPreview, 120);
  }

  async function runStripPreview() {
    if (stripRenderInFlight) {
      // Re-schedule if a render is already running
      scheduleStripPreview();
      return;
    }
    if (!framesReady) return; // Wait for all frames to be available
    if (capturedFrames.length === 0 || selectedIndices.length === 0) return;
    const selectedBlobs = selectedIndices.map((idx) => capturedFrames[idx]).filter(Boolean);
    if (selectedBlobs.length === 0) return;

    stripRenderInFlight = true;
    try {
      const renderedCanvas = await renderPhotoStrip({
        frames: selectedBlobs,
        themeId: currentThemeId,
        caption: currentCaption,
        layoutType: selectedLayout.id === '2x2' ? 'grid' : 'vertical'
      });

      stripCanvas.width = renderedCanvas.width;
      stripCanvas.height = renderedCanvas.height;
      const ctx = stripCanvas.getContext('2d');
      ctx.drawImage(renderedCanvas, 0, 0);
    } catch (err) {
      console.warn('Failed to render photostrip preview:', err);
    } finally {
      stripRenderInFlight = false;
    }
  }

  downloadStripBtn.addEventListener('click', () => {
    stripCanvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(blob, `photobooth-${roomId}-${Date.now()}.png`);
      }
    }, 'image/png');
  });

  downloadRecapBtn.addEventListener('click', async () => {
    if (!isRecapSupported()) {
      alert('Video recording is not supported on this device/browser.');
      return;
    }
    if (capturedFrames.length === 0) return;

    downloadRecapBtn.disabled = true;
    recapProgressContainer.classList.remove('hidden');

    try {
      const { blob: videoBlob, staticSlots } = await generateRecapVideo({
        frames: capturedFrames,
        clips: countdownClips,
        selectedIndices,
        themeId: currentThemeId,
        caption: currentCaption,
        layoutType: selectedLayout.id === '2x2' ? 'grid' : 'vertical'
      }, (pct) => {
        recapBar.style.width = `${pct}%`;
        recapLabel.textContent = `Generating video… ${pct}%`;
      });
      downloadBlob(videoBlob, `photobooth-recap-${roomId}-${Date.now()}.webm`);
      if (staticSlots.length > 0) {
        recapNoteEl.textContent =
          staticSlots.length === selectedIndices.length
            ? 'No countdown recordings were captured. This recap uses your still photos.'
            : `Slot${staticSlots.length > 1 ? 's' : ''} ${staticSlots
                .map((s) => s + 1)
                .join(', ')} had no recording, so still photos were used there.`;
      } else {
        recapNoteEl.textContent = '';
      }
    } catch (err) {
      console.error('Recap video generation failed:', err);
      alert('Could not generate recap video.');
    } finally {
      downloadRecapBtn.disabled = false;
      recapProgressContainer.classList.add('hidden');
    }
  });

  function returnToStage() {
    selectionConfirmed = false;
    selectedIndices = [];
    countdownClips = [];
    reviewArea.classList.add('hidden');
    stageArea.classList.remove('hidden');
    controlsEl.classList.remove('hidden');
    iAmReady = false;
    readyBtn.textContent = 'Ready';
    readyBtn.classList.remove('ready-active');
    readyBtn.disabled = false;
    startBtn.disabled = false;
    sessionActive = false;
    lastCaptureStartAt = null;
    stripCustomizationEl.classList.add('hidden');
    confirmSelectionBtn.disabled = false;
    framesReady = false;
    expectedFrameCount = 0;

    // Clear face landmarks from previous session
    slots.host.lastLandmarks = null;
    slots.guest.lastLandmarks = null;

    // Release cached blob URLs from previous session
    for (const url of thumbUrlCache.values()) URL.revokeObjectURL(url);
    thumbUrlCache.clear();
  }

  retakeBtn.addEventListener('click', async () => {
    dataChannelManager?.sendJson({ type: 'retake' });
    const field = role === 'host' ? 'ready_host' : 'ready_guest';
    await supabase
      .from('rooms')
      .update({ [field]: false, capture_starts_at: null })
      .eq('id', roomId);
    returnToStage();
  });

  // ---- Real-time segmentation ------------------------------------------
  let segBusy = false;
  let segClock = 1;

  // Lower segmentation resolution on low-end devices
  const segCanvas = document.createElement('canvas');
  segCanvas.width = isLowEnd ? 256 : 384;
  segCanvas.height = isLowEnd ? 144 : 216;
  const segCtx = segCanvas.getContext('2d', { willReadFrequently: true });

  // Throttle intervals based on device capability
  const SEG_INTERVAL = isLowEnd ? 55 : 35;   // ms between segmentation frames
  const FACE_INTERVAL = isLowEnd ? 120 : 70;  // ms between face detection frames

  // While the shutter path (recorder stop + JPEG encode) owns the main
  // thread, vision work is deferred instead of fighting it — see the
  // capture loop below. Tracking resumes on the very next frame.
  let shutterBusy = false;

  function smoothMask(slot, extracted) {
    const prev = slot.lastMask?.data;
    const cur = extracted.data;
    const alpha = computeBlendAlpha(prev, cur);
    if (alpha < 1) {
      const blended = new Float32Array(cur.length);
      for (let i = 0; i < blended.length; i++) {
        blended[i] = cur[i] * alpha + prev[i] * (1 - alpha);
      }
      extracted.data = blended;
    }
    return extracted;
  }

  let proximityShown = false;
  function updateProximityWarning(slot) {
    if (slot.key === role) {
      if (slot.isClose !== proximityShown) {
        proximityShown = slot.isClose;
        proximityEl.classList.toggle('hidden', !slot.isClose);
      }
      // Gating the ready button when user is too close
      if (slot.isClose) {
        readyBtn.disabled = true;
        readyBtn.title = 'Please step back from the camera before readying.';
      } else {
        readyBtn.disabled = false;
        readyBtn.title = '';
      }
    }
  }

  function trySegment() {
    if (segBusy || shutterBusy || !segmenter) return;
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
            slot.lastMask = {
              data: smoothed.data,
              width: smoothed.width,
              height: smoothed.height,
              pixels: buildMaskPixels(smoothed.data, smoothed.width, smoothed.height, isLowEnd)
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

  // Separate face detection — independent of segmenter so AR filters work
  // even if background removal is unavailable. Processes one slot per frame
  // to avoid overwhelming the GPU delegate with two rapid detectForVideo calls.
  function tryDetectFaces() {
    if (!faceLandmarker || shutterBusy) return;
    if (currentFilterId === 'none' && remoteFilterId === 'none') return;
    const now = performance.now();
    const candidates = [slots.host, slots.guest].filter(
      (s) => s.video && s.video.readyState >= 2 && s.video.videoWidth > 0 && (now - s.lastFaceAt >= FACE_INTERVAL)
    );
    if (candidates.length === 0) return;
    const slot = candidates.reduce((a, b) => (a.lastFaceAt <= b.lastFaceAt ? a : b));
    try {
      const landmarks = detectFace(faceLandmarker, slot.video, performance.now());
      if (landmarks) {
        slot.lastLandmarks = landmarks;
        slot.lastLandmarksAt = performance.now();
      }
      slot.lastFaceAt = performance.now();
    } catch {
      // Silently ignore face detection failures
    }
  }

  function buildEntries() {
    const entries = [];
    for (const slot of [slots.host, slots.guest]) {
      const video = slot.video;
      if (!video || video.readyState < 2 || video.videoWidth === 0) continue;
      if (!isLandmarksFresh(slot.lastLandmarksAt)) {
        // Face lock lost (profile turn, look-away, occlusion): drop the
        // stale pose so the filter hides instead of freezing mid-face,
        // and restart smoothing so re-acquire snaps instead of swooping
        // across the screen from the old position.
        if (slot.lastLandmarks) {
          slot.lastLandmarks = null;
          resetSmoothing(slot.key);
        }
      }
      entries.push({
        key: slot.key,
        source: video,
        sourceW: video.videoWidth,
        sourceH: video.videoHeight,
        mask: segmenter ? slot.lastMask : null,
        landmarks: slot.lastLandmarks
      });
    }
    return entries;
  }

  // The render loop always runs at display rate on every device: drawing
  // is cheap, and capping it is itself visible choppiness.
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
  function frame(now) {
    trySegment();
    tryDetectFaces();
    voiceTick(now || performance.now());
    try {
      compositor.render(buildEntries(), (entry, sctx, w, h, cover) => {
        const filterId = entry.key === role ? currentFilterId : remoteFilterId;
        drawFilter(sctx, entry.landmarks, filterId, w, h, cover, entry.key);
      });
    } catch (err) {
      // One bad frame (e.g. a transient zero-size canvas) must never kill
      // the loop — the rAF chain below keeps the preview alive.
      console.warn('Compositor frame failed:', err?.message);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

