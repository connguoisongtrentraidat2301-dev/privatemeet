const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const DB_TMP_PATH = path.join(DATA_DIR, 'db.json.tmp');

const DEFAULT_DB = {
  users: [],
  channels: [
    { id: 'general', name: 'general', type: 'text', topic: 'Trò chuyện chung cho mọi người' },
    { id: 'chill-chat', name: 'chill-chat', type: 'text', topic: 'Nhắn tin, gửi ảnh, tán gẫu' },
    { id: 'lounge', name: 'Lounge (Call 1-2)', type: 'voice', topic: 'Phòng gọi video & share màn hình' },
    { id: 'gaming', name: 'Gaming / Watch', type: 'voice', topic: 'Vừa call vừa share màn hình cực mượt' }
  ],
  messages: {
    general: [
      {
        id: 'welcome-1',
        channelId: 'general',
        userId: 'system',
        username: 'System',
        displayName: 'MiniCord Bot',
        avatarColor: '#5865F2',
        content:
          'Chào mừng đến với MiniCord! Bạn có thể nhắn tin, dán ảnh (Ctrl+V), hoặc bấm vào phòng Voice bên trái để gọi Video & Share màn hình P2P.',
        createdAt: new Date().toISOString()
      }
    ],
    'chill-chat': []
  }
};

// Cached in-memory state for instant, lag-free reads; persisted atomically to disk AND optionally PostgreSQL
let memoryDb = null;
let pgPool = null;
let pgFlushTimer = null;

function ensureLocalDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadLocalFile() {
  ensureLocalDir();
  if (!fs.existsSync(DB_PATH)) {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_DB));
    fs.writeFileSync(DB_PATH, JSON.stringify(fresh, null, 2), 'utf8');
    return fresh;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      channels: Array.isArray(parsed.channels) && parsed.channels.length ? parsed.channels : DEFAULT_DB.channels,
      messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {}
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_DB));
  }
}

function writeLocalAtomic(db) {
  ensureLocalDir();
  const payload = JSON.stringify(db, null, 2);
  fs.writeFileSync(DB_TMP_PATH, payload, 'utf8');
  fs.renameSync(DB_TMP_PATH, DB_PATH);
}

async function initStore() {
  if (process.env.DATABASE_URL) {
    try {
      const { Pool } = require('pg');
      pgPool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
      });
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS minicord_state (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      const res = await pgPool.query('SELECT data FROM minicord_state WHERE id = $1', ['main']);
      if (res.rows.length > 0 && res.rows[0].data) {
        const parsed = res.rows[0].data;
        memoryDb = {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          channels:
            Array.isArray(parsed.channels) && parsed.channels.length ? parsed.channels : DEFAULT_DB.channels,
          messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {}
        };
      } else {
        memoryDb = JSON.parse(JSON.stringify(DEFAULT_DB));
        await pgPool.query(
          'INSERT INTO minicord_state (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2, updated_at = NOW()',
          ['main', memoryDb]
        );
      }
      console.log('Storage mode: PostgreSQL (persistent across restarts)');
      return;
    } catch (err) {
      console.error('PostgreSQL init failed, falling back to local db.json:', err.message);
      pgPool = null;
    }
  }

  memoryDb = loadLocalFile();
  console.log('Storage mode: Local JSON (atomic write)');
}

function schedulePgFlush() {
  if (!pgPool || !memoryDb) return;
  clearTimeout(pgFlushTimer);
  pgFlushTimer = setTimeout(async () => {
    try {
      await pgPool.query(
        'INSERT INTO minicord_state (id, data, updated_at) VALUES ($1, $2, NOW()) ON CONFLICT (id) DO UPDATE SET data = $2, updated_at = NOW()',
        ['main', memoryDb]
      );
    } catch (err) {
      console.error('PostgreSQL sync error:', err.message);
    }
  }, 250);
}

function readDb() {
  if (!memoryDb) {
    memoryDb = loadLocalFile();
  }
  return memoryDb;
}

function writeDb(db) {
  memoryDb = db;
  try {
    writeLocalAtomic(db);
  } catch (err) {
    console.error('Local write error:', err.message);
  }
  schedulePgFlush();
}

function getStorageMode() {
  return pgPool ? 'postgres' : 'local-json';
}

function getDmChannelId(userA, userB) {
  const sorted = [userA, userB].sort();
  return `dm:${sorted[0]}:${sorted[1]}`;
}

function createId() {
  return crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
}

module.exports = {
  initStore,
  readDb,
  writeDb,
  getStorageMode,
  getDmChannelId,
  createId
};
