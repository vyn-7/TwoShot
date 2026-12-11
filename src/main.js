import './style.css';
import { getBrowserId } from './browser-id.js';
import { ICONS } from './icons.js';

// ---- Theme ---------------------------------------------------------------
// The inline head script applies the stored theme before first paint; this
// only owns the toggle button.
const themeToggle = document.getElementById('theme-toggle');
function renderThemeToggle() {
  if (!themeToggle) return;
  const light = document.documentElement.dataset.theme === 'light';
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

// ---- Entry tabs ----------------------------------------------------------
const hostTab = document.getElementById('tab-host');
const joinTab = document.getElementById('tab-join');
const hostPanel = document.getElementById('host-panel');
const joinPanel = document.getElementById('join-panel');
const messageEl = document.getElementById('message');

function selectTab(name, { focus = false } = {}) {
  const isHost = name !== 'join';
  hostTab?.setAttribute('aria-selected', String(isHost));
  joinTab?.setAttribute('aria-selected', String(!isHost));
  hostTab?.classList.toggle('is-active', isHost);
  joinTab?.classList.toggle('is-active', !isHost);
  hostPanel?.classList.toggle('hidden', !isHost);
  joinPanel?.classList.toggle('hidden', isHost);
  if (focus) {
    document.getElementById(isHost ? 'create-passcode' : 'join-room-id')?.focus();
  }
}

hostTab?.addEventListener('click', () => selectTab('host'));
joinTab?.addEventListener('click', () => selectTab('join'));

for (const tab of [hostTab, joinTab]) {
  tab?.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = tab === hostTab ? joinTab : hostTab;
    next?.focus();
    selectTab(next === hostTab ? 'host' : 'join');
  });
}

// Hero CTAs open the matching tab and move focus to its first field.
for (const trigger of document.querySelectorAll('[data-open-tab]')) {
  trigger.addEventListener('click', () => {
    const name = trigger.getAttribute('data-open-tab');
    selectTab(name, { focus: false });
    // Let the anchor scroll land first, then focus without a second jump.
    setTimeout(() => selectTab(name, { focus: true }), 380);
  });
}

// Solo booth: preselect solo mode so the welcome dialog opens on solo.
document.getElementById('solo-link')?.addEventListener('click', () => {
  try { sessionStorage.setItem('photobooth:mode', 'solo'); } catch { /* private mode */ }
});

// A room URL shared as /?room=K7M2XQ opens the join tab with the code filled.
const params = new URLSearchParams(window.location.search);
const sharedRoom = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (sharedRoom) {
  const roomInput = document.getElementById('join-room-id');
  if (roomInput) roomInput.value = sharedRoom.slice(0, 12);
  selectTab('join');
}

// Keep room codes uppercase + URL-safe as the user types.
document.getElementById('join-room-id')?.addEventListener('input', (e) => {
  const el = e.target;
  const start = el.selectionStart;
  el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  try { el.setSelectionRange(start, start); } catch { /* noop */ }
});

function showMessage(text, isError = false) {
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.classList.toggle('error', isError);
}

function setLoading(btn, disabled) {
  if (!btn) return;
  btn.disabled = disabled;
  if (disabled) btn.setAttribute('aria-busy', 'true');
  else btn.removeAttribute('aria-busy');
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ---- Passcode suggestion -------------------------------------------------
// Memorable, easy to say out loud, hard to confuse with another word. The
// room passcode is a shared secret, not a password manager entry.
const ADJECTIVES = ['river', 'stone', 'cedar', 'harbor', 'quartz', 'willow', 'cobalt', 'basalt', 'lagoon', 'marble'];
const NOUNS = ['otter', 'camera', 'peach', 'window', 'comet', 'meadow', 'signal', 'marble', 'finch', 'harbor', 'pocket', 'lantern'];

document.getElementById('suggest-passcode')?.addEventListener('click', () => {
  const input = document.getElementById('create-passcode');
  if (!input) return;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const n = String(10 + Math.floor(Math.random() * 89));
  input.value = `${pick(ADJECTIVES)}-${pick(NOUNS)}-${n}`;
  input.type = 'text';
  input.focus();
  input.select();
  showMessage('Passcode set. Share it with your guest.');
});

// ---- Create a room -------------------------------------------------------
document.getElementById('create-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('create-btn');
  const passcode = document.getElementById('create-passcode').value;
  setLoading(btn, true);
  showMessage('Creating room…');
  try {
    const { roomId, hostToken } = await postJson('/api/room/create', {
      passcode,
      fp: getBrowserId()
    });
    sessionStorage.setItem('photobooth:passcode', passcode);
    // Proof of hosthood for /api/room/start-capture. Session-scoped by
    // design: a new tab means a new session, and the token never appears
    // in the URL.
    if (hostToken) sessionStorage.setItem('photobooth:hostToken', hostToken);
    window.location.href = `/room.html?room=${encodeURIComponent(roomId)}&role=host`;
  } catch (err) {
    showMessage(err.message, true);
    setLoading(btn, false);
  }
});

// ---- Join a room ---------------------------------------------------------
document.getElementById('join-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('join-btn');
  const roomId = document.getElementById('join-room-id').value.trim().toUpperCase();
  const passcode = document.getElementById('join-passcode').value;
  setLoading(btn, true);
  showMessage('Joining room…');
  try {
    const { guestToken } = await postJson('/api/room/join', {
      roomId,
      passcode,
      fp: getBrowserId()
    });
    sessionStorage.setItem('photobooth:passcode', passcode);
    if (guestToken) sessionStorage.setItem('photobooth:guestToken', guestToken);
    window.location.href = `/room.html?room=${encodeURIComponent(roomId)}&role=guest`;
  } catch (err) {
    showMessage(err.message, true);
    setLoading(btn, false);
  }
});
