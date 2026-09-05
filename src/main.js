import './style.css';
import { getBrowserId } from './browser-id.js';
import { ICONS } from './icons.js';

// Theme toggle (mirrors room.js; the inline head script applies the stored
// theme before first paint, this only handles the button).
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

const messageEl = document.getElementById('message');

// Keep room codes uppercase + URL-safe as the user types
document.getElementById('join-room-id')?.addEventListener('input', (e) => {
  const el = e.target;
  const start = el.selectionStart;
  el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  try { el.setSelectionRange(start, start); } catch { /* noop */ }
});

function showMessage(text, isError = false) {
  messageEl.textContent = text;
  messageEl.classList.toggle('error', isError);
}

function setLoading(btn, disabled) {
  btn.disabled = disabled;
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

document.getElementById('create-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('create-btn');
  const passcode = document.getElementById('create-passcode').value;
  setLoading(btn, true);
  showMessage('Creating room…');
  try {
    const { roomId, hostToken } = await postJson('/api/room/create', { passcode, fp: getBrowserId() });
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

document.getElementById('join-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('join-btn');
  const roomId = document.getElementById('join-room-id').value.trim().toUpperCase();
  const passcode = document.getElementById('join-passcode').value;
  setLoading(btn, true);
  showMessage('Joining room…');
  try {
    const { guestToken } = await postJson('/api/room/join', { roomId, passcode, fp: getBrowserId() });
    sessionStorage.setItem('photobooth:passcode', passcode);
    if (guestToken) sessionStorage.setItem('photobooth:guestToken', guestToken);
    window.location.href = `/room.html?room=${encodeURIComponent(roomId)}&role=guest`;
  } catch (err) {
    showMessage(err.message, true);
    setLoading(btn, false);
  }
});
