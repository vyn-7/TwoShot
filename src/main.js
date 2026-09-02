import './style.css';

const messageEl = document.getElementById('message');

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
