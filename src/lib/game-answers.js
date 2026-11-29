// Game answers dengan session ID, ownership, timeout dan cleanup aman.
// Tiap game punya session unik per chat, gak bisa konflik antar-game.

const sessions = new Map(); // chatId → session
let sessionIdCounter = 0;

function register(chatId, handler, opts = {}) {
  const key = String(chatId);
  if (typeof handler !== 'function') throw new TypeError('handler harus fungsi');

  // Cleanup sesi lama sebelum daftar baru
  if (sessions.has(key)) {
    const old = sessions.get(key);
    if (old.timer) clearTimeout(old.timer);
  }

  const sessionId = ++sessionIdCounter;
  const session = {
    id: sessionId,
    handler,
    owner: opts.owner || null,
    timeout: opts.timeout || null,
    timer: null,
    createdAt: Date.now()
  };

  if (opts.timeout) {
    session.timer = setTimeout(() => {
      if (sessions.get(key)?.id === sessionId) {
        sessions.delete(key);
        if (opts.onTimeout) opts.onTimeout();
      }
    }, opts.timeout);
    if (session.timer.unref) session.timer.unref();
  }

  sessions.set(key, session);
  return sessionId;
}

function clear(chatId, expectedSessionId) {
  const key = String(chatId);
  const session = sessions.get(key);
  if (!session) return;
  // Only clear if the session ID matches (or no ID specified for backward compat).
  if (expectedSessionId !== undefined && session.id !== expectedSessionId) return;
  if (session.timer) clearTimeout(session.timer);
  sessions.delete(key);
}

async function handle(chatId, sender, text) {
  const session = sessions.get(String(chatId));
  if (!session) return false;
  const reply = await session.handler(String(text || '').trim(), sender);
  if (!reply) return false;
  if (typeof reply === 'string') return { text: reply };
  return reply;
}

function isActive(chatId) {
  return sessions.has(String(chatId));
}

function getSession(chatId) {
  return sessions.get(String(chatId)) || null;
}

function hasActiveGame(chatId) {
  return sessions.has(String(chatId));
}

module.exports = { register, clear, handle, isActive, getSession, hasActiveGame };
