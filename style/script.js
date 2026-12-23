(function () {
  "use strict";

  const EMOJIS = [
    "😀", "😃", "😄", "😁", "😅", "😂", "🤣", "😊",
    "😇", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤩",
    "🥳", "🤔", "😴", "😢", "😭", "😮", "😡", "🤯",
    "👍", "👎", "👏", "🙌", "🙏", "💪", "🔥", "✨",
    "❤️", "💙", "💚", "💜", "🎉", "💯", "👋", "🤝",
  ];

  const TICK_SVGS = {
    sent:
      '<svg viewBox="0 0 16 15" width="15" height="14" fill="currentColor" aria-hidden="true"><path d="M10.91 3.316l-.478-.372a.365.365 0 0 0-.51.063L4.566 9.879a.32.32 0 0 1-.484.033L1.891 7.769a.366.366 0 0 0-.515.006l-.423.433a.364.364 0 0 0 .006.514l3.258 3.185c.143.14.361.125.484-.033l6.272-8.048a.365.365 0 0 0-.063-.51z"/></svg>',
    double:
      '<svg viewBox="0 0 16 15" width="16" height="14" fill="currentColor" aria-hidden="true"><path d="M15.01 3.316l-.478-.372a.365.365 0 0 0-.51.063L8.666 9.879a.32.32 0 0 1-.484.033l-.358-.325a.319.319 0 0 0-.484.032l-.378.483a.418.418 0 0 0 .036.541l1.32 1.266c.143.14.361.125.484-.033l6.272-8.048a.366.366 0 0 0-.064-.512zm-4.1 0l-.478-.372a.365.365 0 0 0-.51.063L4.566 9.879a.32.32 0 0 1-.484.033L1.891 7.769a.366.366 0 0 0-.515.006l-.423.433a.364.364 0 0 0 .006.514l3.258 3.185c.143.14.361.125.484-.033l6.272-8.048a.365.365 0 0 0-.063-.51z"/></svg>',
  };

  // DOM refs
  const joinScreen = document.getElementById("join-screen");
  const joinForm = document.getElementById("join-form");
  const usernameInput = document.getElementById("username-input");
  const joinError = document.getElementById("join-error");

  const chatScreen = document.getElementById("chat-screen");
  const peerAvatar = document.getElementById("peer-avatar");
  const peerInitials = document.getElementById("peer-initials");
  const peerDot = document.getElementById("peer-dot");
  const peerName = document.getElementById("peer-name");
  const peerStatus = document.getElementById("peer-status");
  const selfBadge = document.getElementById("self-badge");
  const connectionBanner = document.getElementById("connection-banner");

  const chatBody = document.getElementById("chat-body");
  const messagesList = document.getElementById("messages-list");
  const typingIndicator = document.getElementById("typing-indicator");
  const scrollBottomBtn = document.getElementById("scroll-bottom-btn");
  const unreadBadge = document.getElementById("unread-badge");

  const emojiBtn = document.getElementById("emoji-btn");
  const emojiPicker = document.getElementById("emoji-picker");
  const emojiGrid = document.getElementById("emoji-grid");
  const messageInput = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");

  const clearChatBtn = document.getElementById("clear-chat-btn");
  const clearModal = document.getElementById("clear-modal");
  const cancelClearBtn = document.getElementById("cancel-clear-btn");
  const confirmClearBtn = document.getElementById("confirm-clear-btn");
  const leaveBtn = document.getElementById("leave-btn");
  const toastEl = document.getElementById("toast");

  // Client state
  let socket = null;
  let currentUser = null;
  let lastPresence = { participants: [], offline_peer: null };
  let isPeerTyping = false;
  let isSelfTyping = false;
  let typingTimeout = null;
  let lastSenderKey = null;
  let lastDateKey = null;
  let unreadCount = 0;
  let titleUnread = 0;
  let toastTimeout = null;
  let audioCtx = null;

  const baseTitle = document.title;

  function init() {
    const savedName = sessionStorage.getItem("mini_chatroom_name");
    if (savedName) {
      usernameInput.value = savedName;
    }

    buildEmojiPicker();
    bindEvents();
    connectSocket();
    usernameInput.focus();
  }

  function connectSocket() {
    if (socket) {
      socket.disconnect();
    }

    socket = io({
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: Infinity,
    });

    socket.on("connect", () => {
      connectionBanner.classList.add("hidden");
      if (currentUser) {
        socket.emit("join", { name: currentUser.name });
      }
    });

    socket.on("disconnect", () => {
      if (currentUser) {
        connectionBanner.textContent = "Disconnected. Reconnecting…";
        connectionBanner.classList.remove("hidden");
      }
    });

    socket.on("connect_error", () => {
      if (currentUser) {
        connectionBanner.textContent = "Connection issue. Retrying…";
        connectionBanner.classList.remove("hidden");
      }
    });

    socket.on("join_error", (payload) => {
      joinError.textContent = payload?.message || "Could not join chat.";
      if (currentUser) {
        showJoinScreen();
      }
    });

    socket.on("room_full", (payload) => {
      joinError.textContent =
        payload?.message || "This chat room is full (2 people max).";
      if (currentUser) {
        showJoinScreen();
      }
    });

    socket.on("joined", (payload) => {
      currentUser = payload.self;
      sessionStorage.setItem("mini_chatroom_name", currentUser.name);
      joinError.textContent = "";
      selfBadge.textContent = `You: ${currentUser.name}`;

      joinScreen.classList.add("hidden");
      chatScreen.classList.remove("hidden");

      renderHistory(payload.messages || []);
      updatePresence(payload.presence || { participants: [], offline_peer: null });
      scrollToBottom(false);
      messageInput.focus();
      maybeMarkRead();
    });

    socket.on("presence_update", (payload) => {
      updatePresence(payload);
    });

    socket.on("new_message", (msg) => {
      const wasNearBottom = isNearBottom();
      appendMessage(msg);

      const isMine =
        msg.type === "chat" &&
        currentUser &&
        msg.sender_name.toLowerCase() === currentUser.name.toLowerCase();

      if (msg.type === "chat" && !isMine) {
        playReceiveTone();
        if (document.visibilityState !== "visible") {
          titleUnread += 1;
          document.title = `(${titleUnread}) ${baseTitle}`;
        }
      }

      if (wasNearBottom || isMine) {
        scrollToBottom(true);
        if (msg.type === "chat" && !isMine) {
          maybeMarkRead();
        }
      } else if (msg.type === "chat") {
        unreadCount += 1;
        updateScrollButton();
      }
    });

    socket.on("message_status", (payload) => {
      const ids = payload?.ids || [];
      const status = payload?.status;
      if (!status) return;
      ids.forEach((id) => updateMessageTick(id, status));
    });

    socket.on("user_typing", (payload) => {
      if (!currentUser) return;
      if (payload?.name?.toLowerCase() === currentUser.name.toLowerCase()) return;

      isPeerTyping = Boolean(payload?.is_typing);
      typingIndicator.classList.toggle("hidden", !isPeerTyping);
      renderPresenceHeader();
      if (isPeerTyping && isNearBottom()) {
        scrollToBottom(true);
      }
    });

    socket.on("chat_cleared", (payload) => {
      messagesList.innerHTML = "";
      lastSenderKey = null;
      lastDateKey = null;
      unreadCount = 0;
      updateScrollButton();
      const who = payload?.by ? `${payload.by} cleared the chat` : "Chat cleared";
      showToast(who);
    });
  }

  function bindEvents() {
    joinForm.addEventListener("submit", (event) => {
      event.preventDefault();
      unlockAudio();
      const name = usernameInput.value.trim();
      if (!name) {
        joinError.textContent = "Please enter your name to join.";
        usernameInput.focus();
        return;
      }
      joinError.textContent = "";
      socket.emit("join", { name });
    });

    sendBtn.addEventListener("click", () => {
      unlockAudio();
      sendMessage();
    });

    messageInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        unlockAudio();
        sendMessage();
      }
    });

    messageInput.addEventListener("input", () => {
      autoResizeInput();
      notifyTyping();
    });

    messageInput.addEventListener("blur", () => {
      stopTyping();
    });

    chatBody.addEventListener("scroll", () => {
      if (isNearBottom()) {
        unreadCount = 0;
        maybeMarkRead();
      }
      updateScrollButton();
    });

    scrollBottomBtn.addEventListener("click", () => {
      scrollToBottom(true);
      unreadCount = 0;
      updateScrollButton();
      maybeMarkRead();
    });

    emojiBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const isHidden = emojiPicker.classList.toggle("hidden");
      emojiBtn.setAttribute("aria-expanded", String(!isHidden));
    });

    document.addEventListener("click", (event) => {
      if (!emojiPicker.classList.contains("hidden")) {
        if (!emojiPicker.contains(event.target) && event.target !== emojiBtn) {
          emojiPicker.classList.add("hidden");
          emojiBtn.setAttribute("aria-expanded", "false");
        }
      }
    });

    clearChatBtn.addEventListener("click", () => {
      clearModal.classList.remove("hidden");
    });

    cancelClearBtn.addEventListener("click", () => {
      clearModal.classList.add("hidden");
    });

    confirmClearBtn.addEventListener("click", () => {
      clearModal.classList.add("hidden");
      socket.emit("clear_chat");
    });

    clearModal.addEventListener("click", (event) => {
      if (event.target === clearModal) {
        clearModal.classList.add("hidden");
      }
    });

    leaveBtn.addEventListener("click", () => {
      stopTyping();
      socket.emit("leave_chat");
      showJoinScreen();
    });

    window.addEventListener("focus", () => {
      clearTitleUnread();
      maybeMarkRead();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        clearTitleUnread();
        maybeMarkRead();
      }
    });
  }

  function showJoinScreen() {
    currentUser = null;
    isPeerTyping = false;
    typingIndicator.classList.add("hidden");
    emojiPicker.classList.add("hidden");
    clearModal.classList.add("hidden");
    connectionBanner.classList.add("hidden");
    chatScreen.classList.add("hidden");
    joinScreen.classList.remove("hidden");
    usernameInput.focus();
  }

  function buildEmojiPicker() {
    EMOJIS.forEach((emoji) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "emoji-item";
      btn.textContent = emoji;
      btn.setAttribute("aria-label", emoji);
      btn.addEventListener("click", () => insertEmoji(emoji));
      emojiGrid.appendChild(btn);
    });
  }

  function insertEmoji(emoji) {
    const start = messageInput.selectionStart ?? messageInput.value.length;
    const end = messageInput.selectionEnd ?? messageInput.value.length;
    const before = messageInput.value.slice(0, start);
    const after = messageInput.value.slice(end);
    messageInput.value = `${before}${emoji}${after}`;
    const caret = start + emoji.length;
    messageInput.focus();
    messageInput.setSelectionRange(caret, caret);
    autoResizeInput();
    notifyTyping();
  }

  function autoResizeInput() {
    messageInput.style.height = "auto";
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, 120)}px`;
  }

  function sendMessage() {
    if (!currentUser) return;
    const text = messageInput.value.trim();
    if (!text) return;

    socket.emit("send_message", { text });
    messageInput.value = "";
    messageInput.style.height = "auto";
    stopTyping();
    messageInput.focus();
  }

  function notifyTyping() {
    if (!currentUser) return;
    if (!messageInput.value.trim()) {
      stopTyping();
      return;
    }

    if (!isSelfTyping) {
      isSelfTyping = true;
      socket.emit("typing", { is_typing: true });
    }

    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
      stopTyping();
    }, 1500);
  }

  function stopTyping() {
    clearTimeout(typingTimeout);
    typingTimeout = null;
    if (isSelfTyping && socket && socket.connected) {
      isSelfTyping = false;
      socket.emit("typing", { is_typing: false });
    } else {
      isSelfTyping = false;
    }
  }

  function renderHistory(history) {
    messagesList.innerHTML = "";
    lastSenderKey = null;
    lastDateKey = null;
    history.forEach((msg) => appendMessage(msg));
  }

  function appendMessage(msg) {
    const dateObj = msg.timestamp ? new Date(msg.timestamp) : new Date();
    const dateKey = getDateKey(dateObj);

    if (dateKey !== lastDateKey) {
      const divider = document.createElement("div");
      divider.className = "date-divider";
      divider.textContent = formatDateLabel(dateObj);
      messagesList.appendChild(divider);
      lastDateKey = dateKey;
      lastSenderKey = null;
    }

    if (msg.type === "system") {
      const sys = document.createElement("div");
      sys.className = "system-message";
      sys.textContent = msg.text;
      messagesList.appendChild(sys);
      lastSenderKey = null;
      return;
    }

    const isMine =
      currentUser &&
      msg.sender_name &&
      msg.sender_name.toLowerCase() === currentUser.name.toLowerCase();
    const senderKey = (msg.sender_name || "").toLowerCase();
    const isGroupStart = senderKey !== lastSenderKey;

    const row = document.createElement("div");
    row.className = `message-row ${isMine ? "outgoing" : "incoming"}`;
    if (isGroupStart) {
      row.classList.add("group-start");
    }
    row.dataset.messageId = msg.id;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    const textSpan = document.createElement("span");
    textSpan.className = "message-text";
    textSpan.textContent = msg.text;

    const meta = document.createElement("span");
    meta.className = "message-meta";

    const timeEl = document.createElement("span");
    timeEl.textContent = formatTime(dateObj);
    meta.appendChild(timeEl);

    if (isMine) {
      const tickSpan = document.createElement("span");
      tickSpan.className = "tick-icon";
      applyTick(tickSpan, msg.status || "sent");
      meta.appendChild(tickSpan);
    }

    bubble.appendChild(textSpan);
    bubble.appendChild(meta);
    row.appendChild(bubble);
    messagesList.appendChild(row);

    lastSenderKey = senderKey;
  }

  function updateMessageTick(id, status) {
    const row = messagesList.querySelector(`[data-message-id="${id}"]`);
    if (!row) return;
    const tickSpan = row.querySelector(".tick-icon");
    if (tickSpan) {
      applyTick(tickSpan, status);
    }
  }

  function applyTick(el, status) {
    el.classList.toggle("read", status === "read");
    el.setAttribute("role", "img");
    if (status === "read") {
      el.innerHTML = TICK_SVGS.double;
      el.setAttribute("title", "Read");
      el.setAttribute("aria-label", "Read");
    } else if (status === "delivered") {
      el.innerHTML = TICK_SVGS.double;
      el.setAttribute("title", "Delivered");
      el.setAttribute("aria-label", "Delivered");
    } else {
      el.innerHTML = TICK_SVGS.sent;
      el.setAttribute("title", "Sent");
      el.setAttribute("aria-label", "Sent");
    }
  }

  function updatePresence(presence) {
    lastPresence = presence || { participants: [], offline_peer: null };
    renderPresenceHeader();
  }

  function renderPresenceHeader() {
    if (!currentUser) return;
    const others = (lastPresence.participants || []).filter(
      (p) => p.name.toLowerCase() !== currentUser.name.toLowerCase()
    );
    const peer = others[0] || lastPresence.offline_peer || null;

    peerStatus.classList.remove("online", "typing");

    if (!peer) {
      peerName.textContent = "Waiting for partner…";
      peerInitials.textContent = "?";
      peerAvatar.style.background = "#374853";
      peerDot.classList.remove("online");
      peerStatus.textContent = "Open another tab or share link";
      return;
    }

    peerName.textContent = peer.name;
    peerInitials.textContent = getInitials(peer.name);
    peerAvatar.style.background = peer.color || "#53bdeb";

    if (peer.online) {
      peerDot.classList.add("online");
      if (isPeerTyping) {
        peerStatus.textContent = "typing…";
        peerStatus.classList.add("typing");
      } else {
        peerStatus.textContent = "online";
        peerStatus.classList.add("online");
      }
    } else {
      peerDot.classList.remove("online");
      isPeerTyping = false;
      typingIndicator.classList.add("hidden");
      peerStatus.textContent = peer.last_seen
        ? formatLastSeen(new Date(peer.last_seen))
        : "offline";
    }
  }

  function maybeMarkRead() {
    if (!currentUser || !socket || !socket.connected) return;
    if (document.visibilityState !== "visible") return;
    if (!isNearBottom()) return;
    socket.emit("mark_read");
  }

  function isNearBottom() {
    const distance =
      chatBody.scrollHeight - chatBody.scrollTop - chatBody.clientHeight;
    return distance < 96;
  }

  function scrollToBottom(smooth) {
    chatBody.scrollTo({
      top: chatBody.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }

  function updateScrollButton() {
    const show = !isNearBottom();
    scrollBottomBtn.classList.toggle("hidden", !show);
    if (unreadCount > 0 && show) {
      unreadBadge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      unreadBadge.classList.remove("hidden");
    } else {
      unreadBadge.classList.add("hidden");
    }
  }

  function clearTitleUnread() {
    if (titleUnread > 0) {
      titleUnread = 0;
      document.title = baseTitle;
    }
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2600);
  }

  function getInitials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  function getDateKey(date) {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }

  function formatDateLabel(date) {
    const now = new Date();
    const todayKey = getDateKey(now);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (getDateKey(date) === todayKey) return "Today";
    if (getDateKey(date) === getDateKey(yesterday)) return "Yesterday";
    return date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    });
  }

  function formatTime(date) {
    return date.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatLastSeen(date) {
    const label = formatDateLabel(date).toLowerCase();
    return `last seen ${label} at ${formatTime(date)}`;
  }

  function unlockAudio() {
    try {
      if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
    } catch (_) {
      // Audio is optional
    }
  }

  function playReceiveTone() {
    if (!audioCtx || audioCtx.state !== "running") return;
    try {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch (_) {
      // Ignore audio errors
    }
  }

  init();
})();
