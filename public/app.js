(() => {
  "use strict";

  // Core DOM references (preserving all required IDs)
  const login = document.getElementById("login");
  const app = document.getElementById("app");
  const sessionStatus = document.getElementById("session-status");
  const errorBox = document.getElementById("error");
  const errorText = document.getElementById("error-text");
  const errorDismiss = document.getElementById("error-dismiss");
  const identity = document.getElementById("identity");
  const logoutBtn = document.getElementById("logout");

  const workspace = document.getElementById("workspace");
  const statusPill = document.getElementById("status-pill");
  const status = document.getElementById("status");
  const participantBadge = document.getElementById("participant-badge");
  const callTimer = document.getElementById("call-timer");

  const videos = document.getElementById("videos");
  const localTile = document.getElementById("local-tile");
  const localVideo = document.getElementById("local");
  const localAvatarHolder = document.getElementById("local-avatar-holder");
  const localFallbackLabel = document.getElementById("local-fallback-label");
  const localMicBadge = document.getElementById("local-mic-badge");
  const localCaptionAvatar = document.getElementById("local-caption-avatar");
  const localCaptionName = document.getElementById("local-caption-name");

  const join = document.getElementById("join");
  const leave = document.getElementById("leave");
  const videoToggle = document.getElementById("video-toggle");
  const audioToggle = document.getElementById("audio-toggle");
  const videoLabel = document.getElementById("video-label");
  const audioLabel = document.getElementById("audio-label");

  const chatPanel = document.getElementById("chat-panel");
  const chatToggle = document.getElementById("chat-toggle");
  const chatClose = document.getElementById("chat-close");
  const chatBackdrop = document.getElementById("chat-backdrop");
  const chatUnread = document.getElementById("chat-unread");
  const chatLog = document.getElementById("chat-log");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const chatSend = document.getElementById("chat-send");

  const enabled = { video: true, audio: true };
  let iceServers = [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun.cloudflare.com:3478"
      ]
    }
  ];

  async function refreshIceServers() {
    try {
      const res = await fetch("/api/ice", { cache: "no-store" });
      if (res.ok) {
        const custom = await res.json();
        if (Array.isArray(custom) && custom.length > 0) {
          iceServers = custom;
        }
      }
    } catch {
      // Fall back to default public STUN servers when /api/ice is not present
    }
  }

  let stream = null;
  let socket = null;
  const participants = new Map();
  let selfId = null;
  let selfUser = null;
  let authenticatedProfile = null;
  let messages = Promise.resolve();
  let generation = 0;
  let chatReady = false;
  let inCall = false;
  let unreadCount = 0;

  // Call duration timer state
  let callStartTime = null;
  let timerInterval = null;

  // Active speaker Web Audio monitoring state
  let audioCtx = null;
  let speakerInterval = null;
  const audioMonitors = new Map();

  /* ========================================================================
     Helpers: Status, Errors, Avatars, and Grid Layout
     ======================================================================== */

  function setStatus(message, state = null) {
    status.textContent = message;
    status.title = message;
    if (state) {
      statusPill.dataset.state = state;
    } else if (/failed|could not|disconnected|expired|interrupted/i.test(message)) {
      statusPill.dataset.state = "error";
    } else if (/preparing|connecting|connected to signaling/i.test(message)) {
      statusPill.dataset.state = "connecting";
    } else if (inCall) {
      statusPill.dataset.state = "live";
    } else {
      statusPill.dataset.state = "idle";
    }
  }

  function showError(message) {
    if (errorText) {
      errorText.textContent = message;
    } else {
      errorBox.textContent = message;
    }
    errorBox.hidden = false;
  }

  function hideError() {
    errorBox.hidden = true;
  }

  if (errorDismiss) {
    errorDismiss.addEventListener("click", hideError);
  }

  function hashGradientClass(seed) {
    const str = String(seed || "P");
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) | 0;
    }
    return `grad-${Math.abs(hash) % 5}`;
  }

  function getInitials(name) {
    const clean = String(name || "Participant").trim();
    if (!clean) return "P";
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  function avatar(user, large = false) {
    const displayName = user?.name || user?.login || "Participant";
    const pictureUrl = user?.picture || user?.avatar_url || "";
    const icon = document.createElement("span");
    icon.className = `avatar ${hashGradientClass(displayName)}${large ? " avatar-lg" : ""}`;
    icon.textContent = getInitials(displayName);

    try {
      const url = new URL(pictureUrl);
      const host = url.hostname.toLowerCase();
      if (
        url.protocol === "https:" &&
        (host === "avatars.githubusercontent.com" || host.endsWith(".googleusercontent.com"))
      ) {
        const image = document.createElement("img");
        image.alt = "";
        image.referrerPolicy = "no-referrer";
        image.addEventListener("error", () => image.remove());
        image.src = url.href;
        icon.prepend(image);
      }
    } catch {
      // Fallback to gradient initials when no valid provider image exists
    }
    return icon;
  }

  function detectProvider(profile) {
    const pic = String(profile?.picture || profile?.avatar_url || "");
    if (pic.includes("githubusercontent.com") || typeof profile?.login === "string") {
      return "GitHub";
    }
    if (pic.includes("googleusercontent.com") || typeof profile?.sub === "string") {
      return "Google";
    }
    return "Signed in";
  }

  function updateGridMetrics() {
    const total = Math.min(8, 1 + participants.size);
    videos.dataset.count = String(total);
    if (participantBadge) {
      participantBadge.textContent = `${total} / 8`;
    }
  }

  function syncToggleButtons() {
    videoToggle.setAttribute("aria-pressed", String(enabled.video));
    audioToggle.setAttribute("aria-pressed", String(enabled.audio));
    if (videoLabel) videoLabel.textContent = enabled.video ? "Camera on" : "Camera off";
    if (audioLabel) audioLabel.textContent = enabled.audio ? "Mic on" : "Mic muted";

    const hasLiveVideo =
      inCall &&
      enabled.video &&
      Boolean(stream && stream.getVideoTracks().some(track => track.readyState === "live" && track.enabled));

    localTile.dataset.video = hasLiveVideo ? "on" : "off";
    localTile.dataset.audio = enabled.audio ? "on" : "off";
    if (localMicBadge) {
      localMicBadge.hidden = enabled.audio;
    }
    if (localFallbackLabel) {
      if (!inCall) {
        localFallbackLabel.textContent = enabled.video ? "Ready to join" : "Camera off";
      } else {
        localFallbackLabel.textContent = "Camera off";
      }
    }
  }

  function updateLocalIdentityUI(profile) {
    authenticatedProfile = profile;
    const displayName = profile.name || profile.login || profile.email || "Participant";
    const picture = profile.picture || profile.avatar_url || "";
    const normalized = { name: displayName, picture };

    identity.replaceChildren();
    const avatarEl = avatar(normalized, false);
    const meta = document.createElement("div");
    meta.className = "identity-meta";

    const nameSpan = document.createElement("span");
    nameSpan.className = "identity-name";
    nameSpan.textContent = displayName;

    const providerSpan = document.createElement("span");
    providerSpan.className = "identity-provider";
    providerSpan.textContent = detectProvider(profile);

    meta.append(nameSpan, providerSpan);
    identity.append(avatarEl, meta);

    if (localAvatarHolder) {
      localAvatarHolder.replaceChildren(avatar(normalized, true));
    }
    if (localCaptionAvatar) {
      localCaptionAvatar.replaceChildren(avatar(normalized, false));
    }
    if (localCaptionName) {
      localCaptionName.textContent = `${displayName} (You)`;
    }
  }

  /* ========================================================================
     Call Timer & Active Speaker Audio Monitoring
     ======================================================================== */

  function startCallTimer() {
    stopCallTimer();
    callStartTime = Date.now();
    if (callTimer) {
      callTimer.textContent = "00:00";
      callTimer.hidden = false;
    }
    timerInterval = setInterval(() => {
      if (!callStartTime || !callTimer) return;
      const elapsed = Math.max(0, Math.floor((Date.now() - callStartTime) / 1000));
      const hrs = Math.floor(elapsed / 3600);
      const mins = String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0");
      const secs = String(elapsed % 60).padStart(2, "0");
      callTimer.textContent = hrs > 0 ? `${hrs}:${mins}:${secs}` : `${mins}:${secs}`;
    }, 1000);
  }

  function stopCallTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    callStartTime = null;
    if (callTimer) {
      callTimer.hidden = true;
      callTimer.textContent = "00:00";
    }
  }

  function ensureSpeakerLoop() {
    if (speakerInterval) return;
    speakerInterval = setInterval(() => {
      for (const [key, monitor] of audioMonitors.entries()) {
        if (key === "local" && !enabled.audio) {
          monitor.tile.classList.remove("is-speaking");
          continue;
        }
        if (key !== "local") {
          const p = participants.get(key);
          if (p && !p.media.audio) {
            monitor.tile.classList.remove("is-speaking");
            continue;
          }
        }
        monitor.analyser.getByteTimeDomainData(monitor.buffer);
        let sumSquares = 0;
        for (let i = 0; i < monitor.buffer.length; i++) {
          const centered = (monitor.buffer[i] - 128) / 128;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / monitor.buffer.length);
        monitor.tile.classList.toggle("is-speaking", rms > 0.032);
      }
    }, 180);
  }

  function monitorStreamAudio(key, mediaStream, tile) {
    unmonitorStreamAudio(key);
    if (!mediaStream || mediaStream.getAudioTracks().length === 0) return;
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    try {
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const source = audioCtx.createMediaStreamSource(mediaStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.fftSize);
      audioMonitors.set(key, { source, analyser, buffer, tile });
      ensureSpeakerLoop();
    } catch {
      // Ignore AudioContext restrictions gracefully
    }
  }

  function unmonitorStreamAudio(key) {
    const existing = audioMonitors.get(key);
    if (!existing) return;
    try {
      existing.source.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    existing.tile.classList.remove("is-speaking");
    audioMonitors.delete(key);
  }

  function stopAllAudioMonitors() {
    for (const key of [...audioMonitors.keys()]) {
      unmonitorStreamAudio(key);
    }
    if (speakerInterval) {
      clearInterval(speakerInterval);
      speakerInterval = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  /* ========================================================================
     Chat Drawer & Message Rendering
     ======================================================================== */

  function isMobileViewport() {
    return window.matchMedia("(max-width: 920px)").matches;
  }

  function isChatCollapsed() {
    return workspace.classList.contains("chat-collapsed");
  }

  function setChatDrawerOpen(open) {
    workspace.classList.toggle("chat-collapsed", !open);
    if (chatToggle) {
      chatToggle.setAttribute("aria-expanded", String(open));
    }
    if (chatBackdrop) {
      chatBackdrop.hidden = !(open && isMobileViewport());
    }
    if (open) {
      unreadCount = 0;
      if (chatUnread) chatUnread.hidden = true;
    }
  }

  if (isMobileViewport()) {
    setChatDrawerOpen(false);
  }

  if (chatToggle) {
    chatToggle.addEventListener("click", () => setChatDrawerOpen(isChatCollapsed()));
  }
  if (chatClose) {
    chatClose.addEventListener("click", () => setChatDrawerOpen(false));
  }
  if (chatBackdrop) {
    chatBackdrop.addEventListener("click", () => setChatDrawerOpen(false));
  }
  window.addEventListener("resize", () => {
    if (chatBackdrop) {
      chatBackdrop.hidden = !(isMobileViewport() && !isChatCollapsed());
    }
  });

  function setChatReady(ready) {
    chatReady = ready;
    chatInput.disabled = !ready;
    chatSend.disabled = !ready;
    chatInput.placeholder = ready ? "Send a message..." : "Join the call to send a message";
  }

  function formatTimestamp() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function addChat(user, text, isSelf = false) {
    const entry = document.createElement("div");
    entry.className = `chat-entry ${isSelf ? "is-self" : "is-peer"}`;

    const bubbleWrap = document.createElement("div");
    bubbleWrap.className = "chat-bubble-wrap";

    const meta = document.createElement("div");
    meta.className = "chat-meta";

    const author = document.createElement("strong");
    author.className = "chat-author";
    author.textContent = isSelf ? "You" : user.name || "Participant";

    const time = document.createElement("span");
    time.className = "chat-time";
    time.textContent = formatTimestamp();

    meta.append(author, time);

    const body = document.createElement("p");
    body.className = "chat-bubble";
    body.textContent = text;

    bubbleWrap.append(meta, body);
    entry.append(avatar(user, false), bubbleWrap);
    chatLog.appendChild(entry);
    chatLog.scrollTop = chatLog.scrollHeight;

    if (!isSelf && isChatCollapsed()) {
      unreadCount += 1;
      if (chatUnread) {
        chatUnread.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
        chatUnread.hidden = false;
      }
    }
  }

  function addSystemChatEvent(message) {
    const note = document.createElement("div");
    note.className = "chat-system";
    note.textContent = message;
    chatLog.appendChild(note);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  /* ========================================================================
     Participant Tiles & WebRTC Mesh Peer Connections
     ======================================================================== */

  function createMutedMicSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "icon-xs");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.innerHTML =
      '<line x1="1" y1="1" x2="23" y2="23"></line>' +
      '<path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"></path>' +
      '<path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"></path>' +
      '<line x1="12" y1="19" x2="12" y2="23"></line>' +
      '<line x1="8" y1="23" x2="16" y2="23"></line>';
    return svg;
  }

  function updateParticipantMediaUI(participant) {
    const hasVideo = participant.hasVideoTrack && participant.media.video;
    participant.tile.dataset.video = hasVideo ? "on" : "off";
    participant.tile.dataset.audio = participant.media.audio ? "on" : "off";
    participant.micBadge.hidden = participant.media.audio;
    participant.fallbackStatus.textContent = participant.media.video ? "Connecting..." : "Camera off";
  }

  function addParticipant(id, user) {
    if (participants.has(id)) return participants.get(id);

    const tile = document.createElement("figure");
    tile.className = "video-tile";
    tile.dataset.video = "off";
    tile.dataset.audio = "on";

    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;

    const fallback = document.createElement("div");
    fallback.className = "avatar-fallback";
    const fallbackStatus = document.createElement("span");
    fallbackStatus.className = "fallback-status";
    fallbackStatus.textContent = "Connecting video...";
    fallback.append(avatar(user, true), fallbackStatus);

    const badges = document.createElement("div");
    badges.className = "tile-badges";

    const micBadge = document.createElement("span");
    micBadge.className = "tile-badge badge-muted";
    micBadge.title = "Microphone muted";
    micBadge.hidden = true;
    micBadge.appendChild(createMutedMicSvg());

    const speakingBadge = document.createElement("span");
    speakingBadge.className = "tile-badge badge-speaking";
    speakingBadge.setAttribute("aria-hidden", "true");
    speakingBadge.innerHTML = '<i class="eq-bar"></i><i class="eq-bar"></i><i class="eq-bar"></i>';

    badges.append(micBadge, speakingBadge);

    const caption = document.createElement("figcaption");
    caption.className = "tile-caption";
    const name = document.createElement("span");
    name.className = "caption-name";
    name.textContent = user.name || "Participant";
    const tag = document.createElement("span");
    tag.className = "caption-tag tag-live";
    tag.textContent = "Peer";
    caption.append(avatar(user, false), name, tag);

    tile.append(video, fallback, badges, caption);
    videos.appendChild(tile);

    const markVideoReady = () => {
      const current = participants.get(id);
      if (current && current.video.srcObject) {
        current.hasVideoTrack = true;
        updateParticipantMediaUI(current);
      }
    };
    video.addEventListener("loadedmetadata", markVideoReady);
    video.addEventListener("loadeddata", markVideoReady);
    video.addEventListener("playing", markVideoReady);

    const participant = {
      id,
      user,
      tile,
      video,
      micBadge,
      fallbackStatus,
      peer: null,
      candidates: [],
      hasVideoTrack: false,
      media: { video: true, audio: true }
    };

    participants.set(id, participant);
    updateGridMetrics();
    setChatReady(true);
    setStatus(`${1 + participants.size} participants in the call.`, "live");
    return participant;
  }

  function removeParticipant(id, announce = false) {
    const participant = participants.get(id);
    if (!participant) return;
    participants.delete(id);
    unmonitorStreamAudio(id);

    const current = participant.peer;
    participant.peer = null;
    if (current) current.close();
    participant.tile.remove();

    updateGridMetrics();
    if (announce && inCall) {
      addSystemChatEvent(`${participant.user?.name || "A participant"} left the call`);
    }
    if (inCall) {
      setStatus(
        participants.size
          ? `${1 + participants.size} participants in the call.`
          : "In call • Waiting for others to join...",
        "live"
      );
    }
  }

  function send(data) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("Signaling disconnected");
    }
    socket.send(JSON.stringify(data));
  }

  function sendSignal(id, data) {
    send({ kind: "signal", target: id, data });
  }

  function broadcastLocalMediaState() {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    for (const id of participants.keys()) {
      try {
        sendSignal(id, { type: "media", video: enabled.video, audio: enabled.audio });
      } catch {
        // Ignore transient send errors while closing
      }
    }
  }

  function cleanup(message) {
    generation++;
    inCall = false;
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
    socket = null;
    stopCallTimer();
    stopAllAudioMonitors();

    for (const id of [...participants.keys()]) {
      removeParticipant(id, false);
    }
    selfId = null;
    selfUser = null;

    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
    stream = null;
    localVideo.srcObject = null;

    join.disabled = false;
    leave.disabled = true;
    videoToggle.disabled = false;
    audioToggle.disabled = false;
    setChatReady(false);
    updateGridMetrics();
    syncToggleButtons();
    setStatus(message);
  }

  function createPeer(participant, answering = false) {
    const current = new RTCPeerConnection({ iceServers });
    const incoming = new MediaStream();
    participant.peer = current;

    if (!answering) {
      for (const kind of ["audio", "video"]) {
        const track = stream.getTracks().find(item => item.kind === kind);
        current.addTransceiver(track || kind, { direction: "sendrecv", streams: [stream] });
      }
    }

    current.onicecandidate = event => {
      if (participant.peer === current && event.candidate && socket && socket.readyState === WebSocket.OPEN) {
        sendSignal(participant.id, { type: "candidate", candidate: event.candidate });
      }
    };

    current.ontrack = event => {
      if (participant.peer === current) {
        incoming.addTrack(event.track);
        participant.video.srcObject = incoming;
        participant.video.play().catch(() => {});
        if (event.track.kind === "audio") {
          monitorStreamAudio(participant.id, incoming, participant.tile);
        }
      }
    };

    current.onconnectionstatechange = () => {
      if (participant.peer !== current) return;
      if (current.connectionState === "connected") {
        setStatus(`${1 + participants.size} participants in the call.`, "live");
      } else if (current.connectionState === "failed") {
        participant.hasVideoTrack = false;
        updateParticipantMediaUI(participant);
        participant.fallbackStatus.textContent = "NAT blocked • TURN relay needed";
        setStatus(`Connection to ${participant.user.name} failed. A TURN server may be required.`, "error");
      } else if (current.connectionState === "disconnected") {
        setStatus("Peer connection interrupted...", "connecting");
      }
    };

    return current;
  }

  async function handleMessage(text, myGeneration) {
    if (myGeneration !== generation) return;
    const message = JSON.parse(text);

    if (message.kind === "self") {
      selfId = message.id;
      selfUser = message.user;
      setChatReady(true);
      setStatus("In call • Waiting for others to join...", "live");
      return;
    }

    if (message.kind === "left") {
      removeParticipant(message.id, true);
      return;
    }

    if (message.kind === "existing" || message.kind === "joined") {
      const isNewJoin = message.kind === "joined";
      const participant = addParticipant(message.id, message.user);
      if (isNewJoin) {
        addSystemChatEvent(`${message.user?.name || "A participant"} joined the call`);
      }

      // Share our current camera/mic state immediately with the peer
      try {
        sendSignal(message.id, { type: "media", video: enabled.video, audio: enabled.audio });
      } catch {
        // Ignore if socket closed mid-handshake
      }

      if (message.kind !== "existing") return;

      const current = createPeer(participant);
      const offer = await current.createOffer();
      if (myGeneration !== generation || participant.peer !== current || !participants.has(message.id)) return;
      await current.setLocalDescription(offer);
      if (myGeneration === generation && participant.peer === current && participants.has(message.id)) {
        sendSignal(message.id, { type: "offer", description: current.localDescription });
      }
      return;
    }

    if (message.kind === "chat") {
      const isSelf = message.from === selfId;
      const user = isSelf
        ? selfUser || {
            name: authenticatedProfile?.name || authenticatedProfile?.login || "You",
            picture: authenticatedProfile?.picture || authenticatedProfile?.avatar_url || ""
          }
        : participants.get(message.from)?.user;
      if (user && typeof message.text === "string" && message.text.length <= 1000) {
        addChat(user, message.text, isSelf);
      }
      return;
    }

    if (message.kind !== "signal") return;
    const participant = participants.get(message.from);
    if (!participant || !message.data) return;
    const data = message.data;

    if (data.type === "media") {
      participant.media.video = Boolean(data.video);
      participant.media.audio = Boolean(data.audio);
      updateParticipantMediaUI(participant);
      return;
    }

    if (data.type === "offer") {
      const current = createPeer(participant, true);
      await current.setRemoteDescription(data.description);
      if (myGeneration !== generation || participant.peer !== current || !participants.has(message.from)) return;

      for (const transceiver of current.getTransceivers()) {
        const kind = transceiver.receiver.track.kind;
        transceiver.direction = "sendrecv";
        transceiver.sender.setStreams(stream);
        const track = stream.getTracks().find(item => item.kind === kind);
        if (track) await transceiver.sender.replaceTrack(track);
      }

      for (const candidate of participant.candidates) {
        await current.addIceCandidate(candidate);
      }
      participant.candidates = [];

      const answer = await current.createAnswer();
      await current.setLocalDescription(answer);
      if (myGeneration === generation && participant.peer === current && participants.has(message.from)) {
        sendSignal(message.from, { type: "answer", description: current.localDescription });
      }
    } else if (data.type === "answer" && participant.peer) {
      const current = participant.peer;
      await current.setRemoteDescription(data.description);
      if (myGeneration !== generation || participant.peer !== current || !participants.has(message.from)) return;
      for (const candidate of participant.candidates) {
        await current.addIceCandidate(candidate);
      }
      participant.candidates = [];
    } else if (data.type === "candidate") {
      if (participant.peer && participant.peer.remoteDescription) {
        await participant.peer.addIceCandidate(data.candidate);
      } else {
        participant.candidates.push(data.candidate);
      }
    }
  }

  /* ========================================================================
     Local Media Acquisition with Graceful Device Fallback
     ======================================================================== */

  async function acquireBestMediaStream() {
    if (!enabled.video && !enabled.audio) {
      return { acquired: new MediaStream(), fallbackNote: null };
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      enabled.video = false;
      enabled.audio = false;
      return { acquired: new MediaStream(), fallbackNote: "Joined in view-only mode (media API unavailable)." };
    }

    try {
      const acquired = await navigator.mediaDevices.getUserMedia({
        video: enabled.video,
        audio: enabled.audio
      });
      return { acquired, fallbackNote: null };
    } catch (primaryError) {
      // Fallback 1: If camera failed/missing, try audio-only
      if (enabled.video && enabled.audio) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          enabled.video = false;
          return { acquired: audioOnly, fallbackNote: "Camera unavailable • Joined with microphone only." };
        } catch {
          // Proceed to receive-only fallback
        }
      }
      // Fallback 2: Join in receive + chat mode so user isn't locked out of room
      enabled.video = false;
      enabled.audio = false;
      console.warn("Media devices unavailable; joining without local tracks:", primaryError);
      return {
        acquired: new MediaStream(),
        fallbackNote: "Camera/mic unavailable • Joined in avatar & chat mode."
      };
    }
  }

  join.addEventListener("click", async () => {
    hideError();
    join.disabled = true;
    leave.disabled = false;
    videoToggle.disabled = true;
    audioToggle.disabled = true;

    const myGeneration = ++generation;
    setStatus("Preparing your camera and microphone...", "connecting");

    try {
      await refreshIceServers();
      const { acquired, fallbackNote } = await acquireBestMediaStream();
      if (myGeneration !== generation) {
        acquired.getTracks().forEach(track => track.stop());
        return;
      }

      stream = acquired;
      localVideo.srcObject = stream;
      localVideo.play().catch(() => {});
      inCall = true;
      videoToggle.disabled = false;
      audioToggle.disabled = false;
      syncToggleButtons();

      if (stream.getAudioTracks().length > 0) {
        monitorStreamAudio("local", stream, localTile);
      }

      socket = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/signal`);
      socket.onopen = () => {
        startCallTimer();
        setStatus(fallbackNote || "Connected to signaling server...", "live");
      };
      socket.onmessage = event => {
        messages = messages
          .then(() => handleMessage(event.data, myGeneration))
          .catch(error => {
            console.error("WebRTC signaling error:", error);
            if (myGeneration === generation) {
              cleanup("Signaling failed. Please join again.");
            }
          });
      };
      socket.onerror = () => setStatus("Could not connect to the signaling server.", "error");
      socket.onclose = () => {
        if (myGeneration === generation) {
          cleanup("Signaling disconnected. The call may be full or your session may have expired.");
        }
      };
    } catch (error) {
      console.error("Could not start call:", error);
      if (myGeneration === generation) {
        cleanup("Could not access the selected devices or start signaling.");
      }
    }
  });

  async function toggleMedia(kind, button) {
    const desired = !enabled[kind];
    const myGeneration = generation;
    let addedTrack = null;
    button.disabled = true;

    try {
      if (stream) {
        let track = stream.getTracks().find(item => item.kind === kind);
        if (desired && !track) {
          const acquired = await navigator.mediaDevices.getUserMedia({ [kind]: true });
          if (myGeneration !== generation || !stream) {
            acquired.getTracks().forEach(item => item.stop());
            return;
          }
          track = acquired.getTracks()[0];
          if (!track) throw new Error(`No ${kind} track was returned`);
          stream.addTrack(track);
          addedTrack = track;

          for (const participant of participants.values()) {
            if (!participant.peer) continue;
            const transceiver = participant.peer
              .getTransceivers()
              .find(item => item.receiver.track.kind === kind);
            if (transceiver) await transceiver.sender.replaceTrack(track);
          }
          if (myGeneration !== generation) return;

          if (kind === "audio") {
            monitorStreamAudio("local", stream, localTile);
          }
        }
        if (track) track.enabled = desired;
      }

      enabled[kind] = desired;
      syncToggleButtons();
      broadcastLocalMediaState();
    } catch (error) {
      if (addedTrack) {
        for (const participant of participants.values()) {
          if (!participant.peer) continue;
          const sender = participant.peer.getSenders().find(item => item.track === addedTrack);
          if (sender) {
            try {
              await sender.replaceTrack(null);
            } catch (rollbackError) {
              console.error("Could not remove failed media track:", rollbackError);
            }
          }
        }
        if (stream) stream.removeTrack(addedTrack);
        addedTrack.stop();
      }
      console.error(`Could not change ${kind}:`, error);
      setStatus(`Could not enable ${kind}. Check device permissions and try again.`, "error");
    } finally {
      if (myGeneration === generation) button.disabled = false;
    }
  }

  videoToggle.addEventListener("click", () => toggleMedia("video", videoToggle));
  audioToggle.addEventListener("click", () => toggleMedia("audio", audioToggle));
  leave.addEventListener("click", () => cleanup("You left the call."));

  /* ========================================================================
     Chat Submission, Logout, & Periodic OAuth Session Check
     ======================================================================== */

  chatForm.addEventListener("submit", event => {
    event.preventDefault();
    const text = chatInput.value.trim();
    if (!text || !chatReady) return;
    try {
      if (new TextEncoder().encode(text).length > 1000) {
        setStatus("Messages must be at most 1000 UTF-8 bytes.", "error");
        return;
      }
      send({ kind: "chat", text });
      chatInput.value = "";
      chatInput.focus();
    } catch (error) {
      console.error("Could not send chat message:", error);
      setStatus("Could not send message. Please rejoin the call.", "error");
    }
  });

  logoutBtn.addEventListener("click", async () => {
    try {
      const response = await fetch("/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout failed");
      cleanup("Ready to join.");
      app.hidden = true;
      login.hidden = false;
      hideError();
      chatLog.replaceChildren();
    } catch (error) {
      console.error("Logout failed:", error);
      showError("Could not log out. Please try again.");
    }
  });

  async function checkSession() {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      sessionStatus.hidden = true;
      if (response.status === 401) {
        if (!app.hidden) cleanup("Session expired. Please sign in again.");
        app.hidden = true;
        login.hidden = false;
        chatLog.replaceChildren();
        return;
      }
      if (!response.ok) throw new Error("Session request failed");
      const user = await response.json();
      updateLocalIdentityUI(user);
      syncToggleButtons();
      updateGridMetrics();
      login.hidden = true;
      app.hidden = false;
    } catch (error) {
      sessionStatus.hidden = true;
      console.error("Session check failed:", error);
      showError("Could not verify your session. Ensure the BSL server is running and refresh.");
    }
  }

  syncToggleButtons();
  updateGridMetrics();
  checkSession();
  setInterval(checkSession, 60000);
  window.addEventListener("beforeunload", () => cleanup("Call ended."));
})();
