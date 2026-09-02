import { createDataChannelManager } from './datachannel.js';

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

export async function getLocalStream() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser does not support camera access.');
  }
  return navigator.mediaDevices.getUserMedia({ video: true, audio: true });
}

// ICE candidates can arrive before setRemoteDescription() finishes; applying
// them early throws. Queue them until the remote description is set.
export function createCandidateQueue() {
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

export function createConnectionMonitor(handlers, graceMs = 5000) {
  let timer = null;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return {
    handle(state) {
      switch (state) {
        case 'connected':
          clearTimer();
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
        case 'failed':
          clearTimer();
          handlers.onFailed?.();
          break;
        case 'closed':
          clearTimer();
          break;
      }
    },
    dispose() {
      clearTimer();
    }
  };
}

function setupPeerConnection(pc, localStream, callbacks) {
  const queue = createCandidateQueue();
  queue.attach(pc);

  for (const track of localStream.getTracks()) {
    pc.addTrack(track, localStream);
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
    onFailed: () => callbacks.onStateChange?.('failed')
  });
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

export async function hostConnect(supabase, roomId, localStream, callbacks) {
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
      applyAnswer(payload);
    });
    channel.on('broadcast', { event: 'ice-guest' }, ({ payload }) => {
      queue.add(payload);
    });

    pc.onicecandidate = (event) => {
      if (!disposed && event.candidate && channel) {
        channel.send({
          type: 'broadcast',
          event: 'ice-host',
          payload: event.candidate.toJSON()
        }).catch(() => {});
      }
    };

    async function startOffer() {
      if (offered || disposed) return;
      offered = true;
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const sdpJson = JSON.stringify({ type: offer.type, sdp: offer.sdp });
        // Persist first so a guest that just joined can select it, then
        // broadcast for the already-subscribed peer.
        await supabase.from('rooms').update({ offer_sdp: sdpJson }).eq('id', roomId);
        await channel.send({ type: 'broadcast', event: 'offer', payload: { type: offer.type, sdp: offer.sdp } });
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
        try { applyAnswer(JSON.parse(room.answer_sdp)); } catch { /* ignore bad sdp */ }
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

export async function guestConnect(supabase, roomId, localStream, callbacks) {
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
      acceptOffer(payload);
    });
    channel.on('broadcast', { event: 'ice-host' }, ({ payload }) => {
      queue.add(payload);
    });

    pc.onicecandidate = (event) => {
      if (!disposed && event.candidate) {
        channel.send({
          type: 'broadcast',
          event: 'ice-guest',
          payload: event.candidate.toJSON()
        }).catch(() => {});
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
        const sdpJson = JSON.stringify({ type: answer.type, sdp: answer.sdp });
        await supabase.from('rooms').update({ answer_sdp: sdpJson }).eq('id', roomId);
        await channel.send({ type: 'broadcast', event: 'answer', payload: { type: answer.type, sdp: answer.sdp } });
      } catch (err) {
        answered = false;
        callbacks.onError?.(err);
      }
    }

    const unsubRow = subscribeRoomRow(supabase, roomId, (room) => {
      if (room.offer_sdp && !answered) {
        try { acceptOffer(JSON.parse(room.offer_sdp)); } catch { /* ignore bad sdp */ }
      }
    });

    // In case the offer was written before this subscription went live.
    const room = await fetchRoomRow(supabase, roomId, 'offer_sdp');
    if (room?.offer_sdp) {
      try { acceptOffer(JSON.parse(room.offer_sdp)); } catch { /* ignore bad sdp */ }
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

