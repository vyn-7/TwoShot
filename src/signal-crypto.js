// Signaling privacy.
//
// Supabase Broadcast is a public transport: anyone holding the anon key can
// subscribe to a room topic, and the rooms row is readable by anon. The room
// passcode is the one secret both participants already share, so we derive an
// AES-GCM key from it and seal every SDP/ICE payload. A subscriber without the
// passcode sees ciphertext only, and a forged plaintext payload is rejected.
//
// This is deliberately dependency-free WebCrypto. PBKDF2 cost is paid once per
// room page; the salt binds the key to the room id.

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const PBKDF2_ITERATIONS = 120_000;
const ENVELOPE_VERSION = 1;

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function deriveSignalKey(passcode, roomId) {
  // Open rooms (no passcode) seal signaling under a room-bound key derived
  // from the room code itself. The code is the capability there; the seal
  // still stops casual Broadcast peeking and forged plaintext.
  const effectivePasscode =
    typeof passcode === 'string' && passcode.length >= 4
      ? passcode
      : `open-room:${roomId}`;
  if (!globalThis.crypto?.subtle) {
    throw new Error('This browser cannot secure room signaling.');
  }
  const material = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(effectivePasscode),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: encoder.encode(`two-shot:v${ENVELOPE_VERSION}:${roomId}`),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function sealJson(key, value) {
  if (!key) throw new Error('Missing signaling key.');
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(JSON.stringify(value))
  );
  return JSON.stringify({
    v: ENVELOPE_VERSION,
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(ciphertext))
  });
}

export async function openJson(key, envelope) {
  if (!key) throw new Error('Missing signaling key.');
  const parsed = typeof envelope === 'string' ? JSON.parse(envelope) : envelope;
  if (!parsed || parsed.v !== ENVELOPE_VERSION || typeof parsed.iv !== 'string' || typeof parsed.data !== 'string') {
    throw new Error('Unsupported signaling envelope.');
  }
  const plaintext = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(parsed.iv) },
    key,
    fromBase64(parsed.data)
  );
  return JSON.parse(decoder.decode(plaintext));
}
