import { createDataChannelManager } from './datachannel.js';
import { openJson, sealJson } from './signal-crypto.js';

export const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    }
  ]
};

export async function getLocalStream(opts = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser does not support camera access.');
  }
  // Cap the source at 720p: the pipeline renders cutouts ~612px tall and
  // composites onto a fixed 1280x720 canvas, so pixels beyond 720p only
  // feed the WebRTC encoder and the vision models — pure load, no visible
  // gain. An unconstrained request lets 1080p laptop cameras saturate a
  // weak machine the moment the call goes live.
  const wanted = {
    video: { width: { ideal: 1280 }, height: { ideal: 720 } },
    // Solo booth has nobody to talk to: never request the microphone.
    audio: opts.audio !== false
  };
  try {
    return await navigator.mediaDevices.getUserMedia(wanted);
  } catch (err) {
    // A denied or missing microphone must not take the camera down with
    // it — retry video-only and let the UI report the mic as unavailable.
    // Callers detect that via stream.getAudioTracks().length === 0.
    if (
      err?.name === 'NotAllowedError' ||
      err?.name === 'NotFoundError' ||
      err?.name === 'OverconstrainedError'
    ) {
      try {
        return await navigator.mediaDevices.getUserMedia({ video: true });
      } catch {
        throw err; // The camera itself failed: surface the original error.
      }
    }
    throw err;
  }
}

export function hasLiveMic(stream) {
  return stream.getAudioTracks().some((t) => t.readyState === 'live');
}

// ICE candidates can arrive before setRemoteDescription() finishes; applying
// them early throws. Queue them until the remote description is set.
export function createCandidateQueue() {
  const MAX_PENDING = 64;
  let pending = [];
  let ready = false;
  let pc = null;

  return {
    attach(peerConnection) {
      pc = peerConnection;
    },
    markRemoteDescriptionSet() {
      ready = true;
      const queued = pending;
      pending = [];
      for (const candidate of queued) {
        this.add(candidate);
      }
    },
    add(candidate) {
      if (!ready || !pc) {
        // ICE trickle is bounded work. A peer holding the passcode could
        // otherwise keep the queue growing while no remote description is
        // ever applied.
        if (pending.length >= MAX_PENDING) pending.shift();
        pending.push(candidate);
        return false;
      }
      pc.addIceCandidate(candidate).catch((err) => {
        console.warn('Failed to apply ICE candidate:', err.message);
      });
      return true;
    },
    get size() {
      return pending.length;
    }
  };
}

// 'new' / 'checking' / 'connecting' states are intentionally silent in
// the state machine, so a handshake that never completes would hang
// forever with no feedback. arm() starts a watchdog when the SDP
// handshake begins; if ICE never reaches 'connected' in time it escalates
// to onFailed, which surfaces the existing retry/error UI.
// After ICE reaches 'failed', getStats() tells us whether a TURN relay
// candidate was ever used. If none was, the relay path is the likely
// culprit (TURN unreachable/exhausted); otherwise it's a generic failure.
// Detail passed to onFailed: { hasRelay: true | false | null }, where
// null means stats could not be read.
export async function probeRelayUsage(pc) {
  try {
    const stats = await pc.getStats();
    let hasRelay = false;
    stats.forEach((report) => {
      if (report.type === 'candidate-pair' && report.state === 'succeeded') {
        if (report.localCandidateType === 'relay' || report.remoteCandidateType === 'relay') {
          hasRelay = true;
        }
      }
    });
    return hasRelay;
  } catch {
    return null;
  }
}

export function createConnectionMonitor(handlers, graceMs = 5000, connectTimeoutMs = 25000) {
  let timer = null;
  let connectTimer = null;
  let pc = null;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function clearConnectTimer() {
    if (connectTimer !== null) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
  }

  return {
    setPeerConnection(peerConnection) {
      pc = peerConnection;
    },
    handle(state) {
      switch (state) {
        case 'connected':
          clearTimer();
          clearConnectTimer();
          handlers.onConnected?.();
          break;
        case 'disconnected':
          // Often recovers on its own; only escalate after the grace period.
          if (timer === null) {
            timer = setTimeout(() => {
              timer = null;
              handlers.onLost?.();
            }, graceMs);
          }
          break;
        case 'failed': {
          clearTimer();
          clearConnectTimer();
          if (pc) {
            probeRelayUsage(pc).then((hasRelay) => {
              handlers.onFailed?.({ hasRelay });
            });
          } else {
            handlers.onFailed?.({ hasRelay: null });
          }
          break;
        }
        case 'closed':
          clearTimer();
          clearConnectTimer();
          break;
      }
    },
    arm() {
      if (connectTimer === null) {
        connectTimer = setTimeout(() => {
          connectTimer = null;
          handlers.onTimeout?.();
        }, connectTimeoutMs);
      }
    },
    dispose() {
      clearTimer();
      clearConnectTimer();
      pc = null;
    }
  };
}

function setupPeerConnection(pc, localStream, callbacks) {
  const queue = createCandidateQueue();
  queue.attach(pc);

  for (const track of localStream.getTracks()) {
    pc.addTrack(track, localStream);
  }

  // Keep motion smooth over sharpness when the CPU runs out: without this
  // the browser's default balancer may preserve resolution while the frame
  // rate collapses — exactly the guest-join cliff on weak laptops, where a
  // stuttering upstream also starves the peer's face tracking. No-op on
  // machines with headroom.
  try {
    for (const sender of pc.getSenders?.() ?? []) {
      if (sender.track?.kind === 'video') {
        const params = sender.getParameters?.() ?? {};
        params.degradationPreference = 'maintain-framerate';
        sender.setParameters?.(params)?.catch?.(() => {});
      }
    }
  } catch {
    // Older implementations: leave encoder defaults alone.
  }

  pc.ontrack = (event) => {
    callbacks.onRemoteStream?.(event.streams[0]);
  };

  const monitor = createConnectionMonitor({
    onConnected: () => callbacks.onStateChange?.('connected'),
    onLost: () => {
      callbacks.onStateChange?.('reconnecting');
      pc.restartIce?.();
    },
    onFailed: (detail) => callbacks.onStateChange?.('failed', detail),
    onTimeout: () => callbacks.onStateChange?.('failed', { hasRelay: null })
  });
  monitor.setPeerConnection(pc);
  pc.onconnectionstatechange = () => monitor.handle(pc.connectionState);

  return { queue, monitor };
}

// Broadcast delivery requires the receiver to be subscribed at send time,
// so every connect waits for its own SUBSCRIBED status before any traffic
// flows through the channel.
function subscribeIceChannel(supabase, roomId) {
  const channelName = `photobooth:ice:${roomId}`;
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Realtime channel join timed out.'));
      }
    }, 10000);

    const channel = supabase.channel(channelName);
    channel.subscribe((status) => {
      if (settled) return;
      if (status === 'SUBSCRIBED') {
        settled = true;
        clearTimeout(timeout);
        resolve(channel);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`Realtime channel failed (${status}).`));
      }
    });
  });
}

// Room-row updates carry the durable pieces (guest presence, offer/answer
// SDPs). ICE candidates are ephemeral and go over the broadcast channel.
function subscribeRoomRow(supabase, roomId, onUpdate) {
  const channel = supabase
    .channel(`photobooth:row:${roomId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
      (payload) => onUpdate(payload.new)
    )
    .subscribe();
  return () => supabase.removeChannel(channel);
}

async function fetchRoomRow(supabase, roomId, columns) {
  const { data, error } = await supabase
    .from('rooms')
    .select(columns)
    .eq('id', roomId)
    .maybeSingle();
  if (error && error.code !== 'PGRST116') throw error;
  return data ?? null;
}

export async function hostConnect(supabase, roomId, localStream, callbacks, options = {}) {
  const signalKey = options.signalKey;
  if (!signalKey) throw new Error('Private signaling key missing.');
  const pc = new RTCPeerConnection(ICE_CONFIG);
  const { queue, monitor } = setupPeerConnection(pc, localStream, callbacks);
  const unsubs = [];
  let offered = false;
  let answerApplied = false;
  let disposed = false;

  const rawDc = pc.createDataChannel('photobooth-dc', { ordered: true });
  const dcManager = createDataChannelManager(rawDc, {
    onMessage: callbacks.onDataMessage,
    onFrame: callbacks.onDataFrame,
    onReady: callbacks.onDataReady
  });
  callbacks.onDataChannel?.(dcManager);

  try {
    const channel = await subscribeIceChannel(supabase, roomId);

    channel.on('broadcast', { event: 'answer' }, ({ payload }) => {
      openJson(signalKey, payload).then(applyAnswer).catch(() => {
        // A payload we cannot decrypt belongs to someone without the
        // passcode. Drop it silently; never fall back to plaintext.
      });
    });
    channel.on('broadcast', { event: 'ice-guest' }, ({ payload }) => {
      openJson(signalKey, payload)
        .then((candidate) => queue.add(candidate))
        .catch(() => {});
    });

    pc.onicecandidate = (event) => {
      if (!disposed && event.candidate && channel) {
        sealJson(signalKey, event.candidate.toJSON())
          .then((payload) =>
            channel.send({ type: 'broadcast', event: 'ice-host', payload })
          )
          .catch((err) => {
            console.warn('Host ICE broadcast send failed:', err?.message);
          });
      }
    };

    async function startOffer() {
      if (offered || disposed) return;
      offered = true;
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        monitor.arm();
        const sealed = await sealJson(signalKey, { type: offer.type, sdp: offer.sdp });
        // Persist first so a guest that just joined can select it, then
        // broadcast for the already-subscribed peer.
        await supabase.from('rooms').update({ offer_sdp: sealed }).eq('id', roomId);
        await channel.send({ type: 'broadcast', event: 'offer', payload: sealed });
      } catch (err) {
        callbacks.onError?.(err);
      }
    }

    async function applyAnswer(answerInit) {
      if (answerApplied || disposed || !answerInit?.sdp) return;
      answerApplied = true;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answerInit));
        queue.markRemoteDescriptionSet();
      } catch (err) {
        callbacks.onError?.(err);
      }
    }

    unsubs.push(subscribeRoomRow(supabase, roomId, (room) => {
      // Independent checks — background changes also fire UPDATE events
      // that must not block answer delivery.
      if (room.guest_joined) startOffer();
      if (room.answer_sdp && !answerApplied) {
        openJson(signalKey, room.answer_sdp).then(applyAnswer).catch(() => {});
      }
    }));

    // The guest may have joined before this page opened — check immediately.
    const room = await fetchRoomRow(supabase, roomId, 'guest_joined, answer_sdp');
    if (room?.guest_joined) startOffer();

    return function dispose() {
      disposed = true;
      dcManager.dispose();
      unsubs.forEach((fn) => fn());
      supabase.removeChannel(channel);
      monitor.dispose();
      pc.close();
    };
  } catch (err) {
    dcManager.dispose();
    monitor.dispose();
    pc.close();
    throw err;
  }
}

export async function guestConnect(supabase, roomId, localStream, callbacks, options = {}) {
  const signalKey = options.signalKey;
  if (!signalKey) throw new Error('Private signaling key missing.');
  const pc = new RTCPeerConnection(ICE_CONFIG);
  const { queue, monitor } = setupPeerConnection(pc, localStream, callbacks);
  let answered = false;
  let disposed = false;
  let dcManager = null;

  pc.ondatachannel = (event) => {
    dcManager = createDataChannelManager(event.channel, {
      onMessage: callbacks.onDataMessage,
      onFrame: callbacks.onDataFrame,
      onReady: callbacks.onDataReady
    });
    callbacks.onDataChannel?.(dcManager);
  };

  try {
    // The host only starts broadcasting after it sees guest_joined=true,
    // which the landing page set before this page loaded — so being fully
    // subscribed here guarantees nothing is missed.
    const channel = await subscribeIceChannel(supabase, roomId);

    channel.on('broadcast', { event: 'offer' }, ({ payload }) => {
      openJson(signalKey, payload).then(acceptOffer).catch(() => {
        // Plaintext or foreign-key payloads never reach setRemoteDescription.
      });
    });
    channel.on('broadcast', { event: 'ice-host' }, ({ payload }) => {
      openJson(signalKey, payload)
        .then((candidate) => queue.add(candidate))
        .catch(() => {});
    });

    pc.onicecandidate = (event) => {
      if (!disposed && event.candidate) {
        sealJson(signalKey, event.candidate.toJSON())
          .then((payload) =>
            channel.send({ type: 'broadcast', event: 'ice-guest', payload })
          )
          .catch((err) => {
            console.warn('Guest ICE broadcast send failed:', err?.message);
          });
      }
    };

    async function acceptOffer(offerInit) {
      if (answered || disposed || !offerInit?.sdp) return;
      answered = true;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offerInit));
        queue.markRemoteDescriptionSet();

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        monitor.arm();
        const sealed = await sealJson(signalKey, { type: answer.type, sdp: answer.sdp });
        await supabase.from('rooms').update({ answer_sdp: sealed }).eq('id', roomId);
        await channel.send({ type: 'broadcast', event: 'answer', payload: sealed });
      } catch (err) {
        answered = false;
        callbacks.onError?.(err);
      }
    }

    const unsubRow = subscribeRoomRow(supabase, roomId, (room) => {
      if (room.offer_sdp && !answered) {
        openJson(signalKey, room.offer_sdp).then(acceptOffer).catch(() => {});
      }
    });

    // In case the offer was written before this subscription went live.
    const room = await fetchRoomRow(supabase, roomId, 'offer_sdp');
    if (room?.offer_sdp) {
      openJson(signalKey, room.offer_sdp).then(acceptOffer).catch(() => {});
    }

    return function dispose() {
      disposed = true;
      dcManager?.dispose();
      unsubRow();
      supabase.removeChannel(channel);
      monitor.dispose();
      pc.close();
    };
  } catch (err) {
    dcManager?.dispose();
    monitor.dispose();
    pc.close();
    throw err;
  }
}

