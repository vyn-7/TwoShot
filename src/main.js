import './style.css';

const messageEl = document.getElementById('message');

// Segmented Create / Join tabs (progressive enhancement — forms work without JS tabs)
const tabCreate = document.getElementById('tab-create');
const tabJoin = document.getElementById('tab-join');
const paneCreate = document.getElementById('pane-create');
const paneJoin = document.getElementById('pane-join');

function selectTab(which) {
  const showCreate = which !== 'join';
  tabCreate?.classList.toggle('tab-active', showCreate);
  tabJoin?.classList.toggle('tab-active', !showCreate);
  tabCreate?.setAttribute('aria-selected', String(showCreate));
  tabJoin?.setAttribute('aria-selected', String(!showCreate));
  if (paneCreate) paneCreate.hidden = !showCreate;
  if (paneJoin) paneJoin.hidden = showCreate;
}

tabCreate?.addEventListener('click', () => selectTab('create'));
tabJoin?.addEventListener('click', () => selectTab('join'));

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
    const { roomId } = await postJson('/api/room/create', { passcode });
    sessionStorage.setItem('photobooth:passcode', passcode);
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
    await postJson('/api/room/join', { roomId, passcode });
    sessionStorage.setItem('photobooth:passcode', passcode);
    window.location.href = `/room.html?room=${encodeURIComponent(roomId)}&role=guest`;
  } catch (err) {
    showMessage(err.message, true);
    setLoading(btn, false);
  }
});
