const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const compression = require('compression');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const {
  initStore,
  readDb,
  writeDb,
  getStorageMode,
  getDmChannelId,
  createId
} = require('./store');

const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'minicord-dev-secret-change-in-prod';

const app = express();
app.set('trust proxy', 1);
app.use(compression());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const server = http.createServer(app);
const io = new Server(server, {
  pingTimeout: 25000,
  pingInterval: 10000,
  maxHttpBufferSize: 1_200_000, // 1.2 MB max for compressed image messages
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE']
  }
});

// Lightweight in-memory rate limiter for auth routes
const authAttempts = new Map();
function authRateLimit(req, res, next) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxAttempts = 30;
  const entry = authAttempts.get(ip) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  authAttempts.set(ip, entry);
  if (entry.count > maxAttempts) {
    return res.status(429).json({ error: 'Thử quá nhiều lần, vui lòng chờ vài phút.' });
  }
  next();
}

// In-memory presence, voice room state, and whiteboard strokes per room
const onlineUsers = new Map(); // Map<userId, Set<socketId>>
const voiceRooms = new Map(); // Map<roomId, Map<socketId, ParticipantInfo>>
const roomWhiteboards = new Map(); // Map<roomId, Stroke[]>

function sanitizeUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    avatarColor: user.avatarColor || '#5865F2',
    statusText: user.statusText || '',
    createdAt: user.createdAt
  };
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Thiếu token xác thực' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: 'Token không hợp lệ hoặc đã hết hạn' });
  }
}

function getVoiceRoomsSnapshot() {
  const snapshot = {};
  for (const [roomId, members] of voiceRooms.entries()) {
    snapshot[roomId] = Array.from(members.values());
  }
  return snapshot;
}

function broadcastPresence() {
  io.emit('presence-update', {
    onlineUserIds: Array.from(onlineUsers.keys()),
    voiceRooms: getVoiceRoomsSnapshot()
  });
}

// --- Auth Routes ---
app.post('/api/auth/register', authRateLimit, async (req, res) => {
  try {
    const { username, displayName, password, avatarColor } = req.body || {};
    const cleanUser = (username || '').trim().toLowerCase();
    const cleanDisplay = (displayName || username || '').trim().slice(0, 32);

    if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 24 || !/^[a-z0-9_.-]+$/.test(cleanUser)) {
      return res.status(400).json({ error: 'Username 3–24 ký tự (chữ thường, số, _, ., -)' });
    }
    if (!password || password.length < 4 || password.length > 100) {
      return res.status(400).json({ error: 'Mật khẩu tối thiểu 4 ký tự' });
    }

    const db = readDb();
    if (db.users.some((u) => u.username === cleanUser)) {
      return res.status(409).json({ error: 'Username này đã tồn tại' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = {
      id: createId(),
      username: cleanUser,
      displayName: cleanDisplay || cleanUser,
      avatarColor: /^#[0-9a-fA-F]{6}$/.test(avatarColor || '') ? avatarColor : '#5865F2',
      statusText: '',
      passwordHash,
      createdAt: new Date().toISOString()
    };

    db.users.push(newUser);
    writeDb(db);

    const safeUser = sanitizeUser(newUser);
    const token = jwt.sign({ id: safeUser.id, username: safeUser.username }, JWT_SECRET, {
      expiresIn: '30d'
    });

    broadcastPresence();
    res.status(201).json({ token, user: safeUser });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Lỗi server khi đăng ký' });
  }
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const cleanUser = (username || '').trim().toLowerCase();
    const db = readDb();
    const user = db.users.find((u) => u.username === cleanUser);

    if (!user) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
    }

    const valid = await bcrypt.compare(password || '', user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
    }

    const safeUser = sanitizeUser(user);
    const token = jwt.sign({ id: safeUser.id, username: safeUser.username }, JWT_SECRET, {
      expiresIn: '30d'
    });

    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Lỗi server khi đăng nhập' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const db = readDb();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
  }
  res.json({ user: sanitizeUser(user) });
});

app.patch('/api/auth/me', authMiddleware, (req, res) => {
  const { displayName, avatarColor, statusText } = req.body || {};
  const db = readDb();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
  }

  if (typeof displayName === 'string' && displayName.trim()) {
    user.displayName = displayName.trim().slice(0, 32);
  }
  if (typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
    user.avatarColor = avatarColor;
  }
  if (typeof statusText === 'string') {
    user.statusText = statusText.trim().slice(0, 60);
  }

  writeDb(db);
  const safeUser = sanitizeUser(user);

  const sockets = onlineUsers.get(user.id);
  if (sockets) {
    for (const sid of sockets) {
      const s = io.sockets.sockets.get(sid);
      if (s) s.user = safeUser;
    }
  }
  broadcastPresence();
  res.json({ user: safeUser });
});

// --- App Data Routes ---
app.get('/api/users', authMiddleware, (_req, res) => {
  const db = readDb();
  const users = db.users.map((u) => ({
    ...sanitizeUser(u),
    online: onlineUsers.has(u.id)
  }));
  res.json({ users });
});

app.get('/api/channels', authMiddleware, (_req, res) => {
  const db = readDb();
  res.json({
    channels: db.channels,
    voiceRooms: getVoiceRoomsSnapshot()
  });
});

app.post('/api/channels', authMiddleware, (req, res) => {
  const { name, type = 'text', topic = '' } = req.body || {};
  const cleanName = (name || '').trim().slice(0, 32);
  if (!cleanName || cleanName.length < 2) {
    return res.status(400).json({ error: 'Tên kênh cần tối thiểu 2 ký tự' });
  }
  if (type !== 'text' && type !== 'voice') {
    return res.status(400).json({ error: 'Loại kênh không hợp lệ' });
  }

  const db = readDb();
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const id = `${slug || 'room'}-${Date.now().toString(36).slice(-4)}`;

  const channel = {
    id,
    name: cleanName,
    type,
    topic: topic.trim().slice(0, 100) || (type === 'voice' ? 'Phòng call P2P 1–2 người' : 'Kênh chat mới')
  };

  db.channels.push(channel);
  if (!db.messages[id]) db.messages[id] = [];
  writeDb(db);

  io.emit('channels-updated', { channels: db.channels });
  res.status(201).json({ channel });
});

app.get('/api/messages/:channelId', authMiddleware, (req, res) => {
  const { channelId } = req.params;
  const db = readDb();
  if (channelId.startsWith('dm:')) {
    const parts = channelId.split(':');
    if (!parts.includes(req.user.id)) {
      return res.status(403).json({ error: 'Không có quyền xem tin nhắn này' });
    }
  }
  const messages = db.messages[channelId] || [];
  res.json({ messages });
});

app.get('/api/dm/:targetUserId', authMiddleware, (req, res) => {
  const { targetUserId } = req.params;
  const db = readDb();
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) {
    return res.status(404).json({ error: 'Người dùng không tồn tại' });
  }
  const channelId = getDmChannelId(req.user.id, targetUserId);
  const messages = db.messages[channelId] || [];
  res.json({
    channelId,
    targetUser: sanitizeUser(target),
    messages
  });
});

app.get('/api/ice-servers', authMiddleware, async (_req, res) => {
  const defaultServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ];

  if (process.env.METERED_APP_NAME && process.env.METERED_API_KEY) {
    try {
      const url = `https://${process.env.METERED_APP_NAME}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(
        process.env.METERED_API_KEY
      )}`;
      const response = await fetch(url);
      if (response.ok) {
        const turnServers = await response.json();
        if (Array.isArray(turnServers) && turnServers.length > 0) {
          return res.json({ iceServers: [...defaultServers, ...turnServers] });
        }
      }
    } catch (err) {
      console.error('Metered TURN fetch failed, falling back to default STUN:', err.message);
    }
  }

  if (process.env.TURN_URL) {
    defaultServers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  }

  res.json({ iceServers: defaultServers });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    storage: getStorageMode(),
    onlineCount: onlineUsers.size,
    time: new Date().toISOString()
  });
});

// Serve built client in production if present (with cache headers for hashed assets)
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(
    '/assets',
    express.static(path.join(CLIENT_DIST, 'assets'), {
      maxAge: '7d',
      immutable: true
    })
  );
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

// --- Socket.IO Auth ---
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('Unauthorized'));
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = readDb();
    const user = db.users.find((u) => u.id === payload.id);
    if (!user) {
      return next(new Error('User not found'));
    }
    socket.user = sanitizeUser(user);
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

function leaveCurrentVoiceRoom(socket) {
  for (const [roomId, members] of voiceRooms.entries()) {
    if (members.has(socket.id)) {
      members.delete(socket.id);
      socket.leave(`voice:${roomId}`);
      socket.to(`voice:${roomId}`).emit('voice-peer-left', {
        roomId,
        socketId: socket.id,
        userId: socket.user.id
      });
      if (members.size === 0) {
        voiceRooms.delete(roomId);
        roomWhiteboards.delete(roomId);
      }
    }
  }
}

io.on('connection', (socket) => {
  const userId = socket.user.id;
  if (!onlineUsers.has(userId)) {
    onlineUsers.set(userId, new Set());
  }
  onlineUsers.get(userId).add(socket.id);

  socket.join(`user:${userId}`);
  broadcastPresence();

  // --- Text & DM Messaging ---
  socket.on('join-text-channel', ({ channelId }) => {
    if (!channelId) return;
    socket.join(`text:${channelId}`);
  });

  socket.on('leave-text-channel', ({ channelId }) => {
    if (!channelId) return;
    socket.leave(`text:${channelId}`);
  });

  socket.on('send-message', ({ channelId, content, imageData }) => {
    const trimmed = (content || '').trim().slice(0, 2000);
    const validImage =
      typeof imageData === 'string' &&
      imageData.startsWith('data:image/') &&
      imageData.length <= 900_000
        ? imageData
        : null;

    if (!channelId || (!trimmed && !validImage)) return;

    if (channelId.startsWith('dm:')) {
      const parts = channelId.split(':');
      if (!parts.includes(userId)) return;
    }

    const db = readDb();
    if (!db.messages[channelId]) {
      db.messages[channelId] = [];
    }

    const msg = {
      id: createId(),
      channelId,
      userId: socket.user.id,
      username: socket.user.username,
      displayName: socket.user.displayName,
      avatarColor: socket.user.avatarColor,
      content: trimmed,
      imageData: validImage,
      reactions: {},
      createdAt: new Date().toISOString()
    };

    db.messages[channelId].push(msg);
    if (db.messages[channelId].length > 350) {
      db.messages[channelId] = db.messages[channelId].slice(-350);
    }
    writeDb(db);

    if (channelId.startsWith('dm:')) {
      const [, u1, u2] = channelId.split(':');
      io.to(`user:${u1}`).to(`user:${u2}`).emit('new-message', msg);
    } else {
      // Broadcast to all connected users so unread badges update in real time across channels
      io.emit('new-message', msg);
    }
  });

  socket.on('delete-message', ({ channelId, messageId }) => {
    if (!channelId || !messageId) return;
    const db = readDb();
    const list = db.messages[channelId];
    if (!Array.isArray(list)) return;

    const idx = list.findIndex((m) => m.id === messageId && m.userId === userId);
    if (idx === -1) return;

    list.splice(idx, 1);
    writeDb(db);

    if (channelId.startsWith('dm:')) {
      const [, u1, u2] = channelId.split(':');
      io.to(`user:${u1}`).to(`user:${u2}`).emit('message-deleted', { channelId, messageId });
    } else {
      io.emit('message-deleted', { channelId, messageId });
    }
  });

  socket.on('toggle-message-reaction', ({ channelId, messageId, emoji }) => {
    if (!channelId || !messageId || !emoji || emoji.length > 8) return;
    if (channelId.startsWith('dm:') && !channelId.split(':').includes(userId)) return;

    const db = readDb();
    const list = db.messages[channelId];
    if (!Array.isArray(list)) return;

    const msg = list.find((m) => m.id === messageId);
    if (!msg) return;

    if (!msg.reactions || typeof msg.reactions !== 'object') {
      msg.reactions = {};
    }
    const usersSet = new Set(msg.reactions[emoji] || []);
    if (usersSet.has(userId)) {
      usersSet.delete(userId);
    } else {
      usersSet.add(userId);
    }

    if (usersSet.size === 0) {
      delete msg.reactions[emoji];
    } else {
      msg.reactions[emoji] = Array.from(usersSet);
    }
    writeDb(db);

    const payload = { channelId, messageId, reactions: msg.reactions };
    if (channelId.startsWith('dm:')) {
      const [, u1, u2] = channelId.split(':');
      io.to(`user:${u1}`).to(`user:${u2}`).emit('message-reactions-updated', payload);
    } else {
      io.emit('message-reactions-updated', payload);
    }
  });

  socket.on('typing', ({ channelId, isTyping }) => {
    if (!channelId) return;
    if (channelId.startsWith('dm:')) {
      const [, u1, u2] = channelId.split(':');
      const otherId = u1 === userId ? u2 : u1;
      io.to(`user:${otherId}`).emit('user-typing', {
        channelId,
        userId,
        displayName: socket.user.displayName,
        isTyping
      });
    } else {
      socket.to(`text:${channelId}`).emit('user-typing', {
        channelId,
        userId,
        displayName: socket.user.displayName,
        isTyping
      });
    }
  });

  // --- Voice / Video Call Signaling (Max 2 per room for crisp lag-free P2P) ---
  socket.on('join-voice-room', ({ roomId, micOn = true, camOn = false, deafened = false }) => {
    if (!roomId) return;

    leaveCurrentVoiceRoom(socket);

    if (!voiceRooms.has(roomId)) {
      voiceRooms.set(roomId, new Map());
    }
    const room = voiceRooms.get(roomId);

    if (room.size >= 2) {
      socket.emit('voice-room-error', {
        roomId,
        error: 'Phòng này đã đủ 2 người để đảm bảo P2P không lag!'
      });
      return;
    }

    const participant = {
      socketId: socket.id,
      userId: socket.user.id,
      username: socket.user.username,
      displayName: socket.user.displayName,
      avatarColor: socket.user.avatarColor,
      micOn,
      camOn,
      screenOn: false,
      deafened,
      handRaised: false
    };

    const existingPeers = Array.from(room.values());
    room.set(socket.id, participant);
    socket.join(`voice:${roomId}`);
    socket.join(`text:${roomId}`);

    socket.emit('voice-room-joined', {
      roomId,
      mySocketId: socket.id,
      peers: existingPeers,
      whiteboardStrokes: roomWhiteboards.get(roomId) || []
    });

    socket.to(`voice:${roomId}`).emit('voice-peer-joined', {
      roomId,
      peer: participant
    });

    broadcastPresence();
  });

  socket.on('leave-voice-room', () => {
    leaveCurrentVoiceRoom(socket);
    broadcastPresence();
  });

  socket.on('voice-state-update', ({ roomId, micOn, camOn, screenOn, deafened, handRaised }) => {
    const room = voiceRooms.get(roomId);
    if (!room || !room.has(socket.id)) return;
    const current = room.get(socket.id);
    const updated = {
      ...current,
      micOn: micOn !== undefined ? micOn : current.micOn,
      camOn: camOn !== undefined ? camOn : current.camOn,
      screenOn: screenOn !== undefined ? screenOn : current.screenOn,
      deafened: deafened !== undefined ? deafened : current.deafened,
      handRaised: handRaised !== undefined ? handRaised : current.handRaised
    };
    room.set(socket.id, updated);
    socket.to(`voice:${roomId}`).emit('voice-peer-state', {
      roomId,
      peer: updated
    });
    broadcastPresence();
  });

  // WebRTC SDP / ICE relay (supports Perfect Negotiation offer/answer)
  socket.on('webrtc-offer', ({ targetSocketId, offer, roomId }) => {
    io.to(targetSocketId).emit('webrtc-offer', {
      fromSocketId: socket.id,
      fromUser: socket.user,
      offer,
      roomId
    });
  });

  socket.on('webrtc-answer', ({ targetSocketId, answer, roomId }) => {
    io.to(targetSocketId).emit('webrtc-answer', {
      fromSocketId: socket.id,
      answer,
      roomId
    });
  });

  socket.on('webrtc-ice-candidate', ({ targetSocketId, candidate, roomId }) => {
    io.to(targetSocketId).emit('webrtc-ice-candidate', {
      fromSocketId: socket.id,
      candidate,
      roomId
    });
  });

  // --- Interactive Call Features ---
  socket.on('call-reaction', ({ roomId, emoji }) => {
    if (!roomId || !emoji) return;
    io.to(`voice:${roomId}`).emit('call-reaction', {
      id: createId(),
      userId: socket.user.id,
      displayName: socket.user.displayName,
      emoji
    });
  });

  socket.on('whiteboard-draw', ({ roomId, stroke }) => {
    if (!roomId || !stroke) return;
    if (!roomWhiteboards.has(roomId)) {
      roomWhiteboards.set(roomId, []);
    }
    const list = roomWhiteboards.get(roomId);
    list.push(stroke);
    if (list.length > 2000) list.shift();
    socket.to(`voice:${roomId}`).emit('whiteboard-draw', { stroke });
  });

  socket.on('whiteboard-clear', ({ roomId }) => {
    if (!roomId) return;
    roomWhiteboards.set(roomId, []);
    socket.to(`voice:${roomId}`).emit('whiteboard-clear');
  });

  socket.on('whiteboard-request-sync', ({ roomId }) => {
    if (!roomId) return;
    socket.emit('whiteboard-sync', {
      strokes: roomWhiteboards.get(roomId) || []
    });
  });

  socket.on('dm-call-invite', ({ targetUserId, roomId }) => {
    io.to(`user:${targetUserId}`).emit('dm-call-invite', {
      fromUser: socket.user,
      roomId
    });
  });

  socket.on('disconnect', () => {
    leaveCurrentVoiceRoom(socket);
    const sockets = onlineUsers.get(userId);
    if (sockets) {
      sockets.delete(socket.id);
      if (sockets.size === 0) {
        onlineUsers.delete(userId);
      }
    }
    broadcastPresence();
  });
});

initStore().then(() => {
  server.listen(PORT, () => {
    console.log(`MiniCord Signaling & Chat server running on http://localhost:${PORT}`);
  });
});
